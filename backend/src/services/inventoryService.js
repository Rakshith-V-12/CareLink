const { pool, withTransaction } = require('../config/db');
const ApiError = require('../utils/ApiError');

async function browseAvailableMedicines({ search, category, pharmacy_id } = {}) {
  const conditions = [
    'pi.is_available = TRUE',
    'pi.stock_quantity > 0',
    'u.is_active = TRUE',
  ];
  const params = [];

  if (pharmacy_id) {
    conditions.push('pi.pharmacy_id = ?');
    params.push(pharmacy_id);
  }

  if (category) {
    conditions.push('m.category LIKE ?');
    params.push(`%${category}%`);
  }

  if (search) {
    conditions.push('(m.name LIKE ? OR m.generic_name LIKE ? OR ph.pharmacy_name LIKE ?)');
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern);
  }

  const [rows] = await pool.execute(
    `SELECT pi.id AS inventory_id,
            pi.pharmacy_id,
            ph.pharmacy_name,
            ph.address AS pharmacy_address,
            ph.contact_number AS pharmacy_contact,
            m.id AS medicine_id,
            m.name AS medicine_name,
            m.generic_name,
            m.category,
            m.manufacturer,
            m.dosage_form,
            m.strength,
            m.requires_prescription,
            pi.batch_number,
            pi.expiry_date,
            pi.stock_quantity,
            pi.unit_price,
            pi.is_available
       FROM pharmacy_inventory AS pi
       JOIN medicines         AS m  ON m.id = pi.medicine_id
       JOIN pharmacy_profiles AS ph ON ph.id = pi.pharmacy_id
       JOIN users             AS u  ON u.id = ph.user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY m.name ASC, pi.unit_price ASC`,
    params
  );

  return rows.map((r) => ({
    ...r,
    requires_prescription: Boolean(r.requires_prescription),
    is_available: Boolean(r.is_available),
  }));
}

async function listPharmacyInventory(pharmacyProfileId) {
  const [rows] = await pool.execute(
    `SELECT pi.id AS inventory_id,
            pi.pharmacy_id,
            m.id AS medicine_id,
            m.name AS medicine_name,
            m.generic_name,
            m.category,
            m.manufacturer,
            m.dosage_form,
            m.strength,
            m.requires_prescription,
            pi.batch_number,
            pi.expiry_date,
            pi.stock_quantity,
            pi.unit_price,
            pi.is_available,
            pi.created_at,
            pi.updated_at
       FROM pharmacy_inventory AS pi
       JOIN medicines AS m ON m.id = pi.medicine_id
      WHERE pi.pharmacy_id = ?
      ORDER BY m.name ASC`,
    [pharmacyProfileId]
  );

  return rows.map((r) => ({
    ...r,
    requires_prescription: Boolean(r.requires_prescription),
    is_available: Boolean(r.is_available),
  }));
}

async function addInventoryItem(pharmacyProfileId, payload) {
  try {
    const inventoryId = await withTransaction(async (conn) => {
      let medicineId = payload.medicine_id || null;

      if (medicineId) {
        const [meds] = await conn.execute('SELECT id FROM medicines WHERE id = ? LIMIT 1', [medicineId]);
        if (meds.length === 0) {
          throw new ApiError(404, 'Referenced medicine_id does not exist');
        }
      } else {
        const cleanName = payload.name.trim();
        const dosageForm = payload.dosage_form ? payload.dosage_form.trim() : 'tablet';
        const strength = payload.strength ? payload.strength.trim() : '';

        const [existingMed] = await conn.execute(
          'SELECT id FROM medicines WHERE name = ? AND dosage_form = ? AND strength = ? LIMIT 1',
          [cleanName, dosageForm, strength]
        );

        if (existingMed.length > 0) {
          medicineId = existingMed[0].id;
        } else {
          const [medResult] = await conn.execute(
            `INSERT INTO medicines
               (name, generic_name, category, manufacturer, dosage_form, strength, requires_prescription)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              cleanName,
              payload.generic_name ? payload.generic_name.trim() : null,
              payload.category ? payload.category.trim() : null,
              payload.manufacturer ? payload.manufacturer.trim() : null,
              dosageForm,
              strength,
              Boolean(payload.requires_prescription),
            ]
          );
          medicineId = medResult.insertId;
        }
      }

      const [invResult] = await conn.execute(
        `INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, batch_number, expiry_date, stock_quantity, unit_price, is_available)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          pharmacyProfileId,
          medicineId,
          payload.batch_number ? payload.batch_number.trim() : null,
          payload.expiry_date || null,
          payload.stock_quantity,
          Number(payload.unit_price).toFixed(2),
          payload.is_available === undefined ? true : Boolean(payload.is_available),
        ]
      );

      return invResult.insertId;
    });

    const [rows] = await pool.execute(
      `SELECT pi.id AS inventory_id,
              pi.pharmacy_id,
              m.id AS medicine_id,
              m.name AS medicine_name,
              m.generic_name,
              m.category,
              m.manufacturer,
              m.dosage_form,
              m.strength,
              m.requires_prescription,
              pi.stock_quantity,
              pi.unit_price,
              pi.is_available,
              pi.created_at,
              pi.updated_at
         FROM pharmacy_inventory AS pi
         JOIN medicines AS m ON m.id = pi.medicine_id
        WHERE pi.id = ?
        LIMIT 1`,
      [inventoryId]
    );

    return {
      ...rows[0],
      requires_prescription: Boolean(rows[0].requires_prescription),
      is_available: Boolean(rows[0].is_available),
    };
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'This medicine is already in your pharmacy inventory');
    }
    throw error;
  }
}

async function updateInventoryItem(pharmacyProfileId, inventoryId, payload) {
  const [existing] = await pool.execute(
    'SELECT id, pharmacy_id FROM pharmacy_inventory WHERE id = ? LIMIT 1',
    [inventoryId]
  );
  if (existing.length === 0) {
    throw new ApiError(404, 'Inventory item not found');
  }
  if (existing[0].pharmacy_id !== pharmacyProfileId) {
    throw new ApiError(403, 'You can only update inventory belonging to your own pharmacy');
  }

  const updates = [];
  const values = [];

  if (payload.stock_quantity !== undefined) {
    updates.push('stock_quantity = ?');
    values.push(payload.stock_quantity);
  }
  if (payload.unit_price !== undefined) {
    updates.push('unit_price = ?');
    values.push(Number(payload.unit_price).toFixed(2));
  }
  if (payload.is_available !== undefined) {
    updates.push('is_available = ?');
    values.push(Boolean(payload.is_available));
  }
  if (payload.batch_number !== undefined) {
    updates.push('batch_number = ?');
    values.push(payload.batch_number ? String(payload.batch_number).trim() : null);
  }
  if (payload.expiry_date !== undefined) {
    updates.push('expiry_date = ?');
    values.push(payload.expiry_date || null);
  }

  values.push(inventoryId);
  await pool.execute(`UPDATE pharmacy_inventory SET ${updates.join(', ')} WHERE id = ?`, values);

  const [rows] = await pool.execute(
    `SELECT pi.id AS inventory_id,
            pi.pharmacy_id,
            m.id AS medicine_id,
            m.name AS medicine_name,
            m.generic_name,
            m.category,
            m.dosage_form,
            m.strength,
            m.requires_prescription,
            pi.batch_number,
            pi.expiry_date,
            pi.stock_quantity,
            pi.unit_price,
            pi.is_available,
            pi.created_at,
            pi.updated_at
       FROM pharmacy_inventory AS pi
       JOIN medicines AS m ON m.id = pi.medicine_id
      WHERE pi.id = ?
      LIMIT 1`,
    [inventoryId]
  );

  return {
    ...rows[0],
    requires_prescription: Boolean(rows[0].requires_prescription),
    is_available: Boolean(rows[0].is_available),
  };
}

async function deleteInventoryItem(pharmacyProfileId, inventoryId) {
  await withTransaction(async (conn) => {
    const [existing] = await conn.execute(
      'SELECT id, pharmacy_id FROM pharmacy_inventory WHERE id = ? LIMIT 1 FOR UPDATE',
      [inventoryId]
    );
    if (existing.length === 0) {
      throw new ApiError(404, 'Inventory item not found');
    }
    if (existing[0].pharmacy_id !== pharmacyProfileId) {
      throw new ApiError(403, 'You can only remove inventory belonging to your own pharmacy');
    }

    // Prevent deleting an item while active (in-progress) orders still reference it
    const [activeRefs] = await conn.execute(
      `SELECT moi.id
         FROM medicine_order_items AS moi
         JOIN medicine_orders AS mo ON mo.id = moi.order_id
        WHERE moi.inventory_id = ?
          AND mo.status IN ('pending', 'confirmed', 'preparing', 'ready')
        LIMIT 1`,
      [inventoryId]
    );
    if (activeRefs.length > 0) {
      throw new ApiError(
        409,
        'Cannot delete inventory item because active orders currently reference it. Set is_available to false instead.'
      );
    }

    await conn.execute('DELETE FROM pharmacy_inventory WHERE id = ?', [inventoryId]);
  });
}

async function bulkAddInventoryItems(pharmacyProfileId, items) {
  const insertedIds = await withTransaction(async (conn) => {
    const ids = [];
    for (const payload of items) {
      const cleanName = payload.name.trim();
      const dosageForm = payload.dosage_form ? payload.dosage_form.trim() : 'tablet';
      const strength = payload.strength ? payload.strength.trim() : '';

      let medicineId;
      const [existingMed] = await conn.execute(
        'SELECT id FROM medicines WHERE name = ? AND dosage_form = ? AND strength = ? LIMIT 1',
        [cleanName, dosageForm, strength]
      );
      if (existingMed.length > 0) {
        medicineId = existingMed[0].id;
      } else {
        const [medResult] = await conn.execute(
          `INSERT INTO medicines
             (name, generic_name, category, manufacturer, dosage_form, strength, requires_prescription)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            cleanName,
            payload.generic_name ? payload.generic_name.trim() : null,
            payload.category ? payload.category.trim() : null,
            payload.manufacturer ? payload.manufacturer.trim() : null,
            dosageForm,
            strength,
            Boolean(payload.requires_prescription),
          ]
        );
        medicineId = medResult.insertId;
      }

      const [existingInv] = await conn.execute(
        'SELECT id FROM pharmacy_inventory WHERE pharmacy_id = ? AND medicine_id = ? LIMIT 1',
        [pharmacyProfileId, medicineId]
      );
      if (existingInv.length > 0) {
        await conn.execute(
          `UPDATE pharmacy_inventory
              SET stock_quantity = stock_quantity + ?,
                  unit_price = ?,
                  batch_number = COALESCE(?, batch_number),
                  expiry_date = COALESCE(?, expiry_date),
                  is_available = TRUE
            WHERE id = ?`,
          [
            payload.stock_quantity,
            Number(payload.unit_price).toFixed(2),
            payload.batch_number ? payload.batch_number.trim() : null,
            payload.expiry_date || null,
            existingInv[0].id,
          ]
        );
        ids.push(existingInv[0].id);
      } else {
        const [invResult] = await conn.execute(
          `INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, batch_number, expiry_date, stock_quantity, unit_price, is_available)
           VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
          [
            pharmacyProfileId,
            medicineId,
            payload.batch_number ? payload.batch_number.trim() : null,
            payload.expiry_date || null,
            payload.stock_quantity,
            Number(payload.unit_price).toFixed(2),
          ]
        );
        ids.push(invResult.insertId);
      }
    }
    return ids;
  });

  return { count: insertedIds.length, inventory_ids: insertedIds };
}

module.exports = {
  browseAvailableMedicines,
  listPharmacyInventory,
  addInventoryItem,
  bulkAddInventoryItems,
  updateInventoryItem,
  deleteInventoryItem,
};

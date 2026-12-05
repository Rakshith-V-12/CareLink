const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/roles');
const ApiError = require('../utils/ApiError');
const { canTransitionOrder, getAllowedOrderTransitions } = require('../utils/statusTransitions');

function toCents(amount) {
  return Math.round(Number(amount) * 100);
}

function centsToDecimal(cents) {
  return (cents / 100).toFixed(2);
}

async function attachOrderItems(orders) {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  const placeholders = ids.map(() => '?').join(', ');

  const [items] = await pool.execute(
    `SELECT id, order_id, inventory_id, medicine_id, medicine_name_snapshot, quantity, unit_price, subtotal
       FROM medicine_order_items
      WHERE order_id IN (${placeholders})
      ORDER BY id ASC`,
    ids
  );

  const byOrder = new Map();
  for (const item of items) {
    if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
    byOrder.get(item.order_id).push(item);
  }

  return orders.map((order) => ({
    ...order,
    items: byOrder.get(order.id) || [],
  }));
}

async function createOrder(
  patientProfileId,
  { pharmacy_id, prescription_id = null, delivery_address = null, notes = null, items }
) {
  if (!patientProfileId) {
    throw new ApiError(400, 'Patient profile is missing for this account');
  }

  // Sort by inventory_id so row locks are acquired in a consistent order (avoids deadlocks)
  const sortedItems = [...items].sort((a, b) => a.inventory_id - b.inventory_id);

  const orderId = await withTransaction(async (conn) => {
    // 1. Verify pharmacy exists and is active
    const [pharmacies] = await conn.execute(
      `SELECT ph.id
         FROM pharmacy_profiles AS ph
         JOIN users AS u ON u.id = ph.user_id
        WHERE ph.id = ? AND u.role = 'pharmacist' AND u.is_active = TRUE
        LIMIT 1`,
      [pharmacy_id]
    );
    if (pharmacies.length === 0) {
      throw new ApiError(404, 'Pharmacy not found');
    }

    // 2. If prescription_id is provided, confirm it exists and belongs to this patient
    if (prescription_id) {
      const [prescs] = await conn.execute(
        'SELECT id, patient_id FROM prescriptions WHERE id = ? LIMIT 1',
        [prescription_id]
      );
      if (prescs.length === 0) {
        throw new ApiError(404, 'Referenced prescription not found');
      }
      if (prescs[0].patient_id !== patientProfileId) {
        throw new ApiError(403, 'You can only attach your own prescription to an order');
      }
    }

    // 3. Lock and validate every requested inventory row
    const invIds = sortedItems.map((i) => i.inventory_id);
    const placeholders = invIds.map(() => '?').join(', ');

    const [invRows] = await conn.execute(
      `SELECT pi.id, pi.pharmacy_id, pi.medicine_id, pi.stock_quantity, pi.unit_price, pi.is_available,
              m.name AS medicine_name, m.requires_prescription
         FROM pharmacy_inventory AS pi
         JOIN medicines AS m ON m.id = pi.medicine_id
        WHERE pi.id IN (${placeholders})
        ORDER BY pi.id ASC
        FOR UPDATE`,
      invIds
    );

    const invById = new Map(invRows.map((row) => [row.id, row]));
    let totalCents = 0;
    const preparedLines = [];

    for (const reqItem of sortedItems) {
      const inv = invById.get(reqItem.inventory_id);
      if (!inv) {
        throw new ApiError(404, `Inventory item #${reqItem.inventory_id} not found`);
      }
      if (inv.pharmacy_id !== pharmacy_id) {
        throw new ApiError(400, `Inventory item #${reqItem.inventory_id} does not belong to pharmacy #${pharmacy_id}`);
      }
      if (!inv.is_available) {
        throw new ApiError(409, `Medicine "${inv.medicine_name}" is currently unavailable`);
      }
      if (inv.stock_quantity < reqItem.quantity) {
        throw new ApiError(
          409,
          `Insufficient stock for "${inv.medicine_name}" (requested ${reqItem.quantity}, available ${inv.stock_quantity})`
        );
      }
      if (inv.requires_prescription && !prescription_id) {
        throw new ApiError(
          400,
          `Medicine "${inv.medicine_name}" requires a valid prescription_id`
        );
      }

      const unitPriceCents = toCents(inv.unit_price);
      const subtotalCents = unitPriceCents * reqItem.quantity;
      totalCents += subtotalCents;

      preparedLines.push({
        inventory_id: inv.id,
        medicine_id: inv.medicine_id,
        medicine_name_snapshot: inv.medicine_name,
        quantity: reqItem.quantity,
        unit_price: centsToDecimal(unitPriceCents),
        subtotal: centsToDecimal(subtotalCents),
      });
    }

    // 4. Create the order header
    const [orderResult] = await conn.execute(
      `INSERT INTO medicine_orders
         (patient_id, pharmacy_id, prescription_id, status, total_amount, delivery_address, notes)
       VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
      [
        patientProfileId,
        pharmacy_id,
        prescription_id,
        centsToDecimal(totalCents),
        delivery_address ? delivery_address.trim() : null,
        notes ? notes.trim() : null,
      ]
    );
    const newOrderId = orderResult.insertId;

    // 5. Deduct stock and insert order line items
    for (const line of preparedLines) {
      const [stockRes] = await conn.execute(
        `UPDATE pharmacy_inventory
            SET stock_quantity = stock_quantity - ?
          WHERE id = ? AND stock_quantity >= ?`,
        [line.quantity, line.inventory_id, line.quantity]
      );
      if (stockRes.affectedRows === 0) {
        throw new ApiError(409, `Insufficient stock for "${line.medicine_name_snapshot}"`);
      }

      await conn.execute(
        `INSERT INTO medicine_order_items
           (order_id, inventory_id, medicine_id, medicine_name_snapshot, quantity, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          newOrderId,
          line.inventory_id,
          line.medicine_id,
          line.medicine_name_snapshot,
          line.quantity,
          line.unit_price,
          line.subtotal,
        ]
      );
    }

    return newOrderId;
  });

  return getOrderById({ role: ROLES.PATIENT, profile_id: patientProfileId }, orderId);
}

async function listOrders(user, { status } = {}) {
  const conditions = [];
  const params = [];

  if (user.role === ROLES.PATIENT) {
    conditions.push('o.patient_id = ?');
    params.push(user.profile_id);
  } else if (user.role === ROLES.PHARMACIST) {
    conditions.push('o.pharmacy_id = ?');
    params.push(user.profile_id);
  } else {
    throw new ApiError(403, 'You do not have permission to view orders');
  }

  if (status) {
    conditions.push('o.status = ?');
    params.push(status);
  }

  const [rows] = await pool.execute(
    `SELECT o.id,
            o.patient_id,
            o.pharmacy_id,
            o.prescription_id,
            o.status,
            o.total_amount,
            o.delivery_address,
            o.notes,
            o.created_at,
            o.updated_at,
            ph.pharmacy_name,
            pu.full_name AS patient_name,
            pu.phone AS patient_phone
       FROM medicine_orders   AS o
       JOIN pharmacy_profiles AS ph ON ph.id = o.pharmacy_id
       JOIN patient_profiles  AS pp ON pp.id = o.patient_id
       JOIN users             AS pu ON pu.id = pp.user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY o.created_at DESC, o.id DESC`,
    params
  );

  return attachOrderItems(rows);
}

async function getOrderById(user, orderId) {
  const [rows] = await pool.execute(
    `SELECT o.id,
            o.patient_id,
            o.pharmacy_id,
            o.prescription_id,
            o.status,
            o.total_amount,
            o.delivery_address,
            o.notes,
            o.created_at,
            o.updated_at,
            ph.pharmacy_name,
            ph.contact_number AS pharmacy_contact,
            pu.full_name AS patient_name,
            pu.phone AS patient_phone
       FROM medicine_orders   AS o
       JOIN pharmacy_profiles AS ph ON ph.id = o.pharmacy_id
       JOIN patient_profiles  AS pp ON pp.id = o.patient_id
       JOIN users             AS pu ON pu.id = pp.user_id
      WHERE o.id = ?
      LIMIT 1`,
    [orderId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, 'Order not found');
  }

  const order = rows[0];
  if (user.role === ROLES.PATIENT && order.patient_id !== user.profile_id) {
    throw new ApiError(403, 'You do not have permission to view this order');
  }
  if (user.role === ROLES.PHARMACIST && order.pharmacy_id !== user.profile_id) {
    throw new ApiError(403, 'You do not have permission to view this order');
  }

  const [withItems] = await attachOrderItems([order]);

  // Attach linked prescription summary & items when applicable
  let prescription = null;
  if (withItems.prescription_id) {
    const [prescRows] = await pool.execute(
      `SELECT p.id, p.appointment_id, p.diagnosis, p.notes, p.created_at,
              du.full_name AS doctor_name, dp.specialization AS doctor_specialization
         FROM prescriptions AS p
         JOIN doctor_profiles AS dp ON dp.id = p.doctor_id
         JOIN users           AS du ON du.id = dp.user_id
        WHERE p.id = ?
        LIMIT 1`,
      [withItems.prescription_id]
    );
    if (prescRows.length > 0) {
      const [prescItems] = await pool.execute(
        `SELECT id, medicine_name, dosage_instructions, frequency, duration, quantity
           FROM prescription_items
          WHERE prescription_id = ?
          ORDER BY id ASC`,
        [withItems.prescription_id]
      );
      prescription = { ...prescRows[0], items: prescItems };
    }
  }

  return {
    ...withItems,
    prescription,
  };
}

async function updateOrderStatus(pharmacyProfileId, orderId, nextStatus) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      'SELECT id, pharmacy_id, status FROM medicine_orders WHERE id = ? LIMIT 1 FOR UPDATE',
      [orderId]
    );
    if (rows.length === 0) {
      throw new ApiError(404, 'Order not found');
    }

    const order = rows[0];
    if (order.pharmacy_id !== pharmacyProfileId) {
      throw new ApiError(403, 'You can only update orders assigned to your own pharmacy');
    }

    if (!canTransitionOrder(order.status, nextStatus)) {
      const allowed = getAllowedOrderTransitions(order.status);
      const hint = allowed.length > 0 ? `Allowed next status: ${allowed.join(', ')}` : 'No further transitions allowed';
      throw new ApiError(400, `Cannot change order status from "${order.status}" to "${nextStatus}". ${hint}`);
    }

    await conn.execute('UPDATE medicine_orders SET status = ? WHERE id = ?', [nextStatus, orderId]);

    // If the pharmacy cancels an active order, return ordered stock to inventory
    if (nextStatus === 'cancelled') {
      const [orderItems] = await conn.execute(
        'SELECT inventory_id, quantity FROM medicine_order_items WHERE order_id = ? AND inventory_id IS NOT NULL',
        [orderId]
      );
      for (const item of orderItems) {
        await conn.execute(
          'UPDATE pharmacy_inventory SET stock_quantity = stock_quantity + ? WHERE id = ?',
          [item.quantity, item.inventory_id]
        );
      }
    }
  });

  return getOrderById({ role: ROLES.PHARMACIST, profile_id: pharmacyProfileId }, orderId);
}

module.exports = {
  createOrder,
  listOrders,
  getOrderById,
  updateOrderStatus,
};

import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  addPharmacyInventoryApi,
  AuthUser,
  deletePharmacyInventoryApi,
  getOrderByIdApi,
  listOrdersApi,
  listPharmacyInventoryApi,
  MedicineListing,
  MedicineOrder,
  updateOrderStatusApi,
  updatePharmacyInventoryApi,
} from '../api/client';
import { ProfileSection } from './ProfileSection';
import {
  Badge,
  CircleIcon,
  ErrorAlert,
  formatDateTime,
  Icon,
  StatCard,
  statusTone,
} from './UI';

export const PHARMACY_NAV = [
  { label: 'Stock availability', icon: 'pill' },
  { label: 'Medicine orders', icon: 'truck' },
  { label: 'My profile', icon: 'settings' },
];

const NEXT_ORDER_STATUSES: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed'],
  completed: [],
  cancelled: [],
};

export function PharmacyDashboard({
  user,
  activeTab,
  onUserNameUpdated,
}: {
  user: AuthUser;
  activeTab: string;
  onUserNameUpdated: (fullName: string) => void;
}) {
  const [inventory, setInventory] = useState<MedicineListing[]>([]);
  const [orders, setOrders] = useState<MedicineOrder[]>([]);
  const [search, setSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');

  // Add inventory modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGeneric, setNewGeneric] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newDosageForm, setNewDosageForm] = useState('tablet');
  const [newStrength, setNewStrength] = useState('');
  const [newRxReq, setNewRxReq] = useState(false);
  const [newStock, setNewStock] = useState('25');
  const [newPrice, setNewPrice] = useState('50');

  // Edit inventory modal
  const [editItem, setEditItem] = useState<MedicineListing | null>(null);
  const [editStock, setEditStock] = useState('0');
  const [editPrice, setEditPrice] = useState('0');
  const [editAvailable, setEditAvailable] = useState(true);

  // Order detail modal (with linked prescription)
  const [detailOrder, setDetailOrder] = useState<MedicineOrder | null>(null);
  const [busyInventoryId, setBusyInventoryId] = useState<number | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inv, ords] = await Promise.all([
        listPharmacyInventoryApi(),
        listOrdersApi(),
      ]);
      setInventory(inv);
      setOrders(ords);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAddMedicine(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice('');
    try {
      await addPharmacyInventoryApi({
        name: newName,
        generic_name: newGeneric || undefined,
        category: newCategory || undefined,
        dosage_form: newDosageForm || 'tablet',
        strength: newStrength || '',
        requires_prescription: newRxReq,
        stock_quantity: Number(newStock),
        unit_price: Number(newPrice),
      });
      setAddOpen(false);
      setNewName('');
      setNewGeneric('');
      setNewCategory('');
      setNewStrength('');
      setNewRxReq(false);
      setNotice('Medicine added to pharmacy inventory.');
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateInventory(e: FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    setSubmitting(true);
    setError(null);
    setNotice('');
    try {
      await updatePharmacyInventoryApi(editItem.inventory_id, {
        stock_quantity: Number(editStock),
        unit_price: Number(editPrice),
        is_available: editAvailable,
      });
      setEditItem(null);
      setNotice(`Updated "${editItem.medicine_name}".`);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteInventory(item: MedicineListing) {
    setError(null);
    setNotice('');
    setBusyInventoryId(item.inventory_id);
    try {
      await deletePharmacyInventoryApi(item.inventory_id);
      setNotice(`Removed "${item.medicine_name}" from inventory.`);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyInventoryId(null);
    }
  }

  async function handleOrderStatus(orderId: number, nextStatus: string) {
    setError(null);
    setNotice('');
    setBusyOrderId(orderId);
    try {
      const updated = await updateOrderStatusApi(orderId, nextStatus);
      setNotice(
        nextStatus === 'cancelled'
          ? `Order #${orderId} cancelled and stock restored to inventory.`
          : `Order #${orderId} moved to "${nextStatus}".`
      );
      if (detailOrder?.id === orderId) setDetailOrder(updated);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyOrderId(null);
    }
  }

  async function openOrderDetail(orderId: number) {
    setError(null);
    try {
      const full = await getOrderByIdApi(orderId);
      setDetailOrder(full);
    } catch (err) {
      setError(err);
    }
  }

  if (activeTab === 'My profile') {
    return <ProfileSection user={user} onUserNameUpdated={onUserNameUpdated} />;
  }

  const filteredInventory = inventory.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.medicine_name.toLowerCase().includes(q) ||
      (m.generic_name || '').toLowerCase().includes(q) ||
      (m.category || '').toLowerCase().includes(q)
    );
  });

  const filteredOrders = orderFilter ? orders.filter((o) => o.status === orderFilter) : orders;

  const lowStockCount = inventory.filter((m) => m.stock_quantity > 0 && m.stock_quantity <= 10).length;
  const outOfStockCount = inventory.filter((m) => m.stock_quantity === 0).length;
  const activeOrdersCount = orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length;

  return (
    <>
      <ErrorAlert error={error} />
      {notice && <div className="alert success">{notice}</div>}

      {activeTab === 'Stock availability' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Inventory management</p>
              <h1>Stock availability</h1>
              <p>Manage medicines, stock quantities, and unit prices for your pharmacy.</p>
            </div>
            <button className="btn primary" onClick={() => setAddOpen(true)}>
              + Add medicine
            </button>
          </section>

          <div className="stats">
            <StatCard icon="pill" tone="teal" label="Total medicines" value={inventory.length} meta="Listed in your store" />
            <StatCard icon="emergency" tone="amber" label="Low stock (≤ 10)" value={lowStockCount} meta="Needs restocking" />
            <StatCard icon="box" tone="coral" label="Out of stock" value={outOfStockCount} meta="Reorder required" />
            <StatCard icon="truck" tone="blue" label="Active orders" value={activeOrdersCount} meta={`${orders.length} total orders`} />
          </div>

          <section className="card table-card">
            <div className="table-tools">
              <div className="search">
                <Icon name="search" size={18} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search medicine name, generic, or category…"
                />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Category</th>
                    <th>Quantity</th>
                    <th>Unit Price</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={6} className="empty-state">Loading inventory…</td></tr>
                  ) : filteredInventory.length === 0 ? (
                    <tr><td colSpan={6} className="empty-state">No medicines in inventory yet.</td></tr>
                  ) : (
                    filteredInventory.map((item) => {
                      const stockLabel = !item.is_available
                        ? ['Unavailable', 'gray']
                        : item.stock_quantity === 0
                        ? ['Out of stock', 'coral']
                        : item.stock_quantity <= 10
                        ? ['Low stock', 'amber']
                        : ['In stock', 'teal'];
                      return (
                        <tr key={item.inventory_id}>
                          <td>
                            <div className="medicine-name">
                              <CircleIcon name="pill" tone="teal" />
                              <span>
                                <b>{item.medicine_name} {item.strength}</b>
                                <small>{item.dosage_form}{item.requires_prescription ? ' · Rx required' : ''}</small>
                              </span>
                            </div>
                          </td>
                          <td>{item.category || '—'}</td>
                          <td><b>{item.stock_quantity}</b></td>
                          <td><b>₹{Number(item.unit_price).toFixed(2)}</b></td>
                          <td><Badge tone={stockLabel[1]}>{stockLabel[0]}</Badge></td>
                          <td>
                            <button
                              className="table-action"
                              onClick={() => {
                                setEditItem(item);
                                setEditStock(String(item.stock_quantity));
                                setEditPrice(String(item.unit_price));
                                setEditAvailable(item.is_available);
                              }}
                            >
                              Update
                            </button>
                            <button
                              className="table-action danger"
                              disabled={busyInventoryId === item.inventory_id}
                              onClick={() => handleDeleteInventory(item)}
                            >
                              {busyInventoryId === item.inventory_id ? 'Removing…' : 'Remove'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {activeTab === 'Medicine orders' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Fulfillment</p>
              <h1>Assigned medicine orders</h1>
              <p>Review patient orders, inspect attached prescriptions, and advance fulfillment status.</p>
            </div>
          </section>

          <section className="card table-card">
            <div className="table-tools">
              <select
                className="filter-select"
                value={orderFilter}
                onChange={(e) => setOrderFilter(e.target.value)}
              >
                <option value="">Status: All</option>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
                <option value="preparing">Preparing</option>
                <option value="ready">Ready</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Patient</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((o) => {
                    const nextStates = NEXT_ORDER_STATUSES[o.status] || [];
                    return (
                      <tr key={o.id}>
                        <td>
                          <code>#{o.id}</code>
                          {o.prescription_id && (
                            <div style={{ marginTop: 4 }}><Badge tone="blue">Rx #{o.prescription_id}</Badge></div>
                          )}
                        </td>
                        <td>
                          <b>{o.patient_name}</b>
                          <div className="muted" style={{ fontSize: 11 }}>{o.patient_phone || '—'}</div>
                        </td>
                        <td>
                          {o.items.map((it) => `${it.medicine_name_snapshot} ×${it.quantity}`).join(', ')}
                        </td>
                        <td><b>₹{Number(o.total_amount).toFixed(2)}</b></td>
                        <td><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                        <td>
                          <div className="button-row">
                            <button className="btn secondary small" onClick={() => openOrderDetail(o.id)}>
                              Details
                            </button>
                            {nextStates.map((st) => (
                              <button
                                key={st}
                                className={`btn small ${st === 'cancelled' ? 'danger' : 'primary'}`}
                                disabled={busyOrderId === o.id}
                                onClick={() => handleOrderStatus(o.id, st)}
                              >
                                {busyOrderId === o.id ? 'Updating…' : st}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredOrders.length === 0 && (
                    <tr><td colSpan={6} className="empty-state">No orders assigned yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {addOpen && (
        <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleAddMedicine}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Pharmacy inventory</p>
                <h2>Add medicine</h2>
              </div>
              <button type="button" onClick={() => setAddOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="form-grid" style={{ marginTop: 0 }}>
                <label className="field">
                  <span>Medicine name *</span>
                  <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Demo Cetirizine" />
                </label>
                <label className="field">
                  <span>Generic name</span>
                  <input value={newGeneric} onChange={(e) => setNewGeneric(e.target.value)} placeholder="e.g. Cetirizine" />
                </label>
                <label className="field">
                  <span>Category</span>
                  <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="e.g. Antihistamine" />
                </label>
                <label className="field">
                  <span>Dosage form</span>
                  <input value={newDosageForm} onChange={(e) => setNewDosageForm(e.target.value)} placeholder="tablet / capsule / syrup" />
                </label>
                <label className="field">
                  <span>Strength</span>
                  <input value={newStrength} onChange={(e) => setNewStrength(e.target.value)} placeholder="e.g. 500mg" />
                </label>
                <label className="field">
                  <span>Stock quantity *</span>
                  <input required type="number" min={0} value={newStock} onChange={(e) => setNewStock(e.target.value)} />
                </label>
                <label className="field">
                  <span>Unit price (₹) *</span>
                  <input required type="number" min={0} step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
                </label>
                <label className="check" style={{ alignSelf: 'center', marginTop: 8 }}>
                  <input type="checkbox" checked={newRxReq} onChange={(e) => setNewRxReq(e.target.checked)} />
                  Requires doctor prescription
                </label>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setAddOpen(false)}>Cancel</button>
              <button className="btn primary" disabled={submitting}>
                {submitting ? 'Adding…' : 'Add to inventory'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editItem && (
        <div className="modal-backdrop" onClick={() => setEditItem(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleUpdateInventory}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Update inventory</p>
                <h2>{editItem.medicine_name} {editItem.strength}</h2>
              </div>
              <button type="button" onClick={() => setEditItem(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="form-grid" style={{ marginTop: 0 }}>
                <label className="field">
                  <span>Stock quantity *</span>
                  <input required type="number" min={0} value={editStock} onChange={(e) => setEditStock(e.target.value)} />
                </label>
                <label className="field">
                  <span>Unit price (₹) *</span>
                  <input required type="number" min={0} step="0.01" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
                </label>
              </div>
              <label className="check">
                <input type="checkbox" checked={editAvailable} onChange={(e) => setEditAvailable(e.target.checked)} />
                Available for patient orders
              </label>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setEditItem(null)}>Cancel</button>
              <button className="btn primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {detailOrder && (
        <div className="modal-backdrop" onClick={() => setDetailOrder(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Order #{detailOrder.id}</p>
                <h2>{detailOrder.patient_name}</h2>
                <span>Placed {formatDateTime(detailOrder.created_at)} · Total ₹{Number(detailOrder.total_amount).toFixed(2)}</span>
              </div>
              <button type="button" onClick={() => setDetailOrder(null)}>×</button>
            </div>
            <div className="modal-body">
              <p><b>Status:</b> <Badge tone={statusTone(detailOrder.status)}>{detailOrder.status}</Badge></p>
              <p><b>Delivery address:</b> {detailOrder.delivery_address || 'Pickup / not specified'}</p>
              {detailOrder.notes && <p><b>Notes:</b> {detailOrder.notes}</p>}

              <h3 style={{ marginTop: 18 }}>Ordered medicines</h3>
              {detailOrder.items.map((it) => (
                <div className="medicine-row" key={it.id}>
                  <CircleIcon name="pill" tone="teal" />
                  <div className="grow">
                    <b>{it.medicine_name_snapshot}</b>
                    <span>Qty {it.quantity} × ₹{Number(it.unit_price).toFixed(2)}</span>
                  </div>
                  <b>₹{Number(it.subtotal).toFixed(2)}</b>
                </div>
              ))}

              {detailOrder.prescription && (
                <div className="rx-item-box" style={{ marginTop: 18 }}>
                  <p className="eyebrow">Linked Prescription #{detailOrder.prescription.id}</p>
                  <h3>{detailOrder.prescription.diagnosis}</h3>
                  <p className="muted" style={{ fontSize: 12 }}>
                    Prescribed by {detailOrder.prescription.doctor_name} ({detailOrder.prescription.doctor_specialization})
                  </p>
                  {detailOrder.prescription.items.map((it, idx) => (
                    <div key={it.id || idx} style={{ fontSize: 12, marginTop: 6 }}>
                      • <b>{it.medicine_name}</b> (Qty {it.quantity}) — {it.dosage_instructions}, {it.frequency}, {it.duration}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setDetailOrder(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

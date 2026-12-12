import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MiniBarChart } from './HealthAnalyticsWidgets';
import { ShimmerSkeleton } from './MotionPrimitives';
import {
  AuthUser,
  bulkAddPharmacyInventoryApi,
  deletePharmacyInventoryApi,
  getOrderByIdApi,
  listOrdersApi,
  listPharmacyInventoryApi,
  MedicineListing,
  MedicineOrder,
  updateOrderStatusApi,
  updatePharmacyInventoryApi,
} from '../api/client';
import { useI18n } from '../i18n';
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
  { label: 'Prescriptions', icon: 'file' },
  { label: 'Medicine orders', icon: 'truck' },
  { label: 'Online delivery', icon: 'activity' },
  { label: 'Warehouse', icon: 'box' },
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

interface NewMedRow {
  name: string;
  generic_name: string;
  category: string;
  dosage_form: string;
  strength: string;
  batch_number: string;
  expiry_date: string;
  stock_quantity: string;
  unit_price: string;
  requires_prescription: boolean;
}

const EMPTY_MED_ROW: NewMedRow = {
  name: '',
  generic_name: '',
  category: '',
  dosage_form: 'tablet',
  strength: '',
  batch_number: '',
  expiry_date: '',
  stock_quantity: '25',
  unit_price: '50',
  requires_prescription: false,
};

function expiryStatus(expiryDate?: string | null): { label: string; tone: string } | null {
  if (!expiryDate) return null;
  const daysLeft = Math.ceil((new Date(expiryDate).getTime() - Date.now()) / (1000 * 3600 * 24));
  if (daysLeft < 0) return { label: 'Expired', tone: 'coral' };
  if (daysLeft <= 30) return { label: `Exp in ${daysLeft}d`, tone: 'amber' };
  return null;
}

export function PharmacyDashboard({
  user,
  activeTab,
  onUserNameUpdated,
}: {
  user: AuthUser;
  activeTab: string;
  onUserNameUpdated: (fullName: string) => void;
}) {
  const { t } = useI18n();
  const [inventory, setInventory] = useState<MedicineListing[]>([]);
  const [orders, setOrders] = useState<MedicineOrder[]>([]);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [page, setPage] = useState(1);
  const [orderFilter, setOrderFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');

  // Multi-medicine Add modal (supports adding 1 or many medicines at once)
  const [addOpen, setAddOpen] = useState(false);
  const [newRows, setNewRows] = useState<NewMedRow[]>([{ ...EMPTY_MED_ROW }]);

  // Edit inventory modal
  const [editItem, setEditItem] = useState<MedicineListing | null>(null);
  const [editStock, setEditStock] = useState('0');
  const [editPrice, setEditPrice] = useState('0');
  const [editBatch, setEditBatch] = useState('');
  const [editExpiry, setEditExpiry] = useState('');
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

  function updateNewRow(index: number, field: keyof NewMedRow, value: string | boolean) {
    setNewRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  async function handleAddMedicine(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice('');
    try {
      const payload = newRows.map((r) => ({
        name: r.name.trim(),
        generic_name: r.generic_name.trim() || undefined,
        category: r.category.trim() || undefined,
        dosage_form: r.dosage_form.trim() || 'tablet',
        strength: r.strength.trim() || '',
        batch_number: r.batch_number.trim() || null,
        expiry_date: r.expiry_date || null,
        requires_prescription: r.requires_prescription,
        stock_quantity: Number(r.stock_quantity),
        unit_price: Number(r.unit_price),
      }));
      const res = await bulkAddPharmacyInventoryApi(payload);
      setAddOpen(false);
      setNewRows([{ ...EMPTY_MED_ROW }]);
      setNotice(`${res.count} medicine(s) saved to pharmacy inventory.`);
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
        batch_number: editBatch.trim() || null,
        expiry_date: editExpiry || null,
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
    if (
      q &&
      !(
        m.medicine_name.toLowerCase().includes(q) ||
        (m.generic_name || '').toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
      )
    ) {
      return false;
    }
    if (stockFilter === 'in' && (!m.is_available || m.stock_quantity <= 10)) return false;
    if (stockFilter === 'low' && !(m.stock_quantity > 0 && m.stock_quantity <= 10)) return false;
    if (stockFilter === 'out' && m.stock_quantity !== 0) return false;
    return true;
  });

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredInventory.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedInventory = filteredInventory.slice((safePage - 1) * pageSize, safePage * pageSize);

  function handleExportCsv() {
    const header = 'InventoryID,Medicine,Strength,Category,Quantity,UnitPrice,Available\n';
    const rows = filteredInventory
      .map(
        (m) =>
          `${m.inventory_id},"${m.medicine_name.replace(/"/g, '""')}","${m.strength || ''}","${m.category || ''}",${m.stock_quantity},${Number(m.unit_price).toFixed(2)},${m.is_available}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carelink-inventory.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const rxLinkedOrders = orders.filter((o) => o.prescription_id !== null);
  const deliveryOrders = orders.filter((o) => Boolean(o.delivery_address));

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
              <p className="eyebrow">{t('Pharmacy portal')}</p>
              <h1>{t('Stock availability & inventory')}</h1>
              <p>Manage medicines, batch numbers, expiry dates, stock quantities, and unit prices.</p>
            </div>
            <button className="btn primary" onClick={() => setAddOpen(true)}>
              {t('+ Add medicine(s)')}
            </button>
          </section>

          <div className="stats">
            <StatCard icon="pill" tone="teal" label={t('Total medicines')} value={inventory.length} meta="Listed in your store" />
            <StatCard icon="emergency" tone="amber" label={t('Low stock (≤ 10)')} value={lowStockCount} meta="Needs restocking" />
            <StatCard icon="box" tone="coral" label={t('Out of stock')} value={outOfStockCount} meta="Reorder required" />
            <StatCard icon="truck" tone="blue" label={t('Active orders')} value={activeOrdersCount} meta={`${orders.length} total orders`} />
          </div>

          <MiniBarChart
            eyebrow="Inventory telemetry"
            title="Live Stock Health Breakdown"
            data={[
              { label: 'Healthy Stock (> 10 units)', value: Math.max(0, inventory.length - lowStockCount - outOfStockCount), color: '#0d9488' },
              { label: 'Low Stock (1–10 units)', value: lowStockCount, color: '#f59e0b' },
              { label: 'Out of Stock (0 units)', value: outOfStockCount, color: '#ef4444' },
            ]}
          />

          <section className="card table-card">
            <div className="table-tools" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div className="search">
                  <Icon name="search" size={18} />
                  <input
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    placeholder="Search medicine name, generic, or category…"
                  />
                </div>
                <button type="button" className="btn secondary small" onClick={handleExportCsv}>
                  Export CSV
                </button>
              </div>
              <div className="filter-pills">
                {[
                  { key: '', label: `All (${inventory.length})` },
                  { key: 'in', label: `In stock (${Math.max(0, inventory.length - lowStockCount - outOfStockCount)})` },
                  { key: 'low', label: `Low stock (${lowStockCount})` },
                  { key: 'out', label: `Out of stock (${outOfStockCount})` },
                ].map((opt) => (
                  <button
                    key={opt.key || 'all'}
                    type="button"
                    className={`filter-pill ${stockFilter === opt.key ? 'active' : ''}`}
                    onClick={() => { setStockFilter(opt.key); setPage(1); }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Batch ID</th>
                    <th>Expiry</th>
                    <th>Quantity</th>
                    <th>Unit Price</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={7} style={{ padding: 18 }}><ShimmerSkeleton rows={3} /></td></tr>
                  ) : pagedInventory.length === 0 ? (
                    <tr><td colSpan={7} className="empty-state">No medicines match your filters.</td></tr>
                  ) : (
                    pagedInventory.map((item) => {
                      const exp = expiryStatus(item.expiry_date);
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
                                <small>{item.dosage_form}{item.category ? ` · ${item.category}` : ''}{item.requires_prescription ? ' · Rx' : ''}</small>
                              </span>
                            </div>
                          </td>
                          <td><code>{item.batch_number || `CL-${String(item.inventory_id).padStart(4, '0')}`}</code></td>
                          <td>
                            <div>{item.expiry_date || '—'}</div>
                            {exp && <Badge tone={exp.tone}>{exp.label}</Badge>}
                          </td>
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
                                setEditBatch(item.batch_number || '');
                                setEditExpiry(item.expiry_date || '');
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
            <div className="pagination">
              <span>
                Showing {filteredInventory.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredInventory.length)} of {filteredInventory.length} medicines
              </span>
              <div>
                <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>‹</button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    type="button"
                    key={n}
                    className={safePage === n ? 'active' : ''}
                    onClick={() => setPage(n)}
                  >
                    {n}
                  </button>
                ))}
                <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>›</button>
              </div>
            </div>
          </section>

          <section className="card incoming">
            <div className="card-head">
              <div>
                <p className="eyebrow">Needs attention</p>
                <h2>Incoming orders &amp; prescriptions</h2>
              </div>
            </div>
            {pendingOrders.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No pending orders right now. New patient orders appear here automatically.</p>
            ) : (
              pendingOrders.slice(0, 4).map((o) => (
                <div className="prescription-row" key={o.id}>
                  <span className="avatar">{o.patient_name.slice(0, 2).toUpperCase()}</span>
                  <div>
                    <b>{o.patient_name} (Order #{o.id})</b>
                    <small>
                      {o.items.length} item(s) · ₹{Number(o.total_amount).toFixed(2)}
                      {o.prescription_id ? ` · Linked Rx #${o.prescription_id}` : ''}
                    </small>
                  </div>
                  {o.prescription_id && <Badge tone="amber">Rx attached</Badge>}
                  <button type="button" className="btn secondary small" onClick={() => openOrderDetail(o.id)}>
                    Check details
                  </button>
                  <button
                    type="button"
                    className="btn primary small"
                    disabled={busyOrderId === o.id}
                    onClick={() => handleOrderStatus(o.id, 'confirmed')}
                  >
                    {busyOrderId === o.id ? 'Updating…' : 'Accept order'}
                  </button>
                </div>
              ))
            )}
          </section>
        </>
      )}

      {activeTab === 'Prescriptions' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Prescription fulfillment</p>
              <h1>{t('Linked prescriptions')}</h1>
              <p>Orders assigned to your pharmacy that include a doctor&apos;s prescription.</p>
            </div>
          </section>
          <section className="card">
            {rxLinkedOrders.length === 0 ? (
              <p className="muted">No prescription-linked orders assigned yet.</p>
            ) : (
              rxLinkedOrders.map((o) => (
                <div className="prescription-row" key={o.id}>
                  <CircleIcon name="file" tone="blue" />
                  <div>
                    <b>Order #{o.id} · Rx #{o.prescription_id} — {o.patient_name}</b>
                    <small>{formatDateTime(o.created_at)} · ₹{Number(o.total_amount).toFixed(2)}</small>
                  </div>
                  <Badge tone={statusTone(o.status)}>{o.status}</Badge>
                  <button className="btn primary small" onClick={() => openOrderDetail(o.id)}>
                    Inspect prescription
                  </button>
                </div>
              ))
            )}
          </section>
        </>
      )}

      {activeTab === 'Online delivery' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Dispatch</p>
              <h1>{t('Online delivery queue')}</h1>
              <p>Orders with delivery addresses ready for packing and dispatch.</p>
            </div>
          </section>
          <section className="card">
            {deliveryOrders.length === 0 ? (
              <p className="muted">No delivery orders queued yet.</p>
            ) : (
              deliveryOrders.map((o) => (
                <div className="prescription-row" key={o.id}>
                  <CircleIcon name="truck" tone="teal" />
                  <div>
                    <b>Order #{o.id} — {o.patient_name}</b>
                    <small>Address: {o.delivery_address}</small>
                  </div>
                  <Badge tone={statusTone(o.status)}>{o.status}</Badge>
                  <button className="btn secondary small" onClick={() => openOrderDetail(o.id)}>Details</button>
                </div>
              ))
            )}
          </section>
        </>
      )}

      {activeTab === 'Warehouse' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Restock monitor</p>
              <h1>{t('Warehouse & low-stock alerts')}</h1>
              <p>Items with 10 or fewer units remaining in your store.</p>
            </div>
          </section>
          <section className="card">
            {inventory.filter((m) => m.stock_quantity <= 10).length === 0 ? (
              <p className="muted">All medicines are well stocked (&gt; 10 units).</p>
            ) : (
              inventory
                .filter((m) => m.stock_quantity <= 10)
                .map((item) => (
                  <div className="prescription-row" key={item.inventory_id}>
                    <CircleIcon name="box" tone={item.stock_quantity === 0 ? 'coral' : 'amber'} />
                    <div>
                      <b>{item.medicine_name} {item.strength}</b>
                      <small>Current stock: {item.stock_quantity} · ₹{Number(item.unit_price).toFixed(2)}</small>
                    </div>
                    <Badge tone={item.stock_quantity === 0 ? 'coral' : 'amber'}>
                      {item.stock_quantity === 0 ? 'Out of stock' : 'Low stock'}
                    </Badge>
                    <button
                      className="btn primary small"
                      onClick={() => {
                        setEditItem(item);
                        setEditStock(String(item.stock_quantity + 50));
                        setEditPrice(String(item.unit_price));
                        setEditAvailable(true);
                      }}
                    >
                      Restock +50
                    </button>
                  </div>
                ))
            )}
          </section>
        </>
      )}

      {activeTab === 'Medicine orders' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Fulfillment</p>
              <h1>{t('Assigned medicine orders')}</h1>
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
                <p className="eyebrow">Pharmacy inventory (batch supported)</p>
                <h2>Add medicine(s)</h2>
                <span>Add one or multiple medicines at the same time — saved atomically in MySQL</span>
              </div>
              <button type="button" onClick={() => setAddOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <b>{newRows.length} medicine row(s)</b>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setNewRows((prev) => [...prev, { ...EMPTY_MED_ROW }])}
                >
                  + Add another medicine
                </button>
              </div>

              {newRows.map((row, idx) => (
                <div className="rx-item-box" key={idx}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <b>Medicine #{idx + 1}</b>
                    {newRows.length > 1 && (
                      <button
                        type="button"
                        className="table-action danger"
                        onClick={() => setNewRows((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Remove row
                      </button>
                    )}
                  </div>
                  <div className="form-grid" style={{ marginTop: 0 }}>
                    <label className="field">
                      <span>Medicine name *</span>
                      <input required value={row.name} onChange={(e) => updateNewRow(idx, 'name', e.target.value)} placeholder="e.g. Demo Cetirizine" />
                    </label>
                    <label className="field">
                      <span>Category</span>
                      <input value={row.category} onChange={(e) => updateNewRow(idx, 'category', e.target.value)} placeholder="e.g. Antihistamine" />
                    </label>
                    <label className="field">
                      <span>Strength</span>
                      <input value={row.strength} onChange={(e) => updateNewRow(idx, 'strength', e.target.value)} placeholder="e.g. 10mg" />
                    </label>
                    <label className="field">
                      <span>Dosage form</span>
                      <input value={row.dosage_form} onChange={(e) => updateNewRow(idx, 'dosage_form', e.target.value)} placeholder="tablet / syrup / capsule" />
                    </label>
                    <label className="field">
                      <span>Batch number</span>
                      <input value={row.batch_number} onChange={(e) => updateNewRow(idx, 'batch_number', e.target.value)} placeholder="e.g. CET-2026-01" />
                    </label>
                    <label className="field">
                      <span>Expiry date</span>
                      <input type="date" value={row.expiry_date} onChange={(e) => updateNewRow(idx, 'expiry_date', e.target.value)} />
                    </label>
                    <label className="field">
                      <span>Stock quantity *</span>
                      <input required type="number" min={0} value={row.stock_quantity} onChange={(e) => updateNewRow(idx, 'stock_quantity', e.target.value)} />
                    </label>
                    <label className="field">
                      <span>Unit price (₹) *</span>
                      <input required type="number" min={0} step="0.01" value={row.unit_price} onChange={(e) => updateNewRow(idx, 'unit_price', e.target.value)} />
                    </label>
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={row.requires_prescription}
                      onChange={(e) => updateNewRow(idx, 'requires_prescription', e.target.checked)}
                    />
                    Requires doctor prescription
                  </label>
                </div>
              ))}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setAddOpen(false)}>Cancel</button>
              <button className="btn primary" disabled={submitting}>
                {submitting ? 'Saving…' : `Save ${newRows.length} medicine(s)`}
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
                <label className="field">
                  <span>Batch number</span>
                  <input value={editBatch} onChange={(e) => setEditBatch(e.target.value)} placeholder="e.g. PCM-500-01" />
                </label>
                <label className="field">
                  <span>Expiry date</span>
                  <input type="date" value={editExpiry} onChange={(e) => setEditExpiry(e.target.value)} />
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

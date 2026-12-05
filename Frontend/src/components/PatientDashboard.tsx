import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Appointment,
  AuthUser,
  bookAppointmentApi,
  browseMedicinesApi,
  DoctorSummary,
  getDoctorByIdApi,
  getOrderByIdApi,
  getProfileApi,
  listAppointmentsApi,
  listDoctorsApi,
  listOrdersApi,
  listPrescriptionsApi,
  MedicineListing,
  MedicineOrder,
  placeOrderApi,
  Prescription,
  updateAppointmentStatusApi,
} from '../api/client';
import { ProfileSection } from './ProfileSection';
import {
  Badge,
  CircleIcon,
  ErrorAlert,
  formatDateTime,
  Icon,
  initials,
  StatCard,
  statusTone,
} from './UI';

export const PATIENT_NAV = [
  { label: 'Home', icon: 'home' },
  { label: 'Book appointment', icon: 'calendar' },
  { label: 'My appointments', icon: 'activity' },
  { label: 'Prescriptions', icon: 'file' },
  { label: 'Order medicines', icon: 'pill' },
  { label: 'My orders', icon: 'truck' },
  { label: 'My profile', icon: 'settings' },
];

export function PatientDashboard({
  user,
  activeTab,
  setActiveTab,
  onUserNameUpdated,
}: {
  user: AuthUser;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onUserNameUpdated: (fullName: string) => void;
}) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [orders, setOrders] = useState<MedicineOrder[]>([]);
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [medicines, setMedicines] = useState<MedicineListing[]>([]);
  const [patientProfile, setPatientProfile] = useState<Record<string, any> | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');

  // Filters
  const [doctorSearch, setDoctorSearch] = useState('');
  const [apptFilter, setApptFilter] = useState('');
  const [medSearch, setMedSearch] = useState('');

  // Booking & detail modals
  const [bookingDoctor, setBookingDoctor] = useState<DoctorSummary | null>(null);
  const [bookingDateTime, setBookingDateTime] = useState('');
  const [bookingReason, setBookingReason] = useState('');
  const [viewingDoctor, setViewingDoctor] = useState<(DoctorSummary & { created_at?: string }) | null>(null);
  const [viewingOrder, setViewingOrder] = useState<MedicineOrder | null>(null);
  const [busyApptId, setBusyApptId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Cart for medicine orders (single pharmacy at a time)
  const [cart, setCart] = useState<Record<number, { item: MedicineListing; quantity: number }>>({});
  const [orderPrescriptionId, setOrderPrescriptionId] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appts, prescs, ords, docs, meds, prof] = await Promise.all([
        listAppointmentsApi(),
        listPrescriptionsApi(),
        listOrdersApi(),
        listDoctorsApi(),
        browseMedicinesApi(),
        getProfileApi('patient'),
      ]);
      setAppointments(appts);
      setPrescriptions(prescs);
      setOrders(ords);
      setDoctors(docs);
      setMedicines(meds);
      setPatientProfile(prof.profile);
      if (prof.profile?.address) {
        setDeliveryAddress((prev) => prev || prof.profile?.address || '');
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleBookAppointment(e: FormEvent) {
    e.preventDefault();
    if (!bookingDoctor || !bookingDateTime) return;
    setSubmitting(true);
    setError(null);
    setNotice('');
    try {
      await bookAppointmentApi({
        doctor_id: bookingDoctor.doctor_id,
        appointment_datetime: new Date(bookingDateTime).toISOString(),
        reason: bookingReason || undefined,
      });
      setBookingDoctor(null);
      setBookingDateTime('');
      setBookingReason('');
      setNotice('Appointment booked successfully!');
      await loadAll();
      setActiveTab('My appointments');
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelAppointment(id: number) {
    setError(null);
    setNotice('');
    setBusyApptId(id);
    try {
      await updateAppointmentStatusApi(id, { status: 'cancelled' });
      setNotice(`Appointment #${id} cancelled.`);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyApptId(null);
    }
  }

  async function handleViewDoctor(doctorId: number) {
    setError(null);
    try {
      const details = await getDoctorByIdApi(doctorId);
      setViewingDoctor(details);
    } catch (err) {
      setError(err);
    }
  }

  async function handleViewOrder(orderId: number) {
    setError(null);
    try {
      const details = await getOrderByIdApi(orderId);
      setViewingOrder(details);
    } catch (err) {
      setError(err);
    }
  }

  function updateCart(med: MedicineListing, delta: number) {
    setError(null);
    setCart((prev) => {
      const existingEntries = Object.values(prev);
      if (existingEntries.length > 0 && existingEntries[0].item.pharmacy_id !== med.pharmacy_id && delta > 0) {
        setError(new Error('Each order must be placed with one pharmacy at a time. Clear your cart first to switch pharmacies.'));
        return prev;
      }
      const current = prev[med.inventory_id]?.quantity || 0;
      const nextQty = Math.min(med.stock_quantity, Math.max(0, current + delta));
      const copy = { ...prev };
      if (nextQty === 0) delete copy[med.inventory_id];
      else copy[med.inventory_id] = { item: med, quantity: nextQty };
      return copy;
    });
  }

  async function handlePlaceOrder(e: FormEvent) {
    e.preventDefault();
    const entries = Object.values(cart);
    if (entries.length === 0) return;
    setSubmitting(true);
    setError(null);
    setNotice('');
    try {
      await placeOrderApi({
        pharmacy_id: entries[0].item.pharmacy_id,
        prescription_id: orderPrescriptionId ? Number(orderPrescriptionId) : null,
        delivery_address: deliveryAddress || undefined,
        notes: orderNotes || undefined,
        items: entries.map((e) => ({ inventory_id: e.item.inventory_id, quantity: e.quantity })),
      });
      setCart({});
      setOrderPrescriptionId('');
      setOrderNotes('');
      setNotice('Medicine order placed! Pharmacy stock has been updated.');
      await loadAll();
      setActiveTab('My orders');
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (activeTab === 'My profile') {
    return <ProfileSection user={user} onUserNameUpdated={onUserNameUpdated} />;
  }

  const upcomingAppts = appointments.filter((a) => a.status === 'pending' || a.status === 'confirmed');
  const nextAppt = upcomingAppts[0] || null;
  const filteredDoctors = doctors.filter((d) => {
    const q = doctorSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      d.full_name.toLowerCase().includes(q) ||
      d.specialization.toLowerCase().includes(q) ||
      d.qualification.toLowerCase().includes(q)
    );
  });
  const filteredAppts = apptFilter ? appointments.filter((a) => a.status === apptFilter) : appointments;
  const filteredMeds = medicines.filter((m) => {
    const q = medSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.medicine_name.toLowerCase().includes(q) ||
      (m.generic_name || '').toLowerCase().includes(q) ||
      (m.category || '').toLowerCase().includes(q) ||
      (m.pharmacy_name || '').toLowerCase().includes(q)
    );
  });

  const cartEntries = Object.values(cart);
  const cartTotal = cartEntries.reduce((sum, e) => sum + Number(e.item.unit_price) * e.quantity, 0);

  return (
    <>
      <ErrorAlert error={error} />
      {notice && <div className="alert success">{notice}</div>}

      {activeTab === 'Home' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Patient Portal</p>
              <h1>Your health, all in one place</h1>
              <p>Live overview of your CareLink appointments, prescriptions, and medicine orders.</p>
            </div>
            <button className="btn primary" onClick={() => setActiveTab('Book appointment')}>
              + Book appointment
            </button>
          </section>

          <div className="stats">
            <StatCard
              icon="calendar"
              tone="blue"
              label="Upcoming appointments"
              value={upcomingAppts.length}
              meta={`${appointments.length} total booked`}
            />
            <StatCard
              icon="file"
              tone="teal"
              label="Prescriptions"
              value={prescriptions.length}
              meta="Issued by your doctors"
            />
            <StatCard
              icon="truck"
              tone="amber"
              label="Medicine orders"
              value={orders.length}
              meta={`${orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length} active`}
            />
            <StatCard
              icon="heart"
              tone="purple"
              label="Blood group"
              value={patientProfile?.blood_group || 'Not set'}
              meta="Update in My profile"
            />
          </div>

          <div className="patient-grid">
            <section className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">Recent care</p>
                  <h2>Latest prescriptions</h2>
                </div>
                <button className="text-button" onClick={() => setActiveTab('Prescriptions')}>
                  View all <Icon name="chevron" size={15} />
                </button>
              </div>
              {loading ? (
                <p className="muted">Loading…</p>
              ) : prescriptions.length === 0 ? (
                <p className="muted">No prescriptions issued yet. Book a consultation with a doctor to get started.</p>
              ) : (
                prescriptions.slice(0, 3).map((rx) => (
                  <div className="medicine-row" key={rx.id}>
                    <CircleIcon name="pill" tone="teal" />
                    <div className="grow">
                      <b>{rx.diagnosis}</b>
                      <span>
                        {rx.doctor_name} · {rx.items.length} medicine(s) · {formatDateTime(rx.created_at)}
                      </span>
                    </div>
                    <Badge tone="teal">#{rx.id}</Badge>
                  </div>
                ))
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">Coming up</p>
                  <h2>Next appointment</h2>
                </div>
                {nextAppt && <Badge tone={statusTone(nextAppt.status)}>{nextAppt.status}</Badge>}
              </div>
              {nextAppt ? (
                <>
                  <div className="doctor">
                    <span>{initials(nextAppt.doctor.full_name)}</span>
                    <div>
                      <h3>{nextAppt.doctor.full_name}</h3>
                      <p>{nextAppt.doctor.specialization} · ₹{nextAppt.doctor.consultation_fee}</p>
                    </div>
                  </div>
                  <div className="appointment-meta">
                    <span><Icon name="calendar" size={16} /> {formatDateTime(nextAppt.appointment_datetime)}</span>
                  </div>
                  <div className="button-row">
                    <button className="btn primary small" onClick={() => setActiveTab('My appointments')}>
                      View all
                    </button>
                    <button
                      className="btn danger small"
                      disabled={busyApptId === nextAppt.id}
                      onClick={() => handleCancelAppointment(nextAppt.id)}
                    >
                      {busyApptId === nextAppt.id ? 'Cancelling…' : 'Cancel'}
                    </button>
                  </div>
                </>
              ) : (
                <p className="muted">No upcoming appointments. Browse doctors to book one.</p>
              )}
            </section>

            <section className="emergency-card">
              <div>
                <p>CARELINK EMERGENCY</p>
                <h2>Emergency Card</h2>
                <span>
                  <b>{patientProfile?.blood_group || '—'}</b> Blood group
                </span>
              </div>
              <CircleIcon name="emergency" tone="coral" />
              <p>
                Emergency Contact: {patientProfile?.emergency_contact || 'Not set yet'}
              </p>
              <button onClick={() => setActiveTab('My profile')}>
                Update emergency details <Icon name="chevron" />
              </button>
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">Shortcuts</p>
                  <h2>Quick actions</h2>
                </div>
              </div>
              <div className="quick-grid">
                <button onClick={() => setActiveTab('Book appointment')}>
                  <CircleIcon name="calendar" tone="teal" />
                  <span><b>Book appointment</b><small>{doctors.length} active doctors</small></span>
                  <Icon name="chevron" />
                </button>
                <button onClick={() => setActiveTab('Prescriptions')}>
                  <CircleIcon name="file" tone="blue" />
                  <span><b>View prescriptions</b><small>{prescriptions.length} digital records</small></span>
                  <Icon name="chevron" />
                </button>
                <button onClick={() => setActiveTab('Order medicines')}>
                  <CircleIcon name="pill" tone="amber" />
                  <span><b>Order medicines</b><small>{medicines.length} in-stock items</small></span>
                  <Icon name="chevron" />
                </button>
                <button onClick={() => setActiveTab('My orders')}>
                  <CircleIcon name="truck" tone="purple" />
                  <span><b>Track orders</b><small>{orders.length} pharmacy orders</small></span>
                  <Icon name="chevron" />
                </button>
              </div>
            </section>
          </div>

          <div className="privacy-strip">
            <Icon name="lock" />
            <div>
              <b>Your records are private</b>
              <span>All appointments, prescriptions, and orders are protected by JWT authentication and strict ownership checks.</span>
            </div>
          </div>
        </>
      )}

      {activeTab === 'Book appointment' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Doctor discovery</p>
              <h1>Browse & book a doctor</h1>
              <p>Choose from active CareLink doctors and reserve an available time slot.</p>
            </div>
          </section>

          <div className="table-tools" style={{ padding: '0 0 18px' }}>
            <div className="search">
              <Icon name="search" size={18} />
              <input
                value={doctorSearch}
                onChange={(e) => setDoctorSearch(e.target.value)}
                placeholder="Search by doctor name, specialization, or qualification…"
              />
            </div>
          </div>

          <div className="cards-grid">
            {filteredDoctors.map((doc) => (
              <article className="card" key={doc.doctor_id}>
                <div className="doctor" style={{ marginTop: 0 }}>
                  <span>{initials(doc.full_name)}</span>
                  <div>
                    <h3>{doc.full_name}</h3>
                    <p>{doc.specialization} · {doc.qualification}</p>
                  </div>
                </div>
                <div className="appointment-meta">
                  <span>{doc.experience_years} yrs experience</span>
                  <span><b>₹{Number(doc.consultation_fee).toFixed(2)}</b> fee</span>
                </div>
                <div className="button-row">
                  <button
                    className="btn secondary small"
                    onClick={() => handleViewDoctor(doc.doctor_id)}
                  >
                    View profile
                  </button>
                  <button
                    className="btn primary small"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setBookingDoctor(doc);
                      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
                      tomorrow.setMinutes(0, 0, 0);
                      setBookingDateTime(tomorrow.toISOString().slice(0, 16));
                    }}
                  >
                    Book appointment
                  </button>
                </div>
              </article>
            ))}
          </div>
          {filteredDoctors.length === 0 && (
            <div className="card empty-state">
              <h3>No matching doctors</h3>
              <p>Try a different search term.</p>
            </div>
          )}
        </>
      )}

      {activeTab === 'My appointments' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Appointments</p>
              <h1>My appointments</h1>
              <p>Track appointment statuses or cancel pending and confirmed bookings.</p>
            </div>
            <button className="btn primary" onClick={() => setActiveTab('Book appointment')}>
              + Book appointment
            </button>
          </section>

          <section className="card table-card">
            <div className="table-tools">
              <select
                className="filter-select"
                value={apptFilter}
                onChange={(e) => setApptFilter(e.target.value)}
              >
                <option value="">Status: All</option>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Doctor</th>
                    <th>Date & Time</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAppts.map((a) => (
                    <tr key={a.id}>
                      <td><code>#{a.id}</code></td>
                      <td>
                        <b>{a.doctor.full_name}</b>
                        <div className="muted" style={{ fontSize: 11 }}>{a.doctor.specialization}</div>
                      </td>
                      <td>{formatDateTime(a.appointment_datetime)}</td>
                      <td>{a.reason || '—'}</td>
                      <td><Badge tone={statusTone(a.status)}>{a.status}</Badge></td>
                      <td>
                        {(a.status === 'pending' || a.status === 'confirmed') ? (
                          <button
                            className="table-action danger"
                            disabled={busyApptId === a.id}
                            onClick={() => handleCancelAppointment(a.id)}
                          >
                            {busyApptId === a.id ? 'Cancelling…' : 'Cancel'}
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredAppts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty-state">No appointments found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {activeTab === 'Prescriptions' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Medical records</p>
              <h1>My prescriptions</h1>
              <p>Digital prescriptions issued by your CareLink doctors.</p>
            </div>
          </section>

          {prescriptions.length === 0 ? (
            <div className="card empty-state">
              <h3>No prescriptions yet</h3>
              <p>Prescriptions created by your doctors will appear here automatically.</p>
            </div>
          ) : (
            <div className="cards-grid">
              {prescriptions.map((rx) => (
                <article className="card" key={rx.id}>
                  <div className="card-head">
                    <div>
                      <p className="eyebrow">Prescription #{rx.id} · Appt #{rx.appointment_id}</p>
                      <h3>{rx.diagnosis}</h3>
                      <p className="muted" style={{ fontSize: 12 }}>
                        {rx.doctor_name} ({rx.doctor_specialization}) · {formatDateTime(rx.created_at)}
                      </p>
                    </div>
                  </div>
                  {rx.notes && <p className="muted" style={{ fontSize: 12 }}>{rx.notes}</p>}
                  {rx.items.map((item, i) => (
                    <div className="medicine-row" key={item.id || i}>
                      <CircleIcon name="pill" tone="teal" />
                      <div className="grow">
                        <b>{item.medicine_name} (Qty: {item.quantity})</b>
                        <span>{item.dosage_instructions} · {item.frequency} · {item.duration}</span>
                      </div>
                    </div>
                  ))}
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {activeTab === 'Order medicines' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Pharmacy store</p>
              <h1>Order medicines</h1>
              <p>Browse live pharmacy inventory and place orders with real-time stock verification.</p>
            </div>
          </section>

          <section className="card table-card">
            <div className="table-tools">
              <div className="search">
                <Icon name="search" size={18} />
                <input
                  value={medSearch}
                  onChange={(e) => setMedSearch(e.target.value)}
                  placeholder="Search medicine, generic name, category, or pharmacy…"
                />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Pharmacy</th>
                    <th>In Stock</th>
                    <th>Unit Price</th>
                    <th>Prescription</th>
                    <th>Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMeds.map((m) => {
                    const qty = cart[m.inventory_id]?.quantity || 0;
                    return (
                      <tr key={m.inventory_id}>
                        <td>
                          <div className="medicine-name">
                            <CircleIcon name="pill" tone="teal" />
                            <span>
                              <b>{m.medicine_name} {m.strength}</b>
                              <small>{m.dosage_form} {m.category ? `· ${m.category}` : ''}</small>
                            </span>
                          </div>
                        </td>
                        <td>{m.pharmacy_name}</td>
                        <td><b>{m.stock_quantity}</b></td>
                        <td><b>₹{Number(m.unit_price).toFixed(2)}</b></td>
                        <td>
                          <Badge tone={m.requires_prescription ? 'amber' : 'teal'}>
                            {m.requires_prescription ? 'Rx required' : 'OTC'}
                          </Badge>
                        </td>
                        <td>
                          <div className="button-row" style={{ alignItems: 'center' }}>
                            <button className="btn secondary small" onClick={() => updateCart(m, -1)} disabled={qty === 0}>−</button>
                            <b style={{ minWidth: 20, textAlign: 'center' }}>{qty}</b>
                            <button className="btn primary small" onClick={() => updateCart(m, 1)} disabled={qty >= m.stock_quantity}>+</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredMeds.length === 0 && (
                    <tr><td colSpan={6} className="empty-state">No available medicines found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {cartEntries.length > 0 && (
            <form className="card" style={{ marginTop: 20 }} onSubmit={handlePlaceOrder}>
              <div className="card-head">
                <div>
                  <p className="eyebrow">Checkout · {cartEntries[0].item.pharmacy_name}</p>
                  <h2>Confirm order (₹{cartTotal.toFixed(2)})</h2>
                </div>
                <button type="button" className="btn secondary small" onClick={() => setCart({})}>
                  Clear cart
                </button>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Attach prescription (optional, required for Rx items)</span>
                  <select value={orderPrescriptionId} onChange={(e) => setOrderPrescriptionId(e.target.value)}>
                    <option value="">No prescription attached</option>
                    {prescriptions.map((rx) => (
                      <option key={rx.id} value={rx.id}>
                        #{rx.id} — {rx.diagnosis} ({rx.doctor_name})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Delivery address</span>
                  <input value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="Street, City" />
                </label>
                <label className="field full-span">
                  <span>Notes for pharmacy</span>
                  <input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="Optional delivery instructions" />
                </label>
              </div>
              <button className="btn primary" disabled={submitting}>
                {submitting ? 'Placing order…' : `Place order · ₹${cartTotal.toFixed(2)}`}
              </button>
            </form>
          )}
        </>
      )}

      {activeTab === 'My orders' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Pharmacy orders</p>
              <h1>My medicine orders</h1>
              <p>Live status updates from the fulfilling pharmacy.</p>
            </div>
            <button className="btn primary" onClick={() => setActiveTab('Order medicines')}>
              + New order
            </button>
          </section>

          <section className="card table-card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Pharmacy</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Placed</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td><code>#{o.id}</code></td>
                      <td>{o.pharmacy_name}</td>
                      <td>
                        {o.items.map((it) => `${it.medicine_name_snapshot} ×${it.quantity}`).join(', ')}
                      </td>
                      <td><b>₹{Number(o.total_amount).toFixed(2)}</b></td>
                      <td><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                      <td>{formatDateTime(o.created_at)}</td>
                      <td>
                        <button className="table-action" onClick={() => handleViewOrder(o.id)}>
                          View details
                        </button>
                      </td>
                    </tr>
                  ))}
                  {orders.length === 0 && (
                    <tr><td colSpan={7} className="empty-state">You have not placed any medicine orders yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {viewingDoctor && (
        <div className="modal-backdrop" onClick={() => setViewingDoctor(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Doctor profile</p>
                <h2>{viewingDoctor.full_name}</h2>
                <span>{viewingDoctor.specialization} · {viewingDoctor.qualification}</span>
              </div>
              <button type="button" onClick={() => setViewingDoctor(null)}>×</button>
            </div>
            <div className="modal-body">
              <p><b>Specialization:</b> {viewingDoctor.specialization}</p>
              <p><b>Qualification:</b> {viewingDoctor.qualification}</p>
              <p><b>Experience:</b> {viewingDoctor.experience_years} years</p>
              <p><b>Consultation fee:</b> ₹{Number(viewingDoctor.consultation_fee).toFixed(2)}</p>
              <p><b>Phone:</b> {viewingDoctor.phone || 'Not provided'}</p>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setViewingDoctor(null)}>Close</button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const doc = viewingDoctor;
                  setViewingDoctor(null);
                  setBookingDoctor(doc);
                  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
                  tomorrow.setMinutes(0, 0, 0);
                  setBookingDateTime(tomorrow.toISOString().slice(0, 16));
                }}
              >
                Book appointment
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingOrder && (
        <div className="modal-backdrop" onClick={() => setViewingOrder(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Order #{viewingOrder.id}</p>
                <h2>{viewingOrder.pharmacy_name}</h2>
                <span>Placed {formatDateTime(viewingOrder.created_at)} · Total ₹{Number(viewingOrder.total_amount).toFixed(2)}</span>
              </div>
              <button type="button" onClick={() => setViewingOrder(null)}>×</button>
            </div>
            <div className="modal-body">
              <p><b>Status:</b> <Badge tone={statusTone(viewingOrder.status)}>{viewingOrder.status}</Badge></p>
              <p><b>Delivery address:</b> {viewingOrder.delivery_address || 'Not specified'}</p>
              {viewingOrder.notes && <p><b>Notes:</b> {viewingOrder.notes}</p>}

              <h3 style={{ marginTop: 16 }}>Items</h3>
              {viewingOrder.items.map((it) => (
                <div className="medicine-row" key={it.id}>
                  <CircleIcon name="pill" tone="teal" />
                  <div className="grow">
                    <b>{it.medicine_name_snapshot}</b>
                    <span>Qty {it.quantity} × ₹{Number(it.unit_price).toFixed(2)}</span>
                  </div>
                  <b>₹{Number(it.subtotal).toFixed(2)}</b>
                </div>
              ))}

              {viewingOrder.prescription && (
                <div className="rx-item-box" style={{ marginTop: 16 }}>
                  <p className="eyebrow">Linked Prescription #{viewingOrder.prescription.id}</p>
                  <h3>{viewingOrder.prescription.diagnosis}</h3>
                  <p className="muted" style={{ fontSize: 12 }}>
                    {viewingOrder.prescription.doctor_name} ({viewingOrder.prescription.doctor_specialization})
                  </p>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setViewingOrder(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {bookingDoctor && (
        <div className="modal-backdrop" onClick={() => setBookingDoctor(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleBookAppointment}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Book consultation</p>
                <h2>{bookingDoctor.full_name}</h2>
                <span>{bookingDoctor.specialization} · Fee ₹{Number(bookingDoctor.consultation_fee).toFixed(2)}</span>
              </div>
              <button type="button" onClick={() => setBookingDoctor(null)}>×</button>
            </div>
            <div className="modal-body">
              <label className="field">
                <span>Preferred date & time *</span>
                <input
                  type="datetime-local"
                  required
                  value={bookingDateTime}
                  onChange={(e) => setBookingDateTime(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Reason for visit</span>
                <textarea
                  value={bookingReason}
                  onChange={(e) => setBookingReason(e.target.value)}
                  placeholder="Describe your symptoms or consultation purpose"
                />
              </label>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setBookingDoctor(null)}>Cancel</button>
              <button className="btn primary" disabled={submitting}>
                {submitting ? 'Booking…' : 'Confirm booking'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

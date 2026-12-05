import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Appointment,
  AuthUser,
  createPrescriptionApi,
  listAppointmentsApi,
  listPrescriptionsApi,
  Prescription,
  PrescriptionItem,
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

export const DOCTOR_NAV = [
  { label: 'Appointments', icon: 'calendar' },
  { label: 'Prescriptions', icon: 'file' },
  { label: 'My profile', icon: 'settings' },
];

const EMPTY_RX_ITEM: PrescriptionItem = {
  medicine_name: '',
  dosage_instructions: '',
  frequency: '',
  duration: '',
  quantity: 1,
};

export function DoctorDashboard({
  user,
  activeTab,
  onUserNameUpdated,
}: {
  user: AuthUser;
  activeTab: string;
  onUserNameUpdated: (fullName: string) => void;
}) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [busyApptId, setBusyApptId] = useState<number | null>(null);

  // Prescription modal state
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [diagnosis, setDiagnosis] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [rxItems, setRxItems] = useState<PrescriptionItem[]>([{ ...EMPTY_RX_ITEM }]);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appts, prescs] = await Promise.all([
        listAppointmentsApi(),
        listPrescriptionsApi(),
      ]);
      setAppointments(appts);
      setPrescriptions(prescs);
      setSelectedId((prev) => (prev && appts.some((a) => a.id === prev) ? prev : appts[0]?.id ?? null));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleStatusChange(appointmentId: number, nextStatus: string) {
    setError(null);
    setNotice('');
    setBusyApptId(appointmentId);
    try {
      await updateAppointmentStatusApi(appointmentId, { status: nextStatus });
      setNotice(`Appointment #${appointmentId} updated to "${nextStatus}".`);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyApptId(null);
    }
  }

  function updateRxItem(index: number, field: keyof PrescriptionItem, value: string | number) {
    setRxItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  }

  async function handleCreatePrescription(e: FormEvent) {
    e.preventDefault();
    if (!selectedAppt) return;
    setSubmitting(true);
    setError(null);
    setNotice('');
    try {
      await createPrescriptionApi(selectedAppt.id, {
        diagnosis,
        notes: rxNotes || undefined,
        items: rxItems.map((it) => ({ ...it, quantity: Number(it.quantity) })),
      });
      setRxModalOpen(false);
      setDiagnosis('');
      setRxNotes('');
      setRxItems([{ ...EMPTY_RX_ITEM }]);
      setNotice(`Prescription issued for appointment #${selectedAppt.id}.`);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (activeTab === 'My profile') {
    return <ProfileSection user={user} onUserNameUpdated={onUserNameUpdated} />;
  }

  const filteredAppointments = statusFilter
    ? appointments.filter((a) => a.status === statusFilter)
    : appointments;

  const selectedAppt =
    filteredAppointments.find((a) => a.id === selectedId) || filteredAppointments[0] || null;
  const relatedPrescriptions = selectedAppt
    ? prescriptions.filter((p) => p.appointment_id === selectedAppt.id)
    : [];

  return (
    <>
      <ErrorAlert error={error} />
      {notice && <div className="alert success">{notice}</div>}

      {activeTab === 'Appointments' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Doctor Portal</p>
              <h1>Patient consultations & schedule</h1>
              <p>Review assigned appointments, update visit statuses, and issue digital prescriptions.</p>
            </div>
            <Badge tone="blue"><Icon name="shield" size={14} /> Ownership-scoped access</Badge>
          </section>

          <div className="stats">
            <StatCard
              icon="calendar"
              tone="blue"
              label="Total appointments"
              value={appointments.length}
              meta="Assigned to you"
            />
            <StatCard
              icon="activity"
              tone="amber"
              label="Pending approval"
              value={appointments.filter((a) => a.status === 'pending').length}
              meta="Awaiting confirmation"
            />
            <StatCard
              icon="check"
              tone="teal"
              label="Confirmed / Completed"
              value={appointments.filter((a) => a.status === 'confirmed' || a.status === 'completed').length}
              meta="Eligible for prescriptions"
            />
            <StatCard
              icon="file"
              tone="purple"
              label="Prescriptions issued"
              value={prescriptions.length}
              meta="Total in history"
            />
          </div>

          {loading ? (
            <div className="card"><p className="muted">Loading appointments…</p></div>
          ) : selectedAppt ? (
            <>
              <section className="patient-banner">
                <div className="avatar big">{initials(selectedAppt.patient?.full_name || 'PT')}</div>
                <div>
                  <h2>{selectedAppt.patient?.full_name || `Patient #${selectedAppt.patient_id}`}</h2>
                  <p>
                    Appointment #{selectedAppt.id} · {formatDateTime(selectedAppt.appointment_datetime)}
                    {selectedAppt.patient?.gender ? ` · ${selectedAppt.patient.gender}` : ''}
                  </p>
                </div>
                <div className="patient-vitals">
                  <span><small>Blood group</small><b>{selectedAppt.patient?.blood_group || '—'}</b></span>
                  <span><small>Date of birth</small><b>{selectedAppt.patient?.date_of_birth || '—'}</b></span>
                  <span><small>Phone</small><b>{selectedAppt.patient?.phone || '—'}</b></span>
                </div>
                <button
                  className="btn primary"
                  disabled={!['confirmed', 'completed'].includes(selectedAppt.status)}
                  title={
                    ['confirmed', 'completed'].includes(selectedAppt.status)
                      ? 'Create a digital prescription'
                      : 'Confirm the appointment before issuing a prescription'
                  }
                  onClick={() => setRxModalOpen(true)}
                >
                  Create prescription
                </button>
              </section>

              <div className="doctor-grid">
                <section className="card">
                  <div className="card-head">
                    <div>
                      <p className="eyebrow">Appointment #{selectedAppt.id}</p>
                      <h2>Visit details & actions</h2>
                    </div>
                    <Badge tone={statusTone(selectedAppt.status)}>{selectedAppt.status}</Badge>
                  </div>

                  <p><b>Reason:</b> {selectedAppt.reason || 'No reason provided'}</p>
                  {selectedAppt.notes && <p className="muted"><b>Notes:</b> {selectedAppt.notes}</p>}

                  <div className="button-row" style={{ margin: '18px 0 22px' }}>
                    {selectedAppt.status === 'pending' && (
                      <>
                        <button
                          className="btn primary small"
                          disabled={busyApptId === selectedAppt.id}
                          onClick={() => handleStatusChange(selectedAppt.id, 'confirmed')}
                        >
                          {busyApptId === selectedAppt.id ? 'Updating…' : 'Confirm appointment'}
                        </button>
                        <button
                          className="btn danger small"
                          disabled={busyApptId === selectedAppt.id}
                          onClick={() => handleStatusChange(selectedAppt.id, 'cancelled')}
                        >
                          Cancel appointment
                        </button>
                      </>
                    )}
                    {selectedAppt.status === 'confirmed' && (
                      <>
                        <button
                          className="btn primary small"
                          disabled={busyApptId === selectedAppt.id}
                          onClick={() => handleStatusChange(selectedAppt.id, 'completed')}
                        >
                          {busyApptId === selectedAppt.id ? 'Updating…' : 'Mark completed'}
                        </button>
                        <button
                          className="btn danger small"
                          disabled={busyApptId === selectedAppt.id}
                          onClick={() => handleStatusChange(selectedAppt.id, 'cancelled')}
                        >
                          Cancel appointment
                        </button>
                      </>
                    )}
                    {['completed', 'cancelled'].includes(selectedAppt.status) && (
                      <span className="muted">This appointment is in a final state ({selectedAppt.status}).</span>
                    )}
                  </div>

                  <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
                    <h3>Prescriptions for this visit ({relatedPrescriptions.length})</h3>
                    {relatedPrescriptions.length === 0 ? (
                      <p className="muted">No prescription issued for this appointment yet.</p>
                    ) : (
                      relatedPrescriptions.map((rx) => (
                        <div className="rx-item-box" key={rx.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <b>#{rx.id} — {rx.diagnosis}</b>
                            <small className="muted">{formatDateTime(rx.created_at)}</small>
                          </div>
                          {rx.items.map((it, idx) => (
                            <div key={it.id || idx} className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                              • <b>{it.medicine_name}</b> (×{it.quantity}) — {it.dosage_instructions}, {it.frequency}, {it.duration}
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <aside className="card today-list">
                  <div className="card-head">
                    <div>
                      <p className="eyebrow">Schedule</p>
                      <h2>Assigned visits</h2>
                    </div>
                    <select
                      className="filter-select"
                      style={{ height: 34, fontSize: 12 }}
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="">All</option>
                      <option value="pending">Pending</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                  {filteredAppointments.map((a) => (
                    <button
                      key={a.id}
                      className={selectedAppt.id === a.id ? 'active' : ''}
                      onClick={() => setSelectedId(a.id)}
                    >
                      <div>
                        <b>{a.patient?.full_name || `Patient #${a.patient_id}`}</b>
                        <small>{formatDateTime(a.appointment_datetime)}</small>
                      </div>
                      <Badge tone={statusTone(a.status)}>{a.status}</Badge>
                    </button>
                  ))}
                </aside>
              </div>
            </>
          ) : (
            <div className="card empty-state">
              <h3>No appointments assigned yet</h3>
              <p>Appointments booked with you by patients will appear here.</p>
            </div>
          )}
        </>
      )}

      {activeTab === 'Prescriptions' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">History</p>
              <h1>Issued prescriptions</h1>
              <p>All prescriptions you have created for your patients.</p>
            </div>
          </section>

          {prescriptions.length === 0 ? (
            <div className="card empty-state">
              <h3>No prescriptions yet</h3>
              <p>Confirm an appointment and click "Create prescription" to issue one.</p>
            </div>
          ) : (
            <div className="cards-grid">
              {prescriptions.map((rx) => (
                <article className="card" key={rx.id}>
                  <p className="eyebrow">Rx #{rx.id} · Appointment #{rx.appointment_id}</p>
                  <h3>{rx.diagnosis}</h3>
                  <p className="muted" style={{ fontSize: 12 }}>
                    Patient: <b>{rx.patient_name}</b> · {formatDateTime(rx.created_at)}
                  </p>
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

      {rxModalOpen && selectedAppt && (
        <div className="modal-backdrop" onClick={() => setRxModalOpen(false)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleCreatePrescription}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Smart prescription</p>
                <h2>New prescription</h2>
                <span>
                  {selectedAppt.patient?.full_name || `Patient #${selectedAppt.patient_id}`} · Appointment #{selectedAppt.id}
                </span>
              </div>
              <button type="button" onClick={() => setRxModalOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <label className="field">
                <span>Diagnosis *</span>
                <input
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="e.g. Seasonal viral fever"
                />
              </label>
              <label className="field">
                <span>Clinical notes</span>
                <textarea
                  value={rxNotes}
                  onChange={(e) => setRxNotes(e.target.value)}
                  placeholder="Follow-up instructions or general advice"
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <b>Prescribed medicines *</b>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setRxItems((prev) => [...prev, { ...EMPTY_RX_ITEM }])}
                >
                  + Add another medicine
                </button>
              </div>

              {rxItems.map((item, idx) => (
                <div className="rx-item-box" key={idx}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <small className="muted">Medicine #{idx + 1}</small>
                    {rxItems.length > 1 && (
                      <button
                        type="button"
                        className="table-action danger"
                        onClick={() => setRxItems((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="form-grid" style={{ marginTop: 0 }}>
                    <label className="field">
                      <span>Medicine name *</span>
                      <input
                        required
                        value={item.medicine_name}
                        onChange={(e) => updateRxItem(idx, 'medicine_name', e.target.value)}
                        placeholder="e.g. Demo Paracetamol"
                      />
                    </label>
                    <label className="field">
                      <span>Dosage instructions *</span>
                      <input
                        required
                        value={item.dosage_instructions}
                        onChange={(e) => updateRxItem(idx, 'dosage_instructions', e.target.value)}
                        placeholder="e.g. 1 tablet after meals"
                      />
                    </label>
                  </div>
                  <div className="rx-item-grid">
                    <label className="field" style={{ marginBottom: 0 }}>
                      <span>Frequency *</span>
                      <input
                        required
                        value={item.frequency}
                        onChange={(e) => updateRxItem(idx, 'frequency', e.target.value)}
                        placeholder="Twice daily"
                      />
                    </label>
                    <label className="field" style={{ marginBottom: 0 }}>
                      <span>Duration *</span>
                      <input
                        required
                        value={item.duration}
                        onChange={(e) => updateRxItem(idx, 'duration', e.target.value)}
                        placeholder="5 days"
                      />
                    </label>
                    <label className="field" style={{ marginBottom: 0 }}>
                      <span>Quantity *</span>
                      <input
                        required
                        type="number"
                        min={1}
                        max={10000}
                        value={item.quantity}
                        onChange={(e) => updateRxItem(idx, 'quantity', Number(e.target.value))}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" onClick={() => setRxModalOpen(false)}>Cancel</button>
              <button className="btn primary" disabled={submitting}>
                {submitting ? 'Issuing…' : 'Issue prescription'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

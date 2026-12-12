import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MiniBarChart } from './HealthAnalyticsWidgets';
import { ShimmerSkeleton } from './MotionPrimitives';
import {
  Appointment,
  AuthUser,
  browseMedicinesApi,
  ConsentRequest,
  createConsentRequestApi,
  createPrescriptionApi,
  getPatientHistoryApi,
  listAppointmentsApi,
  listConsentRequestsApi,
  listPrescriptionsApi,
  MedicineListing,
  Prescription,
  PrescriptionItem,
  updateAppointmentStatusApi,
} from '../api/client';
import { useI18n } from '../i18n';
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
  { label: 'My patients', icon: 'users' },
  { label: 'Prescriptions', icon: 'file' },
  { label: 'Beds & wards', icon: 'activity' },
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
  const { t } = useI18n();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [consentRequests, setConsentRequests] = useState<ConsentRequest[]>([]);
  const [consentedHistory, setConsentedHistory] = useState<{ expires_at: string; prescriptions: Prescription[] } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [busyApptId, setBusyApptId] = useState<number | null>(null);

  // Prescription modal state
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [rxSent, setRxSent] = useState(false);
  const [rxCustomOpen, setRxCustomOpen] = useState(false);
  const [medSearch, setMedSearch] = useState('');
  const [catalogMeds, setCatalogMeds] = useState<MedicineListing[]>([]);
  const [diagnosis, setDiagnosis] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [nextVisit, setNextVisit] = useState('');
  const [rxItems, setRxItems] = useState<PrescriptionItem[]>([{ ...EMPTY_RX_ITEM }]);
  const [submitting, setSubmitting] = useState(false);

  // Consent-controlled medical history state (real MySQL consent requests)
  const [consentFormOpen, setConsentFormOpen] = useState(false);
  const [consentReason, setConsentReason] = useState('Review previous clinical reports and prescriptions before today’s consultation.');
  const [consentBusy, setConsentBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appts, prescs, meds, consents] = await Promise.all([
        listAppointmentsApi(),
        listPrescriptionsApi(),
        browseMedicinesApi().catch(() => [] as MedicineListing[]),
        listConsentRequestsApi().catch(() => [] as ConsentRequest[]),
      ]);
      setAppointments(appts);
      setPrescriptions(prescs);
      setCatalogMeds(meds);
      setConsentRequests(consents);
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
      const combinedNotes = [rxNotes.trim(), nextVisit.trim() ? `Next visit: ${nextVisit.trim()}` : '']
        .filter(Boolean)
        .join(' | ');
      await createPrescriptionApi(selectedAppt.id, {
        diagnosis,
        notes: combinedNotes || undefined,
        items: rxItems.map((it) => ({ ...it, quantity: Number(it.quantity) })),
      });
      setRxSent(true);
      setDiagnosis('');
      setRxNotes('');
      setNextVisit('');
      setRxItems([{ ...EMPTY_RX_ITEM }]);
      setNotice(`Prescription issued for appointment #${selectedAppt.id}.`);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  const filteredAppointments = statusFilter
    ? appointments.filter((a) => a.status === statusFilter)
    : appointments;

  const selectedAppt =
    filteredAppointments.find((a) => a.id === selectedId) || filteredAppointments[0] || null;
  const latestConsent = selectedAppt
    ? consentRequests.find((c) => c.patient_id === selectedAppt.patient_id) || null
    : null;

  useEffect(() => {
    let active = true;
    if (!selectedAppt || latestConsent?.status !== 'approved') {
      setConsentedHistory(null);
      return;
    }
    getPatientHistoryApi(selectedAppt.patient_id)
      .then((data) => {
        if (active) setConsentedHistory(data);
      })
      .catch(() => {
        if (active) setConsentedHistory(null);
      });
    return () => { active = false; };
  }, [selectedAppt?.patient_id, latestConsent?.status, latestConsent?.id]);

  if (activeTab === 'My profile') {
    return <ProfileSection user={user} onUserNameUpdated={onUserNameUpdated} />;
  }

  async function handleSendConsentRequest() {
    if (!selectedAppt || !consentReason.trim()) return;
    setConsentBusy(true);
    setError(null);
    setNotice('');
    try {
      await createConsentRequestApi({
        patient_id: selectedAppt.patient_id,
        appointment_id: selectedAppt.id,
        reason: consentReason.trim(),
      });
      setConsentFormOpen(false);
      setNotice('Consent request sent to patient. They can approve or deny it from their CareLink dashboard.');
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setConsentBusy(false);
    }
  }

  return (
    <>
      <ErrorAlert error={error} />
      {notice && <div className="alert success">{notice}</div>}

      {activeTab === 'Appointments' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">{t('Doctor portal')}</p>
              <h1>{t('Patient consultations & schedule')}</h1>
              <p>Review assigned appointments, update visit statuses, and issue digital prescriptions.</p>
            </div>
            <Badge tone="blue"><Icon name="shield" size={14} /> Ownership-scoped access</Badge>
          </section>

          <div className="stats">
            <StatCard
              icon="calendar"
              tone="blue"
              label={t('Total appointments')}
              value={appointments.length}
              meta="Assigned to you"
            />
            <StatCard
              icon="activity"
              tone="amber"
              label={t('Pending approval')}
              value={appointments.filter((a) => a.status === 'pending').length}
              meta="Awaiting confirmation"
            />
            <StatCard
              icon="check"
              tone="teal"
              label={t('Confirmed / Completed')}
              value={appointments.filter((a) => a.status === 'confirmed' || a.status === 'completed').length}
              meta="Eligible for prescriptions"
            />
            <StatCard
              icon="file"
              tone="purple"
              label={t('Prescriptions issued')}
              value={prescriptions.length}
              meta="Total in history"
            />
          </div>

          {appointments.length > 0 && (
            <MiniBarChart
              eyebrow="Clinical throughput"
              title="Consultation Queue Distribution"
              data={[
                { label: 'Pending Approval', value: appointments.filter((a) => a.status === 'pending').length, color: '#f59e0b' },
                { label: 'Confirmed', value: appointments.filter((a) => a.status === 'confirmed').length, color: '#2563eb' },
                { label: 'Completed', value: appointments.filter((a) => a.status === 'completed').length, color: '#0d9488' },
                { label: 'Cancelled', value: appointments.filter((a) => a.status === 'cancelled').length, color: '#ef4444' },
              ]}
            />
          )}

          {loading ? (
            <div className="card"><ShimmerSkeleton rows={4} /></div>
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
                  <span><small>Known allergy</small><b>{selectedAppt.patient?.allergies || 'None reported'}</b></span>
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
                  onClick={() => {
                    setRxSent(false);
                    setRxCustomOpen(false);
                    setRxModalOpen(true);
                  }}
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
                    <div className="card-head" style={{ marginBottom: 10 }}>
                      <div>
                        <p className="eyebrow">Consent required</p>
                        <h3>Patient medical history</h3>
                      </div>
                      <Icon name="lock" size={18} />
                    </div>

                    {!consentFormOpen && (!latestConsent || latestConsent.status === 'denied') && (
                      <div className="locked-state">
                        {latestConsent?.status === 'denied' ? (
                          <>
                            <span className="coral-bg">×</span>
                            <Badge tone="coral">Access denied</Badge>
                            <h3>Patient declined the request</h3>
                            <p>You can continue today&apos;s consultation without viewing prior history, or submit a new request.</p>
                          </>
                        ) : (
                          <>
                            <span><Icon name="lock" size={28} /></span>
                            <h3>This history is private</h3>
                            <p>Request permission from {selectedAppt.patient?.full_name || 'the patient'} to view prior diagnoses and prescriptions.</p>
                          </>
                        )}
                        <button type="button" className="btn primary small" onClick={() => setConsentFormOpen(true)}>
                          <Icon name="lock" size={15} /> Request access to history
                        </button>
                        <small>Real consent stored in MySQL — the patient approves or denies from their dashboard.</small>
                      </div>
                    )}

                    {consentFormOpen && (
                      <div className="request-form">
                        <h3>Request access from {selectedAppt.patient?.full_name || 'patient'}</h3>
                        <label className="field">
                          <span>Reason for access *</span>
                          <textarea value={consentReason} onChange={(e) => setConsentReason(e.target.value)} />
                        </label>
                        <div className="notice">
                          <Icon name="shield" size={18} />
                          <span><b>This request will be saved in MySQL</b><small>The patient will see it on their dashboard and can approve (24h) or deny.</small></span>
                        </div>
                        <div className="button-row">
                          <button type="button" className="btn primary small" disabled={consentBusy} onClick={handleSendConsentRequest}>
                            {consentBusy ? 'Sending…' : 'Send request'}
                          </button>
                          <button type="button" className="btn secondary small" onClick={() => setConsentFormOpen(false)}>Cancel</button>
                        </div>
                      </div>
                    )}

                    {!consentFormOpen && latestConsent?.status === 'pending' && (
                      <div className="locked-state">
                        <span className="amber-bg">◷</span>
                        <Badge tone="amber">Pending patient response</Badge>
                        <h3>Access request #{latestConsent.id} sent</h3>
                        <p>
                          Waiting for <b>{selectedAppt.patient?.full_name || 'the patient'}</b> to approve on their CareLink Home screen.
                        </p>
                        <button type="button" className="btn secondary small" onClick={() => loadAll()}>
                          Refresh status
                        </button>
                      </div>
                    )}

                    {!consentFormOpen && latestConsent?.status === 'approved' && (
                      <div>
                        <div className="grant-bar">
                          <Icon name="check" size={18} />
                          <span>
                            <b>Access granted</b>
                            <small>
                              Active until {formatDateTime(consentedHistory?.expires_at || latestConsent.expires_at || '')}
                            </small>
                          </span>
                          <Badge tone="teal">24 hours</Badge>
                        </div>
                        {!consentedHistory || consentedHistory.prescriptions.length === 0 ? (
                          <p className="muted">No prior prescriptions found for this patient.</p>
                        ) : (
                          consentedHistory.prescriptions.map((rx) => (
                            <div className="timeline-row" key={rx.id}>
                              <i />
                              <small>{formatDateTime(rx.created_at)}</small>
                              <div>
                                <b>#{rx.id} — {rx.diagnosis}</b>
                                <p>
                                  {rx.doctor_name}: {rx.items.map((it) => `${it.medicine_name} (×${it.quantity})`).join(', ')}
                                </p>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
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

      {activeTab === 'My patients' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Care roster</p>
              <h1>{t('My patients')}</h1>
              <p>Unique patients associated with your CareLink appointments.</p>
            </div>
          </section>
          <div className="cards-grid">
            {Array.from(
              new Map(
                appointments.map((a) => [a.patient_id, a])
              ).values()
            ).map((a) => (
              <article className="card" key={a.patient_id}>
                <div className="doctor" style={{ marginTop: 0 }}>
                  <span>{initials(a.patient?.full_name || 'PT')}</span>
                  <div>
                    <h3>{a.patient?.full_name || `Patient #${a.patient_id}`}</h3>
                    <p>Blood group: {a.patient?.blood_group || '—'} · {a.patient?.phone || 'No phone'}</p>
                  </div>
                </div>
                <p className="muted" style={{ fontSize: 12 }}>
                  Latest appointment: {formatDateTime(a.appointment_datetime)} ({a.status})
                </p>
              </article>
            ))}
          </div>
          {appointments.length === 0 && (
            <div className="card empty-state"><h3>No patients yet</h3><p>Patients appear here once they book an appointment with you.</p></div>
          )}
        </>
      )}

      {activeTab === 'Beds & wards' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Hospital operations</p>
              <h1>{t('Beds & wards')}</h1>
              <p>Ward occupancy overview (preview module).</p>
            </div>
          </section>
          <div className="stats">
            <StatCard icon="activity" tone="teal" label="General Ward" value="18 / 24" meta="6 beds available" />
            <StatCard icon="emergency" tone="coral" label="ICU" value="7 / 8" meta="1 bed available" />
            <StatCard icon="heart" tone="blue" label="Cardiac Care" value="5 / 10" meta="5 beds available" />
            <StatCard icon="users" tone="amber" label="Pediatrics" value="9 / 12" meta="3 beds available" />
          </div>
        </>
      )}

      {activeTab === 'Prescriptions' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">History</p>
              <h1>{t('Issued prescriptions')}</h1>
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
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {rxSent ? (
              <div className="success-state">
                <span><Icon name="check" size={34} /></span>
                <p className="eyebrow">Sent securely</p>
                <h2>Prescription sent</h2>
                <p>
                  The digital prescription has been saved to MySQL and is immediately visible in{' '}
                  <b>{selectedAppt.patient?.full_name || `Patient #${selectedAppt.patient_id}`}</b>&apos;s CareLink portal.
                </p>
                <div className="sent-to">
                  <b>Delivered to</b>
                  <span>✓ {selectedAppt.patient?.full_name || `Patient #${selectedAppt.patient_id}`}</span>
                  <span>✓ Available for CareLink pharmacy orders</span>
                </div>
                <button type="button" className="btn primary" onClick={() => { setRxModalOpen(false); setRxSent(false); }}>
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreatePrescription}>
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
                    <span>Search medicine database (click to fill first empty item)</span>
                    <input
                      value={medSearch}
                      onChange={(e) => setMedSearch(e.target.value)}
                      placeholder="Type a medicine name (e.g. Paracetamol)…"
                    />
                  </label>
                  {catalogMeds
                    .filter((m) => !medSearch.trim() || m.medicine_name.toLowerCase().includes(medSearch.trim().toLowerCase()))
                    .slice(0, 2)
                    .map((m) => (
                      <div className="rx-item" key={m.inventory_id}>
                        <CircleIcon name="pill" tone="teal" />
                        <div>
                          <b>{m.medicine_name} {m.strength}</b>
                          <span>{m.dosage_form} · {m.pharmacy_name}</span>
                        </div>
                        <Badge tone="teal">Database verified</Badge>
                        <button
                          type="button"
                          className="btn small secondary"
                          onClick={() => {
                            setRxItems((prev) => {
                              const emptyIdx = prev.findIndex((x) => !x.medicine_name.trim());
                              if (emptyIdx >= 0) {
                                return prev.map((x, i) => (i === emptyIdx ? { ...x, medicine_name: `${m.medicine_name} ${m.strength}`.trim() } : x));
                              }
                              return [...prev, { ...EMPTY_RX_ITEM, medicine_name: `${m.medicine_name} ${m.strength}`.trim() }];
                            });
                          }}
                        >
                          Use
                        </button>
                      </div>
                    ))}

                  <label className="field">
                    <span>Diagnosis *</span>
                    <input
                      required
                      value={diagnosis}
                      onChange={(e) => setDiagnosis(e.target.value)}
                      placeholder="e.g. Seasonal viral fever"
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

                  <button
                    type="button"
                    className="manual-link"
                    style={{ marginBottom: 12 }}
                    onClick={() => setRxCustomOpen((v) => !v)}
                  >
                    + Medicine not in database? Add manually
                  </button>
                  {rxCustomOpen && (
                    <div className="custom-med">
                      <div>
                        <b>Custom medicine entry</b>
                        <Badge tone="amber">Manual verification required</Badge>
                      </div>
                      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                        Enter any custom medicine directly into the medicine fields above — pharmacists will review it when fulfilling the order.
                      </p>
                    </div>
                  )}

                  <div className="form-grid" style={{ marginTop: 8 }}>
                    <label className="field">
                      <span>Next visit (optional)</span>
                      <input value={nextVisit} onChange={(e) => setNextVisit(e.target.value)} placeholder="e.g. 12 June 2027, 10:30 AM" />
                    </label>
                    <label className="field">
                      <span>Clinical notes</span>
                      <input value={rxNotes} onChange={(e) => setRxNotes(e.target.value)} placeholder="Follow-up instructions" />
                    </label>
                  </div>
                </div>
                <div className="modal-foot">
                  <span><Icon name="shield" size={15} /> Digitally signed by {user.full_name}</span>
                  <button type="button" className="btn secondary" onClick={() => setRxModalOpen(false)}>Save draft</button>
                  <button className="btn primary" disabled={submitting}>
                    {submitting ? 'Sending…' : 'Send prescription'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

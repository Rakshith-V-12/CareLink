import { FormEvent, useCallback, useEffect, useReducer, useState } from 'react';
import QRCode from 'qrcode';
import {
  EkgPulseLine,
  fireConfetti,
  MoreMenu,
  OnboardingChecklist,
  ShimmerSkeleton,
  TiltCard,
} from './MotionPrimitives';
import { OrderStatusStepper, PatientVitalsWidget } from './HealthAnalyticsWidgets';
import {
  addFamilyMemberApi,
  Appointment,
  AuthUser,
  bookAppointmentApi,
  browseMedicinesApi,
  ConsentRequest,
  createAlarmApi,
  deleteAlarmApi,
  deleteFamilyMemberApi,
  DoctorSummary,
  FamilyMember,
  getDoctorByIdApi,
  getOrderByIdApi,
  getProfileApi,
  listAlarmsApi,
  listAppointmentsApi,
  listConsentRequestsApi,
  listDoctorsApi,
  listFamilyApi,
  listOrdersApi,
  listPrescriptionsApi,
  MedicationAlarm,
  MedicineListing,
  MedicineOrder,
  placeOrderApi,
  Prescription,
  respondConsentRequestApi,
  toggleAlarmApi,
  updateAppointmentStatusApi,
  updateProfileApi,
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

export const PATIENT_NAV = [
  { label: 'Home', icon: 'home' },
  { label: 'Book appointment', icon: 'calendar' },
  { label: 'My appointments', icon: 'activity' },
  { label: 'Medicine alarms', icon: 'pill' },
  { label: 'Prescriptions', icon: 'file' },
  { label: 'Order medicines', icon: 'box' },
  { label: 'My orders', icon: 'truck' },
  { label: 'Family circle', icon: 'users' },
  { label: 'Emergency card', icon: 'emergency' },
  { label: 'My profile', icon: 'settings' },
];

type CartMap = Record<number, { item: MedicineListing; quantity: number }>;

interface CartState {
  items: CartMap;
  validationError: string | null;
}

type CartAction =
  | { type: 'update'; med: MedicineListing; delta: number }
  | { type: 'clear' };

const INITIAL_CART_STATE: CartState = { items: {}, validationError: null };

function cartReducer(state: CartState, action: CartAction): CartState {
  if (action.type === 'clear') {
    return INITIAL_CART_STATE;
  }
  const { med, delta } = action;
  const existingEntries = Object.values(state.items);
  if (existingEntries.length > 0 && existingEntries[0].item.pharmacy_id !== med.pharmacy_id && delta > 0) {
    return {
      items: state.items,
      validationError: 'Each order must be placed with one pharmacy at a time. Clear your cart first to switch pharmacies.',
    };
  }
  const current = state.items[med.inventory_id]?.quantity || 0;
  const nextQty = Math.min(med.stock_quantity, Math.max(0, current + delta));
  const copy = { ...state.items };
  if (nextQty === 0) delete copy[med.inventory_id];
  else copy[med.inventory_id] = { item: med, quantity: nextQty };
  return { items: copy, validationError: null };
}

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
  const { t } = useI18n();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [orders, setOrders] = useState<MedicineOrder[]>([]);
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [medicines, setMedicines] = useState<MedicineListing[]>([]);
  const [consentRequests, setConsentRequests] = useState<ConsentRequest[]>([]);
  const [busyConsentId, setBusyConsentId] = useState<number | null>(null);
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
  const [cartState, dispatchCart] = useReducer(cartReducer, INITIAL_CART_STATE);
  const cart = cartState.items;
  const [orderPrescriptionId, setOrderPrescriptionId] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Persistent MySQL Family Circle, Medicine Alarms, Allergies, Real QR, Cost estimator
  const [familyRows, setFamilyRows] = useState<FamilyMember[]>([]);
  const [activeMember, setActiveMember] = useState(`${user.full_name} (Me)`);
  const [newFamName, setNewFamName] = useState('');
  const [newFamRel, setNewFamRel] = useState('Parent');
  const [newFamBg, setNewFamBg] = useState('O+');

  const [dbAlarms, setDbAlarms] = useState<MedicationAlarm[]>([]);
  const [newAlarmName, setNewAlarmName] = useState('');
  const [newAlarmTime, setNewAlarmTime] = useState('8:00');
  const [newAlarmPeriod, setNewAlarmPeriod] = useState<'AM' | 'PM'>('AM');
  const [newAlarmNote, setNewAlarmNote] = useState('1 tablet · After meal');

  const [allergies, setAllergies] = useState('');
  const [savingAllergies, setSavingAllergies] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [emergencyCardFlipped, setEmergencyCardFlipped] = useState(false);
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appts, prescs, ords, docs, meds, prof, consents, alarms, family] = await Promise.all([
        listAppointmentsApi(),
        listPrescriptionsApi(),
        listOrdersApi(),
        listDoctorsApi(),
        browseMedicinesApi(),
        getProfileApi('patient'),
        listConsentRequestsApi().catch(() => [] as ConsentRequest[]),
        listAlarmsApi().catch(() => [] as MedicationAlarm[]),
        listFamilyApi().catch(() => [] as FamilyMember[]),
      ]);
      setAppointments(appts);
      setPrescriptions(prescs);
      setOrders(ords);
      setDoctors(docs);
      setMedicines(meds);
      setPatientProfile(prof.profile);
      setConsentRequests(consents);
      setDbAlarms(alarms);
      setFamilyRows(family);
      setAllergies(prof.profile?.allergies || '');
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

  const emergencyPatientId = patientProfile?.id || user.profile_id || null;
  const emergencyCardUrl = emergencyPatientId
    ? `${window.location.origin}/emergency/${emergencyPatientId}`
    : '';

  // Generate a high-contrast, universally scannable QR code pointing to the public emergency card URL
  useEffect(() => {
    if (!emergencyCardUrl) {
      setQrDataUrl('');
      return;
    }

    QRCode.toDataURL(emergencyCardUrl, {
      width: 320,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [emergencyCardUrl]);

  async function handleSaveAllergies() {
    setSavingAllergies(true);
    setError(null);
    setNotice('');
    try {
      await updateProfileApi('patient', { allergies: allergies.trim() || null });
      setNotice('Allergies saved to MySQL (synced with Emergency Card & Doctor view).');
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setSavingAllergies(false);
    }
  }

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
      fireConfetti();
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

  async function handleConsentDecision(requestId: number, status: 'approved' | 'denied') {
    setBusyConsentId(requestId);
    setError(null);
    setNotice('');
    try {
      await respondConsentRequestApi(requestId, status);
      setNotice(status === 'approved' ? 'Access granted for 24 hours.' : 'Access request denied.');
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyConsentId(null);
    }
  }

  function escapeHtml(val: unknown): string {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function printPrescription(rx: Prescription) {
    const win = window.open('', '_blank', 'width=760,height=640');
    if (!win) return;
    const rows = rx.items
      .map(
        (it) =>
          `<tr><td>${escapeHtml(it.medicine_name)}</td><td>${escapeHtml(it.dosage_instructions)}</td><td>${escapeHtml(it.frequency)}</td><td>${escapeHtml(it.duration)}</td><td>${escapeHtml(it.quantity)}</td></tr>`
      )
      .join('');
    win.document.write(`<!doctype html><html><head><title>CareLink Prescription #${escapeHtml(rx.id)}</title><style>body{font-family:Inter,Arial,sans-serif;padding:28px;color:#18353d}h1{color:#0b3c49;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #dfe9e7;padding:8px 10px;text-align:left;font-size:13px}th{background:#f5f9f8}</style></head><body><h1>CareLink Digital Prescription #${escapeHtml(rx.id)}</h1><p><b>Doctor:</b> ${escapeHtml(rx.doctor_name)} (${escapeHtml(rx.doctor_specialization)})<br/><b>Patient:</b> ${escapeHtml(rx.patient_name)}<br/><b>Date:</b> ${escapeHtml(formatDateTime(rx.created_at))}<br/><b>Diagnosis:</b> ${escapeHtml(rx.diagnosis)}</p>${rx.notes ? `<p><b>Notes:</b> ${escapeHtml(rx.notes)}</p>` : ''}<table><thead><tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Qty</th></tr></thead><tbody>${rows}</tbody></table></body></html>`);
    win.document.close();
    win.print();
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
    dispatchCart({ type: 'update', med, delta });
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
      dispatchCart({ type: 'clear' });
      setOrderPrescriptionId('');
      setOrderNotes('');
      setNotice('Medicine order placed! Pharmacy stock has been updated.');
      fireConfetti();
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

  const familyMembers = [
    { id: 0, member_name: `${user.full_name} (Me)`, relationship: 'Self', blood_group: patientProfile?.blood_group || '—' },
    ...familyRows,
  ];

  const takenCount = dbAlarms.filter((a) => a.is_taken).length;

  const avgDoctorFee =
    doctors.length > 0
      ? doctors.reduce((s, d) => s + Number(d.consultation_fee), 0) / doctors.length
      : 300;
  const avgMedPrice =
    medicines.length > 0
      ? medicines.reduce((s, m) => s + Number(m.unit_price), 0) / medicines.length
      : 50;

  return (
    <>
      <ErrorAlert error={error ?? cartState.validationError} />
      {notice && <div className="alert success">{notice}</div>}

      {activeTab === 'Home' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">{t('Patient portal')}</p>
              <h1>{t('Your family’s health, all in one place')}</h1>
              <p>Live overview of CareLink appointments, medicine alarms, prescriptions, and orders.</p>
            </div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="member-switch">
                <span>Managing care for</span>
                <select value={activeMember} onChange={(e) => setActiveMember(e.target.value)}>
                  {familyMembers.map((m) => (
                    <option key={m.id} value={m.member_name}>{m.member_name}</option>
                  ))}
                </select>
              </div>
              <button className="btn primary" onClick={() => setActiveTab('Book appointment')}>
                {t('+ Book appointment')}
              </button>
            </div>
          </section>

          <div className="stats">
            <StatCard
              icon="pill"
              tone="teal"
              label={t('Medicines today')}
              value={`${dbAlarms.length} doses`}
              meta={`${takenCount} marked taken`}
            />
            <StatCard
              icon="calendar"
              tone="blue"
              label={t('Upcoming appointments')}
              value={upcomingAppts.length}
              meta={`${appointments.length} total booked`}
            />
            <StatCard
              icon="activity"
              tone="amber"
              label={t('Daily steps')}
              value="6,428"
              meta="80% of daily goal"
            />
            <StatCard
              icon="users"
              tone="purple"
              label={t('Family circle')}
              value={`${familyMembers.length} member${familyMembers.length > 1 ? 's' : ''}`}
              meta={`${orders.length} orders · ${prescriptions.length} Rx`}
            />
          </div>

          <OnboardingChecklist
            title="Complete your CareLink health profile"
            subtitle="Set up your emergency details, reminders, and first consultation"
            steps={[
              {
                id: 'profile',
                label: 'Add blood group & emergency contact',
                done: Boolean(patientProfile?.blood_group && patientProfile?.emergency_contact),
                onAction: () => setActiveTab('My profile'),
              },
              {
                id: 'allergies',
                label: 'Record known allergies for Emergency QR',
                done: Boolean(allergies && allergies.trim()),
                onAction: () => setActiveTab('Emergency card'),
              },
              {
                id: 'alarm',
                label: 'Schedule a medicine alarm',
                done: dbAlarms.length > 0,
                onAction: () => setActiveTab('Medicine alarms'),
              },
              {
                id: 'appt',
                label: 'Book your first doctor visit',
                done: appointments.length > 0,
                onAction: () => setActiveTab('Book appointment'),
              },
            ]}
          />

          <PatientVitalsWidget
            userId={user.id}
            takenAlarms={dbAlarms.filter((a) => a.is_taken).length}
            totalAlarms={dbAlarms.length}
          />

          <div className="patient-grid">
            <section className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">Today&apos;s care plan</p>
                  <h2>{t('Medicine alarms')}</h2>
                </div>
                <button className="text-button" onClick={() => setActiveTab('Medicine alarms')}>
                  {t('View all')} <Icon name="chevron" size={15} />
                </button>
              </div>
              {loading ? (
                <ShimmerSkeleton rows={3} />
              ) : dbAlarms.length === 0 ? (
                <p className="muted">No medicine alarms scheduled yet. Add one in the Medicine alarms tab.</p>
              ) : (
                dbAlarms.slice(0, 3).map((al) => (
                  <div className={`medicine-row ${al.is_taken ? 'completed' : ''}`} key={al.id}>
                    <div className="time"><b>{al.alarm_time}</b><small>{al.period}</small></div>
                    <CircleIcon name={al.is_taken ? 'check' : 'pill'} tone="teal" />
                    <div className="grow">
                      <b>{al.medicine_name}</b>
                      <span>{al.dosage_note}</span>
                    </div>
                    <Badge tone={al.is_taken ? 'teal' : 'amber'}>{al.is_taken ? 'Taken' : 'Due soon'}</Badge>
                    {!al.is_taken && (
                      <button
                        className="btn small primary"
                        onClick={async () => {
                          await toggleAlarmApi(al.id, true);
                          await loadAll();
                        }}
                      >
                        {t('Mark taken')}
                      </button>
                    )}
                  </div>
                ))
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">Coming up</p>
                  <h2>{t('Next appointment')}</h2>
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
                  <div className="button-row" style={{ alignItems: 'center' }}>
                    <button className="btn primary small" onClick={() => setActiveTab('My appointments')}>
                      View details
                    </button>
                    <MoreMenu
                      items={[
                        {
                          label: 'Reschedule visit',
                          onClick: () => {
                            const doc = doctors.find((d) => d.doctor_id === nextAppt.doctor_id);
                            if (doc) {
                              setBookingDoctor(doc);
                              const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
                              tomorrow.setMinutes(0, 0, 0);
                              setBookingDateTime(tomorrow.toISOString().slice(0, 16));
                            } else {
                              setActiveTab('Book appointment');
                            }
                          },
                        },
                        {
                          label: busyApptId === nextAppt.id ? 'Cancelling…' : 'Cancel appointment',
                          danger: true,
                          disabled: busyApptId === nextAppt.id,
                          onClick: () => handleCancelAppointment(nextAppt.id),
                        },
                      ]}
                    />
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
                Allergy: {allergies} · Contact: {patientProfile?.emergency_contact || 'Not set yet'}
              </p>
              <button onClick={() => setActiveTab('Emergency card')}>
                Open emergency details <Icon name="chevron" />
              </button>
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <p className="eyebrow">Shortcuts</p>
                  <h2>{t('Quick actions')}</h2>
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
                <button onClick={() => setActiveTab('Family circle')}>
                  <CircleIcon name="users" tone="amber" />
                  <span><b>Add family member</b><small>Manage care together</small></span>
                  <Icon name="chevron" />
                </button>
                <button onClick={() => setCostModalOpen(true)}>
                  <CircleIcon name="chart" tone="purple" />
                  <span><b>Estimate costs</b><small>Plan treatment expenses</small></span>
                  <Icon name="chevron" />
                </button>
              </div>
            </section>
          </div>

          <div className="privacy-strip">
            <Icon name="lock" />
            <div>
              <b>Your records are private</b>
              <span>Only you and the doctors/pharmacies you explicitly allow can view your health records.</span>
            </div>
            <button type="button" className="text-button" onClick={() => setActiveTab('My profile')}>
              Manage access
            </button>
          </div>

          {consentRequests.filter((c) => c.status === 'pending').length > 0 && (
            <section className="card" style={{ marginTop: 20 }}>
              <div className="card-head">
                <div>
                  <p className="eyebrow">Doctor access requests</p>
                  <h2>Pending medical history consent</h2>
                </div>
                <Badge tone="amber">{consentRequests.filter((c) => c.status === 'pending').length} pending</Badge>
              </div>
              {consentRequests
                .filter((c) => c.status === 'pending')
                .map((req) => (
                  <div className="prescription-row" key={req.id}>
                    <CircleIcon name="shield" tone="blue" />
                    <div>
                      <b>{req.doctor_name} ({req.doctor_specialization})</b>
                      <small>Reason: {req.reason}</small>
                    </div>
                    <button
                      type="button"
                      className="btn primary small"
                      disabled={busyConsentId === req.id}
                      onClick={() => handleConsentDecision(req.id, 'approved')}
                    >
                      Approve (24h)
                    </button>
                    <button
                      type="button"
                      className="btn danger small"
                      disabled={busyConsentId === req.id}
                      onClick={() => handleConsentDecision(req.id, 'denied')}
                    >
                      Deny
                    </button>
                  </div>
                ))}
            </section>
          )}
        </>
      )}

      {activeTab === 'Medicine alarms' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Daily care plan (synced with MySQL)</p>
              <h1>{t('Medicine alarms')}</h1>
              <p>Scheduled doses persist across refreshes and devices.</p>
            </div>
          </section>

          <section className="card" style={{ marginBottom: 20 }}>
            {dbAlarms.length === 0 ? (
              <p className="muted">No alarms added yet. Create your first reminder below.</p>
            ) : (
              dbAlarms.map((al) => (
                <div className={`medicine-row ${al.is_taken ? 'completed' : ''}`} key={al.id}>
                  <div className="time"><b>{al.alarm_time}</b><small>{al.period}</small></div>
                  <CircleIcon name={al.is_taken ? 'check' : 'pill'} tone="teal" />
                  <div className="grow">
                    <b>{al.medicine_name}</b>
                    <span>{al.dosage_note}</span>
                  </div>
                  <Badge tone={al.is_taken ? 'teal' : 'amber'}>{al.is_taken ? 'Taken' : 'Scheduled'}</Badge>
                  <button
                    className={`btn small ${al.is_taken ? 'secondary' : 'primary'}`}
                    onClick={async () => {
                      await toggleAlarmApi(al.id, !al.is_taken);
                      await loadAll();
                    }}
                  >
                    {al.is_taken ? 'Undo' : t('Mark taken')}
                  </button>
                  <button
                    className="table-action danger"
                    onClick={async () => {
                      await deleteAlarmApi(al.id);
                      await loadAll();
                    }}
                  >
                    Delete
                  </button>
                </div>
              ))
            )}
          </section>

          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newAlarmName.trim()) return;
              setError(null);
              try {
                await createAlarmApi({
                  medicine_name: newAlarmName.trim(),
                  dosage_note: newAlarmNote.trim(),
                  alarm_time: newAlarmTime.trim(),
                  period: newAlarmPeriod,
                });
                setNewAlarmName('');
                setNotice('Medicine alarm saved to MySQL.');
                await loadAll();
              } catch (err) {
                setError(err);
              }
            }}
          >
            <h3>+ Add medicine reminder</h3>
            <div className="form-grid">
              <label className="field">
                <span>Medicine name *</span>
                <input required value={newAlarmName} onChange={(e) => setNewAlarmName(e.target.value)} placeholder="e.g. Vitamin C 500mg" />
              </label>
              <label className="field">
                <span>Instructions</span>
                <input value={newAlarmNote} onChange={(e) => setNewAlarmNote(e.target.value)} placeholder="1 tablet · After meal" />
              </label>
              <label className="field">
                <span>Time</span>
                <input value={newAlarmTime} onChange={(e) => setNewAlarmTime(e.target.value)} placeholder="8:00" />
              </label>
              <label className="field">
                <span>AM / PM</span>
                <select value={newAlarmPeriod} onChange={(e) => setNewAlarmPeriod(e.target.value as 'AM' | 'PM')}>
                  <option value="AM">AM</option>
                  <option value="PM">PM</option>
                </select>
              </label>
            </div>
            <button className="btn primary small">Save reminder</button>
          </form>
        </>
      )}

      {activeTab === 'Family circle' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Connected care (synced with MySQL)</p>
              <h1>{t('Family circle')}</h1>
              <p>Manage care profiles for family members from one CareLink portal.</p>
            </div>
          </section>
          <div className="cards-grid" style={{ marginBottom: 20 }}>
            {familyMembers.map((m) => (
              <article className="card" key={m.id}>
                <div className="doctor" style={{ marginTop: 0 }}>
                  <span>{initials(m.member_name)}</span>
                  <div>
                    <h3>{m.member_name}</h3>
                    <p>{m.relationship} · Blood group {m.blood_group || '—'}</p>
                  </div>
                </div>
                <div className="button-row">
                  <button
                    className={`btn small ${activeMember === m.member_name ? 'primary' : 'secondary'}`}
                    style={{ flex: 1 }}
                    onClick={() => setActiveMember(m.member_name)}
                  >
                    {activeMember === m.member_name ? 'Active profile' : 'Switch to member'}
                  </button>
                  {m.id !== 0 && (
                    <button
                      className="btn danger small"
                      onClick={async () => {
                        await deleteFamilyMemberApi(m.id);
                        await loadAll();
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          <form
            className="card"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newFamName.trim()) return;
              setError(null);
              try {
                await addFamilyMemberApi({
                  member_name: newFamName.trim(),
                  relationship: newFamRel,
                  blood_group: newFamBg,
                });
                setNewFamName('');
                setNotice('Family member saved to MySQL.');
                await loadAll();
              } catch (err) {
                setError(err);
              }
            }}
          >
            <h3>+ Add family member</h3>
            <div className="form-grid">
              <label className="field">
                <span>Name *</span>
                <input required value={newFamName} onChange={(e) => setNewFamName(e.target.value)} placeholder="e.g. Rohan Sharma" />
              </label>
              <label className="field">
                <span>Relationship</span>
                <select value={newFamRel} onChange={(e) => setNewFamRel(e.target.value)}>
                  <option value="Parent">Parent</option>
                  <option value="Spouse">Spouse</option>
                  <option value="Child">Child</option>
                  <option value="Sibling">Sibling</option>
                </select>
              </label>
              <label className="field">
                <span>Blood group</span>
                <select value={newFamBg} onChange={(e) => setNewFamBg(e.target.value)}>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
              </label>
            </div>
            <button className="btn primary small">Save to family circle</button>
          </form>
        </>
      )}

      {activeTab === 'Emergency card' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Quick medical access</p>
              <h1>{t('Emergency Card')}</h1>
              <p>Scan the QR code below with any phone camera to read critical emergency details.</p>
            </div>
          </section>
          <div className="patient-grid">
            <div className="flip-scene">
              <div className={`flip-inner ${emergencyCardFlipped ? 'is-flipped' : ''}`}>
                <div className="flip-face">
                  <TiltCard maxTilt={5} className="holo-foil" style={{ borderRadius: 16 }}>
                    <section className="emergency-card">
                      <div>
                        <p>CARELINK EMERGENCY ID</p>
                        <h2>{user.full_name}</h2>
                        <span><b>{patientProfile?.blood_group || 'Not set'}</b> Blood group</span>
                        <div style={{ marginTop: 8, maxWidth: 180 }}>
                          <EkgPulseLine height={20} />
                        </div>
                      </div>
              <div
                style={{
                  background: '#ffffff',
                  padding: 8,
                  borderRadius: 12,
                  boxShadow: '0 6px 20px rgba(0,0,0,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Scan with any phone camera or QR scanner"
              >
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Scannable CareLink Emergency QR Code"
                    width={176}
                    height={176}
                    style={{ display: 'block', imageRendering: 'pixelated' }}
                  />
                ) : (
                  <CircleIcon name="emergency" tone="coral" />
                )}
              </div>
              <p>
                <b>Known Allergies:</b> {allergies || 'None recorded'}<br />
                <b>Emergency Contact:</b> {patientProfile?.emergency_contact || 'Not set'}<br />
                <b>Address:</b> {patientProfile?.address || 'Not set'}
              </p>
                      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                        <button type="button" style={{ flex: 1 }} onClick={() => window.print()}>
                          Print / Save Card <Icon name="chevron" />
                        </button>
                        <button
                          type="button"
                          style={{ flex: '0 0 auto', padding: '0 14px' }}
                          onClick={() => setEmergencyCardFlipped(true)}
                          title="Flip card to view responder protocol"
                        >
                          Flip ↻
                        </button>
                      </div>
                    </section>
                  </TiltCard>
                </div>
                <div className="flip-face flip-back">
                  <div>
                    <p className="eyebrow light" style={{ marginBottom: 6 }}>FIRST RESPONDER PROTOCOL</p>
                    <h3 style={{ color: '#ffffff', marginBottom: 10 }}>CareLink Verified ID #{emergencyPatientId || '—'}</h3>
                    <p style={{ fontSize: 13, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
                      • Point any smartphone camera at the front QR code to view live allergies &amp; contact details without logging in.<br />
                      • Dial <b>108</b> / <b>112</b> for ambulance dispatch.<br />
                      • Emergency Contact: <b>{patientProfile?.emergency_contact || 'Not set'}</b>
                    </p>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                    <span style={{ fontSize: 11, color: '#5eead4', fontFamily: 'var(--font-mono)' }}>LIVE MYSQL SYNC</span>
                    <button
                      type="button"
                      className="btn primary small"
                      onClick={() => setEmergencyCardFlipped(false)}
                    >
                      ← Back to QR
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <section className="card">
              <h3>Update known allergies (saved in MySQL)</h3>
              <label className="field">
                <span>Allergies / medical alerts</span>
                <input value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="e.g. Penicillin, Peanuts" />
              </label>
              <div className="button-row">
                <button type="button" className="btn primary small" disabled={savingAllergies} onClick={handleSaveAllergies}>
                  {savingAllergies ? 'Saving…' : 'Save allergies'}
                </button>
                <button type="button" className="btn secondary small" onClick={() => setActiveTab('My profile')}>
                  Edit full profile
                </button>
              </div>
              {emergencyCardUrl && (
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                  <p className="eyebrow" style={{ marginBottom: 6 }}>Live Scannable QR Link</p>
                  <p className="muted" style={{ fontSize: 12, marginTop: 0, wordBreak: 'break-all' }}>
                    {emergencyCardUrl}
                  </p>
                  <div className="button-row" style={{ flexWrap: 'wrap' }}>
                    <a
                      href={emergencyCardUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn secondary small"
                      style={{ textDecoration: 'none' }}
                    >
                      Open live emergency card
                    </a>
                    <button
                      type="button"
                      className="btn secondary small"
                      onClick={() => {
                        navigator.clipboard?.writeText(emergencyCardUrl);
                        setNotice('Emergency card link copied to clipboard.');
                      }}
                    >
                      Copy link
                    </button>
                    {qrDataUrl && (
                      <a
                        href={qrDataUrl}
                        download={`carelink-emergency-qr-${emergencyPatientId}.png`}
                        className="btn secondary small"
                        style={{ textDecoration: 'none' }}
                      >
                        Download QR PNG
                      </a>
                    )}
                  </div>
                </div>
              )}
              <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
                Anyone scanning this QR code with any phone camera or QR scanner opens your live CareLink Emergency Medical Card — no login required.
              </p>
            </section>
          </div>
        </>
      )}

      {activeTab === 'Book appointment' && (
        <>
          <section className="welcome">
            <div>
              <p className="eyebrow">Doctor discovery</p>
              <h1>{t('Browse & book a doctor')}</h1>
              <p>Choose from active CareLink doctors and reserve an available time slot.</p>
            </div>
          </section>

          <div className="table-tools" style={{ padding: '0 0 18px', flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
            <div className="search">
              <Icon name="search" size={18} />
              <input
                value={doctorSearch}
                onChange={(e) => setDoctorSearch(e.target.value)}
                placeholder="Search by doctor name, specialization, or qualification…"
              />
            </div>
            <div className="filter-pills">
              <button
                type="button"
                className={`filter-pill ${doctorSearch === '' ? 'active' : ''}`}
                onClick={() => setDoctorSearch('')}
              >
                All ({doctors.length})
              </button>
              {Array.from(new Set(doctors.map((d) => d.specialization).filter(Boolean))).slice(0, 6).map((spec) => (
                <button
                  key={spec}
                  type="button"
                  className={`filter-pill ${doctorSearch.toLowerCase() === spec.toLowerCase() ? 'active' : ''}`}
                  onClick={() => setDoctorSearch(doctorSearch.toLowerCase() === spec.toLowerCase() ? '' : spec)}
                >
                  {spec}
                </button>
              ))}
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
              <h1>{t('My appointments')}</h1>
              <p>Track appointment statuses or cancel pending and confirmed bookings.</p>
            </div>
            <button className="btn primary" onClick={() => setActiveTab('Book appointment')}>
              + Book appointment
            </button>
          </section>

          <section className="card table-card">
            <div className="table-tools">
              <div className="filter-pills">
                {[
                  { key: '', label: 'All' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'confirmed', label: 'Confirmed' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'cancelled', label: 'Cancelled' },
                ].map((s) => {
                  const cnt = s.key
                    ? appointments.filter((a) => a.status === s.key).length
                    : appointments.length;
                  return (
                    <button
                      key={s.key || 'all'}
                      type="button"
                      className={`filter-pill ${apptFilter === s.key ? 'active' : ''}`}
                      onClick={() => setApptFilter(s.key)}
                    >
                      <span>{s.label}</span>
                      <span style={{ opacity: 0.8 }}>({cnt})</span>
                    </button>
                  );
                })}
              </div>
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
              <h1>{t('My prescriptions')}</h1>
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
                  <div className="button-row" style={{ marginTop: 12 }}>
                    <button type="button" className="btn secondary small" onClick={() => printPrescription(rx)}>
                      {t('Print prescription')}
                    </button>
                  </div>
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
              <h1>{t('Order medicines')}</h1>
              <p>Browse live pharmacy inventory and place orders with real-time stock verification.</p>
            </div>
          </section>

          <section className="card table-card">
            <div className="table-tools" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
              <div className="search">
                <Icon name="search" size={18} />
                <input
                  value={medSearch}
                  onChange={(e) => setMedSearch(e.target.value)}
                  placeholder="Search medicine, generic name, category, or pharmacy…"
                />
              </div>
              <div className="filter-pills">
                <button
                  type="button"
                  className={`filter-pill ${medSearch === '' ? 'active' : ''}`}
                  onClick={() => setMedSearch('')}
                >
                  All ({medicines.length})
                </button>
                {Array.from(new Set(medicines.map((m) => m.category).filter((c): c is string => Boolean(c))))
                  .slice(0, 6)
                  .map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`filter-pill ${medSearch.toLowerCase() === cat.toLowerCase() ? 'active' : ''}`}
                      onClick={() => setMedSearch(medSearch.toLowerCase() === cat.toLowerCase() ? '' : cat)}
                    >
                      {cat}
                    </button>
                  ))}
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
                <button type="button" className="btn secondary small" onClick={() => dispatchCart({ type: 'clear' })}>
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
              <h1>{t('My medicine orders')}</h1>
              <p>Live status updates from the fulfilling pharmacy.</p>
            </div>
            <button className="btn primary" onClick={() => setActiveTab('Order medicines')}>
              + New order
            </button>
          </section>

          <section className="card table-card">
            <div className="table-tools">
              <div className="filter-pills">
                {[
                  { key: '', label: 'All' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'confirmed', label: 'Confirmed' },
                  { key: 'preparing', label: 'Preparing' },
                  { key: 'ready', label: 'Ready' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'cancelled', label: 'Cancelled' },
                ].map((s) => {
                  const cnt = s.key
                    ? orders.filter((o) => o.status === s.key).length
                    : orders.length;
                  return (
                    <button
                      key={s.key || 'all'}
                      type="button"
                      className={`filter-pill ${orderStatusFilter === s.key ? 'active' : ''}`}
                      onClick={() => setOrderStatusFilter(s.key)}
                    >
                      <span>{s.label}</span>
                      <span style={{ opacity: 0.8 }}>({cnt})</span>
                    </button>
                  );
                })}
              </div>
            </div>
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
                  {orders
                    .filter((o) => !orderStatusFilter || o.status === orderStatusFilter)
                    .map((o) => (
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
              <OrderStatusStepper status={viewingOrder.status} />
              <p style={{ marginTop: 14 }}><b>Delivery address:</b> {viewingOrder.delivery_address || 'Not specified'}</p>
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

      {costModalOpen && (
        <div className="modal-backdrop" onClick={() => setCostModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Treatment planner</p>
                <h2>Estimate care costs</h2>
                <span>Calculated from live CareLink doctor fees and pharmacy prices</span>
              </div>
              <button type="button" onClick={() => setCostModalOpen(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="medicine-row">
                <CircleIcon name="calendar" tone="teal" />
                <div className="grow"><b>Average consultation fee</b><span>Across {doctors.length} active CareLink doctor(s)</span></div>
                <b>₹{avgDoctorFee.toFixed(2)}</b>
              </div>
              <div className="medicine-row">
                <CircleIcon name="pill" tone="blue" />
                <div className="grow"><b>Average medicine pack price</b><span>Across {medicines.length} in-stock pharmacy item(s)</span></div>
                <b>₹{avgMedPrice.toFixed(2)}</b>
              </div>
              <div className="medicine-row">
                <CircleIcon name="chart" tone="purple" />
                <div className="grow"><b>Estimated visit + 2 medicines</b><span>Approximate out-of-pocket total</span></div>
                <b>₹{(avgDoctorFee + avgMedPrice * 2).toFixed(2)}</b>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn primary" onClick={() => setCostModalOpen(false)}>Done</button>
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

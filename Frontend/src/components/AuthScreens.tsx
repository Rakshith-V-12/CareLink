import { FormEvent, useState } from 'react';
import { AuthUser, BackendRole, loginApi, registerApi, setStoredToken } from '../api/client';
import { ErrorAlert, Icon, Logo } from './UI';

const ROLE_META: Record<BackendRole, { label: string; emailPlaceholder: string }> = {
  patient: { label: 'Patient', emailPlaceholder: 'patient@example.com' },
  doctor: { label: 'Doctor', emailPlaceholder: 'doctor@example.com' },
  pharmacist: { label: 'Pharmacy', emailPlaceholder: 'pharmacist@example.com' },
};

export function LoginScreen({
  onAuthenticated,
  onGoRegister,
  sessionNotice = '',
}: {
  onAuthenticated: (user: AuthUser) => void;
  onGoRegister: (role: BackendRole) => void;
  sessionNotice?: string;
}) {
  const [selectedRole, setSelectedRole] = useState<BackendRole>('patient');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await loginApi(email, password);
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-art">
        <Logo light />
        <div className="auth-message">
          <p className="eyebrow light">Healthcare, connected</p>
          <h1>One stop for your family&apos;s health.</h1>
          <p>
            Appointments, medicines and medical records — safely connected for everyone you care for.
          </p>
        </div>
        <div className="network-art" aria-hidden="true">
          <span className="network-center">
            <Icon name="heart" size={31} />
          </span>
          <span className="node n1"><Icon name="users" /></span>
          <span className="node n2"><Icon name="pill" /></span>
          <span className="node n3"><Icon name="calendar" /></span>
          <i className="line l1" />
          <i className="line l2" />
          <i className="line l3" />
        </div>
        <p className="auth-foot">
          <Icon name="shield" size={16} /> Protected by role-based access and encryption
        </p>
      </section>

      <section className="auth-form-area">
        <div className="mobile-logo"><Logo /></div>
        <div className="auth-form">
          <p className="eyebrow">Welcome to CareLink</p>
          <h2>Sign in to your account</h2>
          <p className="muted">Select your portal or sign in with your CareLink email and password.</p>

          <div className="role-tabs" role="tablist">
            {(['patient', 'doctor', 'pharmacist'] as BackendRole[]).map((r) => (
              <button
                type="button"
                key={r}
                className={selectedRole === r ? 'active' : ''}
                onClick={() => setSelectedRole(r)}
              >
                {ROLE_META[r].label}
              </button>
            ))}
          </div>

          {sessionNotice && <div className="alert error" role="alert">{sessionNotice}</div>}
          <ErrorAlert error={error} />

          <form onSubmit={handleSubmit}>
            <label className="field">
              <span>Email address</span>
              <div className="input-wrap">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={ROLE_META[selectedRole].emailPlaceholder}
                />
              </div>
            </label>

            <label className="field">
              <span>Password</span>
              <div className="input-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  <Icon name="eye" size={18} />
                </button>
              </div>
            </label>

            <button className="btn primary full" disabled={loading}>
              {loading ? 'Signing in…' : 'Log in securely'} {!loading && <Icon name="chevron" size={18} />}
            </button>
          </form>

          <p className="register-link">
            New to CareLink?{' '}
            <button type="button" onClick={() => onGoRegister(selectedRole)}>
              Create a {ROLE_META[selectedRole].label.toLowerCase()} account
            </button>
          </p>

          <p className="privacy">
            <Icon name="lock" size={15} /> Your health data is private. Access is role-based and encrypted.
          </p>
        </div>
      </section>
    </main>
  );
}

export function RegisterScreen({
  initialRole,
  onBackToLogin,
  onAuthenticated,
}: {
  initialRole: BackendRole;
  onBackToLogin: () => void;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [role, setRole] = useState<BackendRole>(initialRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Role-specific fields
  const [specialization, setSpecialization] = useState('');
  const [qualification, setQualification] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [consultationFee, setConsultationFee] = useState('300');

  const [bloodGroup, setBloodGroup] = useState('');
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  const [pharmacyName, setPharmacyName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [contactNumber, setContactNumber] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const profile: Record<string, unknown> = {};
      if (role === 'doctor') {
        profile.specialization = specialization;
        profile.qualification = qualification;
        profile.experience_years = Number(experienceYears || 0);
        profile.consultation_fee = Number(consultationFee || 0);
      } else if (role === 'patient') {
        if (dob) profile.date_of_birth = dob;
        if (gender) profile.gender = gender;
        if (bloodGroup) profile.blood_group = bloodGroup;
        if (address) profile.address = address;
        if (emergencyContact) profile.emergency_contact = emergencyContact;
      } else {
        profile.pharmacy_name = pharmacyName;
        if (licenseNumber) profile.license_number = licenseNumber;
        if (address) profile.address = address;
        if (contactNumber) profile.contact_number = contactNumber;
      }

      await registerApi({
        full_name: fullName,
        email,
        password,
        phone: phone || null,
        role,
        profile,
      });

      const loginRes = await loginApi(email, password);
      setStoredToken(loginRes.token);
      onAuthenticated(loginRes.user);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="simple-page">
      <div className="register-card">
        <Logo />
        <button type="button" className="back" onClick={onBackToLogin}>
          ← Back to sign in
        </button>

        <p className="eyebrow">Join CareLink</p>
        <h1>Create your {ROLE_META[role].label.toLowerCase()} account</h1>
        <p className="muted">
          Your account and role-specific profile are saved atomically in CareLink&apos;s MySQL database.
        </p>

        <div className="role-tabs" role="tablist">
          {(['patient', 'doctor', 'pharmacist'] as BackendRole[]).map((r) => (
            <button
              type="button"
              key={r}
              className={role === r ? 'active' : ''}
              onClick={() => setRole(r)}
            >
              {ROLE_META[r].label}
            </button>
          ))}
        </div>

        <ErrorAlert error={error} />

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <label className="field">
              <span>Full name *</span>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your full name" />
            </label>
            <label className="field">
              <span>Email address *</span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
            </label>
            <label className="field">
              <span>Phone number</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
            </label>
            <label className="field">
              <span>Password * (8+ chars, letters & numbers)</span>
              <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="e.g. CareLink123" />
            </label>

            {role === 'doctor' && (
              <>
                <label className="field">
                  <span>Specialization *</span>
                  <input required value={specialization} onChange={(e) => setSpecialization(e.target.value)} placeholder="e.g. Cardiology" />
                </label>
                <label className="field">
                  <span>Qualification *</span>
                  <input required value={qualification} onChange={(e) => setQualification(e.target.value)} placeholder="e.g. MBBS, MD" />
                </label>
                <label className="field">
                  <span>Experience (years)</span>
                  <input type="number" min={0} max={70} value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} />
                </label>
                <label className="field">
                  <span>Consultation fee (₹)</span>
                  <input type="number" min={0} step="0.01" value={consultationFee} onChange={(e) => setConsultationFee(e.target.value)} />
                </label>
              </>
            )}

            {role === 'patient' && (
              <>
                <label className="field">
                  <span>Date of birth</span>
                  <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
                </label>
                <label className="field">
                  <span>Gender</span>
                  <select value={gender} onChange={(e) => setGender(e.target.value)}>
                    <option value="">Select (optional)</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </label>
                <label className="field">
                  <span>Blood group</span>
                  <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}>
                    <option value="">Select (optional)</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Emergency contact</span>
                  <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} placeholder="Name & phone" />
                </label>
                <label className="field full-span">
                  <span>Address</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, City" />
                </label>
              </>
            )}

            {role === 'pharmacist' && (
              <>
                <label className="field">
                  <span>Pharmacy name *</span>
                  <input required value={pharmacyName} onChange={(e) => setPharmacyName(e.target.value)} placeholder="e.g. Sanjeevani Pharmacy" />
                </label>
                <label className="field">
                  <span>License number</span>
                  <input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} placeholder="e.g. LIC-PH-2026" />
                </label>
                <label className="field">
                  <span>Store contact number</span>
                  <input value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} placeholder="+919876543210" />
                </label>
                <label className="field">
                  <span>Store address</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, City" />
                </label>
              </>
            )}
          </div>

          <button className="btn primary full" disabled={loading}>
            {loading ? 'Creating account…' : 'Create secure account'}
          </button>
        </form>
      </div>
    </main>
  );
}

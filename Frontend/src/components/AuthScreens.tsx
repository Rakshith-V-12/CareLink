import { FormEvent, useEffect, useState } from 'react';
import { AuthUser, BackendRole, loginApi, registerApi, setStoredToken } from '../api/client';
import { LANG_LABELS, LangCode, useI18n } from '../i18n';
import { ConstellationCanvas, PasswordStrengthMeter, SegmentedControl } from './MotionPrimitives';
import { ErrorAlert, Icon, Logo } from './UI';

const HERO_PHRASES = [
  '24h Consent-First Medical Records',
  'Live Pharmacy Stock & Orders',
  'Scannable Emergency Medical QR',
  'CareAI Health & Medicine Assistant',
];

type PublicRole = 'patient' | 'doctor' | 'pharmacist';

const ROLE_META: Record<BackendRole, { label: string; emailPlaceholder: string }> = {
  patient: { label: 'Patient', emailPlaceholder: 'patient@example.com' },
  doctor: { label: 'Doctor', emailPlaceholder: 'doctor@example.com' },
  pharmacist: { label: 'Pharmacy', emailPlaceholder: 'pharmacist@example.com' },
  admin: { label: 'Admin', emailPlaceholder: 'Enter administrator email' },
};

export function LoginScreen({
  onAuthenticated,
  onGoRegister,
  onBackHome,
  sessionNotice = '',
}: {
  onAuthenticated: (user: AuthUser) => void;
  onGoRegister: (role: PublicRole) => void;
  onBackHome?: () => void;
  sessionNotice?: string;
}) {
  const { lang, setLang, t } = useI18n();
  const [selectedRole, setSelectedRole] = useState<BackendRole>('patient');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [forgotNotice, setForgotNotice] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    const id = setInterval(() => {
      setPhraseIdx((i) => (i + 1) % HERO_PHRASES.length);
    }, 3200);
    return () => clearInterval(id);
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await loginApi(email, password);
      if (selectedRole === 'admin' && res.user.role !== 'admin') {
        setStoredToken(null);
        setError(new Error('This account does not have Administrator privileges.'));
        return;
      }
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
        <ConstellationCanvas />
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Logo light />
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              style={{
                border: '1px solid rgba(255,255,255,0.22)',
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 600,
                padding: '6px 12px',
                borderRadius: 999,
              }}
            >
              ← Home
            </button>
          )}
        </div>
        <div className="auth-message">
          <div className="rotating-phrase-pill">
            <span className="rotating-phrase-dot" />
            <span>{HERO_PHRASES[phraseIdx]}</span>
          </div>
          <h1>One stop for your family&apos;s health.</h1>
          <p>
            Appointments, medicines and medical records — safely connected for everyone you care for.
          </p>
        </div>
        <div
          className="hero-tilt-card focal-glow-border"
          style={{
            borderRadius: 20,
            padding: '18px 14px',
            background: 'rgba(255, 255, 255, 0.05)',
            backdropFilter: 'blur(10px)',
            transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          }}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const px = (e.clientX - rect.left) / rect.width - 0.5;
            const py = (e.clientY - rect.top) / rect.height - 0.5;
            setTilt({ rx: Number((-py * 8).toFixed(2)), ry: Number((px * 8).toFixed(2)) });
          }}
          onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
          aria-hidden="true"
        >
          <div className="network-art">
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
        </div>
        <p className="auth-foot" style={{ position: 'relative', zIndex: 2 }}>
          <Icon name="shield" size={16} /> Protected by role-based access and encryption
        </p>
      </section>

      <section className="auth-form-area">
        <div className="mobile-logo"><Logo /></div>
        <div className="auth-form">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <p className="eyebrow" style={{ margin: 0 }}>{t('Welcome to CareLink')}</p>
            <select
              aria-label={t('Select language')}
              className="filter-select"
              style={{ height: 34, fontSize: 12 }}
              value={lang}
              onChange={(e) => setLang(e.target.value as LangCode)}
            >
              {(['en', 'hi', 'kn'] as LangCode[]).map((code) => (
                <option key={code} value={code}>{LANG_LABELS[code]}</option>
              ))}
            </select>
          </div>
          <h2>{t('Sign in to your account')}</h2>
          <p className="muted">Select your portal and sign in with your CareLink credentials.</p>

          <div style={{ margin: '20px 0 20px' }}>
            <SegmentedControl<BackendRole>
              ariaLabel="Select portal role"
              value={selectedRole}
              onChange={(r) => {
                setSelectedRole(r);
                setError(null);
                setForgotNotice(false);
              }}
              options={[
                { value: 'patient', label: ROLE_META.patient.label },
                { value: 'doctor', label: ROLE_META.doctor.label },
                { value: 'pharmacist', label: ROLE_META.pharmacist.label },
                { value: 'admin', label: ROLE_META.admin.label },
              ]}
            />
          </div>

          {selectedRole === 'admin' && (
            <div className="secure-note">
              <Icon name="lock" size={18} />
              <span>
                <b>Authorized administrators only</b>
                <small>Restricted to pre-authorized admin accounts. Self-registration is disabled.</small>
              </span>
            </div>
          )}

          {sessionNotice && <div className="alert error" role="alert">{sessionNotice}</div>}
          {forgotNotice && (
            <div className="alert success" role="status">
              Password reset emails are not enabled in this local hackathon MVP. Please contact your local admin or register a new test account.
            </div>
          )}
          <ErrorAlert error={error} />

          <form onSubmit={handleSubmit}>
            <label className="field">
              <span>{selectedRole === 'admin' ? 'Administrator email' : 'Email address'}</span>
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

            <div className="form-row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={keepSignedIn}
                  onChange={(e) => setKeepSignedIn(e.target.checked)}
                />
                Keep me signed in
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() => setForgotNotice((v) => !v)}
              >
                Forgot password?
              </button>
            </div>

            <button className="btn primary full" disabled={loading}>
              {loading ? 'Signing in…' : t('Log in securely')} {!loading && <Icon name="chevron" size={18} />}
            </button>
          </form>

          {selectedRole !== 'admin' && (
            <p className="register-link">
              New to CareLink?{' '}
              <button type="button" onClick={() => onGoRegister(selectedRole)}>
                Create a {ROLE_META[selectedRole].label.toLowerCase()} account
              </button>
            </p>
          )}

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
  initialRole: PublicRole;
  onBackToLogin: () => void;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [role, setRole] = useState<PublicRole>(initialRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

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

  // Figma.html onboarding additions
  const [docFileName, setDocFileName] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!consentChecked) {
      setError(new Error('Please agree to CareLink processing your information according to the privacy policy.'));
      return;
    }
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

      if (role === 'patient') {
        onAuthenticated(loginRes.user);
      } else {
        // Show the 3-step Pending Verification card from figma.html (with immediate MVP continue option)
        setPendingUser(loginRes.user);
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  if (pendingUser) {
    return (
      <main className="simple-page">
        <div className="state-card">
          <span className="state-icon amber"><Icon name="file" size={32} /></span>
          <p className="eyebrow">Application received</p>
          <h1>Registration submitted</h1>
          <p>
            Thanks for joining CareLink, <b>{pendingUser.full_name}</b>. In production, {ROLE_META[role].label.toLowerCase()} credentials undergo administrator verification. For this hackathon MVP, your account is ready right away.
          </p>
          <div className="steps">
            <span className="done"><i><Icon name="check" size={14} /></i>Application submitted</span>
            <span className="current"><i>2</i>Credential verification</span>
            <span><i>3</i>Account activated</span>
          </div>
          <div className="info-box">
            {docFileName
              ? `Attached verification file: ${docFileName}.`
              : 'In production, we notify applicants by email and SMS within 1–2 business days.'}
          </div>
          <div className="button-row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn primary" onClick={() => onAuthenticated(pendingUser)}>
              Continue to {ROLE_META[role].label} dashboard <Icon name="chevron" size={16} />
            </button>
            <button type="button" className="btn secondary" onClick={onBackToLogin}>
              Return to sign in
            </button>
          </div>
        </div>
      </main>
    );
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
          {role === 'patient'
            ? "Start managing your family's health in one secure place."
            : "We'll verify your credentials before activating partner privileges."}
        </p>

        <div style={{ margin: '18px 0 20px' }}>
          <SegmentedControl<PublicRole>
            ariaLabel="Select account type"
            value={role}
            onChange={(r) => setRole(r)}
            options={[
              { value: 'patient', label: ROLE_META.patient.label },
              { value: 'doctor', label: ROLE_META.doctor.label },
              { value: 'pharmacist', label: ROLE_META.pharmacist.label },
            ]}
          />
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
              <span>Password * (8+ chars, letters &amp; numbers)</span>
              <div className="input-wrap">
                <input
                  required
                  type={showRegPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowRegPassword((v) => !v)}
                >
                  <Icon name="eye" size={18} />
                </button>
              </div>
              <PasswordStrengthMeter password={password} />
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

          {role !== 'patient' && (
            <label className="upload">
              <Icon name="file" />
              <span>
                <b>{docFileName || 'Upload verification document (optional in MVP)'}</b>
                <small>PDF, JPG or PNG · max 10 MB</small>
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setDocFileName(`${f.name} (${(f.size / 1024).toFixed(0)} KB)`);
                }}
              />
              <span className="btn small secondary">Choose file</span>
            </label>
          )}

          <label className="check consent">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
            />
            I consent to CareLink processing my information according to the privacy policy.
          </label>

          <button className="btn primary full" disabled={loading}>
            {loading ? 'Creating account…' : 'Create secure account'}
          </button>
        </form>
      </div>
    </main>
  );
}

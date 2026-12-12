import { useEffect, useState } from 'react';
import { LANG_LABELS, LangCode, useI18n } from '../i18n';
import {
  AnimatedGridBeams,
  AuroraBackground,
  BackToTopButton,
  ClickSparkLayer,
  ConstellationCanvas,
  CountUp,
  CursorAura,
  EkgPulseLine,
  GlowDivider,
  MagneticButton,
  MarqueeTicker,
  ScrollParallax,
  ScrollProgressBar,
  SegmentedControl,
  SpotlightCard,
  TextScramble,
  TiltCard,
} from './MotionPrimitives';
import { Icon, Logo } from './UI';

type PreviewTab = 'patient' | 'doctor' | 'pharmacy' | 'emergency';
type PortalRole = 'patient' | 'doctor' | 'pharmacist' | 'admin';

const HERO_PREVIEW: Record<
  PreviewTab,
  {
    url: string;
    metrics: Array<{ label: string; value: string }>;
    rows: Array<{ title: string; sub: string; badge: string }>;
  }
> = {
  patient: {
    url: 'carelink.app/patient',
    metrics: [
      { label: 'Upcoming Visits', value: '2 Active' },
      { label: 'Medicine Alarms', value: '94% On-Time' },
      { label: 'Emergency QR', value: 'Verified' },
    ],
    rows: [
      { title: 'Dr. Ananya Rao · Cardiology', sub: 'Tomorrow · 10:30 AM · Confirmed', badge: 'Confirmed' },
      { title: 'Paracetamol 500mg · Order #104', sub: 'CareLink Central Pharmacy · Ready', badge: 'Ready' },
      { title: '24h Consent Request', sub: 'Dr. Vikram Mehta requested history access', badge: 'Approve' },
    ],
  },
  doctor: {
    url: 'carelink.app/doctor',
    metrics: [
      { label: 'Today Queue', value: '8 Patients' },
      { label: 'Consent Active', value: '24h Window' },
      { label: 'Digital Rx', value: 'Instant Sync' },
    ],
    rows: [
      { title: 'Allergy Alert Banner', sub: 'Penicillin allergy synced from patient profile', badge: 'Alert' },
      { title: 'Consultation #42 · Follow-up', sub: 'Issue printable digital prescription', badge: 'In Progress' },
      { title: 'Temporary History Access', sub: 'Patient-approved 24h clinical timeline', badge: 'Granted' },
    ],
  },
  pharmacy: {
    url: 'carelink.app/pharmacy',
    metrics: [
      { label: 'Live SKUs', value: '148 Active' },
      { label: 'Low Stock Alerts', value: '3 Items' },
      { label: 'Pending Orders', value: '5 Queue' },
    ],
    rows: [
      { title: 'Bulk CSV / Batch Inventory', sub: 'Batch & expiry tracking with alerts', badge: 'Synced' },
      { title: 'Order #109 · Rx Verified', sub: 'Amoxicillin 500mg · Stock auto-deducted', badge: 'Preparing' },
      { title: 'Expiry Monitor', sub: '60-day advance expiry flagging active', badge: 'Protected' },
    ],
  },
  emergency: {
    url: 'carelink.app/emergency/1',
    metrics: [
      { label: 'Blood Group', value: 'O+' },
      { label: 'Allergies', value: 'Penicillin' },
      { label: 'Scan Access', value: 'No Login' },
    ],
    rows: [
      { title: 'Universal Camera QR', sub: 'Opens live card on iOS, Android & Lens', badge: 'Instant' },
      { title: 'One-Tap Emergency Call', sub: 'Direct tel: dial for family & 108 ambulance', badge: '1-Tap' },
      { title: 'Live MySQL Sync', sub: 'Updates immediately when patient edits profile', badge: 'Live' },
    ],
  },
};

const PORTAL_TOUR: Record<
  PortalRole,
  {
    eyebrow: string;
    title: string;
    desc: string;
    bullets: string[];
    cta: string;
  }
> = {
  patient: {
    eyebrow: 'Patient Portal',
    title: 'Your entire family’s health in one calm, connected place.',
    desc: 'Book verified doctors, receive printable digital prescriptions, order live-stock medicines, manage reminders, and carry a scannable Emergency Medical QR.',
    bullets: [
      'Instant doctor discovery with specialization filter pills',
      'Live pharmacy stock ordering with real-time status tracking',
      'Persistent MySQL medication alarms & Family Circle',
      'Universally scannable Emergency QR card (no login needed to scan)',
      '24-hour consent control over who sees your clinical history',
    ],
    cta: 'Open Patient Portal',
  },
  doctor: {
    eyebrow: 'Doctor Portal',
    title: 'Clinical clarity without paperwork friction.',
    desc: 'Manage your daily appointment queue, see patient allergy alerts immediately, request 24-hour record consent, and issue structured digital prescriptions.',
    bullets: [
      'Live appointment queue with one-click Confirm / Complete / Cancel',
      'Prominent patient allergy & medical alert banners',
      'Consent-first 24-hour patient history timeline access',
      'Structured multi-medicine digital prescription builder',
    ],
    cta: 'Open Doctor Portal',
  },
  pharmacist: {
    eyebrow: 'Pharmacy Portal',
    title: 'Real-time inventory, batch expiry tracking, and instant Rx fulfillment.',
    desc: 'Keep stock accurate with bulk medicine additions, automatic stock deduction on orders, low-stock alerts, and expiry monitoring.',
    bullets: [
      'Bulk inventory upload with batch number & expiry tracking',
      'Live patient order queue (Pending → Confirmed → Preparing → Ready)',
      'Automatic low-stock & 60-day expiry notifications',
      'CareAI Pharmacy Assistant for stock & drug-safety lookups',
    ],
    cta: 'Open Pharmacy Portal',
  },
  admin: {
    eyebrow: 'Administrator Portal',
    title: 'Isolated governance and platform oversight.',
    desc: 'Pre-authorized administrators monitor platform health, verify partner accounts, and enforce account security from an isolated admin table.',
    bullets: [
      'Isolated admin_accounts table — self-registration disabled',
      'Real-time platform metrics across Patients, Doctors & Pharmacies',
      'One-click account activation/deactivation with audit clarity',
      'HS256 JWT authentication + instant revocation on password change',
    ],
    cta: 'Admin Sign In',
  },
};

const FAQS = [
  {
    q: 'How does the CareLink Emergency Medical QR code work?',
    a: 'Every patient gets a high-contrast QR code pointing to their live public CareLink Emergency ID page. Any paramedic, doctor, or bystander can scan it with a standard phone camera (no login required) to see blood group, known allergies, and one-tap emergency contact dialing.',
  },
  {
    q: 'Can doctors view my full medical history without my permission?',
    a: 'No. CareLink uses a strict 24-hour consent model. Doctors send a formal access request explaining why they need your history, and you explicitly approve or deny it from your Patient dashboard.',
  },
  {
    q: 'Is pharmacy stock real-time when ordering medicines?',
    a: 'Yes. Partner pharmacies manage live inventory in MySQL with batch numbers and expiry dates. When you place an order, stock updates immediately and you receive live status notifications.',
  },
  {
    q: 'What can the CareAI assistant help with?',
    a: 'CareAI is strictly scoped to medical/health education, CareLink app guidance, and your own live portal records (appointments, prescriptions, orders, reminders, and live pharmacy stock). It never diagnoses or prescribes and always encourages consulting a CareLink doctor for medical advice.',
  },
];

const QUICK_MED_GUIDE = [
  {
    name: 'Paracetamol',
    timing: 'With or without food, spaced every 4–6 hours as prescribed',
    storage: 'Cool, dry place below 25°C away from humidity',
    caution: 'Do not combine with other paracetamol-containing cold/flu tablets.',
  },
  {
    name: 'Ibuprofen',
    timing: 'Take with or immediately after food or milk',
    storage: 'Tightly closed below 25°C',
    caution: 'Avoid on an empty stomach or if you have gastric ulcers.',
  },
  {
    name: 'Insulin',
    timing: 'Inject per doctor mealtime/basal schedule; rotate sites',
    storage: 'Unopened: refrigerate 2°C–8°C (never freeze). Opened: <25–30°C up to 28 days',
    caution: 'Watch for low blood sugar signs (sweating, shakiness, dizziness).',
  },
  {
    name: 'Metformin',
    timing: 'Take with meals to minimize stomach upset',
    storage: 'Moisture-proof container below 25°C',
    caution: 'Requires periodic kidney/blood checks; limit heavy alcohol.',
  },
  {
    name: 'Omeprazole',
    timing: '30–60 minutes before breakfast on an empty stomach',
    storage: 'Cool, dry place away from light',
    caution: 'Swallow delayed-release capsules whole — do not crush.',
  },
  {
    name: 'Amoxicillin',
    timing: 'Evenly spaced doses; complete the full prescribed course',
    storage: 'Capsules below 25°C; liquid suspensions usually refrigerated',
    caution: 'Prescription only. Inform your doctor of any penicillin allergy.',
  },
];

const TESTIMONIALS = [
  {
    quote: 'Having patient allergy alerts and 24-hour consent history right beside the consultation queue cut our intake friction in half.',
    author: 'Dr. Kavya Nair, MD',
    role: 'Consultant Cardiologist',
  },
  {
    quote: 'Batch expiry alerts and automatic stock deduction on prescription orders eliminated manual spreadsheet reconciliation.',
    author: 'Rohan Deshmukh',
    role: 'Lead Pharmacist, MedTrust Pharmacy',
  },
  {
    quote: 'My parents’ Emergency QR cards sit on their phone lockscreens — one camera scan shows blood group, allergies, and my phone number.',
    author: 'Sneha Kulkarni',
    role: 'Family Caregiver',
  },
];

export function LandingPage({
  darkMode,
  onToggleDark,
  onGoLogin,
  onGoRegister,
  onOpenEmergencyDemo,
}: {
  darkMode: boolean;
  onToggleDark: () => void;
  onGoLogin: () => void;
  onGoRegister: (role: 'patient' | 'doctor' | 'pharmacist') => void;
  onOpenEmergencyDemo: () => void;
}) {
  const { lang, setLang } = useI18n();
  const [previewTab, setPreviewTab] = useState<PreviewTab>('patient');
  const [portalRole, setPortalRole] = useState<PortalRole>('patient');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedMedIdx, setSelectedMedIdx] = useState(0);
  const [apiLatencyMs, setApiLatencyMs] = useState<number | null>(null);

  // Live system health ping (Vercel / Stripe style operational telemetry)
  useEffect(() => {
    const start = performance.now();
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.success) {
          setApiLatencyMs(Math.max(1, Math.round(performance.now() - start)));
        }
      })
      .catch(() => {});
  }, []);

  // Scroll-reveal observer for bento & sections
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.reveal-item'));
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const currentPreview = HERO_PREVIEW[previewTab];
  const currentPortal = PORTAL_TOUR[portalRole];

  return (
    <div className="lp-root">
      <ScrollProgressBar />
      <CursorAura />
      <ClickSparkLayer />

      {/* Sticky Frosted-Glass Marketing Navbar */}
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <a href="#top" style={{ textDecoration: 'none' }}>
            <Logo />
          </a>

          <nav className="lp-nav-links" aria-label="Primary">
            <a href="#features">Platform</a>
            <a href="#portals">Portals</a>
            <a href="#security">Security</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="lp-nav-actions">
            <select
              aria-label="Language"
              className="filter-select"
              style={{ height: 36, fontSize: 12, borderRadius: 9 }}
              value={lang}
              onChange={(e) => setLang(e.target.value as LangCode)}
            >
              {(['en', 'hi', 'kn'] as LangCode[]).map((code) => (
                <option key={code} value={code}>
                  {LANG_LABELS[code]}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="icon-btn"
              onClick={onToggleDark}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle dark mode"
            >
              {darkMode ? '☀️' : '🌙'}
            </button>

            <button type="button" className="btn secondary small" onClick={onGoLogin}>
              Sign in
            </button>
            <button
              type="button"
              className="btn primary small"
              onClick={() => onGoRegister('patient')}
            >
              Get started →
            </button>
          </div>
        </div>
      </header>

      {/* Flagship Editorial Hero */}
      <section id="top" className="lp-hero">
        <AnimatedGridBeams />
        <AuroraBackground />
        <ConstellationCanvas />
        <div className="lp-container lp-hero-grid">
          <div>
            <div className="lp-hero-badge">
              <span className="lp-live-dot pulse-ring" />
              <span>
                {apiLatencyMs !== null
                  ? `All Systems Operational · ${apiLatencyMs}ms API`
                  : 'Connected Healthcare Operating System'}
              </span>
            </div>

            <h1 className="lp-hero-title">
              Healthcare that moves at the speed of{' '}
              <span className="shimmer-text">real care.</span>
            </h1>

            <p className="lp-hero-sub">
              CareLink unifies patients, doctors, pharmacies, and emergency responders in one
              consent-first platform — with live stock ordering, digital prescriptions, CareAI
              guidance, and universally scannable Emergency Medical QR cards.
            </p>

            <div className="lp-hero-cta">
              <MagneticButton
                className="btn primary"
                onClick={() => onGoRegister('patient')}
              >
                Create free account →
              </MagneticButton>
              <MagneticButton
                className="btn secondary"
                onClick={onGoLogin}
              >
                Sign in to portal
              </MagneticButton>
              <button type="button" className="btn secondary" onClick={onOpenEmergencyDemo}>
                View live Emergency QR Card
              </button>
            </div>

            <div className="lp-trust-row">
              <span>✓ 24h Patient-Controlled Consent</span>
              <span>✓ Real-Time Pharmacy Stock</span>
              <span>✓ EN / HI / KN Multilingual</span>
            </div>
            <div style={{ marginTop: 18, maxWidth: 420 }}>
              <EkgPulseLine height={30} />
            </div>
          </div>

          {/* Interactive 3D-Tilt Live Product Preview with Scroll Parallax & Floating Chips */}
          <ScrollParallax speed={-0.055}>
            <TiltCard className="lp-preview-window focal-glow-border holo-foil" maxTilt={6}>
            <div className="lp-preview-chrome">
              <div className="lp-chrome-dots">
                <i style={{ background: '#ef4444' }} />
                <i style={{ background: '#f59e0b' }} />
                <i style={{ background: '#10b981' }} />
              </div>
              <span className="lp-chrome-url">{currentPreview.url}</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>● LIVE</span>
            </div>

            <div className="lp-preview-body">
              <div className="lp-preview-tabs" role="tablist" aria-label="Product preview modes">
                {(['patient', 'doctor', 'pharmacy', 'emergency'] as PreviewTab[]).map((tabKey) => (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={previewTab === tabKey}
                    className={`lp-preview-tab ${previewTab === tabKey ? 'active' : ''}`}
                    onClick={() => setPreviewTab(tabKey)}
                  >
                    {tabKey === 'patient'
                      ? 'Patient'
                      : tabKey === 'doctor'
                      ? 'Doctor'
                      : tabKey === 'pharmacy'
                      ? 'Pharmacy'
                      : 'Emergency QR'}
                  </button>
                ))}
              </div>

              <div className="lp-preview-metrics">
                {currentPreview.metrics.map((m) => (
                  <div className="lp-mini-stat" key={m.label}>
                    <small>{m.label}</small>
                    <b>{m.value}</b>
                  </div>
                ))}
              </div>

              <div className="lp-preview-feed">
                {currentPreview.rows.map((row) => (
                  <div className="lp-feed-row" key={row.title}>
                    <div>
                      <b>{row.title}</b>
                      <small>{row.sub}</small>
                    </div>
                    <span className="pill green" style={{ fontSize: 11 }}>
                      {row.badge}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </TiltCard>
            <div className="float-chip-row">
              <span className="float-chip float-slow">⚡ Sub-200ms QR Scan</span>
              <span className="float-chip float-slow-delayed">🔐 HS256 Instant Revoke</span>
              <span className="float-chip float-slow">🩺 24h Consent Gate</span>
            </div>
          </ScrollParallax>
        </div>
      </section>

      {/* Infinite Smooth Feature Marquee Ribbon */}
      <MarqueeTicker
        items={[
          '24-Hour Patient Consent Guard',
          'Universally Scannable Emergency QR',
          'Real-Time Pharmacy Inventory Sync',
          'Digital Printable Prescriptions',
          'CareAI Medical & Portal Assistant',
          'Live Vitals & Adherence Telemetry',
          'Family Circle & Daily Alarms',
          'HS256 JWT Instant Revocation',
          'Multilingual EN · HI · KN',
        ]}
      />

      {/* Enterprise Metrics Strip */}
      <section className="lp-metrics-strip">
        <div className="lp-container lp-metrics-grid">
          <div className="lp-metric-box">
            <div className="lp-metric-val">
              <CountUp value={4} />
            </div>
            <div className="lp-metric-label">Dedicated Role Portals</div>
          </div>
          <div className="lp-metric-box">
            <div className="lp-metric-val">
              <CountUp value={24} suffix="h" />
            </div>
            <div className="lp-metric-label">Consent-First Record Access</div>
          </div>
          <div className="lp-metric-box">
            <div className="lp-metric-val">
              <CountUp value={100} suffix="%" />
            </div>
            <div className="lp-metric-label">Encrypted JWT &amp; Bcrypt Auth</div>
          </div>
          <div className="lp-metric-box">
            <div className="lp-metric-val">
              <CountUp value={3} />
            </div>
            <div className="lp-metric-label">Native Languages (EN · HI · KN)</div>
          </div>
        </div>
      </section>

      {/* Bento Feature Showcase */}
      <section id="features" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <p className="eyebrow">Built for clinical precision</p>
            <h2>Everything modern healthcare needs, engineered as one system.</h2>
            <p>
              No fragmented apps, paper slips, or blind pharmacy trips. Every workflow connects
              cleanly in real time across your care network.
            </p>
          </div>

          <div className="lp-bento">
            {[
              {
                icon: 'calendar',
                title: 'Instant Doctor Booking',
                desc: 'Discover verified specialists by domain, view consultation fees upfront, and track appointment confirmations live.',
              },
              {
                icon: 'emergency',
                title: 'Universal Emergency QR',
                desc: 'High-contrast QR codes open a live, no-login Emergency Medical Card on any camera with blood group, allergies, and 1-tap calling.',
              },
              {
                icon: 'pill',
                title: 'Live Pharmacy Inventory',
                desc: 'Browse real-time stock, batch expiry tracking, and place orders directly with partner pharmacies.',
              },
              {
                icon: 'shield',
                title: '24-Hour Consent Access',
                desc: 'Patients stay in full control. Doctors request temporary 24-hour history access and receive instant allergy alert banners.',
              },
              {
                icon: 'message',
                title: 'CareAI Health Assistant',
                desc: 'Ask about medicines, interactions, storage, or your live appointments & orders with strict medical-domain guardrails.',
              },
              {
                icon: 'users',
                title: 'Family Circle & Alarms',
                desc: 'Keep family emergency profiles synced in MySQL alongside persistent daily medication reminders and printable prescriptions.',
              },
            ].map((f) => (
              <SpotlightCard key={f.title} className="lp-bento-card reveal-item">
                <div className="lp-bento-icon">
                  <Icon name={f.icon} size={22} />
                </div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </SpotlightCard>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Role-Portal Tour */}
      <section id="portals" className="lp-section alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <p className="eyebrow">Four tailored workspaces</p>
            <h2>Designed for every person in the care loop.</h2>
            <p>Switch between portals below to explore how CareLink adapts to each role.</p>
          </div>

          <div style={{ maxWidth: 560, margin: '0 auto' }}>
            <SegmentedControl<PortalRole>
              ariaLabel="Explore CareLink portals"
              value={portalRole}
              onChange={setPortalRole}
              options={[
                { value: 'patient', label: 'Patients' },
                { value: 'doctor', label: 'Doctors' },
                { value: 'pharmacist', label: 'Pharmacies' },
                { value: 'admin', label: 'Admins' },
              ]}
            />
          </div>

          <div className="lp-portal-panel">
            <div>
              <p className="eyebrow">{currentPortal.eyebrow}</p>
              <h3 style={{ fontSize: 26, marginBottom: 10 }}>{currentPortal.title}</h3>
              <p className="muted" style={{ margin: 0 }}>
                {currentPortal.desc}
              </p>
              <ul className="lp-checklist">
                {currentPortal.bullets.map((b) => (
                  <li key={b}>
                    <span className="lp-check-dot">✓</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <div className="button-row">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() =>
                    portalRole === 'admin' ? onGoLogin() : onGoRegister(portalRole)
                  }
                >
                  {currentPortal.cta} →
                </button>
                <button type="button" className="btn secondary" onClick={onGoLogin}>
                  Sign in
                </button>
              </div>
            </div>

            <SpotlightCard className="card" style={{ padding: 24 }}>
              <p className="eyebrow" style={{ marginBottom: 8 }}>Keyboard-First Power UX</p>
              <h3 style={{ marginBottom: 10 }}>Built like Linear &amp; Vercel</h3>
              <p className="muted" style={{ fontSize: 13.5, marginBottom: 16 }}>
                Every CareLink portal ships with instant Command Palette navigation, collapsible
                sticky sidebars, dark mode, live audio notifications, and mobile bottom navigation.
              </p>
              <div style={{ display: 'grid', gap: 8 }}>
                <div className="shortcut-row">
                  <span>Command Palette</span>
                  <kbd className="kbd-pill">Ctrl + K</kbd>
                </div>
                <div className="shortcut-row">
                  <span>Toggle Dark / Light Mode</span>
                  <kbd className="kbd-pill">Shift + T</kbd>
                </div>
                <div className="shortcut-row">
                  <span>Collapse / Expand Sidebar</span>
                  <kbd className="kbd-pill">[</kbd>
                </div>
              </div>
            </SpotlightCard>
          </div>
        </div>
      </section>

      <GlowDivider />

      {/* Security & Architecture Section */}
      <section id="security" className="lp-section" style={{ position: 'relative', overflow: 'hidden' }}>
        <AnimatedGridBeams />
        <div className="lp-container" style={{ position: 'relative', zIndex: 2 }}>
          <div className="lp-section-head">
            <p className="eyebrow">
              <TextScramble text="HS256 · ZERO-TRUST CONSENT ARCHITECTURE" />
            </p>
            <h2>Clinical trust built into every layer.</h2>
            <p>
              From bcrypt password hashing and automatic JWT revocation on password changes to
              rate-limited endpoints and strict consent gates.
            </p>
          </div>

          <div className="lp-bento">
            <SpotlightCard className="lp-bento-card reveal-item">
              <div className="lp-bento-icon">
                <Icon name="lock" size={22} />
              </div>
              <h3>HS256 JWT + Instant Revocation</h3>
              <p>
                Changing a password immediately invalidates all older JWTs via password-hash
                version fingerprinting across every serverless instance.
              </p>
            </SpotlightCard>

            <SpotlightCard className="lp-bento-card reveal-item">
              <div className="lp-bento-icon">
                <Icon name="shield" size={22} />
              </div>
              <h3>Strict Role &amp; Admin Isolation</h3>
              <p>
                Administrators authenticate against an isolated table with self-registration
                disabled, while strict RBAC guards every REST endpoint.
              </p>
            </SpotlightCard>

            <SpotlightCard className="lp-bento-card reveal-item">
              <div className="lp-bento-icon">
                <Icon name="activity" size={22} />
              </div>
              <h3>Cloud MySQL + Rate Limiting</h3>
              <p>
                SSL-encrypted Aiven Cloud MySQL with composite foreign keys, strict input
                validation, HTML escaping, and sliding-window rate limits.
              </p>
            </SpotlightCard>
          </div>
        </div>
      </section>

      <GlowDivider />

      {/* Interactive Medicine Safety & Timing Quick-Checker */}
      <section className="lp-section alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <p className="eyebrow">Try CareLink intelligence</p>
            <h2>Instant Medicine Timing &amp; Storage Quick-Guide</h2>
            <p>
              Preview how CareLink surfaces clear, patient-safe medication guidance before you
              even sign in.
            </p>
          </div>

          <div className="filter-pills" style={{ justifyContent: 'center', marginBottom: 22 }}>
            {QUICK_MED_GUIDE.map((m, idx) => (
              <button
                key={m.name}
                type="button"
                className={`filter-pill ${selectedMedIdx === idx ? 'active' : ''}`}
                onClick={() => setSelectedMedIdx(idx)}
              >
                {m.name}
              </button>
            ))}
          </div>

          <div className="lp-bento">
            <SpotlightCard className="lp-bento-card">
              <div className="lp-bento-icon"><Icon name="calendar" size={20} /></div>
              <h3>When &amp; How to Take</h3>
              <p>{QUICK_MED_GUIDE[selectedMedIdx].timing}</p>
            </SpotlightCard>
            <SpotlightCard className="lp-bento-card">
              <div className="lp-bento-icon"><Icon name="box" size={20} /></div>
              <h3>Proper Storage</h3>
              <p>{QUICK_MED_GUIDE[selectedMedIdx].storage}</p>
            </SpotlightCard>
            <SpotlightCard className="lp-bento-card">
              <div className="lp-bento-icon"><Icon name="shield" size={20} /></div>
              <h3>Key Safety Caution</h3>
              <p>{QUICK_MED_GUIDE[selectedMedIdx].caution}</p>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* Clinician & Caregiver Testimonials */}
      <section className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <p className="eyebrow">Trusted workflows</p>
            <h2>Built for doctors, pharmacies, and families.</h2>
          </div>

          <div className="lp-bento">
            {TESTIMONIALS.map((item) => (
              <SpotlightCard key={item.author} className="lp-bento-card reveal-item">
                <p style={{ fontSize: 14.5, color: 'var(--text)', lineHeight: 1.65 }}>
                  &ldquo;{item.quote}&rdquo;
                </p>
                <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border-soft)' }}>
                  <b style={{ display: 'block', fontSize: 13.5 }}>{item.author}</b>
                  <small className="muted">{item.role}</small>
                </div>
              </SpotlightCard>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive FAQ Accordion */}
      <section id="faq" className="lp-section alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <p className="eyebrow">Questions &amp; answers</p>
            <h2>Everything you need to know.</h2>
          </div>

          <div className="lp-faq-list">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div className="lp-faq-item" key={item.q}>
                  <button
                    type="button"
                    className="lp-faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <span style={{ color: 'var(--accent)', fontSize: 18 }}>
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  {isOpen && <div className="lp-faq-answer">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA Banner */}
      <section className="lp-section">
        <div className="lp-container">
          <div className="lp-cta-banner" style={{ position: 'relative', overflow: 'hidden' }}>
            <AuroraBackground />
            <div style={{ position: 'relative', zIndex: 2 }}>
              <h2>Ready to experience connected healthcare?</h2>
              <p>
                Join CareLink as a Patient, Doctor, or Partner Pharmacy in under a minute — with
                real-time MySQL sync, Emergency QR, and CareAI built in.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
                <MagneticButton
                  className="btn shine-btn"
                  style={{ background: '#ffffff', color: '#0b3c49', minHeight: 48, padding: '0 24px' }}
                  onClick={() => onGoRegister('patient')}
                >
                  Get started free →
                </MagneticButton>
                <MagneticButton
                  className="btn"
                  style={{
                    background: 'rgba(255,255,255,0.14)',
                    color: '#ffffff',
                    borderColor: 'rgba(255,255,255,0.35)',
                    minHeight: 48,
                    padding: '0 24px',
                  }}
                  onClick={onGoLogin}
                >
                  Sign in to existing account
                </MagneticButton>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Enterprise Multi-Column Footer */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div>
              <Logo />
              <p className="muted" style={{ marginTop: 12, fontSize: 13.5, maxWidth: 290 }}>
                Connected healthcare management uniting Patients, Doctors, Pharmacies, and
                Emergency responders with consent-first privacy.
              </p>
            </div>

            <div>
              <h4>Platform</h4>
              <ul>
                <li><a href="#features">Features</a></li>
                <li><a href="#portals">Role Portals</a></li>
                <li><a href="#security">Security</a></li>
                <li><a href="#faq">FAQ</a></li>
              </ul>
            </div>

            <div>
              <h4>Portals</h4>
              <ul>
                <li><button type="button" onClick={() => onGoRegister('patient')}>Patient Signup</button></li>
                <li><button type="button" onClick={() => onGoRegister('doctor')}>Doctor Onboarding</button></li>
                <li><button type="button" onClick={() => onGoRegister('pharmacist')}>Pharmacy Partner</button></li>
                <li><button type="button" onClick={onGoLogin}>Admin &amp; Portal Login</button></li>
              </ul>
            </div>

            <div>
              <h4>Live Tools</h4>
              <ul>
                <li><button type="button" onClick={onOpenEmergencyDemo}>Emergency QR Demo</button></li>
                <li><button type="button" onClick={onGoLogin}>CareAI Assistant</button></li>
                <li><button type="button" onClick={onToggleDark}>Toggle {darkMode ? 'Light' : 'Dark'} Theme</button></li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span>© {new Date().getFullYear()} CareLink Healthcare Platform. All rights reserved.</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span className="lp-live-dot" style={{ width: 7, height: 7 }} />
              {apiLatencyMs !== null
                ? `API Operational (${apiLatencyMs}ms) · Cloud MySQL SSL · HS256 JWT`
                : 'Secured with HS256 JWT · Cloud MySQL SSL · 24h Consent'}
            </span>
          </div>
        </div>
      </footer>

      <BackToTopButton />
    </div>
  );
}

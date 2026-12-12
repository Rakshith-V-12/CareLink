import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuthUser,
  BackendRole,
  getMeApi,
  getStoredToken,
  listAppointmentsApi,
  listConsentRequestsApi,
  listOrdersApi,
  listPharmacyInventoryApi,
  logoutApi,
  setOnUnauthorizedHandler,
} from './api/client';
import { LoginScreen, RegisterScreen } from './components/AuthScreens';
import {
  BackToTopButton,
  ClickSparkLayer,
  CommandItem,
  CommandPalette,
  CursorAura,
  NotFoundPage,
  RoutePulseBar,
  ScrollProgressBar,
  ShimmerSkeleton,
  ShortcutsModal,
} from './components/MotionPrimitives';
import { Icon, initials, Logo } from './components/UI';
import { I18nContext, LANG_LABELS, LangCode, translate } from './i18n';
import { playNotificationSound } from './utils/notify';

// Route-level code splitting for secondary/portal views
const PatientDashboard = lazy(() =>
  import('./components/PatientDashboard').then((m) => ({ default: m.PatientDashboard }))
);
const DoctorDashboard = lazy(() =>
  import('./components/DoctorDashboard').then((m) => ({ default: m.DoctorDashboard }))
);
const PharmacyDashboard = lazy(() =>
  import('./components/PharmacyDashboard').then((m) => ({ default: m.PharmacyDashboard }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const EmergencyPublicCard = lazy(() =>
  import('./components/EmergencyPublicCard').then((m) => ({ default: m.EmergencyPublicCard }))
);
const CareAIChat = lazy(() =>
  import('./components/CareAIChat').then((m) => ({ default: m.CareAIChat }))
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);

interface LiveNotification {
  id: string;
  title: string;
  detail: string;
  targetTab: string;
}

interface NavItem {
  label: string;
  icon: string;
  section?: 'CORE' | 'DISCOVER' | 'TOOLS' | 'ACCOUNT';
}

const PATIENT_NAV: NavItem[] = [
  { label: 'Home', icon: 'home', section: 'CORE' },
  { label: 'My appointments', icon: 'activity', section: 'CORE' },
  { label: 'Prescriptions', icon: 'file', section: 'CORE' },
  { label: 'My orders', icon: 'truck', section: 'CORE' },
  { label: 'Book appointment', icon: 'calendar', section: 'DISCOVER' },
  { label: 'Order medicines', icon: 'box', section: 'DISCOVER' },
  { label: 'Medicine alarms', icon: 'pill', section: 'TOOLS' },
  { label: 'Family circle', icon: 'users', section: 'TOOLS' },
  { label: 'Emergency card', icon: 'emergency', section: 'TOOLS' },
  { label: 'My profile', icon: 'settings', section: 'ACCOUNT' },
];

const DOCTOR_NAV: NavItem[] = [
  { label: 'Appointments', icon: 'calendar', section: 'CORE' },
  { label: 'My patients', icon: 'users', section: 'CORE' },
  { label: 'Prescriptions', icon: 'file', section: 'TOOLS' },
  { label: 'Beds & wards', icon: 'activity', section: 'TOOLS' },
  { label: 'My profile', icon: 'settings', section: 'ACCOUNT' },
];

const PHARMACY_NAV: NavItem[] = [
  { label: 'Stock availability', icon: 'pill', section: 'CORE' },
  { label: 'Medicine orders', icon: 'truck', section: 'CORE' },
  { label: 'Prescriptions', icon: 'file', section: 'TOOLS' },
  { label: 'Online delivery', icon: 'activity', section: 'TOOLS' },
  { label: 'Warehouse', icon: 'box', section: 'TOOLS' },
  { label: 'My profile', icon: 'settings', section: 'ACCOUNT' },
];

const ADMIN_NAV: NavItem[] = [
  { label: 'User management', icon: 'users', section: 'CORE' },
  { label: 'Access & security', icon: 'shield', section: 'TOOLS' },
  { label: 'Audit logs', icon: 'activity', section: 'ACCOUNT' },
];

function getNavForRole(role: BackendRole): NavItem[] {
  if (role === 'patient') return PATIENT_NAV;
  if (role === 'doctor') return DOCTOR_NAV;
  if (role === 'pharmacist') return PHARMACY_NAV;
  return ADMIN_NAV;
}

function roleLabel(role: BackendRole) {
  if (role === 'patient') return 'Patient';
  if (role === 'doctor') return 'Doctor';
  if (role === 'pharmacist') return 'Pharmacy';
  return 'Administrator';
}

function roleBasePath(role: BackendRole): string {
  if (role === 'patient') return '/patient';
  if (role === 'doctor') return '/doctor';
  if (role === 'pharmacist') return '/pharmacy';
  return '/admin';
}

function normalizePath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

function isKnownAppPath(pathname: string): boolean {
  if (['/', '/login', '/register', '/patient', '/doctor', '/pharmacy', '/admin'].includes(pathname)) {
    return true;
  }
  return /^\/emergency\/\d+$/.test(pathname);
}

function savedTabForRole(role: BackendRole): string {
  const nav = getNavForRole(role);
  const stored = localStorage.getItem(`carelink_active_tab_${role}`);
  if (stored && nav.some((item) => item.label === stored)) {
    return stored;
  }
  return nav[0].label;
}

const ALL_LANGS: LangCode[] = ['en', 'hi', 'kn'];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [pathname, setPathname] = useState<string>(() => normalizePath(window.location.pathname));
  const [registerRole, setRegisterRole] = useState<'patient' | 'doctor' | 'pharmacist'>('patient');
  const [sessionNotice, setSessionNotice] = useState('');

  const [activeTab, setActiveTabState] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem('carelink_sidebar_collapsed') === 'true'
  );

  const [lang, setLangState] = useState<LangCode>(() => {
    const saved = localStorage.getItem('carelink_lang');
    return saved === 'hi' || saved === 'kn' ? saved : 'en';
  });
  const [langOpen, setLangOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [bellWiggle, setBellWiggle] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('carelink_theme') === 'dark');

  // Sync [data-theme="dark"] on documentElement + body.dark for legacy rules
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    document.body.classList.toggle('dark', darkMode);
    localStorage.setItem('carelink_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('carelink_sidebar_collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  // Live notifications + pop-up toasts
  const [notifications, setNotifications] = useState<LiveNotification[]>([]);
  const [toasts, setToasts] = useState<LiveNotification[]>([]);
  const seenNotifIds = useRef<Set<string>>(new Set());
  const firstPollDone = useRef(false);
  const gChordActive = useRef(false);
  const gChordTimer = useRef<number | null>(null);

  const setLang = useCallback((next: LangCode) => {
    setLangState(next);
    localStorage.setItem('carelink_lang', next);
    setLangOpen(false);
  }, []);

  const t = useCallback((key: string) => translate(lang, key), [lang]);

  const setActiveTab = useCallback(
    (tab: string) => {
      setActiveTabState(tab);
      if (user) {
        localStorage.setItem(`carelink_active_tab_${user.role}`, tab);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [user]
  );

  const pushToast = useCallback((item: LiveNotification) => {
    playNotificationSound();
    setBellWiggle(true);
    setTimeout(() => setBellWiggle(false), 700);
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`CareLink — ${item.title}`, { body: item.detail });
      } catch {
        // Ignore browser notification errors
      }
    }
    setToasts((prev) => [item, ...prev.filter((tItem) => tItem.id !== item.id)].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((tItem) => tItem.id !== item.id));
    }, 5500);
  }, []);

  const navigate = useCallback((target: string, replace = false) => {
    const clean = normalizePath(target);
    if (replace) {
      window.history.replaceState({}, '', clean);
    } else if (normalizePath(window.location.pathname) !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPathname(clean);
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      setUser(null);
      setSessionNotice('Your session expired or you were signed out. Please log in again.');
      navigate('/login', true);
    });
  }, [navigate]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!getStoredToken()) {
        if (mounted) setBootstrapping(false);
        return;
      }
      try {
        const me = await getMeApi();
        if (mounted) {
          setUser(me);
          setActiveTabState(savedTabForRole(me.role));
        }
      } catch {
        if (mounted) setUser(null);
      } finally {
        if (mounted) setBootstrapping(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const emergencyMatch = pathname.match(/^\/emergency\/(\d+)$/);
  const publicEmergencyPatientId = emergencyMatch ? Number(emergencyMatch[1]) : null;
  const isUnknownRoute = !isKnownAppPath(pathname);

  useEffect(() => {
    if (bootstrapping) return;
    if (publicEmergencyPatientId || isUnknownRoute) return;

    if (!user) {
      if (pathname !== '/' && pathname !== '/login' && pathname !== '/register') {
        navigate('/login', true);
      }
      return;
    }

    const expectedPath = roleBasePath(user.role);
    if (pathname !== expectedPath) {
      navigate(expectedPath, true);
    }
  }, [bootstrapping, user, pathname, navigate, publicEmergencyPatientId, isUnknownRoute]);

  // Global Power-User Keyboard Shortcuts: Ctrl+K, Shift+T, [, ?, Esc, G+letter chords
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Ctrl+K / Cmd+K opens Command Palette even from inputs
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!user) return;
        e.preventDefault();
        setCmdOpen((v) => !v);
        setShortcutsOpen(false);
        return;
      }

      if (e.key === 'Escape') {
        setCmdOpen(false);
        setShortcutsOpen(false);
        setAccountOpen(false);
        setBellOpen(false);
        setLangOpen(false);
        setPrivacyOpen(false);
        setLogoutModalOpen(false);
        setMenuOpen(false);
        return;
      }

      if (inInput) return;

      if (e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setDarkMode((v) => !v);
        return;
      }

      if (e.key === '[' && user) {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
        return;
      }

      if (e.key === '?' && user) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        setCmdOpen(false);
        return;
      }

      // G + letter chord navigation
      if (user) {
        const lower = e.key.toLowerCase();
        if (lower === 'g' && !gChordActive.current) {
          gChordActive.current = true;
          if (gChordTimer.current) window.clearTimeout(gChordTimer.current);
          gChordTimer.current = window.setTimeout(() => {
            gChordActive.current = false;
          }, 900);
          return;
        }
        if (gChordActive.current) {
          gChordActive.current = false;
          const nav = getNavForRole(user.role);
          if (lower === 'h' && nav[0]) {
            e.preventDefault();
            setActiveTab(nav[0].label);
          } else if (lower === 'p') {
            const prof = nav.find((n) => n.label === 'My profile');
            if (prof) {
              e.preventDefault();
              setActiveTab(prof.label);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, setActiveTab]);

  // Poll live backend notifications for the signed-in role
  useEffect(() => {
    if (!user) {
      setNotifications([]);
      seenNotifIds.current.clear();
      firstPollDone.current = false;
      return;
    }

    let active = true;

    async function fetchNotifications() {
      if (!user) return;
      const items: LiveNotification[] = [];
      try {
        if (user.role === 'patient') {
          const [appts, orders, consents] = await Promise.all([
            listAppointmentsApi().catch(() => []),
            listOrdersApi().catch(() => []),
            listConsentRequestsApi().catch(() => []),
          ]);
          for (const c of consents.filter((x) => x.status === 'pending')) {
            items.push({
              id: `consent-p-${c.id}`,
              title: 'Doctor requested history access',
              detail: `${c.doctor_name}: ${c.reason}`,
              targetTab: 'Home',
            });
          }
          for (const a of appts.filter((x) => x.status === 'confirmed')) {
            items.push({
              id: `appt-conf-${a.id}`,
              title: `Appointment #${a.id} confirmed`,
              detail: `${a.doctor.full_name} confirmed your visit.`,
              targetTab: 'My appointments',
            });
          }
          for (const o of orders.filter((x) => x.status === 'ready' || x.status === 'confirmed')) {
            items.push({
              id: `ord-p-${o.id}-${o.status}`,
              title: `Medicine order #${o.id} is ${o.status}`,
              detail: `${o.pharmacy_name} updated your order status.`,
              targetTab: 'My orders',
            });
          }
        } else if (user.role === 'doctor') {
          const [appts, consents] = await Promise.all([
            listAppointmentsApi().catch(() => []),
            listConsentRequestsApi().catch(() => []),
          ]);
          for (const a of appts.filter((x) => x.status === 'pending')) {
            items.push({
              id: `appt-d-${a.id}`,
              title: `New appointment request #${a.id}`,
              detail: `${a.patient?.full_name || 'Patient'} — ${a.reason || 'Consultation'}`,
              targetTab: 'Appointments',
            });
          }
          for (const c of consents.filter((x) => x.status === 'approved')) {
            items.push({
              id: `consent-d-${c.id}`,
              title: 'Patient approved 24h record access',
              detail: `${c.patient_name} granted temporary history access.`,
              targetTab: 'Appointments',
            });
          }
        } else if (user.role === 'pharmacist') {
          const [orders, inv] = await Promise.all([
            listOrdersApi().catch(() => []),
            listPharmacyInventoryApi().catch(() => []),
          ]);
          for (const o of orders.filter((x) => x.status === 'pending')) {
            items.push({
              id: `ord-ph-${o.id}`,
              title: `New medicine order #${o.id}`,
              detail: `${o.patient_name} · ₹${Number(o.total_amount).toFixed(2)}`,
              targetTab: 'Orders',
            });
          }
          for (const item of inv.filter((x) => x.stock_quantity < 15)) {
            items.push({
              id: `lowstock-${item.inventory_id}`,
              title: `Low stock: ${item.medicine_name}`,
              detail: `Only ${item.stock_quantity} unit(s) remaining.`,
              targetTab: 'Inventory',
            });
          }
        }
      } catch {
        // Ignore transient poll errors
      }

      if (!active) return;
      setNotifications(items);

      if (firstPollDone.current) {
        for (const item of items) {
          if (!seenNotifIds.current.has(item.id)) {
            pushToast(item);
          }
        }
      } else {
        firstPollDone.current = true;
      }
      for (const item of items) {
        seenNotifIds.current.add(item.id);
      }
    }

    fetchNotifications();
    const timer = setInterval(fetchNotifications, 18000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, pushToast]);

  function handleAuthenticated(nextUser: AuthUser) {
    setUser(nextUser);
    setSessionNotice('');
    setActiveTabState(savedTabForRole(nextUser.role));
    navigate(roleBasePath(nextUser.role), true);
  }

  async function confirmLogout() {
    setLogoutModalOpen(false);
    setAccountOpen(false);
    if (user?.role === 'admin') {
      localStorage.removeItem('carelink_token');
    } else {
      await logoutApi();
    }
    setUser(null);
    setSessionNotice('You have been signed out safely.');
    setBellOpen(false);
    setLangOpen(false);
    navigate('/login', true);
  }

  const navItems = useMemo(() => (user ? getNavForRole(user.role) : []), [user]);
  const currentTab = activeTab || navItems[0]?.label || '';

  const badgeByTab = useMemo(() => {
    const map: Record<string, number> = {};
    for (const n of notifications) {
      map[n.targetTab] = (map[n.targetTab] || 0) + 1;
    }
    return map;
  }, [notifications]);

  const commandItems = useMemo<CommandItem[]>(() => {
    if (!user) return [];
    const navCmds: CommandItem[] = navItems.map((item) => ({
      id: `nav-${item.label}`,
      label: t(item.label),
      section: item.section || 'NAV',
      onSelect: () => setActiveTab(item.label),
    }));
    return [
      ...navCmds,
      {
        id: 'act-theme',
        label: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        section: 'PREFS',
        shortcut: 'Shift+T',
        onSelect: () => setDarkMode((v) => !v),
      },
      {
        id: 'act-sidebar',
        label: sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar',
        section: 'VIEW',
        shortcut: '[',
        onSelect: () => setSidebarCollapsed((v) => !v),
      },
      {
        id: 'act-shortcuts',
        label: 'View Keyboard Shortcuts',
        section: 'HELP',
        shortcut: '?',
        onSelect: () => setShortcutsOpen(true),
      },
      {
        id: 'act-logout',
        label: 'Log out of CareLink',
        section: 'ACCOUNT',
        onSelect: () => setLogoutModalOpen(true),
      },
    ];
  }, [user, navItems, t, setActiveTab, darkMode, sidebarCollapsed]);

  const groupedSections = useMemo(() => {
    const order: Array<NonNullable<NavItem['section']>> = ['CORE', 'DISCOVER', 'TOOLS', 'ACCOUNT'];
    return order
      .map((sec) => ({
        section: sec,
        items: navItems.filter((i) => (i.section || 'CORE') === sec),
      }))
      .filter((g) => g.items.length > 0);
  }, [navItems]);

  const mobileTabs = useMemo(() => navItems.slice(0, 5), [navItems]);

  const appContent = (() => {
    if (publicEmergencyPatientId) {
      return (
        <Suspense fallback={<div style={{ padding: 32 }}><ShimmerSkeleton rows={4} /></div>}>
          <EmergencyPublicCard
            patientId={publicEmergencyPatientId}
            onGoHome={() => navigate(user ? roleBasePath(user.role) : '/login')}
          />
        </Suspense>
      );
    }

    if (isUnknownRoute) {
      return (
        <NotFoundPage
          onGoHome={() => navigate(user ? roleBasePath(user.role) : '/login')}
        />
      );
    }

    if (bootstrapping) {
      return (
        <main className="simple-page">
          <div className="card" style={{ padding: 32, textAlign: 'center', width: 'min(420px, 100%)' }}>
            <Logo />
            <div style={{ marginTop: 18 }}>
              <ShimmerSkeleton rows={2} />
            </div>
          </div>
        </main>
      );
    }

    if (!user) {
      if (pathname === '/') {
        return (
          <Suspense fallback={<div style={{ padding: 32 }}><ShimmerSkeleton rows={5} /></div>}>
            <LandingPage
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((v) => !v)}
              onGoLogin={() => {
                setSessionNotice('');
                navigate('/login');
              }}
              onGoRegister={(role) => {
                setSessionNotice('');
                setRegisterRole(role);
                navigate('/register');
              }}
              onOpenEmergencyDemo={() => navigate('/emergency/1')}
            />
          </Suspense>
        );
      }
      if (pathname === '/register') {
        return (
          <RegisterScreen
            initialRole={registerRole}
            onBackToLogin={() => {
              setSessionNotice('');
              navigate('/login');
            }}
            onAuthenticated={handleAuthenticated}
          />
        );
      }
      return (
        <LoginScreen
          sessionNotice={sessionNotice}
          onAuthenticated={handleAuthenticated}
          onBackHome={() => navigate('/')}
          onGoRegister={(role) => {
            setSessionNotice('');
            setRegisterRole(role);
            navigate('/register');
          }}
        />
      );
    }

    return (
      <div className="saas-shell">
        <ScrollProgressBar />
        <RoutePulseBar routeKey={`${pathname}:${currentTab}`} />
        <CursorAura />
        <ClickSparkLayer />

        {/* Sticky Frosted-Glass Topbar */}
        <header className="saas-topbar">
          <div className="saas-topbar-left">
            <button
              type="button"
              className="menu-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              <Icon name="menu" />
            </button>
            <button
              type="button"
              className="logo-btn"
              onClick={() => {
                if (navItems[0]) setActiveTab(navItems[0].label);
                setMenuOpen(false);
              }}
              title="Go to Home"
            >
              <Logo />
            </button>
            <span className="account-role-pill" style={{ marginTop: 0 }}>
              {t(`${roleLabel(user.role)} portal`)}
            </span>
          </div>

          <div className="saas-topbar-center">
            <button
              type="button"
              className="cmd-trigger-btn"
              onClick={() => setCmdOpen(true)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Icon name="search" size={15} />
                <span>Jump to anything…</span>
              </span>
              <kbd className="kbd-pill">Ctrl K</kbd>
            </button>
          </div>

          <div className="saas-topbar-right">
            {/* Dark / Light theme toggle */}
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDarkMode((v) => !v)}
              title={darkMode ? 'Switch to light mode (Shift+T)' : 'Switch to dark mode (Shift+T)'}
              aria-label="Toggle theme"
            >
              {darkMode ? '☀️' : '🌙'}
            </button>

            {/* Language dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="language"
                onClick={() => {
                  setLangOpen((v) => !v);
                  setBellOpen(false);
                  setAccountOpen(false);
                }}
                title={t('Select language')}
              >
                A<span>文</span> {LANG_LABELS[lang]}⌄
              </button>
              {langOpen && (
                <div className="dropdown-panel" style={{ width: 170 }}>
                  <p className="eyebrow" style={{ margin: '4px 10px 6px' }}>{t('Select language')}</p>
                  {ALL_LANGS.map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={`dropdown-item ${lang === code ? 'active' : ''}`}
                      onClick={() => setLang(code)}
                    >
                      <span>{LANG_LABELS[code]}</span>
                      {lang === code && <b>✓</b>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Live Notification Bell with wiggle */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className={`icon-btn ${bellWiggle ? 'bell-wiggle' : ''}`}
                aria-label={t('Notifications')}
                title={t('Notifications')}
                onClick={() => {
                  setBellOpen((v) => !v);
                  setLangOpen(false);
                  setAccountOpen(false);
                }}
              >
                <Icon name="bell" />
                {notifications.length > 0 && <span className="bell-badge">{notifications.length}</span>}
              </button>
              {bellOpen && (
                <div className="dropdown-panel" style={{ width: 320 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 10px 8px' }}>
                    <p className="eyebrow" style={{ margin: 0 }}>{t('Notifications')}</p>
                    <span className="pill green">{notifications.length}</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="muted" style={{ padding: '10px', margin: 0, fontSize: 13 }}>
                      {t('No new notifications')}
                    </p>
                  ) : (
                    notifications.slice(0, 6).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className="dropdown-item notif-item"
                        onClick={() => {
                          setActiveTab(n.targetTab);
                          setBellOpen(false);
                        }}
                      >
                        <b>{n.title}</b>
                        <small className="muted">{n.detail}</small>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Clickable Profile Pill + Glassmorphic Account Dropdown */}
            <div className="profile-pill-wrap">
              <button
                type="button"
                className="profile-pill-btn"
                onClick={() => {
                  setAccountOpen((v) => !v);
                  setBellOpen(false);
                  setLangOpen(false);
                }}
                aria-expanded={accountOpen}
                aria-label="Account menu"
              >
                <span className="profile-pill-avatar">
                  {initials(user.full_name)}
                  <span className="profile-status-dot pulse-ring" />
                </span>
                <span className="profile-pill-name">{user.full_name.split(' ')[0]}</span>
                <span className={`profile-pill-chevron ${accountOpen ? 'open' : ''}`}>▾</span>
              </button>

              {accountOpen && (
                <div className="account-dropdown" role="menu">
                  <div className="account-dropdown-head">
                    <b>{user.full_name}</b>
                    <small>{user.email}</small>
                    <span className="account-role-pill">{roleLabel(user.role)}</span>
                  </div>

                  {navItems.some((n) => n.label === 'My profile') && (
                    <button
                      type="button"
                      className="account-dropdown-item"
                      onClick={() => {
                        setActiveTab('My profile');
                        setAccountOpen(false);
                      }}
                    >
                      <span>Profile &amp; Settings</span>
                      <kbd className="kbd-pill">G P</kbd>
                    </button>
                  )}

                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => setDarkMode((v) => !v)}
                  >
                    <span>Appearance: {darkMode ? 'Dark' : 'Light'}</span>
                    <kbd className="kbd-pill">Shift+T</kbd>
                  </button>

                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => {
                      setAccountOpen(false);
                      setShortcutsOpen(true);
                    }}
                  >
                    <span>Keyboard shortcuts</span>
                    <kbd className="kbd-pill">?</kbd>
                  </button>

                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => {
                      setAccountOpen(false);
                      setPrivacyOpen(true);
                    }}
                  >
                    <span>{t('Privacy protected')}</span>
                    <Icon name="shield" size={14} />
                  </button>

                  <button
                    type="button"
                    className="account-dropdown-item danger"
                    onClick={() => {
                      setAccountOpen(false);
                      setLogoutModalOpen(true);
                    }}
                  >
                    <span>{t('Log out')}</span>
                    <Icon name="logout" size={15} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Body: Independent Sticky Collapsible Sidebar + Main Content */}
        <div className={`saas-body ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
          <aside className={`saas-sidebar ${menuOpen ? 'mobile-open' : ''}`}>
            {groupedSections.map((group) => (
              <div key={group.section} className="saas-nav-group">
                <div className="sidebar-section-label">{group.section}</div>
                {group.items.map((item) => {
                  const badge = badgeByTab[item.label] || 0;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      className={`saas-nav-item ${currentTab === item.label ? 'active' : ''}`}
                      data-tooltip={t(item.label)}
                      data-has-badge={badge > 0 ? 'true' : 'false'}
                      onClick={() => {
                        setActiveTab(item.label);
                        setMenuOpen(false);
                      }}
                    >
                      <Icon name={item.icon} size={18} />
                      <span className="nav-label">{t(item.label)}</span>
                      {badge > 0 && <span className="nav-badge">{badge}</span>}
                    </button>
                  );
                })}
              </div>
            ))}

            <div className="sidebar-footer">
              <button
                type="button"
                className="sidebar-collapse-btn"
                onClick={() => setSidebarCollapsed((v) => !v)}
                title="Collapse / expand sidebar ([)"
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {sidebarCollapsed ? '→' : '← Collapse'}
                </span>
                <kbd className="kbd-pill">[</kbd>
              </button>
            </div>
          </aside>

          <main
            className="saas-main"
            onClick={() => {
              if (langOpen) setLangOpen(false);
              if (bellOpen) setBellOpen(false);
              if (accountOpen) setAccountOpen(false);
            }}
          >
            <Suspense fallback={<ShimmerSkeleton rows={5} />}>
              <div key={`${user.role}:${currentTab}`} className="tab-stage-enter">
                {user.role === 'patient' && (
                  <PatientDashboard
                    user={user}
                    activeTab={currentTab}
                    setActiveTab={setActiveTab}
                    onUserNameUpdated={(fullName) =>
                      setUser((prev) => (prev ? { ...prev, full_name: fullName } : prev))
                    }
                  />
                )}
                {user.role === 'doctor' && (
                  <DoctorDashboard
                    user={user}
                    activeTab={currentTab}
                    onUserNameUpdated={(fullName) =>
                      setUser((prev) => (prev ? { ...prev, full_name: fullName } : prev))
                    }
                  />
                )}
                {user.role === 'pharmacist' && (
                  <PharmacyDashboard
                    user={user}
                    activeTab={currentTab}
                    onUserNameUpdated={(fullName) =>
                      setUser((prev) => (prev ? { ...prev, full_name: fullName } : prev))
                    }
                  />
                )}
                {user.role === 'admin' && (
                  <AdminDashboard activeTab={currentTab} />
                )}
              </div>
            </Suspense>
          </main>
        </div>

        {/* Mobile Frosted-Glass Bottom Navigation Bar (<= 760px) */}
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {mobileTabs.map((item) => {
            const badge = badgeByTab[item.label] || 0;
            return (
              <button
                key={item.label}
                type="button"
                className={`mobile-nav-tab ${currentTab === item.label ? 'active' : ''}`}
                onClick={() => setActiveTab(item.label)}
              >
                <Icon name={item.icon} size={18} />
                <span>{t(item.label).split(' ')[0]}</span>
                {badge > 0 && <span className="mobile-nav-badge">{badge}</span>}
              </button>
            );
          })}
        </nav>

        <BackToTopButton />

        {/* Live Slide-In Toast Notifications */}
        {toasts.length > 0 && (
          <div className="toast-stack">
            {toasts.map((toast) => (
              <div key={toast.id} className="toast-card">
                <div
                  style={{ flex: 1, cursor: 'pointer' }}
                  onClick={() => {
                    setActiveTab(toast.targetTab);
                    setToasts((prev) => prev.filter((x) => x.id !== toast.id));
                  }}
                >
                  <b>{toast.title}</b>
                  <small>{toast.detail}</small>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== toast.id))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        {(user.role === 'patient' || user.role === 'pharmacist') && (
          <Suspense fallback={null}>
            <CareAIChat
              onBookAppointment={
                user.role === 'patient' ? () => setActiveTab('Book appointment') : undefined
              }
            />
          </Suspense>
        )}

        {/* Power-User Modals */}
        <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} items={commandItems} />
        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        {/* Logout confirmation modal */}
        {logoutModalOpen && (
          <div className="modal-backdrop" onClick={() => setLogoutModalOpen(false)}>
            <div className="modal" style={{ width: 'min(440px, 100%)' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div>
                  <p className="eyebrow">{t('Log out')}</p>
                  <h2>{t('Confirm logout')}</h2>
                </div>
                <button type="button" onClick={() => setLogoutModalOpen(false)}>×</button>
              </div>
              <div className="modal-body">
                <p className="muted" style={{ margin: 0 }}>
                  {t('Are you sure you want to log out?')}
                </p>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn secondary" onClick={() => setLogoutModalOpen(false)}>
                  {t('Cancel')}
                </button>
                <button type="button" className="btn danger" onClick={confirmLogout}>
                  <Icon name="logout" size={16} /> {t('Yes, log out')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Privacy settings modal */}
        {privacyOpen && (
          <div className="modal-backdrop" onClick={() => setPrivacyOpen(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div>
                  <p className="eyebrow">CareLink security</p>
                  <h2>{t('Privacy protected')}</h2>
                </div>
                <button type="button" onClick={() => setPrivacyOpen(false)}>×</button>
              </div>
              <div className="modal-body">
                <div className="notice">
                  <Icon name="shield" />
                  <span>
                    <b>Role-Based Access &amp; 24-Hour Consent</b>
                    <small>
                      Your session uses HS256 JWT authentication with automatic token revocation on password change. Doctors only view patient history after explicit 24-hour consent approval.
                    </small>
                  </span>
                </div>
                <p className="muted" style={{ fontSize: 13 }}>
                  Signed in as <b>{user.full_name}</b> ({user.email}) · Role: <b>{roleLabel(user.role)}</b>
                </p>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn primary" onClick={() => setPrivacyOpen(false)}>
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  })();

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {appContent}
    </I18nContext.Provider>
  );
}

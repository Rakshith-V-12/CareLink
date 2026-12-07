import { useCallback, useEffect, useRef, useState } from 'react';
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
import { ADMIN_NAV, AdminDashboard } from './components/AdminDashboard';
import { LoginScreen, RegisterScreen } from './components/AuthScreens';
import { CareAIChat } from './components/CareAIChat';
import { DOCTOR_NAV, DoctorDashboard } from './components/DoctorDashboard';
import { EmergencyPublicCard } from './components/EmergencyPublicCard';
import { PATIENT_NAV, PatientDashboard } from './components/PatientDashboard';
import { PHARMACY_NAV, PharmacyDashboard } from './components/PharmacyDashboard';
import { CircleIcon, Icon, initials, Logo } from './components/UI';
import { I18nContext, LANG_LABELS, LangCode, translate } from './i18n';
import { playNotificationSound } from './utils/notify';

interface LiveNotification {
  id: string;
  title: string;
  detail: string;
  targetTab: string;
}

function getNavForRole(role: BackendRole) {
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

  const [lang, setLangState] = useState<LangCode>(() => {
    const saved = localStorage.getItem('carelink_lang');
    return saved === 'hi' || saved === 'kn' ? saved : 'en';
  });
  const [langOpen, setLangOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('carelink_theme') === 'dark');

  useEffect(() => {
    document.body.classList.toggle('dark', darkMode);
    localStorage.setItem('carelink_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Live notifications + pop-up toasts
  const [notifications, setNotifications] = useState<LiveNotification[]>([]);
  const [toasts, setToasts] = useState<LiveNotification[]>([]);
  const seenNotifIds = useRef<Set<string>>(new Set());
  const firstPollDone = useRef(false);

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
    },
    [user]
  );

  const pushToast = useCallback((item: LiveNotification) => {
    playNotificationSound();
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(item.title, { body: item.detail });
      } catch {
        // Ignore OS notification errors on insecure origins
      }
    }
    setToasts((prev) => [item, ...prev].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== item.id));
    }, 5500);
  }, []);

  const navigate = useCallback((to: string, replace = false) => {
    const target = normalizePath(to);
    if (normalizePath(window.location.pathname) !== target) {
      if (replace) window.history.replaceState(null, '', target);
      else window.history.pushState(null, '', target);
    }
    setPathname(target);
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      setUser(null);
      setSessionNotice('Your session has expired or is no longer valid. Please sign in again.');
      navigate('/login', true);
    });
    return () => setOnUnauthorizedHandler(null);
  }, [navigate]);

  // Restore session + last visited tab on page refresh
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

  useEffect(() => {
    if (bootstrapping) return;

    // Public Emergency Medical Card route works for ANY scanner (no login required)
    if (publicEmergencyPatientId) return;

    if (!user) {
      if (pathname !== '/login' && pathname !== '/register') {
        navigate('/login', true);
      }
      return;
    }

    const expectedPath = roleBasePath(user.role);
    if (pathname !== expectedPath) {
      navigate(expectedPath, true);
    }
  }, [bootstrapping, user, pathname, navigate, publicEmergencyPatientId]);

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
              detail: `${a.patient?.full_name || 'Patient'} booked a visit.`,
              targetTab: 'Appointments',
            });
          }
          for (const c of consents.filter((x) => x.status === 'approved')) {
            items.push({
              id: `consent-d-${c.id}`,
              title: 'Medical history access granted',
              detail: `${c.patient_name} approved your consent request.`,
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
              targetTab: 'Medicine orders',
            });
          }
          for (const m of inv.filter((x) => x.stock_quantity <= 10)) {
            items.push({
              id: `stock-low-${m.inventory_id}-${m.stock_quantity}`,
              title: m.stock_quantity === 0 ? `Out of stock: ${m.medicine_name}` : `Low stock: ${m.medicine_name}`,
              detail: `${m.stock_quantity} unit(s) remaining in inventory.`,
              targetTab: 'Warehouse',
            });
          }
        }
      } catch {
        // Ignore transient poll errors
      }

      if (!active) return;
      setNotifications(items);

      if (!firstPollDone.current) {
        items.forEach((n) => seenNotifIds.current.add(n.id));
        firstPollDone.current = true;
      } else {
        for (const n of items) {
          if (!seenNotifIds.current.has(n.id)) {
            seenNotifIds.current.add(n.id);
            pushToast(n);
          }
        }
      }
    }

    fetchNotifications();
    const timer = setInterval(fetchNotifications, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, pushToast]);

  function handleAuthenticated(loggedInUser: AuthUser) {
    setSessionNotice('');
    setUser(loggedInUser);
    const nextTab = savedTabForRole(loggedInUser.role);
    setActiveTabState(nextTab);
    navigate(roleBasePath(loggedInUser.role), true);
  }

  async function confirmLogout() {
    setLogoutModalOpen(false);
    if (user) {
      localStorage.removeItem(`carelink_active_tab_${user.role}`);
      await logoutApi();
    }
    setUser(null);
    setSessionNotice('');
    setBellOpen(false);
    setLangOpen(false);
    navigate('/login', true);
  }

  const appContent = (() => {
    if (publicEmergencyPatientId) {
      return (
        <EmergencyPublicCard
          patientId={publicEmergencyPatientId}
          onGoHome={() => navigate(user ? roleBasePath(user.role) : '/login')}
        />
      );
    }

    if (bootstrapping) {
      return (
        <main className="simple-page">
          <div className="card" style={{ padding: 32, textAlign: 'center' }}>
            <Logo />
            <p className="muted" style={{ marginTop: 14, marginBottom: 0 }}>
              Restoring your CareLink session…
            </p>
          </div>
        </main>
      );
    }

    if (!user) {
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
          onGoRegister={(role) => {
            setSessionNotice('');
            setRegisterRole(role);
            navigate('/register');
          }}
        />
      );
    }

    const navItems = getNavForRole(user.role);
    const currentTab = activeTab || navItems[0].label;

    return (
      <div className="app-shell">
        <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
          <button
            type="button"
            className="logo-btn"
            style={{ padding: '0 10px', marginBottom: 30 }}
            onClick={() => {
              setActiveTab(navItems[0].label);
              setMenuOpen(false);
            }}
            title={`Go to ${navItems[0].label}`}
          >
            <Logo light />
          </button>

          <nav>
            {navItems.map((item) => (
              <button
                key={item.label}
                className={currentTab === item.label ? 'active' : ''}
                onClick={() => {
                  setActiveTab(item.label);
                  setMenuOpen(false);
                }}
              >
                <Icon name={item.icon} />
                <span>{t(item.label)}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-help">
            <CircleIcon name="shield" tone="blue" />
            <b>{t('Privacy protected')}</b>
            <p>Your access follows CareLink JWT &amp; role-based security policies.</p>
            <button type="button" onClick={() => setPrivacyOpen(true)}>
              {t('View privacy settings')}
            </button>
          </div>
          <small className="version">CareLink v2.0 · Secure portal</small>
        </aside>

        <div className="main-shell">
          <header className="topbar">
            <button
              className="menu-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              <Icon name="menu" />
            </button>
            <div>
              <p className="crumb">
                CareLink <span>/</span> {t(`${roleLabel(user.role)} portal`)}
              </p>
              <h2>{t('Good day')}, {user.full_name}</h2>
            </div>
            <div className="top-actions">
              {/* Dark / Light theme toggle */}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDarkMode((v) => !v)}
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label="Toggle dark mode"
              >
                {darkMode ? '☀️' : '🌙'}
              </button>

              {/* Language dropdown selector */}
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="language"
                  onClick={() => {
                    setLangOpen((v) => !v);
                    setBellOpen(false);
                  }}
                  title={t('Select language')}
                >
                  A<span>文</span> {LANG_LABELS[lang]}⌄
                </button>
                {langOpen && (
                  <div className="dropdown-menu lang-menu">
                    {ALL_LANGS.map((code) => (
                      <button
                        type="button"
                        key={code}
                        className={`lang-option ${lang === code ? 'active' : ''}`}
                        onClick={() => setLang(code)}
                      >
                        <span>{LANG_LABELS[code]}</span>
                        {lang === code && <Icon name="check" size={14} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Live Notifications bell */}
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="bell"
                  onClick={() => {
                    setBellOpen((v) => !v);
                    setLangOpen(false);
                  }}
                  aria-label={t('Notifications')}
                >
                  <Icon name="bell" />
                  {notifications.length > 0 && <i>{notifications.length}</i>}
                </button>
                {bellOpen && (
                  <div className="dropdown-menu">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <h4 style={{ margin: 0 }}>{t('Notifications')} ({notifications.length})</h4>
                      <button
                        type="button"
                        className="text-button"
                        style={{ fontSize: 11 }}
                        onClick={() =>
                          pushToast({
                            id: `test-${Date.now()}`,
                            title: 'CareLink Alert',
                            detail: 'Live sound notifications are active for your portal.',
                            targetTab: currentTab,
                          })
                        }
                      >
                        {t('Test notification')}
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="muted" style={{ fontSize: 12, margin: '8px 0 2px' }}>
                        {t('No new notifications')}
                      </p>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <button
                          type="button"
                          key={n.id}
                          className="notif-clickable"
                          onClick={() => {
                            setActiveTab(n.targetTab);
                            setBellOpen(false);
                          }}
                        >
                          <b>{n.title}</b>
                          <small>{n.detail}</small>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="profile">
                <span>{initials(user.full_name)}</span>
                <div>
                  <b>{user.full_name}</b>
                  <small>{roleLabel(user.role)}</small>
                </div>
              </div>
              <button
                className="icon-btn"
                onClick={() => setLogoutModalOpen(true)}
                title={t('Log out')}
                aria-label={t('Log out')}
              >
                <Icon name="logout" />
              </button>
            </div>
          </header>

          <main className="content">
            {user.role === 'patient' && (
              <PatientDashboard
                user={user}
                activeTab={currentTab}
                setActiveTab={setActiveTab}
                onUserNameUpdated={(name) => setUser((u) => (u ? { ...u, full_name: name } : u))}
              />
            )}
            {user.role === 'doctor' && (
              <DoctorDashboard
                user={user}
                activeTab={currentTab}
                onUserNameUpdated={(name) => setUser((u) => (u ? { ...u, full_name: name } : u))}
              />
            )}
            {user.role === 'pharmacist' && (
              <PharmacyDashboard
                user={user}
                activeTab={currentTab}
                onUserNameUpdated={(name) => setUser((u) => (u ? { ...u, full_name: name } : u))}
              />
            )}
            {user.role === 'admin' && <AdminDashboard activeTab={currentTab} />}
          </main>
        </div>

        {/* Pop-up toast stack */}
        {toasts.length > 0 && (
          <div className="toast-stack" role="status" aria-live="polite">
            {toasts.map((toast) => (
              <div className="toast-card" key={toast.id}>
                <Icon name="bell" size={18} />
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
          <CareAIChat
            onBookAppointment={
              user.role === 'patient' ? () => setActiveTab('Book appointment') : undefined
            }
          />
        )}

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
                  {t('Yes, log out')}
                </button>
              </div>
            </div>
          </div>
        )}

        {privacyOpen && (
          <div className="modal-backdrop" onClick={() => setPrivacyOpen(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div>
                  <p className="eyebrow">Security &amp; compliance</p>
                  <h2>{t('View privacy settings')}</h2>
                </div>
                <button type="button" onClick={() => setPrivacyOpen(false)}>×</button>
              </div>
              <div className="modal-body">
                <div className="notice">
                  <Icon name="shield" size={18} />
                  <span>
                    <b>Server-enforced ownership &amp; RBAC</b>
                    <small>
                      Every request verifies your JWT signature and reloads your role and active status directly from MySQL.
                    </small>
                  </span>
                </div>
                <p className="muted">
                  • Patients control doctor access to full medical history via 24-hour consent grants.<br />
                  • Doctors can only view assigned appointments and issue prescriptions for their own visits.<br />
                  • Pharmacies can only manage their own inventory and view prescriptions linked to their assigned orders.
                </p>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn primary" onClick={() => setPrivacyOpen(false)}>
                  Close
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

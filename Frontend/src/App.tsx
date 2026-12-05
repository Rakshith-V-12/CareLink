import { useCallback, useEffect, useState } from 'react';
import {
  AuthUser,
  BackendRole,
  getMeApi,
  getStoredToken,
  logoutApi,
  setOnUnauthorizedHandler,
} from './api/client';
import { LoginScreen, RegisterScreen } from './components/AuthScreens';
import { DOCTOR_NAV, DoctorDashboard } from './components/DoctorDashboard';
import { PATIENT_NAV, PatientDashboard } from './components/PatientDashboard';
import { PHARMACY_NAV, PharmacyDashboard } from './components/PharmacyDashboard';
import { CircleIcon, Icon, initials, Logo } from './components/UI';

function getNavForRole(role: BackendRole) {
  if (role === 'patient') return PATIENT_NAV;
  if (role === 'doctor') return DOCTOR_NAV;
  return PHARMACY_NAV;
}

function roleLabel(role: BackendRole) {
  if (role === 'patient') return 'Patient';
  if (role === 'doctor') return 'Doctor';
  return 'Pharmacy';
}

function roleBasePath(role: BackendRole): string {
  if (role === 'patient') return '/patient';
  if (role === 'doctor') return '/doctor';
  return '/pharmacy';
}

function normalizePath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [pathname, setPathname] = useState<string>(() => normalizePath(window.location.pathname));
  const [registerRole, setRegisterRole] = useState<BackendRole>('patient');
  const [sessionNotice, setSessionNotice] = useState('');

  const [activeTab, setActiveTab] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const navigate = useCallback((to: string, replace = false) => {
    const target = normalizePath(to);
    if (normalizePath(window.location.pathname) !== target) {
      if (replace) window.history.replaceState(null, '', target);
      else window.history.pushState(null, '', target);
    }
    setPathname(target);
  }, []);

  // Listen to browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => setPathname(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global 401 handler: immediately return user to /login if token expires mid-session
  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      setUser(null);
      setSessionNotice('Your session has expired or is no longer valid. Please sign in again.');
      navigate('/login', true);
    });
    return () => setOnUnauthorizedHandler(null);
  }, [navigate]);

  // Restore session on initial load via GET /api/auth/me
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
          setActiveTab(getNavForRole(me.role)[0].label);
        }
      } catch {
        if (mounted) {
          setUser(null);
        }
      } finally {
        if (mounted) setBootstrapping(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Protected route & role guard: keep URL synced with auth state and role
  useEffect(() => {
    if (bootstrapping) return;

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
  }, [bootstrapping, user, pathname, navigate]);

  function handleAuthenticated(loggedInUser: AuthUser) {
    setSessionNotice('');
    setUser(loggedInUser);
    setActiveTab(getNavForRole(loggedInUser.role)[0].label);
    navigate(roleBasePath(loggedInUser.role), true);
  }

  async function handleLogout() {
    await logoutApi();
    setUser(null);
    setSessionNotice('');
    navigate('/login', true);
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
        <Logo light />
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
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-help">
          <CircleIcon name="shield" tone="blue" />
          <b>Privacy protected</b>
          <p>All requests are verified with JWT and role-based access control.</p>
        </div>
        <small className="version">CareLink v2.0 · Connected to MySQL API</small>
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
              CareLink <span>/</span> {roleLabel(user.role)} portal
            </p>
            <h2>Welcome, {user.full_name}</h2>
          </div>
          <div className="top-actions">
            <div className="profile">
              <span>{initials(user.full_name)}</span>
              <div>
                <b>{user.full_name}</b>
                <small>{roleLabel(user.role)}</small>
              </div>
            </div>
            <button
              className="icon-btn"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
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
        </main>
      </div>
    </div>
  );
}

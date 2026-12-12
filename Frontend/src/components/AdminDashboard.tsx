import { useCallback, useEffect, useState } from 'react';
import { MiniBarChart } from './HealthAnalyticsWidgets';
import { ShimmerSkeleton } from './MotionPrimitives';
import {
  AdminOverview,
  AdminUserRow,
  getAdminOverviewApi,
  listAdminUsersApi,
  updateAdminUserStatusApi,
} from '../api/client';
import { useI18n } from '../i18n';
import { Badge, ErrorAlert, formatDateTime, Icon, initials, StatCard } from './UI';

export const ADMIN_NAV = [
  { label: 'User management', icon: 'users' },
  { label: 'Access & security', icon: 'shield' },
  { label: 'Audit logs', icon: 'activity' },
];

export function AdminDashboard({ activeTab }: { activeTab: string }) {
  const { t } = useI18n();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [selected, setSelected] = useState<AdminUserRow | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [auditLog, setAuditLog] = useState<{ time: string; action: string; target: string }[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, list] = await Promise.all([
        getAdminOverviewApi(),
        listAdminUsersApi(),
      ]);
      setOverview(ov);
      setUsers(list);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function toggleStatus(u: AdminUserRow, nextActive: boolean) {
    setBusyId(u.id);
    setError(null);
    setNotice('');
    try {
      await updateAdminUserStatusApi(u.id, nextActive);
      const label = nextActive ? 'Activated account' : 'Deactivated account';
      setAuditLog((prev) => [
        { time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), action: label, target: `${u.full_name} (${u.email})` },
        ...prev,
      ]);
      setNotice(`${u.full_name} is now ${nextActive ? 'active' : 'deactivated'}.`);
      setSelected(null);
      await loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (q && !`${u.full_name} ${u.email} ${u.specialization || ''} ${u.pharmacy_name || ''} ${u.license_number || ''}`.toLowerCase().includes(q)) {
      return false;
    }
    if (roleFilter && u.role !== roleFilter) return false;
    return true;
  });

  if (activeTab === 'Audit logs') {
    return (
      <>
        <section className="welcome">
          <div>
            <p className="eyebrow">Administration</p>
            <h1>Session audit logs</h1>
            <p>Account status changes performed during this administrator session.</p>
          </div>
        </section>
        <section className="card">
          {auditLog.length === 0 ? (
            <p className="muted">No account status changes recorded yet in this session.</p>
          ) : (
            auditLog.map((entry, idx) => (
              <div className="timeline-row" key={idx}>
                <i />
                <small>{entry.time}</small>
                <div>
                  <b>{entry.action}</b>
                  <p>Target: {entry.target}</p>
                </div>
              </div>
            ))
          )}
        </section>
      </>
    );
  }

  if (activeTab === 'Access & security') {
    return (
      <>
        <section className="welcome">
          <div>
            <p className="eyebrow">Governance</p>
            <h1>Access &amp; security</h1>
            <p>CareLink role isolation and authentication protections.</p>
          </div>
        </section>
        <section className="card">
          <div className="notice">
            <Icon name="shield" size={18} />
            <span>
              <b>Isolated Admin Authentication</b>
              <small>Only the 2 pre-authorized accounts in <code>admin_accounts</code> can sign in as Administrator. Public self-registration for admin is blocked at both API and database levels.</small>
            </span>
          </div>
          <p className="muted">
            • Administrators can view account metadata and activate/deactivate user accounts.<br />
            • Administrators cannot read patient medical histories, clinical notes, or prescriptions.<br />
            • All tokens use signed HS256 JWTs and verify live account status in MySQL on every request.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <ErrorAlert error={error} />
      {notice && <div className="alert success">{notice}</div>}

      <section className="welcome">
        <div>
          <p className="eyebrow">{t('Administrator portal')}</p>
          <h1>{t('User & partner management')}</h1>
          <p>Live MySQL directory of CareLink patients, doctors, and pharmacies.</p>
        </div>
        <div className="admin-notice">
          <Icon name="shield" />
          <span><b>Authenticated Admin Session</b><small>Patient medical records remain strictly restricted.</small></span>
        </div>
      </section>

      <div className="stats">
        <StatCard icon="users" tone="teal" label="Total accounts" value={overview?.total_users ?? '—'} meta={`${overview?.active_users ?? 0} active`} />
        <StatCard icon="activity" tone="blue" label="Doctors" value={overview?.doctors ?? '—'} meta="Registered physicians" />
        <StatCard icon="pill" tone="amber" label="Pharmacies" value={overview?.pharmacies ?? '—'} meta="Partner stores" />
        <StatCard icon="calendar" tone="purple" label="Platform activity" value={overview ? overview.total_appointments + overview.total_orders : '—'} meta={`${overview?.total_appointments ?? 0} appts · ${overview?.total_orders ?? 0} orders`} />
      </div>

      {overview && (
        <MiniBarChart
          eyebrow="Ecosystem mix"
          title="Registered Accounts by Role"
          data={[
            { label: 'Patients', value: Math.max(0, overview.total_users - overview.doctors - overview.pharmacies), color: '#0d9488' },
            { label: 'Doctors', value: overview.doctors, color: '#2563eb' },
            { label: 'Partner Pharmacies', value: overview.pharmacies, color: '#f59e0b' },
          ]}
        />
      )}

      <section className="card table-card">
        <div className="table-tools" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <div className="search">
            <Icon name="search" size={18} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, specialization, or pharmacy…"
            />
          </div>
          <div className="filter-pills">
            {[
              { key: '', label: `All (${users.length})` },
              { key: 'patient', label: `Patients (${users.filter((u) => u.role === 'patient').length})` },
              { key: 'doctor', label: `Doctors (${users.filter((u) => u.role === 'doctor').length})` },
              { key: 'pharmacist', label: `Pharmacies (${users.filter((u) => u.role === 'pharmacist').length})` },
            ].map((opt) => (
              <button
                key={opt.key || 'all'}
                type="button"
                className={`filter-pill ${roleFilter === opt.key ? 'active' : ''}`}
                onClick={() => setRoleFilter(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Role</th>
                <th>Details</th>
                <th>Created</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ padding: 18 }}><ShimmerSkeleton rows={3} /></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="empty-state">No matching accounts.</td></tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(u)}>
                    <td>
                      <div className="applicant">
                        <span>{initials(u.full_name)}</span>
                        <div>
                          <b>{u.full_name}</b>
                          <div className="muted" style={{ fontSize: 11 }}>{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{u.role}</td>
                    <td>
                      {u.role === 'doctor'
                        ? `${u.specialization || '—'} (${u.qualification || '—'})`
                        : u.role === 'pharmacist'
                        ? `${u.pharmacy_name || '—'}${u.license_number ? ` · ${u.license_number}` : ''}`
                        : u.phone || 'Patient account'}
                    </td>
                    <td>{formatDateTime(u.created_at)}</td>
                    <td>
                      <Badge tone={u.is_active ? 'teal' : 'coral'}>
                        {u.is_active ? 'Active' : 'Deactivated'}
                      </Badge>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="table-action"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(u);
                        }}
                      >
                        Review <Icon name="chevron" size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="restricted">
        <Icon name="lock" />
        <div>
          <b>Restricted: patient consent required</b>
          <span>Administrators can manage accounts and security metadata, but cannot access patient medical records or prescriptions.</span>
        </div>
      </div>

      {selected && (
        <div className="drawer-backdrop" onClick={() => setSelected(null)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <p className="eyebrow">Account review</p>
                <h2>{selected.full_name}</h2>
              </div>
              <button type="button" onClick={() => setSelected(null)}>×</button>
            </div>
            <Badge tone={selected.is_active ? 'teal' : 'coral'}>
              {selected.is_active ? 'Active' : 'Deactivated'}
            </Badge>

            <div className="detail-section">
              <h3>Account metadata</h3>
              <dl>
                <div><dt>User ID</dt><dd>#{selected.id}</dd></div>
                <div><dt>Role</dt><dd style={{ textTransform: 'capitalize' }}>{selected.role}</dd></div>
                <div><dt>Email</dt><dd>{selected.email}</dd></div>
                <div><dt>Phone</dt><dd>{selected.phone || '—'}</dd></div>
                {selected.specialization && <div><dt>Specialization</dt><dd>{selected.specialization}</dd></div>}
                {selected.pharmacy_name && <div><dt>Pharmacy</dt><dd>{selected.pharmacy_name}</dd></div>}
                {selected.license_number && <div><dt>License #</dt><dd>{selected.license_number}</dd></div>}
              </dl>
            </div>

            <div className="drawer-actions">
              {selected.is_active ? (
                <button
                  type="button"
                  className="btn danger"
                  disabled={busyId === selected.id}
                  onClick={() => toggleStatus(selected, false)}
                >
                  {busyId === selected.id ? 'Updating…' : 'Deactivate account'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  disabled={busyId === selected.id}
                  onClick={() => toggleStatus(selected, true)}
                >
                  <Icon name="check" size={16} /> {busyId === selected.id ? 'Updating…' : 'Activate account'}
                </button>
              )}
              <button type="button" className="btn secondary" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

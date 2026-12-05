import { FormEvent, useEffect, useState } from 'react';
import { AuthUser, getProfileApi, updateProfileApi } from '../api/client';
import { ErrorAlert } from './UI';

export function ProfileSection({
  user,
  onUserNameUpdated,
}: {
  user: AuthUser;
  onUserNameUpdated: (fullName: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState('');

  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone || '');
  const [roleFields, setRoleFields] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await getProfileApi(user.role);
        if (!mounted) return;
        setFullName(data.full_name || '');
        setPhone(data.phone || '');
        const p = data.profile || {};
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(p)) {
          if (['id', 'created_at', 'updated_at'].includes(k)) continue;
          next[k] = v === null || v === undefined ? '' : String(v);
        }
        setRoleFields(next);
      } catch (err) {
        if (mounted) setError(err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [user.role]);

  function setField(key: string, value: string) {
    setRoleFields((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess('');
    try {
      const payload: Record<string, unknown> = {
        full_name: fullName,
        phone: phone || null,
      };

      if (user.role === 'doctor') {
        payload.specialization = roleFields.specialization;
        payload.qualification = roleFields.qualification;
        payload.experience_years = Number(roleFields.experience_years || 0);
        payload.consultation_fee = Number(roleFields.consultation_fee || 0);
      } else if (user.role === 'patient') {
        payload.date_of_birth = roleFields.date_of_birth || null;
        payload.gender = roleFields.gender || null;
        payload.blood_group = roleFields.blood_group || null;
        payload.address = roleFields.address || null;
        payload.emergency_contact = roleFields.emergency_contact || null;
      } else {
        payload.pharmacy_name = roleFields.pharmacy_name;
        payload.license_number = roleFields.license_number || null;
        payload.address = roleFields.address || null;
        payload.contact_number = roleFields.contact_number || null;
      }

      const updated = await updateProfileApi(user.role, payload);
      onUserNameUpdated(updated.full_name);
      setSuccess('Profile saved to database.');
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="welcome">
        <div>
          <p className="eyebrow">Account settings</p>
          <h1>My profile</h1>
          <p>Update your personal and role-specific CareLink details. Email and role are protected.</p>
        </div>
      </section>

      <section className="card">
        <ErrorAlert error={error} />
        {success && <div className="alert success">{success}</div>}

        {loading ? (
          <p className="muted">Loading profile…</p>
        ) : (
          <form onSubmit={handleSave}>
            <div className="form-grid">
              <label className="field">
                <span>Full name *</span>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </label>
              <label className="field">
                <span>Email (read-only)</span>
                <input disabled value={user.email} />
              </label>
              <label className="field">
                <span>Phone number</span>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
              </label>
              <label className="field">
                <span>Role (read-only)</span>
                <input disabled value={user.role} />
              </label>

              {user.role === 'patient' && (
                <>
                  <label className="field">
                    <span>Date of birth</span>
                    <input type="date" value={roleFields.date_of_birth || ''} onChange={(e) => setField('date_of_birth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Gender</span>
                    <select value={roleFields.gender || ''} onChange={(e) => setField('gender', e.target.value)}>
                      <option value="">Not specified</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                      <option value="prefer_not_to_say">Prefer not to say</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Blood group</span>
                    <select value={roleFields.blood_group || ''} onChange={(e) => setField('blood_group', e.target.value)}>
                      <option value="">Not specified</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Emergency contact</span>
                    <input value={roleFields.emergency_contact || ''} onChange={(e) => setField('emergency_contact', e.target.value)} />
                  </label>
                  <label className="field full-span">
                    <span>Address</span>
                    <input value={roleFields.address || ''} onChange={(e) => setField('address', e.target.value)} />
                  </label>
                </>
              )}

              {user.role === 'doctor' && (
                <>
                  <label className="field">
                    <span>Specialization *</span>
                    <input required value={roleFields.specialization || ''} onChange={(e) => setField('specialization', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Qualification *</span>
                    <input required value={roleFields.qualification || ''} onChange={(e) => setField('qualification', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Experience (years)</span>
                    <input type="number" min={0} max={70} value={roleFields.experience_years || '0'} onChange={(e) => setField('experience_years', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Consultation fee (₹)</span>
                    <input type="number" min={0} step="0.01" value={roleFields.consultation_fee || '0'} onChange={(e) => setField('consultation_fee', e.target.value)} />
                  </label>
                </>
              )}

              {user.role === 'pharmacist' && (
                <>
                  <label className="field">
                    <span>Pharmacy name *</span>
                    <input required value={roleFields.pharmacy_name || ''} onChange={(e) => setField('pharmacy_name', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>License number</span>
                    <input value={roleFields.license_number || ''} onChange={(e) => setField('license_number', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Store contact number</span>
                    <input value={roleFields.contact_number || ''} onChange={(e) => setField('contact_number', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Store address</span>
                    <input value={roleFields.address || ''} onChange={(e) => setField('address', e.target.value)} />
                  </label>
                </>
              )}
            </div>

            <div className="button-row" style={{ marginTop: 8 }}>
              <button className="btn primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save profile changes'}
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}

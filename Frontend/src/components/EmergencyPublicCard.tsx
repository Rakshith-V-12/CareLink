import { useEffect, useState } from 'react';
import { getPublicEmergencyCardApi, PublicEmergencyCard } from '../api/client';
import { AnimatedGridBeams, AuroraBackground, EkgPulseLine, TiltCard } from './MotionPrimitives';
import { Icon, Logo } from './UI';

function extractPhoneDigits(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/\+?\d[\d\s\-()]{6,}\d/);
  if (!match) return null;
  return match[0].replace(/[^\d+]/g, '');
}

function formatDob(dob: string | null): string {
  if (!dob) return 'Not specified';
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return dob;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function EmergencyPublicCard({
  patientId,
  onGoHome,
}: {
  patientId: number;
  onGoHome: () => void;
}) {
  const [card, setCard] = useState<PublicEmergencyCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getPublicEmergencyCardApi(patientId)
      .then((data) => {
        if (active) setCard(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load emergency card');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [patientId]);

  const emergencyPhone = extractPhoneDigits(card?.emergency_contact || null);
  const patientPhone = extractPhoneDigits(card?.phone || null);
  const hasAllergyAlert = Boolean(
    card?.allergies &&
      card.allergies.toLowerCase() !== 'none reported' &&
      card.allergies.toLowerCase() !== 'none'
  );

  return (
    <main
      className="simple-page"
      style={{
        position: 'relative',
        minHeight: '100vh',
        padding: '24px 16px',
        background: 'linear-gradient(160deg, #1b0b0e 0%, #3a1219 45%, #0b3c49 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <AnimatedGridBeams />
      <AuroraBackground />
      <div style={{ width: 'min(520px, 100%)', position: 'relative', zIndex: 2 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <Logo light />
          <span
            style={{
              background: '#ef4444',
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.08em',
              padding: '6px 12px',
              borderRadius: 999,
              textTransform: 'uppercase',
            }}
          >
            Medical Emergency ID
          </span>
        </div>

        <TiltCard maxTilt={4} className="holo-foil" style={{ borderRadius: 18 }}>
          <section
            className="card"
            style={{
              padding: 24,
              borderRadius: 18,
              background: '#ffffff',
              color: '#0f172a',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
            }}
          >
            <div style={{ marginBottom: 8 }}>
              <EkgPulseLine height={22} />
            </div>
          {loading && (
            <div style={{ textAlign: 'center', padding: '28px 0' }}>
              <p className="muted" style={{ margin: 0 }}>
                Loading verified CareLink emergency record…
              </p>
            </div>
          )}

          {!loading && error && (
            <div style={{ textAlign: 'center', padding: '24px 0' }}>
              <h2 style={{ marginTop: 0, color: '#b91c1c' }}>Emergency Card Unavailable</h2>
              <p className="muted">{error}</p>
              <button type="button" className="btn primary" onClick={onGoHome}>
                Open CareLink Portal
              </button>
            </div>
          )}

          {!loading && card && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  paddingBottom: 18,
                  borderBottom: '1px solid #e2e8f0',
                }}
              >
                <div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      color: '#64748b',
                      textTransform: 'uppercase',
                    }}
                  >
                    Patient Name
                  </p>
                  <h1 style={{ margin: '4px 0 4px', fontSize: 26, color: '#0b3c49' }}>
                    {card.full_name}
                  </h1>
                  <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>
                    DOB: {formatDob(card.date_of_birth)}
                    {card.gender ? ` · ${card.gender}` : ''}
                  </p>
                </div>

                <div
                  style={{
                    minWidth: 84,
                    padding: '12px 14px',
                    borderRadius: 14,
                    background: '#fef2f2',
                    border: '2px solid #ef4444',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      lineHeight: 1,
                      color: '#dc2626',
                    }}
                  >
                    {card.blood_group || 'N/A'}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: '#991b1b',
                      marginTop: 4,
                      textTransform: 'uppercase',
                    }}
                  >
                    Blood Group
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: 18,
                  padding: 16,
                  borderRadius: 12,
                  background: hasAllergyAlert ? '#fff7ed' : '#f8fafc',
                  border: hasAllergyAlert ? '2px solid #f97316' : '1px solid #e2e8f0',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: hasAllergyAlert ? '#c2410c' : '#475569',
                  }}
                >
                  <Icon name="emergency" size={16} />
                  <span>Known Allergies &amp; Medical Alerts</span>
                </div>
                <p
                  style={{
                    margin: '8px 0 0',
                    fontSize: 17,
                    fontWeight: 700,
                    color: hasAllergyAlert ? '#9a3412' : '#0f172a',
                  }}
                >
                  {card.allergies || 'None reported'}
                </p>
              </div>

              <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                    Emergency Contact
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: '#0f172a' }}>
                    {card.emergency_contact || 'Not set'}
                  </div>
                </div>

                {card.address && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                      Address
                    </div>
                    <div style={{ fontSize: 14, marginTop: 4, color: '#0f172a' }}>{card.address}</div>
                  </div>
                )}

                {card.family_contacts && card.family_contacts.length > 0 && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                      Family Circle
                    </div>
                    <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                      {card.family_contacts.map((f, i) => (
                        <div key={i} style={{ fontSize: 14, color: '#0f172a' }}>
                          <b>{f.member_name}</b>
                          {f.relationship ? ` (${f.relationship})` : ''}
                          {f.blood_group ? ` · Blood: ${f.blood_group}` : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div
                style={{
                  marginTop: 20,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                {emergencyPhone && (
                  <a
                    href={`tel:${emergencyPhone}`}
                    className="btn primary"
                    style={{
                      flex: '1 1 200px',
                      textDecoration: 'none',
                      textAlign: 'center',
                      background: '#dc2626',
                      borderColor: '#dc2626',
                    }}
                  >
                    Call Emergency Contact
                  </a>
                )}
                {!emergencyPhone && patientPhone && (
                  <a
                    href={`tel:${patientPhone}`}
                    className="btn primary"
                    style={{
                      flex: '1 1 200px',
                      textDecoration: 'none',
                      textAlign: 'center',
                      background: '#dc2626',
                      borderColor: '#dc2626',
                    }}
                  >
                    Call Patient Phone
                  </a>
                )}
                <a
                  href="tel:108"
                  className="btn secondary"
                  style={{
                    flex: '1 1 160px',
                    textDecoration: 'none',
                    textAlign: 'center',
                  }}
                >
                  Call Ambulance (108)
                </a>
              </div>

              <div
                style={{
                  marginTop: 18,
                  paddingTop: 14,
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  fontSize: 12,
                  color: '#64748b',
                }}
              >
                <span>Verified CareLink ID #{card.patient_id}</span>
                <button
                  type="button"
                  onClick={onGoHome}
                  style={{
                    border: 0,
                    background: 'transparent',
                    color: '#0b3c49',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Open CareLink →
                </button>
              </div>
            </>
          )}
          </section>
        </TiltCard>
      </div>
    </main>
  );
}

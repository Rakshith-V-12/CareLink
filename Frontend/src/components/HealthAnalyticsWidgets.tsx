import { FormEvent, useMemo, useState } from 'react';
import { EkgPulseLine, ProgressRing, SpotlightCard } from './MotionPrimitives';

interface StoredVitals {
  bpSys: number;
  bpDia: number;
  heartRate: number;
  bloodSugar: number;
  weightKg: number;
  heightCm: number;
  hrHistory: number[];
  updatedAt: string;
}

const DEFAULT_VITALS: StoredVitals = {
  bpSys: 118,
  bpDia: 76,
  heartRate: 72,
  bloodSugar: 94,
  weightKg: 68,
  heightCm: 172,
  hrHistory: [74, 71, 75, 70, 73, 72],
  updatedAt: 'Default baseline',
};

function loadVitals(userId: number): StoredVitals {
  try {
    const raw = localStorage.getItem(`carelink_vitals_${userId}`);
    if (!raw) return DEFAULT_VITALS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_VITALS, ...parsed };
  } catch {
    return DEFAULT_VITALS;
  }
}

function MiniSparkline({ data }: { data: number[] }) {
  const safe = data.length >= 2 ? data : [70, 72, 71, 72];
  const min = Math.min(...safe) - 4;
  const max = Math.max(...safe) + 4;
  const range = Math.max(1, max - min);
  const w = 136;
  const h = 36;
  const pts = safe
    .map((v, i) => {
      const x = (i / (safe.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Heart rate trend">
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

/**
 * Interactive Apple-Health-style Vitals, BMI & Medication Adherence Widget
 */
export function PatientVitalsWidget({
  userId,
  takenAlarms,
  totalAlarms,
}: {
  userId: number;
  takenAlarms: number;
  totalAlarms: number;
}) {
  const [vitals, setVitals] = useState<StoredVitals>(() => loadVitals(userId));
  const [editing, setEditing] = useState(false);

  const [bpSys, setBpSys] = useState(String(vitals.bpSys));
  const [bpDia, setBpDia] = useState(String(vitals.bpDia));
  const [heartRate, setHeartRate] = useState(String(vitals.heartRate));
  const [bloodSugar, setBloodSugar] = useState(String(vitals.bloodSugar));
  const [weightKg, setWeightKg] = useState(String(vitals.weightKg));
  const [heightCm, setHeightCm] = useState(String(vitals.heightCm));

  const bmi = useMemo(() => {
    const h = vitals.heightCm / 100;
    if (h <= 0) return 0;
    return Number((vitals.weightKg / (h * h)).toFixed(1));
  }, [vitals.weightKg, vitals.heightCm]);

  const bmiLabel =
    bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal range' : bmi < 30 ? 'Overweight' : 'Obese range';

  const bpLabel =
    vitals.bpSys < 120 && vitals.bpDia < 80
      ? 'Optimal'
      : vitals.bpSys < 130 && vitals.bpDia < 85
      ? 'Normal'
      : 'Elevated — monitor';

  const adherencePct = totalAlarms > 0 ? Math.round((takenAlarms / totalAlarms) * 100) : 100;

  function handleSave(e: FormEvent) {
    e.preventDefault();
    const nextHr = Math.max(40, Math.min(200, Number(heartRate) || 72));
    const next: StoredVitals = {
      bpSys: Math.max(70, Math.min(240, Number(bpSys) || 118)),
      bpDia: Math.max(40, Math.min(150, Number(bpDia) || 76)),
      heartRate: nextHr,
      bloodSugar: Math.max(40, Math.min(500, Number(bloodSugar) || 94)),
      weightKg: Math.max(10, Math.min(300, Number(weightKg) || 68)),
      heightCm: Math.max(50, Math.min(250, Number(heightCm) || 172)),
      hrHistory: [...vitals.hrHistory.slice(-6), nextHr],
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setVitals(next);
    try {
      localStorage.setItem(`carelink_vitals_${userId}`, JSON.stringify(next));
    } catch {
      // ignore storage quota error
    }
    setEditing(false);
  }

  return (
    <SpotlightCard className="card" style={{ marginBottom: 20 }}>
      <div className="card-head" style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <ProgressRing percent={adherencePct} size={52} stroke={5} />
          <div>
            <p className="eyebrow" style={{ marginBottom: 2 }}>Live Health Telemetry</p>
            <h2 style={{ margin: 0 }}>Vitals &amp; Adherence Snapshot</h2>
            <small className="muted">
              Medication adherence: {totalAlarms > 0 ? `${takenAlarms}/${totalAlarms} doses taken today` : 'On track'} · Updated {vitals.updatedAt}
            </small>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <MiniSparkline data={vitals.hrHistory} />
          <button
            type="button"
            className="btn secondary small"
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? 'Close' : 'Log vitals'}
          </button>
        </div>
      </div>

      <div className="vitals-grid">
        <div className="vital-tile">
          <small>Blood Pressure</small>
          <strong>{vitals.bpSys}/{vitals.bpDia}</strong>
          <span>{bpLabel}</span>
        </div>
        <div className="vital-tile">
          <small>Heart Rate</small>
          <strong>{vitals.heartRate} bpm</strong>
          <span>Resting pulse</span>
        </div>
        <div className="vital-tile">
          <small>Blood Sugar</small>
          <strong>{vitals.bloodSugar} mg/dL</strong>
          <span>{vitals.bloodSugar <= 105 ? 'Normal fasting' : 'Monitor closely'}</span>
        </div>
        <div className="vital-tile">
          <small>Body Mass Index</small>
          <strong>{bmi}</strong>
          <span>{bmiLabel}</span>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <EkgPulseLine height={22} />
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--border-soft)',
          }}
        >
          <div className="form-grid" style={{ marginTop: 0 }}>
            <label className="field">
              <span>Systolic BP (mmHg)</span>
              <input type="number" value={bpSys} onChange={(e) => setBpSys(e.target.value)} />
            </label>
            <label className="field">
              <span>Diastolic BP (mmHg)</span>
              <input type="number" value={bpDia} onChange={(e) => setBpDia(e.target.value)} />
            </label>
            <label className="field">
              <span>Heart rate (bpm)</span>
              <input type="number" value={heartRate} onChange={(e) => setHeartRate(e.target.value)} />
            </label>
            <label className="field">
              <span>Blood sugar (mg/dL)</span>
              <input type="number" value={bloodSugar} onChange={(e) => setBloodSugar(e.target.value)} />
            </label>
            <label className="field">
              <span>Weight (kg)</span>
              <input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
            </label>
            <label className="field">
              <span>Height (cm)</span>
              <input type="number" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
            </label>
          </div>
          <div className="button-row">
            <button type="submit" className="btn primary small">Save vitals</button>
            <button type="button" className="btn secondary small" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </SpotlightCard>
  );
}

const ORDER_STAGES = ['pending', 'confirmed', 'preparing', 'ready', 'completed'] as const;

/**
 * 5-Stage Visual Order Fulfillment Stepper
 */
export function OrderStatusStepper({ status }: { status: string }) {
  const lower = (status || 'pending').toLowerCase();
  const isCancelled = lower === 'cancelled';
  const activeIndex = ORDER_STAGES.indexOf(lower as (typeof ORDER_STAGES)[number]);

  return (
    <div className="order-stepper" aria-label={`Order status: ${status}`}>
      {ORDER_STAGES.map((stage, idx) => {
        const reached = !isCancelled && activeIndex >= idx;
        return (
          <div
            key={stage}
            className={`order-step ${isCancelled && idx === 0 ? 'cancelled' : reached ? 'reached' : ''}`}
          >
            <div className="order-step-bar" />
            <small>{isCancelled && idx === 0 ? 'Cancelled' : stage}</small>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Lightweight Horizontal Distribution Bar Chart
 */
export interface BarDatum {
  label: string;
  value: number;
  color: string;
  hint?: string;
}

export function MiniBarChart({
  title,
  eyebrow,
  data,
}: {
  title: string;
  eyebrow: string;
  data: BarDatum[];
}) {
  const total = Math.max(1, data.reduce((sum, d) => sum + d.value, 0));

  return (
    <SpotlightCard className="card" style={{ marginBottom: 18 }}>
      <p className="eyebrow" style={{ marginBottom: 4 }}>{eyebrow}</p>
      <h3 style={{ margin: 0 }}>{title}</h3>
      <div className="mini-chart-rows">
        {data.map((d) => {
          const pct = Math.round((d.value / total) * 100);
          return (
            <div className="mini-chart-row" key={d.label}>
              <div className="mini-chart-head">
                <span>{d.label}</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {d.value} ({pct}%){d.hint ? ` · ${d.hint}` : ''}
                </span>
              </div>
              <div className="mini-chart-track">
                <div
                  className="mini-chart-fill"
                  style={{ width: `${Math.max(d.value > 0 ? 4 : 0, pct)}%`, background: d.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </SpotlightCard>
  );
}

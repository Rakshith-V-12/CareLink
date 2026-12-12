import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Logo } from './UI';

/**
 * GPU-Smooth Scroll Progress Bar
 * Uses direct DOM ref + requestAnimationFrame lerp with transform: scaleX()
 * (zero React state updates during scroll).
 */
export function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let current = 0;
    let target = 0;

    const updateTarget = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      target = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    };

    const tick = () => {
      current += (target - current) * 0.18;
      if (Math.abs(target - current) < 0.0005) current = target;
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${current.toFixed(4)})`;
      }
      rafId = requestAnimationFrame(tick);
    };

    updateTarget();
    window.addEventListener('scroll', updateTarget, { passive: true });
    window.addEventListener('resize', updateTarget, { passive: true });
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', updateTarget);
      window.removeEventListener('resize', updateTarget);
    };
  }, []);

  return <div ref={barRef} className="scroll-progress-bar" aria-hidden="true" />;
}

/**
 * Route Progress Pulse Bar (briefly animates on tab or route change)
 */
export function RoutePulseBar({ routeKey }: { routeKey: string }) {
  const [pulseId, setPulseId] = useState(0);

  useEffect(() => {
    setPulseId((n) => n + 1);
  }, [routeKey]);

  if (pulseId === 0) return null;
  return <div key={pulseId} className="route-pulse-bar" aria-hidden="true" />;
}

/**
 * Floating Back-to-Top Button
 */
export function BackToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      className="back-to-top-btn"
      aria-label="Back to top"
      title="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    >
      ↑
    </button>
  );
}

/**
 * Cursor-Spotlight Card (tracks mouse --mx / --my on hover)
 */
export function SpotlightCard({
  children,
  className = 'card',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    ref.current.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    ref.current.style.setProperty('--my', `${e.clientY - rect.top}px`);
  }

  return (
    <div
      ref={ref}
      className={`spotlight-card ${className}`}
      style={style}
      onMouseMove={handleMove}
    >
      {children}
    </div>
  );
}

/**
 * Animated CountUp KPI Number
 */
export function CountUp({
  value,
  prefix = '',
  suffix = '',
  duration = 550,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !Number.isFinite(value)) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const from = 0;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return (
    <>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </>
  );
}

/**
 * Animated SVG Circular Progress Ring
 */
export function ProgressRing({
  percent,
  size = 52,
  stroke = 5,
}: {
  percent: number;
  size?: number;
  stroke?: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="progress-ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle
          className="progress-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
        />
        <circle
          className="progress-ring-bar"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="progress-ring-label">{clamped}%</span>
    </div>
  );
}

/**
 * Shimmer Skeleton Loader
 */
export function ShimmerSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="skeleton-block"
          style={{ height: i === 0 ? 78 : 54, width: '100%' }}
        />
      ))}
    </div>
  );
}

/**
 * Spring Sliding-Pill Segmented Control
 */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  const activeIdx = Math.max(0, options.findIndex((o) => o.value === value));
  const count = Math.max(1, options.length);
  const thumbWidth = `calc((100% - 8px) / ${count})`;

  return (
    <div className="segmented-control" role="tablist" aria-label={ariaLabel}>
      <span
        className="segmented-thumb"
        style={{
          width: thumbWidth,
          transform: `translateX(${activeIdx * 100}%)`,
        }}
        aria-hidden="true"
      />
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          className={`segmented-btn ${opt.value === value ? 'active' : ''}`}
          onClick={() => onChange(opt.value)}
        >
          <span>{opt.label}</span>
          {typeof opt.count === 'number' && (
            <span className="segmented-badge">{opt.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Compact ••• More Menu Popover for secondary / destructive actions
 */
export interface MoreMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export function MoreMenu({ items }: { items: MoreMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div className="more-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="more-menu-trigger"
        aria-label="More actions"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        •••
      </button>
      {open && (
        <div className="more-menu-popover" role="menu">
          {items.map((item, idx) => (
            <button
              key={idx}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={`more-menu-item ${item.danger ? 'danger' : ''}`}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 4-Bar Password Strength Meter
 */
export function PasswordStrengthMeter({ password }: { password: string }) {
  const score = useMemo(() => {
    if (!password) return 0;
    let s = 0;
    if (password.length >= 8) s++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) s++;
    if (/\d/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;
    return s;
  }, [password]);

  if (!password) return null;

  const colors = ['#ef4444', '#f59e0b', '#3b82f6', '#10b981'];
  const labels = ['Weak', 'Fair', 'Good', 'Strong'];
  const activeColor = colors[Math.max(0, score - 1)];

  return (
    <div className="pw-meter" aria-live="polite">
      <div className="pw-meter-bars">
        {[1, 2, 3, 4].map((bar) => (
          <div
            key={bar}
            className="pw-meter-bar"
            style={{ backgroundColor: bar <= score ? activeColor : undefined }}
          />
        ))}
      </div>
      <div className="pw-meter-label">
        <span>Password strength</span>
        <span style={{ color: activeColor }}>{labels[Math.max(0, score - 1)]}</span>
      </div>
    </div>
  );
}

/**
 * Subtle Canvas Confetti Burst for major milestones
 */
export function fireConfetti() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:200;';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  const colors = ['#0d9488', '#2dd4bf', '#38bdf8', '#f59e0b', '#10b981'];
  const pieces = Array.from({ length: 44 }, () => ({
    x: window.innerWidth * (0.25 + Math.random() * 0.5),
    y: window.innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 9,
    vy: -4 - Math.random() * 7,
    size: 5 + Math.random() * 5,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.25,
    life: 1,
  }));

  let raf = 0;
  const animate = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.rot += p.vrot;
      p.life -= 0.016;
      if (p.life > 0) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
    }
    if (alive) {
      raf = requestAnimationFrame(animate);
    } else {
      cancelAnimationFrame(raf);
      canvas.remove();
    }
  };
  raf = requestAnimationFrame(animate);
}

/**
 * Lightweight Interactive Constellation Canvas for Auth Hero
 */
export function ConstellationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = canvas.offsetWidth || 500;
      canvas.height = canvas.offsetHeight || 700;
    };
    resize();
    window.addEventListener('resize', resize);

    const nodes = Array.from({ length: 28 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      r: 1.8 + Math.random() * 1.8,
    }));

    let raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > canvas.width) n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(153, 246, 228, 0.7)';
        ctx.fill();

        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j];
          const dx = n.x - m.x;
          const dy = n.y - m.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 115) {
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.strokeStyle = `rgba(153, 246, 228, ${(1 - dist / 115) * 0.22})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="auth-constellation" aria-hidden="true" />;
}

/**
 * Interactive Onboarding Checklist with ProgressRing
 */
export interface ChecklistStep {
  id: string;
  label: string;
  done: boolean;
  onAction: () => void;
}

export function OnboardingChecklist({
  title,
  subtitle,
  steps,
}: {
  title: string;
  subtitle: string;
  steps: ChecklistStep[];
}) {
  const completed = steps.filter((s) => s.done).length;
  const percent = steps.length > 0 ? Math.round((completed / steps.length) * 100) : 100;
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || percent === 100) return null;

  return (
    <section className="onboarding-card">
      <div className="onboarding-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <ProgressRing percent={percent} size={50} stroke={5} />
          <div>
            <p className="eyebrow" style={{ marginBottom: 2 }}>Getting started</p>
            <h3 style={{ margin: 0 }}>{title}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              {subtitle} ({completed}/{steps.length} complete)
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn secondary small"
          onClick={() => setDismissed(true)}
        >
          Hide
        </button>
      </div>
      <div className="onboarding-list">
        {steps.map((step) => (
          <button
            key={step.id}
            type="button"
            className={`onboarding-step ${step.done ? 'done' : ''}`}
            onClick={step.onAction}
          >
            <span className="onboarding-check">{step.done ? '✓' : ''}</span>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{step.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Branded 404 Page
 */
export function NotFoundPage({ onGoHome }: { onGoHome: () => void }) {
  return (
    <main className="not-found-page">
      <div className="not-found-card">
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Logo />
        </div>
        <div className="not-found-code">404</div>
        <h2 style={{ marginBottom: 8 }}>Page not found</h2>
        <p className="muted" style={{ marginBottom: 22 }}>
          The CareLink page you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
        <button type="button" className="btn primary" onClick={onGoHome}>
          Return to CareLink
        </button>
      </div>
    </main>
  );
}

/**
 * Command Palette (Ctrl+K)
 */
export interface CommandItem {
  id: string;
  label: string;
  section: string;
  shortcut?: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
}) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) || i.section.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIdx, onClose]);

  if (!open) return null;

  return (
    <div className="cmd-backdrop" onClick={onClose}>
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Command Palette">
        <div className="cmd-input-row">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            placeholder="Jump to a section, toggle theme, or run an action…"
          />
          <kbd className="kbd-pill">Esc</kbd>
        </div>
        <div className="cmd-list">
          {filtered.length === 0 ? (
            <p className="muted" style={{ padding: '18px 12px', textAlign: 'center', margin: 0 }}>
              No matching commands found.
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`cmd-item ${idx === selectedIdx ? 'selected' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
              >
                <span>
                  <small style={{ color: 'var(--text-muted)', marginRight: 8, fontWeight: 700 }}>
                    {item.section}
                  </small>
                  {item.label}
                </span>
                {item.shortcut && <kbd className="kbd-pill">{item.shortcut}</kbd>}
              </button>
            ))
          )}
        </div>
        <div className="cmd-footer">
          <span>↑↓ Navigate · ↵ Select</span>
          <span>CareLink Command Palette</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Global Cursor Aura (rAF-lerped ambient radial glow following pointer)
 */
export function CursorAura() {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia?.('(hover: none)').matches) return;

    let raf = 0;
    let tx = -500;
    let ty = -500;
    let cx = -500;
    let cy = -500;
    let active = false;

    const onMove = (e: MouseEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!active && ref.current) {
        active = true;
        ref.current.classList.add('active');
      }
    };
    const onLeave = () => {
      active = false;
      ref.current?.classList.remove('active');
    };

    const tick = () => {
      cx += (tx - cx) * 0.14;
      cy += (ty - cy) * 0.14;
      if (ref.current) {
        ref.current.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
      }
      raf = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return <div ref={ref} className="cursor-aura" aria-hidden="true" />;
}

/**
 * Ambient Floating Aurora Mesh Orbs
 */
export function AuroraBackground() {
  return (
    <div className="aurora-layer" aria-hidden="true">
      <div className="aurora-orb orb-1" />
      <div className="aurora-orb orb-2" />
      <div className="aurora-orb orb-3" />
    </div>
  );
}

/**
 * Reusable 3D Perspective Tilt Card with Specular Highlight Glare
 */
export function TiltCard({
  children,
  className = '',
  style,
  maxTilt = 6,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  maxTilt?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * (maxTilt * 2);
    const ry = (px - 0.5) * (maxTilt * 2);
    ref.current.style.transform = `perspective(950px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    ref.current.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
    ref.current.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
  }

  function handleLeave() {
    if (!ref.current) return;
    ref.current.style.transform = 'perspective(950px) rotateX(0deg) rotateY(0deg)';
  }

  return (
    <div
      ref={ref}
      className={`tilt-3d ${className}`}
      style={style}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      <div className="tilt-3d-glare" aria-hidden="true" />
      {children}
    </div>
  );
}

/**
 * Magnetic CTA Button Wrapper (subtly attracts toward pointer + click ripple)
 */
export function MagneticButton({
  children,
  className = 'btn primary',
  onClick,
  type = 'button',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  style?: React.CSSProperties;
}) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  function handleMove(e: React.MouseEvent<HTMLSpanElement>) {
    if (!wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.16;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.22;
    wrapRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  }

  function handleLeave() {
    if (wrapRef.current) {
      wrapRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
  }

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    const btn = e.currentTarget;
    const rect = btn.getBoundingClientRect();
    const dot = document.createElement('span');
    const size = Math.max(rect.width, rect.height) * 0.5;
    dot.className = 'ripple-dot';
    dot.style.width = `${size}px`;
    dot.style.height = `${size}px`;
    dot.style.left = `${e.clientX - rect.left - size / 2}px`;
    dot.style.top = `${e.clientY - rect.top - size / 2}px`;
    btn.appendChild(dot);
    window.setTimeout(() => dot.remove(), 560);
    onClick?.();
  }

  return (
    <span
      ref={wrapRef}
      className="magnetic-wrap"
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      <button type={type} className={className} style={style} onClick={handleClick}>
        {children}
      </button>
    </span>
  );
}

/**
 * Infinite Smooth Scrolling Marquee Ticker
 */
export function MarqueeTicker({ items }: { items: string[] }) {
  const doubled = [...items, ...items];
  return (
    <div className="marquee-strip" aria-label="Platform highlights">
      <div className="marquee-track">
        {doubled.map((text, idx) => (
          <span key={`${text}-${idx}`} className="marquee-pill">
            <i />
            <span>{text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Animated SVG Healthcare EKG Pulse Line
 */
export function EkgPulseLine({ height = 34 }: { height?: number }) {
  return (
    <div className="ekg-wrap" aria-hidden="true">
      <svg viewBox="0 0 420 40" width="100%" height={height} preserveAspectRatio="none">
        <path
          className="ekg-path"
          d="M0 22 L88 22 L102 22 L112 9 L122 33 L134 4 L146 36 L156 22 L240 22 L254 22 L264 11 L274 31 L286 6 L298 35 L308 22 L420 22"
        />
      </svg>
    </div>
  );
}

/**
 * Architectural Grid + Traveling Light Beams Background (Vercel / Linear Style)
 */
export function AnimatedGridBeams() {
  return (
    <div className="grid-beams-bg" aria-hidden="true">
      <span className="grid-beam horiz-1" />
      <span className="grid-beam horiz-2" />
      <span className="grid-beam vert-1" />
      <span className="grid-beam vert-2" />
    </div>
  );
}

/**
 * Traveling Light Glow Divider between major page sections
 */
export function GlowDivider() {
  return <div className="glow-divider" aria-hidden="true" />;
}

/**
 * Kinetic Text Scramble / Cipher Reveal (decodes cleanly on mount & hover)
 */
const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·#';

export function TextScramble({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const [display, setDisplay] = useState(text);
  const rafRef = useRef<number | null>(null);

  const runScramble = () => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(text);
      return;
    }
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    let iteration = 0;
    const step = () => {
      const next = text
        .split('')
        .map((ch, idx) => {
          if (ch === ' ') return ' ';
          if (idx < iteration) return text[idx];
          return SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
        })
        .join('');
      setDisplay(next);
      iteration += 0.65;
      if (iteration <= text.length) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplay(text);
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    runScramble();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <span
      className={`scramble-badge ${className}`}
      onMouseEnter={runScramble}
      title="Hover to decode"
    >
      {display}
    </span>
  );
}

/**
 * Lightweight Canvas Click-Spark Burst (tactile micro-sparks on pointer click)
 */
export function ClickSparkLayer() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    type Spark = {
      x: number;
      y: number;
      angle: number;
      dist: number;
      maxDist: number;
      color: string;
      alpha: number;
    };
    const sparks: Spark[] = [];
    const palette = ['#0d9488', '#2dd4bf', '#38bdf8', '#818cf8'];
    let raf = 0;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.dist += (s.maxDist - s.dist) * 0.22;
        s.alpha -= 0.045;
        if (s.alpha <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        const x1 = s.x + Math.cos(s.angle) * s.dist;
        const y1 = s.y + Math.sin(s.angle) * s.dist;
        const x2 = s.x + Math.cos(s.angle) * Math.max(0, s.dist - 8);
        const y2 = s.y + Math.sin(s.angle) * Math.max(0, s.dist - 8);
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.restore();
      }
      if (sparks.length > 0) {
        raf = requestAnimationFrame(draw);
      } else {
        raf = 0;
      }
    };

    const onClick = (e: MouseEvent) => {
      const count = 8;
      for (let i = 0; i < count; i++) {
        sparks.push({
          x: e.clientX,
          y: e.clientY,
          angle: (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25,
          dist: 4,
          maxDist: 22 + Math.random() * 14,
          color: palette[i % palette.length],
          alpha: 0.85,
        });
      }
      if (!raf) raf = requestAnimationFrame(draw);
    };

    window.addEventListener('click', onClick, { passive: true });
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('resize', resize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={canvasRef} className="click-spark-canvas" aria-hidden="true" />;
}

/**
 * Scroll Parallax Wrapper (GPU translate3d driven by rAF — zero re-renders)
 */
export function ScrollParallax({
  children,
  speed = 0.08,
  className = '',
}: {
  children: React.ReactNode;
  speed?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (!ref.current) return;
      const offset = Math.max(-45, Math.min(45, window.scrollY * speed));
      ref.current.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [speed]);

  return (
    <div ref={ref} className={className} style={{ willChange: 'transform' }}>
      {children}
    </div>
  );
}

/**
 * Keyboard Shortcuts Modal (?)
 */
export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  const rows = [
    { desc: 'Open Command Palette', keys: 'Ctrl + K' },
    { desc: 'Toggle Light / Dark Mode', keys: 'Shift + T' },
    { desc: 'Collapse / Expand Sidebar', keys: '[' },
    { desc: 'Show Keyboard Shortcuts', keys: '?' },
    { desc: 'Go to Home / Dashboard', keys: 'G then H' },
    { desc: 'Go to Profile / Settings', keys: 'G then P' },
    { desc: 'Close active modal or menu', keys: 'Esc' },
  ];

  return (
    <div className="cmd-backdrop" onClick={onClose}>
      <div className="cmd-dialog" style={{ width: 'min(440px, 100%)' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard Shortcuts">
        <div className="cmd-input-row" style={{ justifyContent: 'space-between' }}>
          <b style={{ fontSize: 15 }}>Keyboard Shortcuts</b>
          <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="shortcut-grid">
          {rows.map((r) => (
            <div className="shortcut-row" key={r.desc}>
              <span>{r.desc}</span>
              <kbd className="kbd-pill">{r.keys}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

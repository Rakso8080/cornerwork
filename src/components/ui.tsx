import { useEffect, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconChevronLeft, IconClose, IconMinus, IconPlus } from './Icons.tsx';
import { tr } from '../lib/i18n.ts';
import { t } from '../lib/i18n.ts';

/** Wraps every case-insensitive match of `query` in <mark> so search hits are visible. */
export function HighlightedText({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLowerCase();
  if (!needle) return <>{text}</>;
  const haystack = text.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    if (index > from) parts.push(text.slice(from, index));
    parts.push(<mark key={index}>{text.slice(index, index + needle.length)}</mark>);
    from = index + needle.length;
    index = haystack.indexOf(needle, from);
  }
  if (from === 0) return <>{text}</>;
  parts.push(text.slice(from));
  return <>{parts}</>;
}

export function Chip({
  children,
  active,
  onClick,
  tone = 'default',
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  tone?: 'default' | 'accent';
}) {
  if (!onClick) {
    return <span className={`chip chip-static${tone === 'accent' ? ' is-accent' : ''}`}>{children}</span>;
  }
  return (
    <button type="button" className={`chip${active ? ' is-on' : ''}`} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  // Arrow keys move between the options, like any other tab list.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const index = Math.max(0, options.indexOf(value));
    const step = event.key === 'ArrowRight' ? 1 : -1;
    onChange(options[(index + step + options.length) % options.length]);
  };

  return (
    <div className="seg" role="tablist" onKeyDown={onKeyDown}>
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          role="tab"
          aria-selected={value === opt}
          tabIndex={value === opt ? 0 : -1}
          className={`seg-item${value === opt ? ' is-on' : ''}`}
          onClick={() => onChange(opt)}
        >
          {tr(String(opt))}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  label,
  value,
  display,
  onChange,
  min,
  max,
  step = 1,
  hint,
}: {
  label: string;
  value: number;
  display?: string;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  hint?: string;
}) {
  return (
    <div className="stepper">
      <div className="stepper-label">
        <span className="eyebrow">{label}</span>
        {hint && <span className="tiny muted">{hint}</span>}
      </div>
      <div className="stepper-control">
        <button
          type="button"
          className="stepper-btn"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          <IconMinus size={16} />
        </button>
        <span className="stepper-value display">{display ?? value}</span>
        <button
          type="button"
          className="stepper-btn"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          <IconPlus size={16} />
        </button>
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
}) {
  return (
    <div className="stat">
      <span className="eyebrow">{label}</span>
      <span className="stat-value display">
        {value}
        {unit && <span className="stat-unit">{unit}</span>}
      </span>
      {hint && <span className="tiny muted">{hint}</span>}
    </div>
  );
}

export function ProgressBar({ value, max, accent = true }: { value: number; max: number; accent?: boolean }) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="bar" aria-hidden>
      <span className={`bar-fill${accent ? ' accent' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Ring({
  progress,
  size = 64,
  stroke = 5,
  children,
}: {
  progress: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line-2)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--accent)"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

export function SectionHead({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {action && onAction && (
        <button type="button" className="text-link" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  // The screen has a transform-based entrance animation, which makes fixed
  // children document-relative. Portalling keeps every modal centred in the
  // viewport even after the page has been scrolled.
  return createPortal(
    <div className="modal-scrim" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" aria-label={t("Close")} onClick={onClose}>
            <IconClose size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="switch-row">
      <span>
        <span className="switch-label">{label}</span>
        {hint && <span className="tiny muted block">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="switch-input"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch-track" aria-hidden>
        <span className="switch-thumb" />
      </span>
    </label>
  );
}

export function BackButton({ onClick, label = t('Back') }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="back-btn" onClick={onClick}>
      <IconChevronLeft size={18} />
      {label}
    </button>
  );
}

export function PageHead({
  eyebrow,
  title,
  sub,
  onBack,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  onBack?: () => void;
}) {
  return (
    <header className="page-head">
      {onBack && <BackButton onClick={onBack} />}
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h1 className="display">{title}</h1>
      {sub && <p className="page-sub">{sub}</p>}
    </header>
  );
}

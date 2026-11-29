import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { Icon, type IconName } from './Icon';

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'emergency';
type Size = 'md' | 'lg' | 'sm';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover shadow-sm',
  secondary: 'bg-surface text-ink border border-line-strong hover:border-accent hover:text-accent',
  ghost: 'text-ink-2 hover:bg-accent-soft hover:text-accent',
  danger: 'bg-surface text-nogo-text border border-line-strong hover:border-nogo',
  emergency: 'bg-emergency text-white hover:brightness-110 shadow-lg',
};
const SIZE: Record<Size, string> = {
  sm: 'min-h-touch px-3 text-sm gap-1.5',
  md: 'min-h-touch px-4 text-sm gap-2',
  lg: 'min-h-[52px] px-5 text-base gap-2.5',
};

function classes(variant: Variant, size: Size, block?: boolean, extra?: string) {
  return cx(
    'inline-flex items-center justify-center rounded-button font-semibold transition-colors',
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    'disabled:cursor-not-allowed disabled:opacity-50',
    VARIANT[variant],
    SIZE[size],
    block && 'w-full',
    extra,
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    icon,
    iconRight,
    block,
    busy,
    className,
    children,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={classes(variant, size, block, className)}
      aria-busy={busy ? true : undefined}
      {...rest}
    >
      {busy ? (
        <Spinner size={16} />
      ) : icon ? (
        <Icon name={icon} size={size === 'lg' ? 20 : 18} />
      ) : null}
      {children}
      {iconRight ? <Icon name={iconRight} size={18} /> : null}
    </button>
  );
});

export interface LinkButtonProps extends LinkProps {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
}

export function LinkButton({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  block,
  className,
  children,
  ...rest
}: LinkButtonProps) {
  return (
    <Link
      className={classes(
        variant,
        size,
        block,
        typeof className === 'string' ? className : undefined,
      )}
      {...rest}
    >
      {icon ? <Icon name={icon} size={size === 'lg' ? 20 : 18} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} size={18} /> : null}
    </Link>
  );
}

/** Icon-only button: always has an accessible name and a 44 px target. */
export function IconButton({
  icon,
  label,
  className,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex min-h-touch min-w-touch items-center justify-center rounded-button text-ink-2 transition-colors hover:bg-accent-soft hover:text-accent',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Card({
  children,
  className,
  as: As = 'section',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'article' | 'div' | 'aside';
} & Record<string, unknown>) {
  return (
    <As
      className={cx(
        'rounded-card border border-line bg-surface p-4 shadow-[0_1px_0_rgba(22,32,26,0.04)] sm:p-5',
        className,
      )}
      {...rest}
    >
      {children}
    </As>
  );
}

export function CardTitle({
  children,
  icon,
  action,
  id,
}: {
  children: ReactNode;
  icon?: IconName;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="flex items-center gap-2 text-[15px] font-bold text-ink">
        {icon ? <Icon name={icon} size={18} className="text-accent" /> : null}
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx('text-xs font-semibold uppercase tracking-[0.08em] text-muted', className)}>
      {children}
    </p>
  );
}

export type Tone = 'go' | 'caution' | 'nogo' | 'neutral' | 'accent' | 'emergency';

const TONE: Record<Tone, string> = {
  go: 'bg-go-soft text-go-text border-go/25',
  caution: 'bg-caution-soft text-caution-text border-caution/25',
  nogo: 'bg-nogo-soft text-nogo-text border-nogo/25',
  neutral: 'bg-bg text-ink-2 border-line',
  accent: 'bg-accent-soft text-accent border-accent/20',
  emergency: 'bg-[#FDEBDD] text-emergency border-emergency/30',
};

const TONE_ICON: Partial<Record<Tone, IconName>> = { go: 'check', caution: 'alert', nogo: 'close' };

/** A pill with text (and an icon for verdict tones): never colour alone (§5.3). */
export function Badge({
  tone = 'neutral',
  children,
  icon,
  size = 'md',
}: {
  tone?: Tone;
  children: ReactNode;
  icon?: IconName | false;
  size?: 'sm' | 'md';
}) {
  const ic = icon === false ? undefined : (icon ?? TONE_ICON[tone]);
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-pill border font-semibold',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        TONE[tone],
      )}
    >
      {ic ? <Icon name={ic} size={size === 'sm' ? 12 : 14} strokeWidth={2.4} /> : null}
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  unit,
  icon,
  hint,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  icon?: IconName;
  hint?: ReactNode;
}) {
  return (
    <div className="rounded-card border border-line bg-surface px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
        {icon ? <Icon name={icon} size={14} /> : null}
        {label}
      </p>
      <p className="mt-1 font-mono text-[22px] font-semibold leading-tight text-ink">
        {value}
        {unit ? <span className="ml-1 text-sm font-medium text-muted">{unit}</span> : null}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: IconName }[];
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-button border border-line bg-bg p-1"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control px-3 text-sm font-semibold transition-colors',
              'focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent',
              active ? 'bg-surface text-accent shadow-sm' : 'text-ink-2 hover:text-ink',
            )}
          >
            {o.icon ? <Icon name={o.icon} size={16} /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  children,
  hint,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-ink-2">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export const inputClass =
  'min-h-touch w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={cx('animate-spin', className)}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="3"
        fill="none"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx('animate-pulse rounded-control bg-line/60', className)} />
  );
}

/**
 * A callout. Static notes are plain content; set `live` for messages that appear in response to an
 * action (saved, imported). Error-toned notices are always announced as alerts.
 */
export function Notice({
  tone = 'neutral',
  icon,
  title,
  children,
  action,
  live = false,
}: {
  tone?: Tone;
  icon?: IconName;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  live?: boolean;
}) {
  return (
    <div
      role={tone === 'nogo' ? 'alert' : live ? 'status' : undefined}
      className={cx('flex gap-3 rounded-card border p-3.5 text-sm', TONE[tone])}
    >
      {icon ? <Icon name={icon} size={18} className="mt-0.5 shrink-0" /> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? (
          <div className={cx(title ? 'mt-0.5' : '', 'leading-relaxed')}>{children}</div>
        ) : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
  as: Title = 'p',
}: {
  icon: IconName;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  /** Use `h1` when the empty state is the whole page. */
  as?: 'p' | 'h1' | 'h2';
}) {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/60 px-6 py-10 text-center">
      <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-pill bg-accent-soft text-accent">
        <Icon name={icon} size={24} />
      </span>
      <Title className="text-base font-bold text-ink">{title}</Title>
      {children ? <div className="mt-1 max-w-sm text-sm text-muted">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <Eyebrow className="mb-1">{eyebrow}</Eyebrow> : null}
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:text-[30px]">
          {title}
        </h1>
        {children ? <div className="mt-1.5 max-w-2xl text-sm text-ink-2">{children}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

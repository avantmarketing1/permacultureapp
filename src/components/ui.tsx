"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Button ───────────────────────────────────────────────
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline" | "soft";
type ButtonSize = "sm" | "md" | "lg" | "icon";

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }
>(({ className, variant = "primary", size = "md", loading, children, disabled, ...props }, ref) => (
  <button
    ref={ref}
    disabled={disabled || loading}
    className={cn(
      "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 select-none",
      "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ring)] disabled:opacity-50 disabled:pointer-events-none active:scale-[0.97]",
      {
        primary: "bg-forest text-white dark:text-[#0d130f] hover:bg-forest-2 shadow-card",
        secondary: "bg-surface text-ink border border-border hover:bg-surface-2 shadow-card",
        outline: "border border-border text-ink hover:bg-surface-2",
        ghost: "text-ink-2 hover:bg-bg-2 hover:text-ink",
        soft: "bg-forest/10 text-forest hover:bg-forest/15",
        danger: "bg-terra text-white hover:opacity-90",
      }[variant],
      { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base", icon: "h-9 w-9" }[size],
      className,
    )}
    {...props}
  >
    {loading && <LoaderCircle className="h-4 w-4 animate-spin" />}
    {children}
  </button>
));
Button.displayName = "Button";

// ─── Card ─────────────────────────────────────────────────
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("relative rounded-2xl border border-border bg-surface shadow-card", className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 p-5 pb-3", className)}>
      <div className="flex items-center gap-3 min-w-0">
        {icon && <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-forest/10 text-forest">{icon}</div>}
        <div className="min-w-0">
          <h3 className="font-semibold text-ink leading-tight truncate">{title}</h3>
          {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

// ─── Badge ────────────────────────────────────────────────
const BADGE_TONES = {
  default: "bg-bg-2 text-ink-2",
  forest: "bg-forest/12 text-forest",
  moss: "bg-moss/15 text-moss",
  terra: "bg-terra/12 text-terra",
  sun: "bg-sun/15 text-[color-mix(in_oklab,var(--sun)_75%,var(--ink))]",
  water: "bg-water/12 text-water",
  soil: "bg-soil/12 text-soil",
  berry: "bg-berry/12 text-berry",
} as const;
export type Tone = keyof typeof BADGE_TONES;

export function Badge({ tone = "default", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", BADGE_TONES[tone], className)}>
      {children}
    </span>
  );
}

// ─── Form controls ────────────────────────────────────────
const fieldCls =
  "w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition focus:outline-none focus:ring-4 focus:ring-[var(--ring)] focus:border-forest/50";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldCls, "h-10", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(fieldCls, "py-2.5 min-h-[90px] resize-y", className)} {...props} />,
);
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      fieldCls,
      "h-10 pr-8 appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat [color-scheme:light] dark:[color-scheme:dark] dark:bg-[#151e18] dark:text-[#e7eee4] [&>option]:bg-[#fffdf7] [&>option]:text-[#18241b] dark:[&>option]:bg-[#151e18] dark:[&>option]:text-[#e7eee4]",
      className,
    )}
    style={{
      backgroundImage:
        "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238d9a8a' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
    }}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-semibold text-ink-2">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

// ─── Modal ────────────────────────────────────────────────
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[1400] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cn(
              "relative w-full rounded-t-3xl sm:rounded-3xl border border-border bg-surface shadow-float max-h-[90dvh] flex flex-col pb-[env(safe-area-inset-bottom)]",
              { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size],
            )}
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: "spring", damping: 28, stiffness: 340 }}
          >
            <div className="flex items-start justify-between gap-4 p-4 sm:p-6 pb-2">
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-semibold text-ink">{title}</h2>
                {description && <p className="mt-1 text-xs sm:text-sm text-muted">{description}</p>}
              </div>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" className="shrink-0">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="overflow-y-auto scrollbar-thin px-4 sm:px-6 py-3 sm:py-4">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 sm:px-6 py-3 sm:py-4">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// ─── Tabs ─────────────────────────────────────────────────
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { id: T; label: React.ReactNode; count?: number }[];
  className?: string;
}) {
  const layoutId = React.useId();
  return (
    <div className={cn("inline-flex rounded-xl bg-bg-2 p-1 gap-0.5 overflow-x-auto scrollbar-thin max-w-full", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "relative whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            value === t.id ? "text-ink" : "text-muted hover:text-ink",
          )}
        >
          {value === t.id && (
            <motion.span layoutId={layoutId} className="absolute inset-0 rounded-lg bg-surface shadow-card" transition={{ type: "spring", damping: 30, stiffness: 400 }} />
          )}
          <span className="relative flex items-center gap-1.5">
            {t.label}
            {t.count !== undefined && <span className="text-[10px] rounded-full bg-bg-2 px-1.5 py-0.5 text-muted">{t.count}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

// ─── Page header ──────────────────────────────────────────
export function PageHeader({
  title,
  subtitle,
  emoji,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  emoji?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-end sm:justify-between mb-5 sm:mb-6">
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-4xl font-semibold text-ink flex items-center gap-2.5 sm:gap-3">
          {emoji && <span className="text-2xl sm:text-3xl shrink-0">{emoji}</span>}
          <span className="truncate">{title}</span>
        </h1>
        {subtitle && <p className="mt-1 sm:mt-1.5 text-sm text-muted max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ─── Stat ─────────────────────────────────────────────────
export function Stat({
  label,
  value,
  sub,
  icon,
  tone = "forest",
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <Card className={cn("p-5 overflow-hidden", className)}>
      <div className="flex items-start justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
        {icon && <div className={cn("grid h-8 w-8 place-items-center rounded-lg", BADGE_TONES[tone])}>{icon}</div>}
      </div>
      <p className="mt-2 font-display text-3xl font-semibold text-ink">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </Card>
  );
}

// ─── Progress ─────────────────────────────────────────────
export function Progress({ value, className, color = "var(--forest)" }: { value: number; className?: string; color?: string }) {
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-bg-2", className)}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ duration: 0.8, ease: "easeOut" }}
      />
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────
export function EmptyState({
  emoji = "🌱",
  title,
  description,
  action,
  className,
}: {
  emoji?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-border p-10", className)}>
      <div className="text-5xl animate-float">{emoji}</div>
      <h3 className="mt-4 font-display text-lg font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

// ─── Misc ─────────────────────────────────────────────────
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{children}</kbd>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2 text-sm text-ink-2"
    >
      <span className={cn("relative h-5 w-9 rounded-full transition-colors", checked ? "bg-forest" : "bg-border")}>
        <motion.span
          className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow"
          animate={{ left: checked ? 18 : 2 }}
          transition={{ type: "spring", damping: 25, stiffness: 500 }}
        />
      </span>
      {label}
    </button>
  );
}

/** Staggered fade-up container for page sections. */
export function FadeIn({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function ConfirmButton({
  onConfirm,
  children,
  className,
  label = "Delete?",
}: {
  onConfirm: () => void;
  children: React.ReactNode;
  className?: string;
  label?: string;
}) {
  const [armed, setArmed] = React.useState(false);
  React.useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 2500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      variant={armed ? "danger" : "ghost"}
      size={armed ? "sm" : "icon"}
      className={className}
      onClick={(e) => {
        e.stopPropagation();
        if (armed) onConfirm();
        else setArmed(true);
      }}
    >
      {armed ? label : children}
    </Button>
  );
}

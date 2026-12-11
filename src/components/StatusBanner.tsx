import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

interface StatusBannerProps {
  variant: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  className?: string;
}

export function StatusBanner({ variant, title, message, className = '' }: StatusBannerProps) {
  const iconMap = {
    info: Info,
    warning: AlertTriangle,
    error: AlertCircle,
    success: CheckCircle2,
  };

  const labelMap = {
    info: 'Information',
    warning: 'Notice',
    error: 'Error',
    success: 'Complete',
  };

  const styleMap = {
    info: 'border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]',
    warning:
      'border-amber-700/35 bg-amber-50/70 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100',
    error:
      'border-red-700/40 bg-red-50/80 text-red-950 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100',
    success:
      'border-emerald-700/35 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100',
  };

  const Icon = iconMap[variant];

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`rounded-md border px-4 py-3 text-sm ${styleMap[variant]} ${className}`}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs uppercase tracking-wider opacity-80">
              {labelMap[variant]}
            </span>
            <span aria-hidden="true" className="opacity-40">
              ·
            </span>
            <p className="font-semibold">{title}</p>
          </div>
          <p className="text-sm leading-relaxed opacity-90">{message}</p>
        </div>
      </div>
    </div>
  );
}

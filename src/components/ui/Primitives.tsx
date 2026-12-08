import type React from 'react';
import { avatarColors } from '../../lib/contrast';
import { AlertCircle, Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

export function Wordmark({
  dark = false,
  size = 'md',
}: {
  dark?: boolean;
  size?: 'md' | 'lg';
}) {
  return (
    <span
      className={cn(
        'font-display font-semibold tracking-tight lowercase select-none',
        size === 'lg' ? 'text-2xl' : 'text-xl',
        dark ? 'text-paper' : 'text-olive'
      )}
    >
      tripsplit
      <span className="text-terracotta">.</span>
    </span>
  );
}

export function CompassMotif({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={cn('h-7 w-7', className)}
    >
      <circle
        cx="18"
        cy="18"
        r="15.5"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeDasharray="2.5 2.5"
      />
      <circle cx="18" cy="18" r="11" stroke="currentColor" strokeWidth="1" />
      <path
        d="M18 4.5V8M18 28V31.5M4.5 18H8M28 18H31.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M18 9.5L20.8 18L18 26.5L15.2 18L18 9.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="none"
      />
      <circle cx="18" cy="18" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function TravelStamp({
  label,
  sublabel,
  tone = 'olive',
  className,
}: {
  label: string;
  sublabel?: string;
  tone?: 'olive' | 'terracotta' | 'sage';
  className?: string;
}) {
  const toneStyles = {
    olive: 'border-olive/50 text-olive',
    terracotta: 'border-terracotta/70 text-terracotta-ink',
    sage: 'border-sage text-olive',
  };

  return (
    <div
      className={cn(
        'inline-flex flex-col items-center justify-center rounded-sm border-2 border-dashed px-3 py-1.5 text-center uppercase tracking-[0.14em]',
        toneStyles[tone],
        className
      )}
    >
      <span className="font-mono text-[10px] font-semibold leading-none">
        {label}
      </span>
      {sublabel && (
        <span className="mt-1 font-mono text-[9px] leading-none">
          {sublabel}
        </span>
      )}
    </div>
  );
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-md border border-hairline bg-paper shadow-paper',
        className
      )}
    >
      {children}
    </div>
  );
}

type BadgeVariant = 'neutral' | 'olive' | 'terracotta' | 'sage' | 'sand';

const BADGE_STYLES: Record<BadgeVariant, string> = {
  neutral: 'border-hairline bg-parchment text-olive',
  olive: 'border-olive bg-olive text-paper',
  terracotta: 'border-terracotta/40 bg-terracotta/10 text-terracotta-ink',
  sage: 'border-sage/40 bg-sage/15 text-olive',
  sand: 'border-sand/60 bg-sand/15 text-olive',
};

export function Badge({
  children,
  variant = 'neutral',
  className,
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium tracking-wide',
        BADGE_STYLES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

type ButtonVariant = 'primary' | 'terracotta' | 'outline' | 'ghost';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-olive text-paper hover:bg-olive-deep border border-olive',
  terracotta:
    'bg-terracotta-ink text-paper hover:bg-terracotta-hover border border-terracotta-ink',
  outline:
    'border border-hairline bg-paper text-olive hover:border-olive/50 hover:bg-parchment/60',
  ghost: 'text-olive hover:bg-olive/5',
};

export function Button({
  children,
  variant = 'primary',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
}) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-sm px-4 py-2 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_STYLES[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function MemberAvatar({
  initials,
  color,
  size = 'md',
}: {
  initials: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'h-7 w-7 text-[10px]',
    md: 'h-9 w-9 text-xs',
    lg: 'h-11 w-11 text-sm',
  };
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-sm border border-paper font-mono font-semibold',
        sizes[size]
      )}
      aria-hidden="true"
      style={avatarColors(color)}
    >
      {initials}
    </div>
  );
}

export function SessionStatusBanner({
  isDemoMode,
  userEmail,
  onOpenAuth,
  onSignOut,
}: {
  isDemoMode: boolean;
  userEmail: string | null;
  onOpenAuth?: () => void;
  onSignOut?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-paper px-4 py-2 text-xs text-muted sm:px-6">
      <div>
        {isDemoMode ? (
          <>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta-ink">
              Isolated Demo Mode
            </span>{' '}
            — Viewing sample travel passes locally. Sign in to create and persist
            trips in Supabase.
          </>
        ) : userEmail ? (
          <>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-olive">
              Authenticated Ledger
            </span>{' '}
            — Signed in as{' '}
            <span className="font-mono text-olive">{userEmail}</span>
          </>
        ) : (
          <>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
              Guest View
            </span>{' '}
            — Sign in or create an account to save trips.
          </>
        )}
      </div>

      <div className="flex items-center gap-3">
        {userEmail && onSignOut ? (
          <button
            type="button"
            onClick={onSignOut}
            className="font-mono text-[11px] font-medium text-terracotta-ink underline decoration-hairline underline-offset-4 hover:decoration-terracotta"
          >
            Sign Out
          </button>
        ) : (
          onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="font-medium text-olive underline decoration-hairline underline-offset-4 hover:decoration-olive"
            >
              Sign In / Register
            </button>
          )
        )}
      </div>
    </div>
  );
}

export function LoadingJournalCard({
  label = 'Loading ledger from Supabase...',
}: {
  label?: string;
}) {
  return (
    <Card className="flex items-center justify-center gap-3 p-10 text-sm text-muted">
      <Loader2 className="h-4 w-4 animate-spin text-terracotta" />
      <span className="font-mono text-xs">{label}</span>
    </Card>
  );
}

export function ErrorNoticeCard({
  title = 'Unable to complete request',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="border-terracotta/50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-terracotta-ink" />
          <div>
            <h3 className="font-display text-base font-semibold text-olive">
              {title}
            </h3>
            <p className="mt-1 font-mono text-xs text-terracotta-ink">
              {message}
            </p>
          </div>
        </div>
        {onRetry && (
          <Button variant="outline" onClick={onRetry} className="text-xs">
            Retry
          </Button>
        )}
      </div>
    </Card>
  );
}

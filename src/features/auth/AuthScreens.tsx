import React from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Ticket,
  User,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { resendSignupConfirmation, signInWithEmail, signUpWithEmail } from '../../services/authService';
import {
  Badge,
  Button,
  Card,
  CompassMotif,
  Wordmark,
} from '../../components/ui/Primitives';

export function AuthScreens({
  mode,
  pendingJoinCode,
  initialError,
  onSwitchMode,
  onBackToLanding,
  onAuthSuccess,
  onEnterDemoMode,
}: {
  mode: 'login' | 'signup';
  pendingJoinCode?: string | null;
  initialError?: string;
  onSwitchMode: (mode: 'login' | 'signup') => void;
  onBackToLanding: () => void;
  onAuthSuccess: (session: Session) => void;
  onEnterDemoMode: () => void;
}) {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(initialError || null);
  const [confirmationMsg, setConfirmationMsg] = React.useState<string | null>(null);

  const resendConfirmation = async () => {
    if (!email.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    setConfirmationMsg(null);
    try {
      await resendSignupConfirmation(email);
      setConfirmationMsg('Check your inbox for a new confirmation link.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfirmationMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg(
        'Supabase environment variables are missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local and restart the dev server.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await signUpWithEmail({
          fullName: name,
          email,
          password,
        });
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        if (res.needsEmailConfirmation) {
          setConfirmationMsg(
            `Check ${email} for the confirmation link to finish creating your account.`
          );
          return;
        }
        if (res.session) {
          onAuthSuccess(res.session);
        }
      } else {
        const res = await signInWithEmail({ email, password });
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        if (res.session) {
          onAuthSuccess(res.session);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-parchment paper-grain lg:grid lg:grid-cols-12">
      {/* Left Forest Olive Folio */}
      <div className="hidden lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:border-r lg:border-olive-deep lg:bg-olive lg:p-10 lg:text-paper">
        <div className="flex items-center justify-between">
          <Wordmark dark size="lg" />
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 font-mono text-xs text-paper/80 hover:text-paper"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Cover
          </button>
        </div>

        <div className="space-y-5">
          <CompassMotif className="h-8 w-8 text-sand" />
          <p className="font-display text-3xl font-semibold leading-tight text-paper">
            One shared ledger from first station to final settlement.
          </p>
          <p className="text-sm leading-relaxed text-paper/80">
            Carry your itinerary, ticket passes, and group receipts in one
            persistent Supabase-backed ledger.
          </p>
        </div>

        <div className="rounded-sm border border-paper/20 bg-olive-deep p-4 text-xs text-paper/85">
          <div className="font-mono text-[10px] uppercase tracking-wider text-sand">
            Isolated Demo Mode
          </div>
          <p className="mt-1 leading-relaxed">
            Want to inspect sample travel passes without creating an account?
          </p>
          <button
            type="button"
            onClick={onEnterDemoMode}
            className="mt-3 inline-flex items-center gap-1.5 font-medium text-sand hover:underline"
          >
            Open Sample Archive (Demo)
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Right Editorial Form */}
      <main className="flex min-h-screen flex-col justify-center px-4 py-10 sm:px-6 lg:col-span-7 lg:px-16">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-olive"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <Wordmark />
          </div>

          <div className="space-y-2">
            <Badge variant={isSupabaseConfigured ? 'sage' : 'terracotta'}>
              {isSupabaseConfigured
                ? 'Supabase Auth Connected'
                : 'Supabase Env Missing'}
            </Badge>
            <h1 className="font-display text-3xl font-semibold text-olive">
              {mode === 'login' ? 'Sign in to your journal' : 'Create your traveller account'}
            </h1>
            <p className="text-sm text-muted">
              {mode === 'login'
                ? 'Access your itineraries, receipts, and settlement plans.'
                : 'Register with email and password to create or join trips.'}
            </p>
          </div>

          {pendingJoinCode && (
            <div className="flex items-center gap-2 rounded-sm border border-sand bg-paper px-4 py-3 text-xs text-olive">
              <Ticket className="h-4 w-4 shrink-0 text-terracotta" />
              <span>
                Sign in or register to redeem invite pass{' '}
                <strong className="font-mono">{pendingJoinCode}</strong>.
              </span>
            </div>
          )}

          <Card className="p-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-muted">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                    <input
                      id="auth-name"
                      autoComplete="name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-sm border border-hairline bg-parchment/40 py-2 pl-9 pr-3 text-sm text-olive outline-none focus:border-olive"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-muted">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                  <input
                    id="auth-email"
                    autoComplete="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="traveller@example.com"
                    className="w-full rounded-sm border border-hairline bg-parchment/40 py-2 pl-9 pr-3 text-sm text-olive outline-none focus:border-olive"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-muted">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                  <input
                    id="auth-password"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-sm border border-hairline bg-parchment/40 py-2 pl-9 pr-3 text-sm text-olive outline-none focus:border-olive"
                  />
                </div>
              </div>

              {errorMsg && (
                <div role="alert" className="flex items-start gap-2 rounded-sm border border-terracotta/50 bg-terracotta/10 px-3 py-2.5 text-xs text-terracotta-ink">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {confirmationMsg && (
                <div role="status" className="flex items-start gap-2 rounded-sm border border-sage bg-sage/15 px-3 py-2.5 text-xs text-olive">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-olive" />
                  <span>{confirmationMsg}</span>
                </div>
              )}

              {(initialError || confirmationMsg) && (
                <Button type="button" variant="outline" disabled={!email.trim() || submitting}
                  onClick={() => void resendConfirmation()}>
                  Resend Confirmation Email
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                disabled={submitting}
                className="w-full"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Sign In' : 'Create Account'}
              </Button>
            </form>

            <div className="my-5 ticket-perforation" />

            <Button
              type="button"
              variant="outline"
              onClick={onEnterDemoMode}
              className="w-full text-xs"
            >
              Explore Isolated Demo Mode (Sample Data)
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Card>

          <p className="text-center text-xs text-muted">
            {mode === 'login' ? (
              <>
                First time here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setConfirmationMsg(null);
                    onSwitchMode('signup');
                  }}
                  className="font-semibold text-terracotta-ink hover:underline"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have a journal?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setConfirmationMsg(null);
                    onSwitchMode('login');
                  }}
                  className="font-semibold text-terracotta-ink hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}

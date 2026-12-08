import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  initials: string;
}

export interface AuthResult {
  user: User | null;
  session: Session | null;
  needsEmailConfirmation: boolean;
  error: string | null;
}

function getClient() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.'
    );
  }
  return supabase;
}

export async function getInitialSession(): Promise<Session | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new Error(error.message);
  }
  return data.session;
}

export function subscribeAuthState(
  callback: (session: Session | null) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return () => subscription.unsubscribe();
}

function confirmationRedirect() {
  const redirect = new URL('/', window.location.origin);
  const invite = new URLSearchParams(window.location.search).get('join');
  if (invite) redirect.searchParams.set('join', invite);
  return redirect.href;
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const { error } = await getClient().auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: confirmationRedirect() },
  });
  if (error) throw new Error(error.message);
}

export async function signUpWithEmail(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthResult> {
  try {
    const client = getClient();
    const { data, error } = await client.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        emailRedirectTo: confirmationRedirect(),
        data: {
          full_name: input.fullName.trim(),
        },
      },
    });
    if (error) {
      return {
        user: null,
        session: null,
        needsEmailConfirmation: false,
        error: error.message,
      };
    }
    const needsConfirmation = Boolean(data.user && !data.session);
    return {
      user: data.user ?? null,
      session: data.session ?? null,
      needsEmailConfirmation: needsConfirmation,
      error: null,
    };
  } catch (err) {
    return {
      user: null,
      session: null,
      needsEmailConfirmation: false,
      error: err instanceof Error ? err.message : 'Unable to register account.',
    };
  }
}

export async function signInWithEmail(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  try {
    const client = getClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: input.email.trim(),
      password: input.password,
    });
    if (error) {
      return {
        user: null,
        session: null,
        needsEmailConfirmation: false,
        error: error.message,
      };
    }
    return {
      user: data.user ?? null,
      session: data.session ?? null,
      needsEmailConfirmation: false,
      error: null,
    };
  } catch (err) {
    return {
      user: null,
      session: null,
      needsEmailConfirmation: false,
      error: err instanceof Error ? err.message : 'Unable to sign in.',
    };
  }
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}

export function profileFromUser(user: User): UserProfile {
  const fullName =
    (typeof user.user_metadata?.full_name === 'string' &&
      user.user_metadata.full_name.trim()) ||
    user.email?.split('@')[0] ||
    'Traveller';
  const parts = fullName.split(/\s+/);
  const initials =
    parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'TR';

  return {
    id: user.id,
    fullName,
    email: user.email ?? '',
    initials,
  };
}

export async function fetchProfileName(userId: string): Promise<string> {
  const { data, error } = await getClient().from('profiles').select('full_name').eq('id', userId).single();
  if (error) throw new Error(error.message);
  return data.full_name;
}

export async function saveProfileName(name: string): Promise<void> {
  const { error } = await getClient().rpc('update_my_trip_profile', { p_name: name });
  if (error) throw new Error(error.message);
}

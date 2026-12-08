import type { Session, User } from '@supabase/supabase-js';
import { errorMessage } from '../lib/errors';
import { requireSupabase, supabase } from '../lib/supabase';

type AuthResult =
  | { status: 'signed-in'; session: Session }
  | { status: 'needs-confirmation' }
  | { status: 'failed'; message: string };

export async function getInitialSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new Error(error.message);
  }
  return data.session;
}

export function subscribeAuthState(
  callback: (session: Session | null) => void
): () => void {
  if (!supabase) return () => {};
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
  const { error } = await requireSupabase().auth.resend({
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
    const client = requireSupabase();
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
    if (error) return { status: 'failed', message: error.message };
    if (data.session) return { status: 'signed-in', session: data.session };
    if (data.user) return { status: 'needs-confirmation' };
    return { status: 'failed', message: 'Unable to register account.' };
  } catch (error) {
    return { status: 'failed', message: errorMessage(error) };
  }
}

export async function signInWithEmail(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  try {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithPassword({
      email: input.email.trim(),
      password: input.password,
    });
    if (error) return { status: 'failed', message: error.message };
    if (data.session) return { status: 'signed-in', session: data.session };
    return { status: 'failed', message: 'Unable to sign in.' };
  } catch (error) {
    return { status: 'failed', message: errorMessage(error) };
  }
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}

export function sessionDisplayName(user: User): string {
  const name: unknown = user.user_metadata?.full_name;
  return (typeof name === 'string' && name.trim()) || user.email?.split('@')[0] || 'Traveller';
}

export async function fetchProfileName(userId: string): Promise<string> {
  const { data, error } = await requireSupabase().from('profiles').select('full_name').eq('id', userId).single();
  if (error) throw new Error(error.message);
  return data.full_name;
}

export async function saveProfileName(name: string): Promise<void> {
  const { error } = await requireSupabase().rpc('update_my_trip_profile', { p_name: name });
  if (error) throw new Error(error.message);
}

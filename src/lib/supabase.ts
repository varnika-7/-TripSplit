import { createClient } from '@supabase/supabase-js';
import type { Database } from './database';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  ''
).trim();

const hasValidUrl =
  /^https:\/\/[^/]+(?:\/)?$/i.test(supabaseUrl) &&
  !supabaseUrl.includes('your-project');
const hasValidKey =
  supabaseKey.length > 10 && !supabaseKey.startsWith('sb_secret_') &&
  !supabaseKey.includes('your_') &&
  !supabaseKey.includes('your-');

export const isSupabaseConfigured = Boolean(hasValidUrl && hasValidKey);

export const supabase = isSupabaseConfigured
  ? createClient<Database>(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.');
  return supabase;
}

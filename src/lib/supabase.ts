import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

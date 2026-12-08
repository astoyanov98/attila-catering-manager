import {createClient} from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Null until the Vercel environment variables are set; the app then shows setup instructions. */
export const supabase = url && key ? createClient(url, key, {auth: {persistSession: true, autoRefreshToken: true}}) : null;

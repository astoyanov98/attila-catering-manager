import {createClient} from '@supabase/supabase-js';

// Public values (the anon key is meant to be in the browser; RLS protects the data).
// Vercel environment variables, when set, take precedence.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://pxvkhgmqhiuvqzalraog.supabase.co';
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB4dmtoZ21xaGl1dnF6YWxyYW9nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwNDY1OTUsImV4cCI6MjEwNzYyMjU5NX0.glSYrwbrhtxhmh4y2orekCnFlSU8aAnCzKs7zwfk57M';

export const supabase = url && key ? createClient(url, key, {auth: {persistSession: true, autoRefreshToken: true}}) : null;

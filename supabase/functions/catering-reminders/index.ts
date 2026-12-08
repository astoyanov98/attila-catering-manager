// Supabase Edge Function: sends due phone reminders. Called every 5 minutes by pg_cron (supabase/cron.sql).
import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import webpush from 'npm:web-push@3.6.7';
import {timingSafeEqual} from 'node:crypto';

type Row = {id: string; kind: 'reminder' | 'test' | 'request'; endpoint: string; p256dh: string; auth: string; client_name: string | null; event_date: string | null; event_time: string | null; guests: number | null; address: string | null};

const bgDate = (iso: string) => iso.split('-').reverse().join('.');

export function message(row: Row) {
  if (row.kind === 'test') return {title: 'Тестово известие', body: 'Известията на този телефон работят.'};
  if (row.kind === 'request') {
    const parts = [row.event_date ? bgDate(row.event_date) : 'без дата', row.event_time ? row.event_time.slice(0, 5) : '', row.guests ? row.guests + ' гости' : ''].filter(Boolean);
    return {title: 'Нова заявка — ' + (row.client_name ?? ''), body: parts.join(' · ') + '\nОтворете „Заявки“, за да я потвърдите.'};
  }
  const parts = [bgDate(row.event_date ?? ''), row.event_time ? row.event_time.slice(0, 5) : '', row.guests ? row.guests + ' гости' : ''].filter(Boolean);
  return {title: 'Кетъринг след 3 дни — ' + (row.client_name ?? ''), body: parts.join(' · ') + (row.address ? '\n' + row.address : '')};
}

function allowed(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(u.hostname) || /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname));
  } catch { return false; }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, {status: 405});
  const expected = new TextEncoder().encode(Deno.env.get('CATERING_PUSH_CRON_SECRET') ?? '');
  const provided = new TextEncoder().encode(request.headers.get('x-push-cron-secret') ?? '');
  if (expected.length < 32 || expected.length !== provided.length || !timingSafeEqual(expected, provided)) return new Response(null, {status: 401});
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth: {persistSession: false, autoRefreshToken: false}});
    webpush.setVapidDetails(Deno.env.get('CATERING_PUSH_VAPID_SUBJECT')!, Deno.env.get('CATERING_PUSH_VAPID_PUBLIC_KEY')!, Deno.env.get('CATERING_PUSH_VAPID_PRIVATE_KEY')!);
    const call = async (name: string, args?: Record<string, unknown>) => { const r = await db.rpc(name, args); if (r.error) throw Error(name); return r.data; };
    await call('catering_push_enqueue');
    const rows = (await call('catering_push_claim')) as Row[];
    let sent = 0, failed = 0;
    await Promise.all(rows.map(async (row) => {
      let code = 400;
      if (allowed(row.endpoint)) {
        try {
          const r = await webpush.sendNotification({endpoint: row.endpoint, keys: {p256dh: row.p256dh, auth: row.auth}}, JSON.stringify({...message(row), id: row.id, url: row.kind === 'request' ? '/#requests' : '/#home'}), {TTL: 6 * 3600, urgency: 'high'});
          code = r.statusCode;
        } catch (e) { code = (e as {statusCode?: number}).statusCode ?? 0; }
      }
      await call('catering_push_finish', {p_id: row.id, p_code: code});
      if (code >= 200 && code < 300) sent++; else failed++;
    }));
    return Response.json({claimed: rows.length, sent, failed});
  } catch {
    return Response.json({error: 'DISPATCH_FAILED'}, {status: 500});
  }
});

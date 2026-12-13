// Supabase Edge Function: emails the client that their request is confirmed.
// Called from the dashboard by the logged-in admin after a request becomes a catering.
import {createClient} from 'npm:@supabase/supabase-js@2.57.0';

const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS'};
const bgDate = (iso: string) => iso.split('-').reverse().join('.');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]!));

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, {headers: cors});
  if (request.method !== 'POST') return new Response(null, {status: 405, headers: cors});
  const reply = (body: unknown, status = 200) => Response.json(body, {status, headers: cors});
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    // Act as the caller: RLS only lets the admin read the request.
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {global: {headers: {Authorization: request.headers.get('Authorization') ?? ''}}, auth: {persistSession: false}});
    const {requestId} = await request.json();
    const admin = await user.rpc('catering_is_admin');
    if (admin.error || admin.data !== true) return reply({error: 'FORBIDDEN'}, 403);
    const r = await user.from('catering_requests').select('id,email,client_name,status,confirmation_sent_at,catering_id').eq('id', requestId).single();
    if (r.error || !r.data) return reply({error: 'NOT_FOUND'}, 404);
    const req = r.data;
    if (req.status !== 'confirmed' || !req.catering_id) return reply({error: 'NOT_CONFIRMED'}, 409);
    if (req.confirmation_sent_at) return reply({sent: false, already: true});
    if (!req.email) return reply({sent: false, reason: 'NO_EMAIL'});
    const c = await user.from('caterings').select('event_date,event_time,event_time_to,address,guests,total_price').eq('id', req.catering_id).single();
    if (c.error || !c.data) return reply({error: 'NOT_FOUND'}, 404);
    const cat = c.data;
    const time = cat.event_time ? ' от ' + cat.event_time.slice(0, 5) + (cat.event_time_to ? ' до ' + cat.event_time_to.slice(0, 5) : '') + ' ч.' : '';
    const lines = [
      'Здравейте' + (req.client_name && !req.client_name.includes('@') ? ', ' + req.client_name : '') + ',',
      '',
      'Потвърждаваме вашата заявка за кетъринг:',
      '• Дата: ' + bgDate(cat.event_date) + time,
      ...(cat.guests ? ['• Гости: ' + cat.guests] : []),
      ...(cat.address ? ['• Адрес: ' + cat.address] : []),
      ...(Number(cat.total_price) > 0 ? ['• Цена: ' + Number(cat.total_price).toFixed(2).replace('.', ',') + ' €'] : []),
      '',
      'Ако имате въпроси, просто отговорете на този имейл.',
      '',
      'Поздрави,',
      'Attila Catering',
    ];
    // Resend settings: Vault (catering_resend_api_key, catering_email_from, catering_email_reply_to) or environment.
    const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth: {persistSession: false}});
    const cfg = ((await service.rpc('catering_function_config')).data ?? {}) as Record<string, string>;
    const resendKey = Deno.env.get('CATERING_RESEND_API_KEY') || cfg.catering_resend_api_key;
    const from = Deno.env.get('CATERING_EMAIL_FROM') || cfg.catering_email_from;
    const replyTo = Deno.env.get('CATERING_EMAIL_REPLY_TO') || cfg.catering_email_reply_to;
    if (!resendKey || !from) return reply({sent: false, reason: 'EMAIL_NOT_CONFIGURED'});
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json', 'Idempotency-Key': 'attila-confirm/' + req.id},
      body: JSON.stringify({
        from, to: [req.email], reply_to: replyTo || undefined,
        subject: 'Потвърждение на кетъринг — ' + bgDate(cat.event_date),
        text: lines.join('\n'),
        html: '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#2a2a2a">' + lines.map((l) => (l ? esc(l) : '&nbsp;')).join('<br>') + '</div>',
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return reply({error: 'EMAIL_FAILED', detail: String((await res.json().catch(() => null))?.message ?? res.status).slice(0, 200)}, 502);
    await user.from('catering_requests').update({confirmation_sent_at: new Date().toISOString()}).eq('id', req.id);
    return reply({sent: true});
  } catch {
    return reply({error: 'FAILED'}, 500);
  }
});

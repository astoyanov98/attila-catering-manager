// Supabase Edge Function: receives forwarded emails and turns them into requests in the dashboard.
// Works with Postmark inbound webhooks, Resend inbound webhooks or a simple JSON {from, name, subject, text, messageId}.
import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {timingSafeEqual} from 'node:crypto';
import {parseRequest} from './parse.ts';

type Mail = {from: string; name: string; subject: string; text: string; messageId: string};

function normalise(body: Record<string, any>): Mail {
  const data = body.data ?? body; // Resend wraps the email in {type, data}
  const fromFull = data.FromFull ?? (typeof data.from === 'object' ? data.from : null);
  const fromRaw: string = fromFull?.Email ?? fromFull?.email ?? data.From ?? data.from ?? '';
  const m = String(fromRaw).match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  return {
    from: (m ? m[2] : String(fromRaw)).trim().toLowerCase(),
    name: (fromFull?.Name ?? fromFull?.name ?? data.name ?? (m ? m[1] : '') ?? '').trim(),
    subject: String(data.Subject ?? data.subject ?? '').trim(),
    text: String(data.TextBody ?? data.StrippedTextReply ?? data.text ?? data.html?.replace(/<[^>]+>/g, ' ') ?? '').trim(),
    messageId: String(data.MessageID ?? data.MessageId ?? data.message_id ?? data.messageId ?? data.email_id ?? '').trim(),
  };
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, {status: 405});
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth: {persistSession: false}});
    const cfg = await db.rpc('catering_function_config');
    if (cfg.error) throw cfg.error;
    // The secret is in the webhook URL: .../inbound-email?secret=...
    const secret = Deno.env.get('CATERING_INBOUND_EMAIL_SECRET') || (cfg.data as Record<string, string>).catering_inbound_secret || '';
    const expected = new TextEncoder().encode(secret);
    const provided = new TextEncoder().encode(new URL(request.url).searchParams.get('secret') ?? '');
    if (expected.length < 24 || expected.length !== provided.length || !timingSafeEqual(expected, provided)) return new Response(null, {status: 401});
    const mail = normalise(await request.json());
    if (!mail.from && !mail.text) return Response.json({ignored: true});
    // Our own confirmation emails and automatic replies are not requests.
    const own = (Deno.env.get('CATERING_EMAIL_FROM') || (cfg.data as Record<string, string>).catering_email_from || '').toLowerCase();
    if ((own && own.includes(mail.from)) || /mailer-daemon|no-?reply|postmaster/.test(mail.from)) return Response.json({ignored: true});
    const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Sofia', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
    const parsed = parseRequest(mail.subject + '\n' + mail.text, today);
    const r = await db.from('catering_requests').upsert({
      source: 'email', client_name: (mail.name || mail.from).slice(0, 200), email: mail.from.slice(0, 254), phone: parsed.phone.slice(0, 50),
      event_date: parsed.date, event_time: parsed.time, guests: parsed.guests, subject: mail.subject.slice(0, 300), message: mail.text.slice(0, 10000),
      email_message_id: mail.messageId ? mail.messageId.slice(0, 500) : null,
    }, {onConflict: 'email_message_id', ignoreDuplicates: true});
    if (r.error) throw r.error;
    return Response.json({ok: true});
  } catch {
    return Response.json({error: 'INBOUND_FAILED'}, {status: 500});
  }
});

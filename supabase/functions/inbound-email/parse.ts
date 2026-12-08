/** Best-effort reading of a free-form Bulgarian catering request email. The admin checks everything before confirming. */
export type Parsed = {date: string | null; time: string | null; guests: number | null; phone: string};

const months: Record<string, number> = {
  'януари': 1, 'февруари': 2, 'март': 3, 'април': 4, 'май': 5, 'юни': 6, 'юли': 7, 'август': 8, 'септември': 9, 'октомври': 10, 'ноември': 11, 'декември': 12,
};

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Without a year, pick the next occurrence on or after today. */
function withYear(d: number, m: number, y: number | null, today: string): string | null {
  const ty = Number(today.slice(0, 4));
  if (y !== null) { if (y < 100) y += 2000; return validDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null; }
  for (const year of [ty, ty + 1]) if (validDate(year, m, d) && `${year}-${pad(m)}-${pad(d)}` >= today) return `${year}-${pad(m)}-${pad(d)}`;
  return null;
}

export function parseRequest(text: string, today: string): Parsed {
  const t = text.replace(/\r/g, '');
  const lower = t.toLocaleLowerCase('bg');
  let date: string | null = null;
  // 12.12.2026, 12/12, 12-12-26
  const numeric = /(?<![\d.])(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?(?![\d])/g;
  for (const m of t.matchAll(numeric)) {
    const d = Number(m[1]), mo = Number(m[2]);
    // "18.30" is a time, not a date.
    if (mo > 12 || d > 31 || /^\s*ч/.test(t.slice((m.index ?? 0) + m[0].length))) continue;
    date = withYear(d, mo, m[3] ? Number(m[3]) : null, today);
    if (date) break;
  }
  if (!date) {
    const named = new RegExp(`(\\d{1,2})\\s*(${Object.keys(months).join('|')})(?:\\s*(\\d{4}))?`, 'u');
    const m = lower.match(named);
    if (m) date = withYear(Number(m[1]), months[m[2]], m[3] ? Number(m[3]) : null, today);
  }
  // 18:30, 18.30ч, 18ч, от 19 часа
  let time: string | null = null;
  // 18:30 first; 18.30 only with "ч" after it (otherwise it is usually a date); then "19ч" / "19 часа".
  const tm = lower.match(/(?<![\d.:])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/)
    ?? lower.match(/(?<![\d.])([01]?\d|2[0-3])\.([0-5]\d)\s*ч/)
    ?? lower.match(/(?<![\d.:])([01]?\d|2[0-3])\s*(?:ч\.?|часа)(?![а-я])/);
  if (tm) time = `${pad(Number(tm[1]))}:${tm[2] && /^\d\d$/.test(tm[2]) ? tm[2] : '00'}`;
  const gm = lower.match(/(\d{1,5})\s*(?:души|човека|човек|гости|гостa|персони|participants|guests|people)/u);
  const guests = gm ? Number(gm[1]) : null;
  const pm = t.match(/(?:\+359|00359|0)[\s-]?(?:\d[\s-]?){8,9}/);
  return {date, time, guests: guests && guests > 0 && guests < 100000 ? guests : null, phone: pm ? pm[0].replace(/[\s-]+$/, '').trim() : ''};
}

/**
 * Is this email a catering request? Newsletters, receipts, automatic and bulk mail are not.
 * A request mentions catering/an event/an order, or names a date together with guests or a time.
 * Mail from Елизиум and Ливингрум always counts.
 */
export function isCateringRequest(mail: {from: string; subject: string; text: string; headers?: {Name?: string; name?: string; Value?: string; value?: string}[]}, today: string): boolean {
  const h = new Map((mail.headers ?? []).map((x) => [(x.Name ?? x.name ?? '').toLowerCase(), (x.Value ?? x.value ?? '').toLowerCase()]));
  const all = (mail.subject + '\n' + mail.text).toLocaleLowerCase('bg');
  const from = mail.from.toLowerCase();
  if (/(елизиум|elizium|elysium|ливинг|living ?room)/.test(all + ' ' + from)) return true;
  if (h.has('list-unsubscribe') || h.has('list-id') || /bulk|list|junk/.test(h.get('precedence') ?? '') || /auto-(generated|replied)/.test(h.get('auto-submitted') ?? '')) return false;
  if (/(no-?reply|newsletter|news@|marketing|notifications?@|mailer-daemon|postmaster|billing|invoice|receipt)/.test(from)) return false;
  if (/(фактура|invoice|receipt|разписка|бюлетин|newsletter|unsubscribe|отписване|промоция|abonament|абонамент)/.test(all)) return false;
  const words = /(кетъринг|кетеринг|catering|хапки|блюда|меню|банкет|коктейл|събитие|празник|рожден ден|сватба|кръщене|фирмено|оферта|запитване|поръчка|резервация|гости|души|човека|персони|event|party|guests)/;
  if (words.test(all)) return true;
  const p = parseRequest(mail.subject + '\n' + mail.text, today);
  return !!p.date && (!!p.guests || !!p.time);
}

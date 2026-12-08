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

// ---------- Orders with items (Elysium Garden / Living Room order emails and free-form lists) ----------

export type Product = {id: string; category: string; name: string; pack_size: number; pack_price: number};
export type OrderItem = {name: string; quantity: number; price: number | null; product_id?: string; category?: string};
export type Order = {
  code: string; name: string; phone: string; email: string; venue: string; date: string | null; time: string | null;
  items: OrderItem[]; total: number | null; payment: string; notes: string;
};

const num = (s: string) => Number(s.replace(/[€\s]/g, '').replace(',', '.'));
const field = (t: string, labels: string[]) => {
  for (const l of labels) {
    const m = t.match(new RegExp('^\\s*' + l + '\\s*:[ \\t]*(.*)$', 'imu'));
    if (m) return m[1].trim();
  }
  return '';
};

/** Reads the structured order emails (Bulgarian or English) that the venues' order form sends. */
export function parseOrder(text: string): Order {
  const t = text.replace(/\r/g, '');
  const code = (t.match(/\bCAT-\d{1,2}\.\d{1,2}\.\d{4}-\d{1,2}[.:]\d{2}-[A-Z]{2,3}\b/) ?? [''])[0];
  const when = field(t, ['Дата и час', 'Date and time', 'Дата', 'Date']);
  const dm = when.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T]+(\d{1,2}):(\d{2}))?/);
  const items: OrderItem[] = [];
  for (const line of t.split('\n')) {
    // "Хапки с пушена сьомга | 60 | 1.30 € | 78.00 €" or "Smoked salmon canapés | 20 | €1.30 | €26.00"
    const m = line.match(/^\s*(.+?)\s*\|\s*(\d+(?:[.,]\d+)?)\s*\|\s*€?\s*(\d+(?:[.,]\d+)?)\s*€?\s*\|\s*€?\s*\d+(?:[.,]\d+)?\s*€?\s*$/u);
    if (m) items.push({name: m[1].trim(), quantity: num(m[2]), price: num(m[3])});
  }
  const totalRaw = field(t, ['ОБЩА ЦЕНА', 'TOTAL', 'Общо', 'Обща сума']);
  const total = totalRaw ? num((totalRaw.match(/\d+(?:[.,]\d+)?/) ?? [''])[0]) : NaN;
  const notes = field(t, ['Бележки', 'Notes']);
  return {
    code,
    name: field(t, ['Име', 'Name', 'Клиент']),
    phone: field(t, ['Телефон', 'Phone', 'Тел']),
    email: field(t, ['Имейл', 'Email', 'E-mail']).toLowerCase(),
    venue: field(t, ['Зала', 'Venue']),
    date: dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : null,
    time: dm && dm[4] ? `${pad(Number(dm[4]))}:${dm[5]}` : null,
    items,
    total: Number.isFinite(total) && total > 0 ? total : null,
    payment: field(t, ['Начин на плащане', 'Payment method', 'Плащане']),
    // An empty "Бележки:" line would otherwise take the next line.
    notes: /^(заявка за потвърждение|request awaiting)/i.test(notes) ? '' : notes,
  };
}

/** English words used by the venues' order form → the Bulgarian word in our menu. */
const english: Record<string, string> = {
  smoked: 'пушена', salmon: 'сьомга', canapes: 'хапки', canape: 'хапки', bites: 'хапки', bite: 'хапки', prosciutto: 'прошуто', crudo: 'крудо',
  anchovy: 'аншоа', anchovies: 'аншоа', fillet: 'филе', elena: 'елена', lukanka: 'луканка', cheese: 'сирене', cheeses: 'сирена', mousse: 'мус',
  tartlets: 'тарталети', tartlet: 'тарталети', blue: 'синьо', cherry: 'чери', tomato: 'домат', tomatoes: 'домат', mozzarella: 'моцарела', baby: 'бейби',
  spinach: 'спанак', cheddar: 'чедър', grapes: 'грозде', grape: 'грозде', emmental: 'ементал', strawberry: 'ягода', meatballs: 'кюфтенца', cocktail: 'коктейлни',
  skewers: 'шишчета', party: 'парти', cup: 'чаша', cucumbers: 'краставици', cucumber: 'краставици', carrots: 'моркови', carrot: 'моркови',
  mini: 'мини', burger: 'бургер', burgers: 'бургер', croissant: 'кроасан', croissants: 'кроасан', tortilla: 'тортиля', ciabatta: 'чабата', italian: 'италиански',
  salami: 'салам', homemade: 'домашна', banitsa: 'баница', banitza: 'баница', butter: 'масло', vegetarian: 'вегетариански', vegan: 'веганска',
  pizza: 'пица', margherita: 'маргарита', margarita: 'маргарита', capricciosa: 'капричоза', pepperoni: 'пеперони', creme: 'крем', brulee: 'брюле',
  blueberries: 'боровинки', blueberry: 'боровинки', petit: 'петифури', petits: 'петифури', fours: 'петифури', mascarpone: 'маскарпоне', nutella: 'нутела',
  cheesecake: 'чийзкейк', muffin: 'мъфин', muffins: 'мъфин', chocolate: 'шоколад', brownie: 'брауни', brownies: 'брауни', hazelnuts: 'лешници',
  platter: 'плато', platters: 'плата', meat: 'меса', meats: 'меса', mixed: 'микс', mix: 'микс', hot: 'топли', appetizers: 'предястия', starters: 'предястия',
  coffee: 'кафе', water: 'вода', wine: 'вино', champagne: 'шампанско', prosecco: 'просеко', dessert: 'десерт', plate: 'чиния', elliptical: 'елипсовидни',
  oval: 'овални', square: 'квадратни', rectangular: 'правоъгълни', tongs: 'щипка', tablecloth: 'покривка', gravy: 'сосиера', saucer: 'чинийка',
};
const stop = new Set(['с', 'със', 'и', 'на', 'от', 'за', 'в', 'във', 'премиум', 'бр', 'with', 'and', 'the', 'of', 'a', 'in', 'premium']);

function tokens(name: string): string[] {
  const words = name.toLocaleLowerCase('bg').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/\/[^/]*\//g, ' ').replace(/[^a-zа-я0-9ѝ]+/giu, ' ').split(' ').filter(Boolean);
  const out = new Set<string>();
  for (const w of words) {
    const bg = /[a-z]/.test(w) ? english[w] : w;
    if (!bg || stop.has(bg) || stop.has(w) || /^\d+$/.test(bg)) continue;
    out.add(bg.slice(0, 5));
  }
  return [...out];
}

export const unitPrice = (p: Pick<Product, 'pack_size' | 'pack_price'>) => Math.round((p.pack_price / p.pack_size) * 10000) / 10000;

/** Finds the menu product an order line means (word stems + English names; the piece price breaks ties). */
export function matchProduct(name: string, products: Product[], price?: number | null): Product | null {
  const want = tokens(name);
  if (!want.length) return null;
  let best: Product | null = null, bestScore = 0;
  for (const p of products) {
    const have = tokens(p.name);
    const hit = want.filter((w) => have.includes(w)).length;
    const recall = hit / want.length;
    if (recall < 1 && !(recall >= 0.66 && hit >= 2)) continue;
    const samePrice = price !== null && price !== undefined && Math.abs(unitPrice(p) - price) < 0.006;
    const score = recall * 10 + (samePrice ? 3 : 0) + hit / have.length;
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best;
}

/** Order lines → clean menu names and prices. Lines without a price take the menu price per piece. */
export function priceItems(items: OrderItem[], products: Product[]): OrderItem[] {
  return items.map((i) => {
    const p = matchProduct(i.name, products, i.price);
    if (!p) return i;
    return {name: p.name, category: p.category, product_id: p.id, quantity: i.quantity, price: i.price ?? unitPrice(p)};
  });
}

/** Free-form emails: "60 бр. хапки със сьомга", "Мини бургер - 20 бр.", "пица маргарита x 2". */
export function findItems(text: string, products: Product[]): OrderItem[] {
  const out: OrderItem[] = [];
  for (const raw of text.replace(/\r/g, '').split(/\n|;|,(?=\s*\d)/)) {
    const line = raw.trim();
    const m = line.match(/^[-•*\s]*(\d{1,4})\s*(?:бр\.?|броя|x|х|×|pcs\.?)?\s+(.{3,80})$/iu)
      ?? line.match(/^[-•*\s]*(.{3,80}?)\s*[-–:x×х]?\s*(\d{1,4})\s*(?:бр\.?|броя|pcs\.?)?\s*$/iu);
    if (!m) continue;
    const [q, n] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    const p = matchProduct(n, products);
    if (!p || tokens(n).length < 2 && tokens(p.name).length > 1) continue;
    const quantity = Number(q);
    if (quantity > 0) out.push({name: p.name, category: p.category, product_id: p.id, quantity, price: unitPrice(p)});
  }
  return out;
}

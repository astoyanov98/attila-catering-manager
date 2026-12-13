export type Status = 'planned' | 'done' | 'cancelled';

/** A line of the catering. Quantity is in pieces; price is per piece. Menu items keep their product id and category. */
export type Item = {name: string; quantity: number; price: number | null; product_id?: string; category?: string};
/** Menu product; prices on the site are per pack (e.g. 30 бр. за 39 €). */
export type Product = {id: string; category: string; name: string; pack_size: number; pack_price: number; sort: number; active: boolean; updated_at: string};
export const pieceRaw = (p: Pick<Product, 'pack_size' | 'pack_price'>) => p.pack_price / p.pack_size;
export const piecePrice = (p: Pick<Product, 'pack_size' | 'pack_price'>) => Math.round(pieceRaw(p) * 10000) / 10000;
/** "Премиум солени хапки" → "Солени хапки" etc. for the category chips. */
export const shortCategory = (c: string) => c.replace(/^Премиум\s+/i, '').replace(/^Бургери, кроасани, тортиля, чабати и баница$/, 'Бургери и кроасани').replace(/^Вегетариански и вегански предложения$/, 'Вегетариански').replace(/^Семейни пици.*$/, 'Пици').replace(/^Кетъринг на плата$/, 'Плата').replace(/^ОФЕРТА ПОСУДА$/i, 'Посуда').replace(/^./, (ch) => ch.toLocaleUpperCase('bg'));

export type PaymentMethod = '' | 'cash' | 'bank' | 'card';
export type Channel = 'direct' | 'elizium' | 'livingroom';
export const channelLabels: Record<Channel, string> = {direct: 'Директен клиент', elizium: 'Елизиум', livingroom: 'Ливингрум'};
/** Products are 33% of the price; Елизиум and Ливингрум also take a 17% commission. */
export const PRODUCT_RATE = 0.33;
export const COMMISSION_RATE = 0.17;
export const commissionFor = (channel: Channel) => (channel === 'direct' ? 0 : COMMISSION_RATE);
export const paymentLabels: Record<PaymentMethod, string> = {'': '—', cash: 'В брой', bank: 'По банка', card: 'С карта'};

export type Catering = {
  id: string;
  client_name: string;
  client_phone: string;
  event_date: string;
  event_time: string | null;
  event_time_to: string | null;
  address: string;
  guests: number | null;
  price_per_guest: number | null;
  total_price: number;
  deposit: number;
  deposit_paid_on: string | null;
  balance_paid_on: string | null;
  cost: number;
  menu: string;
  items: Item[];
  payment_method: PaymentMethod;
  channel: Channel;
  product_rate: number;
  commission_rate: number;
  notes: string;
  status: Status;
};

/** Automatic cost of a catering: products + partner commission + any extra cost entered by hand. */
export function cateringCosts(c: Pick<Catering, 'total_price' | 'product_rate' | 'commission_rate' | 'cost'>) {
  const products = money(c.total_price * (c.product_rate ?? PRODUCT_RATE));
  const commission = money(c.total_price * (c.commission_rate ?? 0));
  const extra = money(c.cost ?? 0);
  return {products, commission, extra, total: money(products + commission + extra)};
}

export const itemsTotal = (items: Pick<Item, 'price' | 'quantity'>[]) => money(items.reduce((s, i) => s + money((i.price ?? 0) * i.quantity), 0));
export const timeRange = (c: Pick<Catering, 'event_time' | 'event_time_to'>) =>
  c.event_time ? c.event_time.slice(0, 5) + (c.event_time_to ? '–' + c.event_time_to.slice(0, 5) : '') : '';

export type Expense = {
  id: string;
  spent_on: string;
  category: string;
  title: string;
  amount: number;
  catering_id: string | null;
};

export type Request = {
  id: string;
  source: 'site' | 'email';
  client_name: string;
  email: string;
  phone: string;
  event_date: string | null;
  event_time: string | null;
  guests: number | null;
  address: string;
  subject: string;
  message: string;
  status: 'new' | 'confirmed' | 'declined' | 'filtered';
  channel: Channel;
  catering_id: string | null;
  confirmation_sent_at: string | null;
  created_at: string;
  items?: Item[];
  total_price?: number | null;
  payment_method?: string;
  notes?: string;
  order_code?: string;
};

/** "Банков превод (след издаване на фактура)" → bank etc. */
export function paymentFromText(t: string | undefined): PaymentMethod {
  const s = (t ?? '').toLowerCase();
  if (/(банк|превод|bank|transfer|фактур|invoice)/.test(s)) return 'bank';
  if (/(карт|card|pos)/.test(s)) return 'card';
  if (/(брой|cash|в брой)/.test(s)) return 'cash';
  return '';
}

export type Tone = 'blue' | 'red' | 'orange' | 'green' | 'gray';

export const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const eur = (n: number) =>
  new Intl.NumberFormat('bg-BG', { style: 'currency', currency: 'EUR' }).format(n);

/** Today's date in Sofia as YYYY-MM-DD, independent of the phone's time zone. */
export function sofiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sofia', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const bgDate = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '');
export const longDate = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('bg-BG', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** Money already received for this catering. */
export function received(c: Catering): number {
  if (c.balance_paid_on) return money(c.total_price);
  return c.deposit_paid_on ? money(c.deposit) : 0;
}

/** Money in by date: the deposit on its date, the rest when it was paid in full (prepayments count when they arrive). */
export function payments(c: Catering): {date: string; amount: number}[] {
  if (c.status === 'cancelled') return [];
  const out: {date: string; amount: number}[] = [];
  const deposit = c.deposit_paid_on ? Math.min(c.deposit, c.total_price || c.deposit) : 0;
  if (c.deposit_paid_on && deposit > 0) out.push({date: c.deposit_paid_on, amount: money(deposit)});
  if (c.balance_paid_on) out.push({date: c.balance_paid_on, amount: money(c.total_price - deposit)});
  return out.filter((p) => p.amount > 0);
}

/** What is still to be collected. */
export function outstanding(c: Catering): number {
  return c.status === 'cancelled' ? 0 : money(Math.max(0, c.total_price - received(c)));
}

/**
 * Same colours as Cleaning Ideas:
 * blue — planned, red — waiting for payment, orange — past and not yet confirmed,
 * green — done and paid, gray — cancelled.
 */
export function presentation(c: Catering, today: string): { tone: Tone; label: string } {
  if (c.status === 'cancelled') return { tone: 'gray', label: 'Отказан' };
  if (c.status === 'done') return outstanding(c) > 0 ? { tone: 'red', label: 'Очаква плащане' } : { tone: 'green', label: 'Платен' };
  if (c.event_date < today) return { tone: 'orange', label: 'За потвърждение' };
  if (c.total_price > 0 && outstanding(c) === 0) return { tone: 'blue', label: 'Планиран · платен' };
  return { tone: 'blue', label: c.deposit_paid_on || c.deposit === 0 ? 'Планиран' : 'Планиран · без капаро' };
}

export function upcoming(caterings: Catering[], today: string, days: number): Catering[] {
  const until = addDays(today, days);
  return caterings
    .filter((c) => c.status === 'planned' && c.event_date >= today && c.event_date <= until)
    .sort((a, b) => (a.event_date + (a.event_time ?? '')).localeCompare(b.event_date + (b.event_time ?? '')));
}

export type MonthTotals = { month: string; revenue: number; received: number; costs: number; profit: number; count: number };

/** Revenue is counted in the month of the event; costs in the month they were made. */
export function monthTotals(caterings: Catering[], expenses: Expense[], month: string): MonthTotals {
  const active = caterings.filter((c) => c.status !== 'cancelled' && c.event_date.startsWith(month));
  const revenue = money(active.reduce((s, c) => s + c.total_price, 0));
  // Received is counted in the month the money came in, so a prepayment shows up straight away.
  const got = money(caterings.flatMap(payments).filter((p) => p.date.startsWith(month)).reduce((s, p) => s + p.amount, 0));
  const direct = active.reduce((s, c) => s + cateringCosts(c).total, 0);
  const other = expenses.filter((e) => e.spent_on.startsWith(month)).reduce((s, e) => s + e.amount, 0);
  const costs = money(direct + other);
  return { month, revenue, received: got, costs, profit: money(revenue - costs), count: active.length };
}

export function yearTotals(caterings: Catering[], expenses: Expense[], year: number): MonthTotals[] {
  return Array.from({ length: 12 }, (_, i) => monthTotals(caterings, expenses, `${year}-${String(i + 1).padStart(2, '0')}`));
}

export const monthNames = ['Януари', 'Февруари', 'Март', 'Април', 'Май', 'Юни', 'Юли', 'Август', 'Септември', 'Октомври', 'Ноември', 'Декември'];

/** Monday-first calendar grid; empty cells are ''. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: string[] = Array(lead).fill('');
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push('');
  return cells;
}

/** Form values → validated row. Throws a Bulgarian message on invalid input. */
export type RawItem = {name: string; quantity: string; price: string; product_id?: string; category?: string; step?: number};
export function cateringFromForm(f: Record<string, string>, rawItems: RawItem[] = []): Omit<Catering, 'id'> {
  const items: Item[] = [];
  for (const r of rawItems) {
    if (!r.name.trim()) continue;
    const quantity = r.quantity.trim() === '' ? 1 : Number(r.quantity.replace(',', '.'));
    const price = r.price.trim() === '' ? null : Number(r.price.replace(',', '.'));
    if (!Number.isFinite(quantity) || quantity < 0 || (price !== null && (!Number.isFinite(price) || price < 0))) throw Error('Проверете количеството и цената на „' + r.name.trim() + '“.');
    if (quantity === 0) continue;
    const it: Item = {name: r.name.trim(), quantity, price: price === null ? null : Math.round(price * 10000) / 10000};
    if (r.product_id) { it.product_id = r.product_id; it.category = r.category; }
    items.push(it);
  }
  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
  const name = f.client_name.trim();
  if (!name) throw Error('Въведете клиент.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.event_date)) throw Error('Изберете дата.');
  const guests = num(f.guests);
  const perGuest = num(f.price_per_guest);
  let total = num(f.total_price);
  if (total === null && guests !== null && perGuest !== null) total = money(guests * perGuest);
  if (total === null && itemsTotal(items) > 0) total = itemsTotal(items);
  const deposit = num(f.deposit) ?? 0;
  const cost = num(f.cost) ?? 0;
  for (const n of [guests, perGuest, total, deposit, cost]) if (n !== null && (!Number.isFinite(n) || n < 0)) throw Error('Проверете числата.');
  if (guests !== null && !Number.isInteger(guests)) throw Error('Броят гости трябва да е цяло число.');
  if ((total ?? 0) > 0 && deposit > (total ?? 0)) throw Error('Капарото е по-голямо от цената.');
  return {
    client_name: name,
    client_phone: f.client_phone.trim(),
    event_date: f.event_date,
    event_time: f.event_time || null,
    event_time_to: f.event_time && f.event_time_to ? f.event_time_to : null,
    address: f.address.trim(),
    guests,
    price_per_guest: perGuest,
    total_price: money(total ?? 0),
    deposit: money(deposit),
    deposit_paid_on: f.deposit_paid_on || null,
    balance_paid_on: f.balance_paid_on || null,
    cost: money(cost),
    menu: f.menu.trim(),
    items,
    payment_method: (['cash', 'bank', 'card'].includes(f.payment_method) ? f.payment_method : '') as PaymentMethod,
    channel: (['elizium', 'livingroom'].includes(f.channel) ? f.channel : 'direct') as Channel,
    product_rate: PRODUCT_RATE,
    commission_rate: commissionFor((['elizium', 'livingroom'].includes(f.channel) ? f.channel : 'direct') as Channel),
    notes: f.notes.trim(),
    status: (['planned', 'done', 'cancelled'].includes(f.status) ? f.status : 'planned') as Status,
  };
}

/** Ready-to-send confirmation (same wording as the automatic email), for when it could not be sent automatically. */
export function confirmationMailto(email: string, name: string | null | undefined, c: Pick<Catering, 'event_date' | 'event_time' | 'event_time_to' | 'address' | 'guests' | 'total_price'>): string {
  const time = c.event_time ? ' от ' + c.event_time.slice(0, 5) + (c.event_time_to ? ' до ' + c.event_time_to.slice(0, 5) : '') + ' ч.' : '';
  const lines = [
    'Здравейте' + (name && !name.includes('@') ? ', ' + name : '') + ',', '',
    'Потвърждаваме вашата заявка за кетъринг:',
    '• Дата: ' + bgDate(c.event_date) + time,
    ...(c.guests ? ['• Гости: ' + c.guests] : []),
    ...(c.address ? ['• Адрес: ' + c.address] : []),
    ...(c.total_price > 0 ? ['• Цена: ' + c.total_price.toFixed(2).replace('.', ',') + ' €'] : []),
    '', 'Поздрави,', 'Attila Catering',
  ];
  return 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Потвърждение на кетъринг — ' + bgDate(c.event_date)) + '&body=' + encodeURIComponent(lines.join('\r\n'));
}

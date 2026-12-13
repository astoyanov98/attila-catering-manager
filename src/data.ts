import {useCallback, useEffect, useState} from 'react';
import {supabase} from './supabase';
import type {Catering, Expense, Product, Request} from './model';

/** The website's price list (catering-attila → app/api/menu). */
export const MENU_URL = 'https://www.attila-catering.com/api/menu';

const numeric = <T extends Record<string, unknown>>(row: T, keys: (keyof T)[]) => {
  const out = {...row};
  for (const k of keys) if (out[k] !== null && out[k] !== undefined) (out as Record<string, unknown>)[k as string] = Number(out[k]);
  return out;
};

export function useData(enabled: boolean) {
  const [caterings, setCaterings] = useState<Catering[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!supabase || !enabled) return;
    setError('');
    const [c, e, r, p] = await Promise.all([
      supabase.from('caterings').select('*').order('event_date'),
      supabase.from('catering_expenses').select('*').order('spent_on', {ascending: false}),
      supabase.from('catering_requests').select('*').order('created_at', {ascending: false}).limit(300),
      supabase.from('catering_products').select('*').order('sort'),
    ]);
    if (!p.error) setProducts((p.data as Product[]).map((x) => numeric(x, ['pack_size', 'pack_price', 'sort'])));
    // Requests are optional: the table exists only after requests.sql.
    if (!r.error) setRequests((r.data as Request[]).map((x) => numeric(x, ['guests', 'total_price'])));
    if (c.error || e.error) setError('Данните не се заредиха. Проверете връзката и опитайте отново.');
    else {
      setCaterings((c.data as Catering[]).map((r) => numeric(r, ['guests', 'price_per_guest', 'total_price', 'deposit', 'cost', 'product_rate', 'commission_rate'])));
      setExpenses((e.data as Expense[]).map((r) => numeric(r, ['amount'])));
    }
    setLoading(false);
  }, [enabled]);

  useEffect(() => { void reload(); }, [reload]);
  // Refresh when the app comes back to the foreground (phones keep PWAs suspended).
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  async function saveCatering(id: string | null, row: Omit<Catering, 'id'>): Promise<string> {
    if (id) {
      const r = await supabase!.from('caterings').update(row).eq('id', id);
      if (r.error) throw Error('Кетърингът не е записан. ' + r.error.message);
      await reload();
      return id;
    }
    const r = await supabase!.from('caterings').insert(row).select('id').single();
    if (r.error) throw Error('Кетърингът не е записан. ' + r.error.message);
    await reload();
    return (r.data as {id: string}).id;
  }
  /** Links the new catering to the request and emails the client (if an email is known). */
  async function confirmRequest(requestId: string, cateringId: string): Promise<{sent: boolean; note: string}> {
    const u = await supabase!.from('catering_requests').update({status: 'confirmed', catering_id: cateringId}).eq('id', requestId);
    if (u.error) throw Error('Заявката не е отбелязана като потвърдена.');
    const req = requests.find((x) => x.id === requestId);
    let sent = false, note = 'Кетърингът е добавен в календара.';
    if (req?.email) {
      const f = await supabase!.functions.invoke('confirm-request', {body: {requestId}});
      let body = (f.data ?? null) as {sent?: boolean; already?: boolean; reason?: string; error?: string; detail?: string} | null;
      // On an HTTP error the reply body is on the error's response.
      if (f.error) body = await (f.error as {context?: Response}).context?.json?.().catch(() => null) ?? null;
      sent = !!body?.sent || !!body?.already;
      const why = body?.reason === 'EMAIL_NOT_CONFIGURED' ? 'изпращането на имейли още не е настроено (липсва Resend ключ или адрес на подател)'
        : body?.error === 'EMAIL_FAILED' ? 'пощенската услуга отказа писмото' + (body.detail ? ' („' + body.detail + '“)' : '')
        : body?.error === 'FORBIDDEN' ? 'няма администраторски достъп'
        : f.error ? 'функцията за имейли не отговори' : '';
      note = sent ? 'Изпратен е имейл с потвърждение до ' + req.email + '.' : 'Кетърингът е записан, но имейлът до клиента не е изпратен' + (why ? ': ' + why : '') + '.';
    }
    await reload();
    return {sent, note};
  }
  async function setRequestStatus(id: string, status: Request['status']) {
    const r = await supabase!.from('catering_requests').update({status}).eq('id', id);
    if (r.error) throw Error('Заявката не е променена.');
    await reload();
  }
  async function deleteCatering(id: string) {
    const r = await supabase!.from('caterings').delete().eq('id', id);
    if (r.error) throw Error('Кетърингът не е изтрит.');
    await reload();
  }
  async function saveExpense(id: string | null, row: Omit<Expense, 'id'>) {
    const r = id ? await supabase!.from('catering_expenses').update(row).eq('id', id) : await supabase!.from('catering_expenses').insert(row);
    if (r.error) throw Error('Разходът не е записан. ' + r.error.message);
    await reload();
  }
  async function deleteExpense(id: string) {
    const r = await supabase!.from('catering_expenses').delete().eq('id', id);
    if (r.error) throw Error('Разходът не е изтрит.');
    await reload();
  }
  /** Pulls the current prices from the website. New products are added, changed prices updated, removed ones hidden. Saved caterings keep their prices. */
  async function refreshPrices(): Promise<string> {
    let menu: {sections: {title: string; items: {name: string; quantity: string; priceEur: string}[]}[]};
    try {
      const res = await fetch(MENU_URL, {cache: 'no-store'});
      if (!res.ok) throw Error();
      menu = await res.json();
    } catch { throw Error('Цените от сайта не се заредиха. Опитайте отново след малко.'); }
    const rows = menu.sections.flatMap((sec, si) => sec.items.map((it, ii) => ({
      category: sec.title.trim(), name: it.name.trim(), pack_size: Math.max(1, parseInt(it.quantity, 10) || 1),
      pack_price: Number(String(it.priceEur).replace(',', '.')), sort: si * 100 + ii, active: true, updated_at: new Date().toISOString(),
    }))).filter((x) => x.name && Number.isFinite(x.pack_price) && x.pack_price >= 0);
    if (rows.length < 5) throw Error('Сайтът върна празен ценоразпис. Нищо не е променено.');
    const key = (x: {category: string; name: string}) => x.category + '\u0000' + x.name;
    const before = new Map(products.map((x) => [key(x), x]));
    const changed = rows.filter((x) => { const o = before.get(key(x)); return !o || o.pack_price !== x.pack_price || o.pack_size !== x.pack_size || !o.active; });
    const keep = new Set(rows.map(key));
    const gone = products.filter((x) => x.active && !keep.has(key(x)));
    if (changed.length) {
      const u = await supabase!.from('catering_products').upsert(changed, {onConflict: 'category,name'});
      if (u.error) throw Error('Цените не са записани. ' + u.error.message);
    }
    for (const g of gone) await supabase!.from('catering_products').update({active: false}).eq('id', g.id);
    await reload();
    if (!changed.length && !gone.length) return 'Цените са актуални — няма промени.';
    const added = changed.filter((x) => !before.has(key(x))).length;
    return [changed.length - added && `обновени ${changed.length - added}`, added && `нови ${added}`, gone.length && `скрити ${gone.length}`].filter(Boolean).join(', ').replace(/^./, (ch) => ch.toUpperCase()) + '.';
  }
  return {caterings, expenses, requests, products, refreshPrices, confirmRequest, setRequestStatus, loading, error, reload, saveCatering, deleteCatering, saveExpense, deleteExpense};
}
export type Data = ReturnType<typeof useData>;

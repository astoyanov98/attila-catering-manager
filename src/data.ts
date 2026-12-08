import {useCallback, useEffect, useState} from 'react';
import {supabase} from './supabase';
import type {Catering, Expense, Request} from './model';

const numeric = <T extends Record<string, unknown>>(row: T, keys: (keyof T)[]) => {
  const out = {...row};
  for (const k of keys) if (out[k] !== null && out[k] !== undefined) (out as Record<string, unknown>)[k as string] = Number(out[k]);
  return out;
};

export function useData(enabled: boolean) {
  const [caterings, setCaterings] = useState<Catering[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!supabase || !enabled) return;
    setError('');
    const [c, e, r] = await Promise.all([
      supabase.from('caterings').select('*').order('event_date'),
      supabase.from('catering_expenses').select('*').order('spent_on', {ascending: false}),
      supabase.from('catering_requests').select('*').order('created_at', {ascending: false}).limit(300),
    ]);
    // Requests are optional: the table exists only after requests.sql.
    if (!r.error) setRequests(r.data as Request[]);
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
  async function confirmRequest(requestId: string, cateringId: string): Promise<string> {
    const u = await supabase!.from('catering_requests').update({status: 'confirmed', catering_id: cateringId}).eq('id', requestId);
    if (u.error) throw Error('Заявката не е отбелязана като потвърдена.');
    const req = requests.find((x) => x.id === requestId);
    let note = 'Кетърингът е добавен в календара.';
    if (req?.email) {
      const f = await supabase!.functions.invoke('confirm-request', {body: {requestId}});
      note = !f.error && (f.data as {sent?: boolean})?.sent ? 'Изпратен е имейл с потвърждение до ' + req.email + '.' : 'Имейлът до клиента не е изпратен. Пишете му ръчно.';
    }
    await reload();
    return note;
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
  return {caterings, expenses, requests, confirmRequest, setRequestStatus, loading, error, reload, saveCatering, deleteCatering, saveExpense, deleteExpense};
}
export type Data = ReturnType<typeof useData>;

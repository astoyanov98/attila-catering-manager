import {useEffect, useRef, useState, type ReactNode} from 'react';
import type {Data} from './data';
import type {Page} from './App';
import {
  bgDate, cateringCosts, confirmationMailto, paymentFromText, shortCategory, piecePrice, cateringFromForm, channelLabels, eur, itemsTotal, paymentLabels, timeRange, longDate, monthGrid, monthNames, monthTotals, outstanding, presentation, received, upcoming, yearTotals,
  type Catering, type Expense, type Request,
} from './model';
import {PushSettings} from './push';
import {ItemList, ItemsEditor, rawFromItems, rawTotal} from './items';
import {Icon} from './icons';

type Props = {data: Data; today: string; openCatering: (c: Catering | null, date?: string) => void; confirmRequest: (r: Request) => void; go: (p: Page) => void};

const clientLine = (c: Catering) => [c.guests ? c.guests + ' гости' : '', c.address !== c.client_name ? c.address : ''].filter(Boolean).join(' · ');

function CateringRow({c, today, open}: {c: Catering; today: string; open: () => void}) {
  const state = presentation(c, today);
  return <button className="row" onClick={open}>
    <span className={'dot ' + state.tone}/>
    <span className="row-main"><strong>{c.client_name}</strong><small>{longDate(c.event_date)}{c.event_time ? ' · ' + timeRange(c) : ''}{clientLine(c) ? ' · ' + clientLine(c) : ''}</small></span>
    <span className="row-side"><strong>{eur(c.total_price)}</strong><span className={'pill-state ' + state.tone}>{state.label}</span></span>
  </button>;
}

function Stat({label, value, tone}: {label: string; value: string; tone?: string}) {
  return <div className={'stat ' + (tone ?? '')}><small>{label}</small><strong>{value}</strong></div>;
}
function Empty({children}: {children: ReactNode}) { return <p className="empty-text">{children}</p>; }

export function Home({data, today, openCatering, confirmRequest, go}: Props) {
  const fresh = data.requests.filter((r) => r.status === 'new');
  const month = today.slice(0, 7), t = monthTotals(data.caterings, data.expenses, month);
  const soon = upcoming(data.caterings, today, 3);
  const next = upcoming(data.caterings, today, 60);
  const confirm = data.caterings.filter((c) => presentation(c, today).tone === 'orange');
  const unpaid = data.caterings.filter((c) => c.status === 'done' && outstanding(c) > 0);
  const m = Number(month.slice(5));
  const attention = [...confirm, ...unpaid];
  return <>
    <section className="stats">
      <Stat label={'Приходи · ' + monthNames[m - 1]} value={eur(t.revenue)}/>
      <Stat label="Разходи" value={eur(t.costs)}/>
      <Stat label="Печалба" value={eur(t.profit)} tone={t.profit >= 0 ? 'green' : 'red'}/>
      <Stat label="Получено" value={eur(t.received)}/>
    </section>
    {fresh.length > 0 && <section className="panel requests-panel"><div className="section-head"><h2>Нови заявки <span className="count">{fresh.length}</span></h2><button className="link" onClick={() => go('requests')}>Всички</button></div>{fresh.slice(0, 3).map((r) => <RequestRow key={r.id} r={r} confirm={() => confirmRequest(r)}/>)}</section>}
    {soon.length > 0 && <section className="panel highlight"><h2>Следващите 3 дни</h2>{soon.map((c) => <CateringRow key={c.id} c={c} today={today} open={() => openCatering(c)}/>)}</section>}
    {attention.length > 0 && <section className="panel"><h2>Нужно действие <span className="count">{attention.length}</span></h2>{attention.map((c) => <CateringRow key={c.id} c={c} today={today} open={() => openCatering(c)}/>)}</section>}
    <section className="panel"><div className="section-head"><h2>Предстоящи</h2><button className="link" onClick={() => go('calendar')}>Календар</button></div>
      {next.length ? next.slice(0, 8).map((c) => <CateringRow key={c.id} c={c} today={today} open={() => openCatering(c)}/>) : <Empty>Няма предстоящи кетъринги в следващите 2 месеца.</Empty>}
    </section>
  </>;
}

function RequestRow({r, confirm, decline, promote}: {r: Request; confirm: () => void; decline?: () => void; promote?: () => void}) {
  const [open, setOpen] = useState(false);
  const when = [r.channel && r.channel !== 'direct' ? channelLabels[r.channel] : '', r.event_date ? longDate(r.event_date) : 'Без дата', r.event_time ? r.event_time.slice(0, 5) : '', r.guests ? r.guests + ' гости' : '', r.total_price ? eur(r.total_price) : ''].filter(Boolean).join(' · ');
  const items = r.items ?? [];
  return <div className="request">
    <button className="row" onClick={() => setOpen((v) => !v)}>
      <span className="req-icon"><Icon name={r.source === 'email' ? 'mail' : 'globe'} size={18}/></span>
      <span className="row-main"><strong>{r.client_name || r.email || 'Без име'}</strong><small>{when}</small></span>
      <span className="row-side">{r.status === 'new' ? <span className="pill-state blue">Нова</span> : r.status === 'confirmed' ? <span className="pill-state green">Потвърдена</span> : r.status === 'filtered' ? <span className="pill-state gray">Писмо</span> : <span className="pill-state gray">Отказана</span>}<small>{new Date(r.created_at).toLocaleDateString('bg-BG', {day: 'numeric', month: 'short'})}</small></span>
    </button>
    {open && <div className="request-body">
      {items.length > 0 ? <>
        <ItemList items={items} total={r.total_price}/>
        <p className="muted small">{[r.order_code, r.address, r.payment_method, r.notes && 'Бележки: ' + r.notes].filter(Boolean).join(' · ')}</p>
        <details className="raw-mail"><summary>{r.source === 'site' ? 'Цялата поръчка' : 'Цялото писмо'}</summary>{r.subject && <strong>{r.subject}</strong>}<p className="pre">{r.message}</p></details>
      </> : <>
        {r.subject && <strong>{r.subject}</strong>}
        {r.message && <p className="pre">{r.message}</p>}
      </>}
      <p className="muted">{[r.email, r.phone].filter(Boolean).join(' · ')}</p>
    </div>}
    {r.status === 'filtered' && promote && <div className="request-actions"><button className="outline" onClick={promote}>Това е заявка</button></div>}
    {r.status === 'new' && <div className="request-actions"><button className="primary" onClick={confirm}>Потвърди</button>{decline && <button className="outline" onClick={decline}>Откажи</button>}{r.phone && <a className="link" href={'tel:' + r.phone.replace(/\s/g, '')}>Обади се</a>}</div>}
  </div>;
}

export function RequestsPage({data, confirmRequest}: Props) {
  const [tab, setTab] = useState<'new' | 'done' | 'other'>('new');
  const list = data.requests.filter((r) => (tab === 'new' ? r.status === 'new' : tab === 'other' ? r.status === 'filtered' : r.status === 'confirmed' || r.status === 'declined'));
  const others = data.requests.filter((r) => r.status === 'filtered').length;
  return <section className="panel">
    <div className="toolbar"><div className="tabs"><button className={tab === 'new' ? 'active' : ''} onClick={() => setTab('new')}>Нови</button><button className={tab === 'done' ? 'active' : ''} onClick={() => setTab('done')}>Обработени</button><button className={tab === 'other' ? 'active' : ''} onClick={() => setTab('other')}>Други писма{others ? ' · ' + others : ''}</button></div></div>
    <p className="muted small">{tab === 'other' ? 'Писма до office@, които не приличат на запитване за кетъринг (фактури, бюлетини, автоматични писма). Ако някое е заявка, натисни „Това е заявка“.' : 'Заявките идват от формата на сайта и от имейлите. „Потвърди“ отваря кетъринга с попълнените данни; след записа клиентът получава имейл с потвърждение.'}</p>
    {list.length ? list.map((r) => <RequestRow key={r.id} r={r} confirm={() => confirmRequest(r)} decline={() => { if (confirm('Да откажа ли заявката?')) void data.setRequestStatus(r.id, 'declined'); }} promote={r.status === 'filtered' ? () => void data.setRequestStatus(r.id, 'new') : undefined}/>) : <Empty>{tab === 'new' ? 'Няма нови заявки.' : tab === 'other' ? 'Няма други писма.' : 'Няма обработени заявки.'}</Empty>}
  </section>;
}

export function CalendarPage({data, today, openCatering}: Props) {
  const [ym, setYm] = useState(() => today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const [y, m] = ym.split('-').map(Number);
  const shift = (d: number) => { const date = new Date(Date.UTC(y, m - 1 + d, 1)); setYm(date.toISOString().slice(0, 7)); };
  const byDay = (iso: string) => data.caterings.filter((c) => c.event_date === iso).sort((a, b) => (a.event_time ?? '').localeCompare(b.event_time ?? ''));
  const day = byDay(selected);
  const cards = data.caterings.filter((c) => c.event_date >= today && c.status !== 'cancelled').sort((x, z) => (x.event_date + (x.event_time ?? '')).localeCompare(z.event_date + (z.event_time ?? ''))).slice(0, 6);
  return <div className="calendar-layout"><div className="calendar-main">
    <section className="panel calendar">
      <div className="calendar-head"><button className="iconbtn" aria-label="Предишен месец" onClick={() => shift(-1)}><Icon name="left"/></button><h2>{monthNames[m - 1]} {y}</h2><button className="iconbtn" aria-label="Следващ месец" onClick={() => shift(1)}><Icon name="right"/></button><button className="link" onClick={() => { setYm(today.slice(0, 7)); setSelected(today); }}>Днес</button></div>
      <div className="weekdays">{['Пон', 'Вт', 'Ср', 'Чет', 'Пет', 'Съб', 'Нед'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid">{monthGrid(y, m - 1).map((iso, i) => {
        const items = iso ? byDay(iso) : [];
        return <div key={i} className={'cell' + (!iso ? ' empty' : '') + (iso === today ? ' today' : '') + (iso === selected ? ' chosen' : '')} onClick={() => { if (!iso) return; setSelected(iso); if (items.length > 1) setDayOpen(iso); else if (items.length === 1) openCatering(items[0]); }} onDoubleClick={() => iso && !items.length && openCatering(null, iso)}>
          {iso && <span className="daynum">{Number(iso.slice(8))}</span>}
          {items.slice(0, 2).map((c) => <button key={c.id} className={'chip ' + presentation(c, today).tone} title={(c.event_time ? timeRange(c) + ' · ' : '') + c.client_name} onClick={(e) => { e.stopPropagation(); openCatering(c); }}>{c.status === 'planned' && c.total_price > 0 && outstanding(c) === 0 ? '✓ ' : ''}{c.client_name}</button>)}
          {items.length > 2 && <small className="more">+{items.length - 2} още</small>}
        </div>;
      })}</div>
      <div className="legend"><span><i className="dot blue"/>Планиран</span><span><i className="dot red"/>Очаква плащане</span><span><i className="dot orange"/>За потвърждение</span><span><i className="dot green"/>Платен</span></div>
    </section>
  <aside className="event-cards"><h2>Предстоящи</h2>{cards.length ? cards.map((c) => <button key={c.id} className={'event-card ' + presentation(c, today).tone} onClick={() => openCatering(c)}>
    <span className="big">{Number(c.event_date.slice(8))}</span><strong>{c.client_name}</strong>
    <small>{longDate(c.event_date)}{c.event_time ? ' · ' + timeRange(c) : ''}</small>
  </button>) : <Empty>Няма предстоящи кетъринги.</Empty>}</aside>
    <section className="panel"><div className="section-head"><h2>{longDate(selected)}</h2><button className="link" onClick={() => openCatering(null, selected)}>Добави</button></div>
      {day.length ? day.map((c) => <CateringRow key={c.id} c={c} today={today} open={() => openCatering(c)}/>) : <Empty>Няма кетъринги за тази дата.</Empty>}
    </section>
  </div>
    {dayOpen && <DayDialog date={dayOpen} list={byDay(dayOpen)} today={today} open={openCatering} add={() => { const d = dayOpen; setDayOpen(null); openCatering(null, d); }} close={() => setDayOpen(null)}/>}
  </div>;
}

/** All caterings on one date; tapping one opens it. */
function DayDialog({date, list, today, open, add, close}: {date: string; list: Catering[]; today: string; open: (c: Catering) => void; add: () => void; close: () => void}) {
  useEffect(() => { if (!list.length) close(); }, [list.length]);
  return <Dialog title={longDate(date)} close={close}>
    <p className="muted small">{list.length} кетъринга · общо {eur(list.filter((c) => c.status !== 'cancelled').reduce((s, c) => s + c.total_price, 0))}</p>
    <div className="day-list">{list.map((c) => { const state = presentation(c, today); return <button key={c.id} className={'day-item ' + state.tone} onClick={() => open(c)}>
      <span className="day-time">{c.event_time ? <>{c.event_time.slice(0, 5)}{c.event_time_to && <small>{c.event_time_to.slice(0, 5)}</small>}</> : <small>без час</small>}</span>
      <span className="row-main"><strong>{c.client_name}</strong><small>{clientLine(c) || (c.channel !== 'direct' ? channelLabels[c.channel] : 'Без адрес')}</small></span>
      <span className="row-side"><strong>{eur(c.total_price)}</strong><span className={'pill-state ' + state.tone}>{state.label}</span></span>
    </button>; })}</div>
    <div className="actions"><button className="outline" onClick={add}><Icon name="plus" size={16}/> Добави за тази дата</button></div>
  </Dialog>;
}

export function CateringsPage({data, today, openCatering}: Props) {
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [q, setQ] = useState('');
  const list = data.caterings
    .filter((c) => (filter === 'upcoming' ? c.event_date >= today : filter === 'past' ? c.event_date < today : true))
    .filter((c) => !q.trim() || (c.client_name + ' ' + c.address + ' ' + c.client_phone).toLocaleLowerCase('bg').includes(q.trim().toLocaleLowerCase('bg')))
    .sort((a, b) => (filter === 'past' ? b.event_date.localeCompare(a.event_date) : a.event_date.localeCompare(b.event_date)));
  return <section className="panel">
    <div className="toolbar"><div className="tabs">{([['upcoming', 'Предстоящи'], ['past', 'Минали'], ['all', 'Всички']] as const).map(([k, l]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div><input className="search" placeholder="Търси клиент, адрес, телефон…" value={q} onChange={(e) => setQ(e.target.value)}/></div>
    {list.length ? list.map((c) => <CateringRow key={c.id} c={c} today={today} open={() => openCatering(c)}/>) : <Empty>Няма кетъринги.</Empty>}
  </section>;
}

export function FinancePage({data, today}: Props) {
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const rows = yearTotals(data.caterings, data.expenses, year);
  const sum = (k: 'revenue' | 'received' | 'costs' | 'profit') => rows.reduce((s, r) => s + r[k], 0);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.revenue, r.costs)));
  const owed = data.caterings.reduce((s, c) => s + outstanding(c), 0);
  return <>
    <div className="year-switch"><button className="iconbtn" aria-label="Предишна година" onClick={() => setYear(year - 1)}><Icon name="left"/></button><h2>{year}</h2><button className="iconbtn" aria-label="Следваща година" onClick={() => setYear(year + 1)}><Icon name="right"/></button></div>
    <section className="stats">
      <Stat label="Приходи" value={eur(sum('revenue'))}/><Stat label="Разходи" value={eur(sum('costs'))}/>
      <Stat label="Печалба" value={eur(sum('profit'))} tone={sum('profit') >= 0 ? 'green' : 'red'}/><Stat label="Остава да се събере" value={eur(owed)} tone={owed > 0 ? 'red' : ''}/>
    </section>
    <section className="panel"><h2>По месеци</h2>
      <div className="bars">{rows.map((r, i) => <div key={r.month} className="bar-col" title={`${monthNames[i]}: приходи ${eur(r.revenue)}, разходи ${eur(r.costs)}`}><div className="bar-pair"><span className="bar revenue" style={{height: (r.revenue / max) * 100 + '%'}}/><span className="bar costs" style={{height: (r.costs / max) * 100 + '%'}}/></div><small>{monthNames[i].slice(0, 3)}</small></div>)}</div>
      <div className="legend"><span><i className="dot brand"/>Приходи</span><span><i className="dot gold"/>Разходи</span></div>
      <div className="table-wrap"><table><thead><tr><th>Месец</th><th>Кетъринги</th><th>Приходи</th><th>Получено</th><th>Разходи</th><th>Печалба</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.month}><td>{monthNames[i]}</td><td>{r.count}</td><td>{eur(r.revenue)}</td><td>{eur(r.received)}</td><td>{eur(r.costs)}</td><td className={r.profit < 0 ? 'neg' : ''}>{eur(r.profit)}</td></tr>)}</tbody>
      </table></div>
    </section>
  </>;
}

const categories = ['Продукти', 'Персонал', 'Транспорт', 'Гориво', 'Наем', 'Оборудване', 'Реклама', 'Други'];

export function ExpensesPage({data, today}: Props) {
  const [edit, setEdit] = useState<Expense | null | 'new'>(null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const list = data.expenses.filter((e) => e.spent_on.startsWith(month));
  const [y, m] = month.split('-').map(Number);
  const shift = (d: number) => setMonth(new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7));
  return <>
    <div className="year-switch"><button className="iconbtn" aria-label="Предишен месец" onClick={() => shift(-1)}><Icon name="left"/></button><h2>{monthNames[m - 1]} {y}</h2><button className="iconbtn" aria-label="Следващ месец" onClick={() => shift(1)}><Icon name="right"/></button></div>
    <section className="panel"><div className="section-head"><h2>Разходи · {eur(list.reduce((s, e) => s + e.amount, 0))}</h2><button className="primary pill" onClick={() => setEdit('new')}><Icon name="plus" size={18}/>Разход</button></div>
      <p className="muted small">Тук са общите разходи. Разходът за конкретен кетъринг се пише в самия кетъринг.</p>
      {list.length ? list.map((e) => <button key={e.id} className="row" onClick={() => setEdit(e)}><span className="row-main"><strong>{e.title}</strong><small>{bgDate(e.spent_on)} · {e.category}{e.catering_id ? ' · ' + (data.caterings.find((c) => c.id === e.catering_id)?.client_name ?? '') : ''}</small></span><span className="row-side"><strong>{eur(e.amount)}</strong></span></button>) : <Empty>Няма разходи за месеца.</Empty>}
    </section>
    {edit && <ExpenseDialog data={data} expense={edit === 'new' ? null : edit} today={today} close={() => setEdit(null)}/>}
  </>;
}

function Dialog({title, close, children}: {title: string; close: () => void; children: ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="dialog" onCancel={(e) => { e.preventDefault(); close(); }}>
    <div className="dialog-head"><h2>{title}</h2><button className="iconbtn ghost" aria-label="Затвори" onClick={close}><Icon name="close"/></button></div>
    {children}
  </dialog>;
}

function ExpenseDialog({data, expense, today, close}: {data: Data; expense: Expense | null; today: string; close: () => void}) {
  const [f, setF] = useState({spent_on: expense?.spent_on ?? today, category: expense?.category ?? 'Продукти', title: expense?.title ?? '', amount: expense ? String(expense.amount) : '', catering_id: expense?.catering_id ?? ''});
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: {target: {value: string}}) => setF({...f, [k]: e.target.value});
  return <Dialog title={expense ? 'Разход' : 'Нов разход'} close={close}>
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setError('');
      const amount = Number(f.amount.replace(',', '.'));
      if (!f.title.trim() || !Number.isFinite(amount) || amount < 0 || !f.spent_on) { setError('Въведете описание, дата и сума.'); return; }
      setBusy(true);
      try { await data.saveExpense(expense?.id ?? null, {spent_on: f.spent_on, category: f.category, title: f.title.trim(), amount, catering_id: f.catering_id || null}); close(); }
      catch (err) { setError((err as Error).message); setBusy(false); }
    }}>
      <label className="field">Описание<input required value={f.title} onChange={set('title')}/></label>
      <div className="form-row"><label className="field">Сума (€)<input required inputMode="decimal" value={f.amount} onChange={set('amount')}/></label><label className="field">Дата<input required type="date" value={f.spent_on} onChange={set('spent_on')}/></label></div>
      <label className="field">Категория<select value={f.category} onChange={set('category')}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="field">Към кетъринг (по избор)<select value={f.catering_id} onChange={set('catering_id')}><option value="">—</option>{data.caterings.slice().sort((a, b) => b.event_date.localeCompare(a.event_date)).map((c) => <option key={c.id} value={c.id}>{bgDate(c.event_date)} · {c.client_name}</option>)}</select></label>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions">{expense && <button type="button" className="danger" disabled={busy} onClick={async () => { if (confirm('Да изтрия ли разхода?')) { await data.deleteExpense(expense.id); close(); } }}>Изтрий</button>}<button type="button" className="outline" onClick={close}>Отказ</button><button className="primary" disabled={busy}>Запази</button></div>
    </form>
  </Dialog>;
}

export function CateringDialog({data, catering, date, request, today, close}: {data: Data; catering: Catering | null; date?: string; request?: Request; today: string; close: () => void}) {
  const c = catering, rq = request;
  const s = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
  const [f, setF] = useState<Record<string, string>>({
    client_name: c?.client_name ?? rq?.client_name ?? '', client_phone: c?.client_phone ?? rq?.phone ?? '', event_date: c?.event_date ?? rq?.event_date ?? date ?? today, event_time: c?.event_time?.slice(0, 5) ?? rq?.event_time?.slice(0, 5) ?? '',
    address: c?.address ?? rq?.address ?? '', guests: s(c?.guests ?? rq?.guests), price_per_guest: s(c?.price_per_guest), total_price: c ? (c.items.length && c.total_price === itemsTotal(c.items) ? '' : String(c.total_price)) : rq?.total_price && Math.abs(rq.total_price - itemsTotal(rq.items ?? [])) > 0.005 ? String(rq.total_price) : '', deposit: c ? String(c.deposit) : '',
    deposit_paid_on: c?.deposit_paid_on ?? '', balance_paid_on: c?.balance_paid_on ?? '', cost: c ? String(c.cost) : '', menu: c?.menu ?? '', notes: c?.notes ?? (rq ? [rq.order_code && 'Поръчка ' + rq.order_code, rq.notes, rq.payment_method && 'Плащане: ' + rq.payment_method, rq.email && 'Имейл: ' + rq.email, !(rq.items ?? []).length && rq.message].filter(Boolean).join('\n') : ''), status: c?.status ?? 'planned',
    event_time_to: c?.event_time_to?.slice(0, 5) ?? '', payment_method: c?.payment_method ?? paymentFromText(rq?.payment_method),
    channel: c?.channel ?? rq?.channel ?? 'direct',
  });
  const [items, setItems] = useState(() => rawFromItems(c?.items ?? rq?.items, data.products));
  const [edit, setEdit] = useState(!c), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (k: string) => (e: {target: {value: string}}) => setF({...f, [k]: e.target.value});
  const save = async (next: Record<string, string>) => {
    setError(''); setBusy(true);
    try {
      const id = await data.saveCatering(c?.id ?? null, cateringFromForm(next, items));
      if (rq) {
        const r = await data.confirmRequest(rq.id, id);
        if (r.sent || !rq.email) alert(r.note);
        else if (confirm(r.note + '\n\nДа отворя ли готов имейл до ' + rq.email + ', за да го изпратите от вашата поща?')) location.href = confirmationMailto(rq.email, rq.client_name, cateringFromForm(next, items));
      }
      close();
    }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };
  const itemSum = rawTotal(items);
  const autoRaw = f.guests && f.price_per_guest ? Number(f.guests) * Number(f.price_per_guest.replace(',', '.')) : itemSum > 0 ? itemSum : null;
  const auto = autoRaw !== null && Number.isFinite(autoRaw) && autoRaw > 0 ? autoRaw : null;
  const [customPrice, setCustomPrice] = useState(() => !!f.total_price);
  const [more, setMore] = useState(false);
  const price = Number((f.total_price || '').replace(',', '.')) || (customPrice ? 0 : auto ?? 0);
  const filled = [f.address && f.address, f.guests && f.guests + ' гости', Number(f.deposit) > 0 && 'капаро ' + f.deposit + ' €', f.payment_method && paymentLabels[f.payment_method as keyof typeof paymentLabels], Number(f.cost) > 0 && 'разходи ' + f.cost + ' €', f.notes && 'бележки'].filter(Boolean) as string[];
  const setChannel = (ch: string) => setF({...f, channel: ch, client_name: !f.client_name || ['Елизиум', 'Ливингрум'].includes(f.client_name) ? (ch === 'elizium' ? 'Елизиум' : ch === 'livingroom' ? 'Ливингрум' : '') : f.client_name});

  if (c && !edit) {
    const state = presentation(c, today), rest = outstanding(c), got = received(c);
    const extra = data.expenses.filter((e) => e.catering_id === c.id).reduce((sum, e) => sum + e.amount, 0);
    const costs = cateringCosts(c);
    const profit = c.total_price - costs.total - extra;
    const paid = c.status !== 'cancelled' && rest === 0 && c.total_price > 0;
    const quick = (patch: Record<string, string>) => void save({...f, ...patch});
    const costTotal = costs.total + extra;
    const share = c.total_price > 0 ? Math.min(100, Math.round((got / c.total_price) * 100)) : 0;
    return <Dialog title={c.client_name} close={close}>
      <div className="badges">
        <span className={'pill-state ' + state.tone}>{state.label}</span>
        {c.channel && c.channel !== 'direct' && <span className="pill-state gray">{channelLabels[c.channel]}</span>}
      </div>

      <ul className="facts">
        <li><Icon name="calendar" size={17}/><span>{longDate(c.event_date)}{c.event_time ? ' · ' + timeRange(c) : ''}</span></li>
        {c.address && <li><Icon name="pin" size={17}/><a href={'https://maps.google.com/?q=' + encodeURIComponent(c.address)} target="_blank" rel="noreferrer">{c.address}</a></li>}
        {c.client_phone && <li><Icon name="phone" size={17}/><a href={'tel:' + c.client_phone.replace(/\s/g, '')}>{c.client_phone}</a></li>}
        {c.guests && <li><Icon name="list" size={17}/><span>{c.guests} гости{c.price_per_guest !== null ? ' × ' + eur(c.price_per_guest) : ''}</span></li>}
      </ul>

      <section className="hero-money">
        <div className="hm-top">
          <div><small>Цена</small><strong>{eur(c.total_price)}</strong></div>
          <div className="hm-right"><small>Печалба</small><strong className={profit < 0 ? 'neg' : 'pos'}>{eur(profit)}</strong></div>
        </div>
        {c.total_price > 0 && <div className="hm-bar" aria-hidden><span style={{width: share + '%'}}/></div>}
        <p className="hm-note">{paid ? 'Платено' + (c.balance_paid_on ? ' на ' + bgDate(c.balance_paid_on) : '') : got > 0 ? 'Получени ' + eur(got) + ' · остават ' + eur(rest) : 'Неплатено'}{c.payment_method ? ' · ' + paymentLabels[c.payment_method] : ''}{c.deposit > 0 && !paid ? ' · капаро ' + eur(c.deposit) + (c.deposit_paid_on ? ' (платено)' : '') : ''}</p>
        <details className="fold inner">
          <summary><span>Разходи</span><b>− {eur(costTotal)}</b></summary>
          <div className="money-row muted"><span>Продукти {Math.round(c.product_rate * 100)}%</span><span>− {eur(costs.products)}</span></div>
          {costs.commission > 0 && <div className="money-row muted"><span>Комисионна {Math.round(c.commission_rate * 100)}% · {channelLabels[c.channel]}</span><span>− {eur(costs.commission)}</span></div>}
          {costs.extra + extra > 0 && <div className="money-row muted"><span>Други разходи</span><span>− {eur(costs.extra + extra)}</span></div>}
        </details>
      </section>

      {c.items.length > 0 && <details className="fold">
        <summary><span>Артикули</span><small>{c.items.length} · {eur(itemsTotal(c.items))}</small></summary>
        <ItemList items={c.items}/>
      </details>}
      {(c.notes || c.menu) && <details className="fold">
        <summary><span>Бележки</span><small>{(c.notes || c.menu).split('\n')[0].slice(0, 48)}</small></summary>
        {c.menu && <p className="pre">{c.menu}</p>}
        {c.notes && <p className="pre muted">{c.notes}</p>}
      </details>}
      {error && <p className="alert" role="alert">{error}</p>}

      {c.status !== 'cancelled' && <div className="toggles compact">
        <button className={'toggle' + (c.status === 'done' ? ' on' : '')} disabled={busy} onClick={() => { if (c.status === 'done') { if (confirm('Да върна ли кетъринга като неизпълнен?')) quick({status: 'planned'}); } else quick({status: 'done'}); }}>
          <span className="tick">{c.status === 'done' ? '✓' : ''}</span><strong>Изпълнен</strong>
        </button>
        <button className={'toggle' + (paid ? ' on' : '')} disabled={busy || c.total_price <= 0} onClick={() => { if (paid) { if (confirm('Да отменя ли плащането?')) quick({balance_paid_on: '', deposit_paid_on: ''}); } else quick({balance_paid_on: today, deposit_paid_on: f.deposit_paid_on || (c.deposit > 0 ? today : '')}); }}>
          <span className="tick">{paid ? '✓' : ''}</span><strong>Платено</strong>
        </button>
        {c.deposit > 0 && !c.deposit_paid_on && !paid && <button className="link" disabled={busy} onClick={() => quick({deposit_paid_on: today})}>Само капарото е платено</button>}
      </div>}
      <div className="actions split"><button className="danger quiet-danger" disabled={busy} onClick={async () => { if (confirm('Да изтрия ли кетъринга?')) { await data.deleteCatering(c.id); close(); } }}>Изтрий</button><button className="outline" onClick={() => setEdit(true)}>Редактирай</button></div>
    </Dialog>;
  }

  return <Dialog title={c ? 'Редакция' : rq ? 'Потвърди заявка' : 'Нов кетъринг'} close={close}>
    {rq && <p className="muted small">Проверете данните от заявката и допълнете цената. След „Запази“ кетърингът влиза в календара{rq.email ? ', а клиентът получава имейл с потвърждение' : ''}.</p>}
    <form className="form" onSubmit={(e) => { e.preventDefault(); void save(f); }}>
      <div className="seg" role="radiogroup" aria-label="Поръчката е от">
        {([['direct', 'Клиент'], ['elizium', 'Елизиум'], ['livingroom', 'Ливингрум']] as const).map(([ch, label]) => <button type="button" key={ch} role="radio" aria-checked={f.channel === ch} className={f.channel === ch ? 'on' : ''} onClick={() => setChannel(ch)}>{label}</button>)}
      </div>
      <div className="form-row keep"><label className="field">Клиент<input required value={f.client_name} onChange={set('client_name')} placeholder="Име или фирма"/></label><label className="field">Телефон<input type="tel" value={f.client_phone} onChange={set('client_phone')}/></label></div>
      <div className="form-row keep"><label className="field">Дата<input required type="date" value={f.event_date} onChange={set('event_date')}/></label><label className="field">Час<input type="time" value={f.event_time} onChange={set('event_time')}/></label></div>
      <ItemsEditor products={data.products} items={items} setItems={setItems}/>

      <div className="price-card">
        <div className="price-main">
          <span>Цена</span>
          {customPrice || auto === null ? <input aria-label="Обща цена (€)" inputMode="decimal" value={f.total_price} onChange={set('total_price')} placeholder="0,00 €" autoFocus={customPrice && !f.total_price}/> : <strong>{eur(auto)}</strong>}
        </div>
        {auto !== null && <button type="button" className="link quiet small" onClick={() => { if (customPrice) setF({...f, total_price: ''}); setCustomPrice(!customPrice); }}>{customPrice ? 'Смятай от артикулите (' + eur(auto) + ')' : 'Друга цена'}</button>}
        {price > 0 && <div className="price-split">
          <span>Продукти 33% <b>{eur(price * 0.33)}</b></span>
          {f.channel !== 'direct' && <span>Комисионна 17% <b>{eur(price * 0.17)}</b></span>}
          <span>Остава <b className="pos">{eur(price - price * 0.33 - (f.channel === 'direct' ? 0 : price * 0.17) - (Number(f.cost.replace(',', '.')) || 0))}</b></span>
        </div>}
        <button type="button" className={'paid-switch' + (f.balance_paid_on ? ' on' : '')} onClick={() => setF({...f, balance_paid_on: f.balance_paid_on ? '' : today, deposit_paid_on: f.balance_paid_on ? f.deposit_paid_on : f.deposit_paid_on || (Number(f.deposit) > 0 ? today : '')})}>
          <span className="tick">{f.balance_paid_on ? '✓' : ''}</span>{f.balance_paid_on ? 'Платено · ' + bgDate(f.balance_paid_on) : 'Платено'}
        </button>
      </div>

      <div className={'more-fields' + (more ? ' open' : '')}>
        <button type="button" className="more-toggle" aria-expanded={more} onClick={() => setMore(!more)}>
          <span><strong>Още детайли</strong><small>{filled.length ? filled.join(' · ') : 'Зала, гости, капаро, плащане, бележки'}</small></span>
          <span className="chev" aria-hidden>{more ? '−' : '+'}</span>
        </button>
        {more && <div className="more-body">
          <label className="field">Адрес / зала<input value={f.address} onChange={set('address')}/></label>
          <div className="form-row keep"><label className="field">Час до<input type="time" value={f.event_time_to} onChange={set('event_time_to')}/></label><label className="field">Начин на плащане<select value={f.payment_method} onChange={set('payment_method')}><option value="">—</option><option value="bank">По банка</option><option value="cash">В брой</option><option value="card">С карта</option></select></label></div>
          <div className="form-row keep"><label className="field">Гости<input inputMode="numeric" value={f.guests} onChange={set('guests')}/></label><label className="field">Цена на човек (€)<input inputMode="decimal" value={f.price_per_guest} onChange={set('price_per_guest')}/></label></div>
          <div className="form-row keep"><label className="field">Капаро (€)<input inputMode="decimal" value={f.deposit} onChange={set('deposit')}/></label><label className="field">Капаро платено на<input type="date" value={f.deposit_paid_on} onChange={set('deposit_paid_on')}/></label></div>
          <div className="form-row keep"><label className="field">Разходи (€)<input inputMode="decimal" value={f.cost} onChange={set('cost')} placeholder="Транспорт…"/></label><label className="field">Платено на<input type="date" value={f.balance_paid_on} onChange={set('balance_paid_on')}/></label></div>
          <label className="field">Бележки<textarea rows={2} value={f.notes} onChange={set('notes')}/></label>
          <label className="field">Описание<textarea rows={2} value={f.menu} onChange={set('menu')}/></label>
          {c && <label className="field">Състояние<select value={f.status} onChange={set('status')}><option value="planned">Планиран</option><option value="done">Изпълнен</option><option value="cancelled">Отказан</option></select></label>}
        </div>}
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions sticky-actions"><button type="button" className="outline" onClick={c ? () => setEdit(false) : close}>Отказ</button><button className="primary" disabled={busy}>{busy ? 'Запис…' : rq ? 'Потвърди и запази' : 'Запази'}</button></div>
    </form>
  </Dialog>;
}

function PricesPanel({data}: {data: Data}) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const active = data.products.filter((p) => p.active);
  const last = active.reduce((m, p) => (p.updated_at > m ? p.updated_at : m), '');
  const cats = [...new Set(active.map((p) => p.category))];
  const run = async () => {
    setBusy(true); setMsg(''); setErr('');
    try { setMsg(await data.refreshPrices()); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return <section className="panel"><h2>Ценоразпис</h2>
    <p className="muted">{active.length} артикула от менюто на сайта{last ? ', обновени на ' + new Date(last).toLocaleDateString('bg-BG', {day: 'numeric', month: 'long'}) : ''}. Цените в новите кетъринги и в заявките от имейл се смятат оттук.</p>
    <button className="primary" disabled={busy} onClick={run}>{busy ? 'Обновяване…' : 'Обнови цени от сайта'}</button>
    {msg && <p className="ok-text">{msg}</p>}
    {err && <p className="alert" role="alert">{err}</p>}
    <details className="price-list"><summary>Виж цените</summary>
      {cats.map((c) => <div key={c}><h3>{shortCategory(c)}</h3><ul>{active.filter((p) => p.category === c).map((p) => <li key={p.id}><span>{p.name}</span><span className="pl-price"><strong>{eur(p.pack_price)}</strong>{p.pack_size > 1 && <small>{p.pack_size} бр. · {eur(piecePrice(p))}/бр.</small>}</span></li>)}</ul></div>)}
    </details>
  </section>;
}

export function SettingsPage({userId, data}: {userId: string; data: Data}) {
  return <>
    <PricesPanel data={data}/>
    <section className="panel"><h2>Известия на телефона</h2><PushSettings userId={userId}/></section>
    <section className="panel"><h2>Инсталиране на телефона</h2>
      <p className="muted">iPhone: отворете сайта в Safari → бутон „Сподели“ → „Добави към началния екран“. След това отворете приложението от иконата и включете известията.</p>
      <p className="muted">Android: в Chrome менюто → „Инсталиране на приложението“.</p>
    </section>
    <p className="muted small">Напомнянето идва 2 дни преди кетъринга в 09:00 ч.</p>
  </>;
}

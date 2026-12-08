import {useEffect, useState} from 'react';
import type {Session} from '@supabase/supabase-js';
import {supabase} from './supabase';
import {useData} from './data';
import {sofiaToday} from './model';
import {Home, CalendarPage, CateringsPage, ExpensesPage, FinancePage, SettingsPage, CateringDialog, RequestsPage} from './pages';
import type {Catering, Request} from './model';
import {Icon} from './icons';

export type Page = 'home' | 'requests' | 'calendar' | 'caterings' | 'expenses' | 'finance' | 'settings';
const nav: [Page, string, string][] = [
  ['home', 'Начало', 'home'],
  ['calendar', 'Календар', 'calendar'],
  ['requests', 'Заявки', 'inbox'],
  ['caterings', 'Кетъринги', 'list'],
  ['finance', 'Финанси', 'chart'],
  ['expenses', 'Разходи', 'wallet'],
  ['settings', 'Настройки', 'settings'],
];

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [admin, setAdmin] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data} = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!supabase || !session) { setAdmin(undefined); return; }
    void supabase.rpc('catering_is_admin').then(({data, error}) => setAdmin(!error && data === true));
  }, [session]);

  if (!supabase) return <Setup/>;
  if (session === undefined) return <div className="splash"><img src="/logo.png" alt="Attila Catering"/></div>;
  if (!session) return <Login/>;
  if (admin === undefined) return <div className="splash"><img src="/logo.png" alt="Attila Catering"/></div>;
  if (!admin) return <div className="auth"><div className="auth-card"><img className="auth-logo" src="/logo.png" alt="Attila Catering"/><p>Този акаунт няма администраторски достъп.</p><button className="outline" onClick={() => void supabase!.auth.signOut()}>Изход</button></div></div>;
  return <Shell session={session}/>;
}

function Shell({session}: {session: Session}) {
  const data = useData(true);
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) || 'home');
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<{catering: Catering | null; date?: string; request?: Request} | null>(null);
  const fresh = data.requests.filter((r) => r.status === 'new').length;
  useEffect(() => { const onHash = () => { const p = location.hash.slice(1) as Page; if (nav.some(([k]) => k === p)) setPage(p); }; window.addEventListener('hashchange', onHash); return () => window.removeEventListener('hashchange', onHash); }, []);
  const today = sofiaToday();
  const go = (p: Page) => { setPage(p); setMenu(false); history.replaceState(null, '', '#' + p); window.scrollTo(0, 0); };
  const props = {data, today, openCatering: (c: Catering | null, date?: string) => setOpen({catering: c, date}), confirmRequest: (r: Request) => setOpen({catering: null, request: r}), go};

  return <div className="app">
    <aside className={'sidebar' + (menu ? ' open' : '')}>
      <div className="brand"><img src="/logo.png" alt="Attila Catering"/></div>
      <nav>{nav.map(([k, label, icon]) => <button key={k} className={page === k ? 'active' : ''} onClick={() => go(k)}><Icon name={icon}/>{label}{k === 'requests' && fresh > 0 && <span className="nav-badge">{fresh}</span>}</button>)}</nav>
      <div className="sidebar-footer"><small>{session.user.email}</small><button className="link quiet" onClick={() => void supabase!.auth.signOut()}><Icon name="logout" size={16}/>Изход</button></div>
    </aside>
    {menu && <div className="scrim" onClick={() => setMenu(false)}/>}
    <div className="main">
      <header className="top">
        <button className="iconbtn menu" aria-label="Меню" onClick={() => setMenu((v) => !v)}><Icon name="menu"/></button>
        <h1>{nav.find(([k]) => k === page)?.[1]}</h1>
        <button className="primary pill" onClick={() => setOpen({catering: null})}><Icon name="plus" size={18}/><span>Кетъринг</span></button>
      </header>
      <main className="content">
        {data.error && <p className="alert" role="alert">{data.error} <button className="link" onClick={() => void data.reload()}>Опитай отново</button></p>}
        {data.loading ? <p className="muted">Зареждане…</p> : <>
          {page === 'home' && <Home {...props}/>}
          {page === 'calendar' && <CalendarPage {...props}/>}
          {page === 'requests' && <RequestsPage {...props}/>}
          {page === 'caterings' && <CateringsPage {...props}/>}
          {page === 'expenses' && <ExpensesPage {...props}/>}
          {page === 'finance' && <FinancePage {...props}/>}
          {page === 'settings' && <SettingsPage userId={session.user.id} data={data}/>}
        </>}
      </main>
      <nav className="bottom-nav">{nav.filter(([k]) => ['home', 'calendar', 'requests', 'caterings'].includes(k)).map(([k, label, icon]) => <button key={k} className={page === k ? 'active' : ''} onClick={() => go(k)}><span className="nav-icon"><Icon name={icon} size={22}/>{k === 'requests' && fresh > 0 && <span className="nav-badge">{fresh}</span>}</span>{label}</button>)}<button onClick={() => setMenu(true)}><Icon name="more" size={22}/>Още</button></nav>
    </div>
    {open && <CateringDialog data={data} catering={open.catering} date={open.date} request={open.request} today={today} close={() => setOpen(null)}/>}
  </div>;
}

function Login() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <div className="auth"><form className="auth-card" onSubmit={async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const r = await supabase!.auth.signInWithPassword({email: email.trim(), password});
    if (r.error) setError('Грешен имейл или парола.');
    setBusy(false);
  }}>
    <img className="auth-logo" src="/logo.png" alt="Attila Catering"/>
    <h1>Вход</h1>
    <label className="field">Имейл<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)}/></label>
    <label className="field">Парола<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}/></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button className="primary wide" disabled={busy}>{busy ? 'Влизане…' : 'Влез'}</button>
  </form></div>;
}

function Setup() {
  return <div className="auth"><div className="auth-card"><img className="auth-logo" src="/logo.png" alt="Attila Catering"/><h1>Нужна е настройка</h1><p>Добавете <code>VITE_SUPABASE_URL</code> и <code>VITE_SUPABASE_ANON_KEY</code> в Vercel → Settings → Environment Variables и деплойнете отново.</p></div></div>;
}

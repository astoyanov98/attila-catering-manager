import {useEffect, useState} from 'react';
import {supabase} from './supabase';

// Public VAPID key (safe to ship); the private one is in Supabase Vault.
const publicKey = (import.meta.env.VITE_PUSH_VAPID_PUBLIC_KEY as string | undefined) || 'BPiK1JpBhW4nqhtCIl7rLPdGLcb-O3w3djsgVolIoo7rrJ377FSD9QGEoVoVpTVx4-zY4e233PzfFagijq9ealA';
const deviceKey = 'attila-push-device';
const supported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standaloneIos = () => /iPhone|iPad/.test(navigator.userAgent) && !(window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as {standalone?: boolean}).standalone);

function device() {
  let id = localStorage.getItem(deviceKey);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(deviceKey, id); }
  return id;
}
const keyBytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function PushSettings({userId}: {userId: string}) {
  const [state, setState] = useState<'checking' | 'on' | 'off'>('checking');
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      if (!supported() || !publicKey || Notification.permission !== 'granted') { setState('off'); return; }
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) { setState('off'); return; }
      const r = await supabase!.rpc('catering_push_status', {p_device: device()});
      setState(!r.error && r.data === true ? 'on' : 'off');
    })().catch(() => setState('off'));
  }, [userId]);

  async function enable() {
    setBusy(true); setMessage('');
    try {
      // Must run directly from the tap (required on iPhone).
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw Error('Известията са забранени в настройките на телефона.');
      await navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'});
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!)}));
      const r = await supabase!.rpc('catering_push_register', {p_device: device(), p_subscription: sub.toJSON()});
      if (r.error) throw Error('Телефонът не е регистриран. Опитайте отново.');
      setState('on'); setMessage('Известията са включени.');
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  async function disable() {
    setBusy(true); setMessage('');
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      await (await reg?.pushManager.getSubscription())?.unsubscribe();
      await supabase!.rpc('catering_push_disable', {p_device: device()});
      setState('off');
    } catch { setMessage('Неуспешно изключване. Опитайте отново.'); }
    setBusy(false);
  }
  async function test() {
    setBusy(true);
    const r = await supabase!.rpc('catering_push_test', {p_device: device()});
    setMessage(r.error ? 'Тестът не е изпратен.' : 'Изпратено. Известието идва до 5 минути.');
    setBusy(false);
  }

  if (!publicKey) return <p className="muted">Известията още не са настроени на сървъра (липсва VITE_PUSH_VAPID_PUBLIC_KEY).</p>;
  if (standaloneIos()) return <p className="muted">На iPhone първо добавете приложението към началния екран и го отворете от иконата.</p>;
  if (!supported()) return <p className="muted">Този браузър не поддържа известия.</p>;
  return <div className="push">
    <p>{state === 'checking' ? 'Проверка…' : state === 'on' ? 'Включени на този телефон. Ще получите напомняне 3 дни преди всеки кетъринг.' : 'Изключени на този телефон.'}</p>
    <div className="actions left">
      {state === 'off' && <button className="primary" disabled={busy} onClick={() => void enable()}>Включи известията</button>}
      {state === 'on' && <><button className="outline" disabled={busy} onClick={() => void test()}>Тестово известие</button><button className="link" disabled={busy} onClick={() => void disable()}>Изключи</button></>}
    </div>
    {message && <p className="muted" role="status">{message}</p>}
  </div>;
}

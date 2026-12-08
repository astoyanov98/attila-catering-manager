// Generates the VAPID key pair and a cron secret for phone notifications.
// Run once: node scripts/generate-vapid.mjs ВАШИЯТ@ИМЕЙЛ  — keys are written to .private-push/ (ignored by Git).
import {generateKeyPairSync, randomBytes} from 'node:crypto';
import {mkdirSync, writeFileSync} from 'node:fs';

const email = process.argv[2];
if (!email || !email.includes('@')) { console.error('Употреба: node scripts/generate-vapid.mjs ВАШИЯТ@ИМЕЙЛ'); process.exit(1); }
const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
const pub = publicKey.export({format: 'jwk'}), priv = privateKey.export({format: 'jwk'});
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]).toString('base64url');
const secret = randomBytes(32).toString('base64url');
mkdirSync('.private-push', {recursive: true, mode: 0o700});
writeFileSync('.private-push/server.env', `CATERING_PUSH_VAPID_PUBLIC_KEY=${raw}\nCATERING_PUSH_VAPID_PRIVATE_KEY=${priv.d}\nCATERING_PUSH_VAPID_SUBJECT=mailto:${email}\nCATERING_PUSH_CRON_SECRET=${secret}\n`, {mode: 0o600});
writeFileSync('.private-push/public.env', `VITE_PUSH_VAPID_PUBLIC_KEY=${raw}\n`);
console.log('Записано в .private-push/server.env (тайно) и .private-push/public.env (за Vercel).');

# Attila Catering — управление

Приложение за управление на кетъринга, направено по модела на Cleaning Ideas Manager. Има календар, предстоящи кетъринги, приходи, разходи, печалба, капаро, брой гости, меню, адрес и известие на телефона 3 дни преди всеки кетъринг. Достъп има само един администратор.

## Цветове (като в Cleaning Ideas)

| Цвят | Значение |
|---|---|
| Синьо | Планиран кетъринг |
| Червено | Изпълнен, но чака плащане |
| Оранжево | Датата е минала, а кетърингът не е отбелязан като изпълнен |
| Зелено | Изпълнен и платен изцяло |
| Сиво | Отказан |

Приходът се отчита в месеца на кетъринга. Разходът за конкретен кетъринг (продукти, персонал) се пише в самия кетъринг. Общите разходи (гориво, наем, реклама) се въвеждат в „Разходи“. Печалбата е приходите минус двата вида разходи.

## Настройка (еднократно)

### 1. Supabase

Приложението може да е в отделен проект или в съществуващ проект (например този на Cleaning Ideas). Всички таблици, функции и ключове на кетъринга започват с `catering_` и не пипат нищо друго в базата. Тайните ключове на функциите също са с представка `CATERING_`.


1. Отворете проекта (или създайте нов на https://supabase.com, регион Frankfurt).
2. **SQL Editor**: изпълнете по ред `supabase/schema.sql`, `supabase/push.sql` и `supabase/requests.sql`. Кетърингите за декември са в отделен файл извън репото, за да не са публични.
3. **Authentication → Providers → Email**: изключете „Allow new users to sign up“.
4. **Authentication → Users → Add user**: създайте администратора с имейл и парола и сложете отметка на „Auto Confirm User“.
5. **SQL Editor**: направете го администратор, като замените имейла:
   ```sql
   insert into public.catering_admins(user_id) select id from auth.users where email = 'ВАШИЯТ@ИМЕЙЛ';
   ```

### 2. Vercel

1. Импортирайте това репо в Vercel. Framework: Vite.
2. В **Settings → Environment Variables** добавете стойностите от Supabase → Project Settings → API:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (ключът anon/public, **не** service_role)
   - `VITE_PUSH_VAPID_PUBLIC_KEY` (виж стъпка 3)
3. **Settings → Domains**: добавете домейна, например `attila-catering.app`.

### 3. Известия на телефона (3 дни преди кетъринг, в 09:00 ч.)

1. Генерирайте ключовете на вашия компютър (те не се качват в Git):
   ```sh
   node scripts/generate-vapid.mjs ВАШИЯТ@ИМЕЙЛ
   ```
2. Качете функцията и тайните ключове (Supabase CLI):
   ```sh
   supabase link --project-ref ВАШИЯТ-PROJECT-REF
   supabase secrets set --env-file .private-push/server.env
   supabase functions deploy catering-reminders --no-verify-jwt
   ```
3. Сложете стойността от `.private-push/public.env` във Vercel като `VITE_PUSH_VAPID_PUBLIC_KEY` и деплойнете отново.
4. **Database → Extensions**: включете `pg_cron` и `pg_net`. После в `supabase/cron.sql` заменете `YOUR-PROJECT` и `ВАШИЯТ-CRON-SECRET` (стойността на `CATERING_PUSH_CRON_SECRET` от `server.env`) и изпълнете файла в SQL Editor.
5. На телефона: отворете сайта. На iPhone първо „Сподели“ → „Добави към началния екран“ и отворете приложението от иконата. После **Настройки → Включи известията → Тестово известие**.

### 4. Заявки от сайта и от имейл

Заявките се появяват в „Заявки“ и като известие на телефона. „Потвърди“ отваря кетъринга с попълнените данни. След „Потвърди и запази“ той влиза в календара, а клиентът получава имейл с потвърждение.

**Формата на сайта** (репото catering-attila): във Vercel на сайта добавете `NEXT_PUBLIC_DASHBOARD_SUPABASE_URL` и `NEXT_PUBLIC_DASHBOARD_SUPABASE_ANON_KEY` със същите стойности като тук. Формата продължава да праща и имейл.

**Имейл с потвърждение до клиента** (Resend, както при MenuPix):
```sh
supabase secrets set CATERING_RESEND_API_KEY=re_... CATERING_EMAIL_FROM="Attila Catering <office@ВАШИЯ-ДОМЕЙН>" CATERING_EMAIL_REPLY_TO=ВАШАТА@ПОЩА
supabase functions deploy confirm-request
```
Домейнът в `CATERING_EMAIL_FROM` трябва да е потвърден в Resend.

**Писма, които клиентите пращат директно:**
1. Направете тайна: `openssl rand -base64 32`, после `supabase secrets set CATERING_INBOUND_EMAIL_SECRET=...`.
2. `supabase functions deploy inbound-email --no-verify-jwt`
3. В Postmark (Inbound Stream) или Resend (Receiving) задайте webhook адрес:
   `https://ВАШИЯТ-PROJECT.supabase.co/functions/v1/inbound-email?secret=ТАЙНАТА`
4. В пощата си (Gmail → Настройки → Препращане) направете правило, което препраща запитванията към входящия адрес от Postmark/Resend.

От писмото се разчитат дата (12.12, 12 декември), час (19:00, 19ч), брой гости („40 души“) и телефон. Всичко се проверява и допълва при потвърждаване.

## Разработка

```sh
npm install
cp .env.example .env.local   # попълнете стойностите
npm run dev
npm test                     # тестове на сметките и статусите
```

`supabase/` съдържа SQL схемата, известията и Edge функцията. Достъпът до таблиците е защитен с RLS: само потребител от `public.catering_admins` може да чете и пише.

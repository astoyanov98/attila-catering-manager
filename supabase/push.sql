-- Известия на телефона: напомняне 3 дни преди кетъринг, в 09:00 ч. българско време.
-- Изпълнете веднъж в SQL Editor СЛЕД schema.sql.

create table if not exists public.catering_push_subscriptions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (endpoint like 'https://%' and length(endpoint) <= 2048),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.catering_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.catering_push_subscriptions(id) on delete cascade,
  catering_id uuid references public.caterings(id) on delete cascade,
  kind text not null check (kind in ('reminder', 'test')),
  event_date date,
  send_after timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0,
  claimed_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
-- One reminder per phone, catering and date (a moved catering gets a new reminder).
create unique index if not exists catering_push_deliveries_once on public.catering_push_deliveries(subscription_id, catering_id, kind, event_date) where kind = 'reminder';

alter table public.catering_push_subscriptions enable row level security;
alter table public.catering_push_deliveries enable row level security;
revoke all on public.catering_push_subscriptions, public.catering_push_deliveries from anon, authenticated;

-- ---------- Called from the app (admin only) ----------
create or replace function public.catering_push_register(p_device uuid, p_subscription jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_endpoint text := p_subscription->>'endpoint';
begin
  if not public.catering_is_admin() then raise exception 'forbidden'; end if;
  if v_endpoint is null or v_endpoint not like 'https://%' or p_subscription->'keys'->>'p256dh' is null or p_subscription->'keys'->>'auth' is null then
    raise exception 'invalid_subscription';
  end if;
  if exists (select 1 from public.catering_push_subscriptions where id = p_device and user_id <> auth.uid()) then raise exception 'forbidden'; end if;
  insert into public.catering_push_subscriptions(id, user_id, endpoint, p256dh, auth, enabled)
  values (p_device, auth.uid(), v_endpoint, p_subscription->'keys'->>'p256dh', p_subscription->'keys'->>'auth', true)
  on conflict (id) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, enabled = true;
  -- At most 10 active devices per user.
  update public.catering_push_subscriptions set enabled = false
  where user_id = auth.uid() and enabled and id not in (
    select id from public.catering_push_subscriptions where user_id = auth.uid() and enabled order by created_at desc limit 10);
end $$;

create or replace function public.catering_push_disable(p_device uuid) returns void
language sql security definer set search_path = '' as $$
  update public.catering_push_subscriptions set enabled = false where id = p_device and user_id = auth.uid();
$$;

create or replace function public.catering_push_status(p_device uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from public.catering_push_subscriptions where id = p_device and user_id = auth.uid()), false) and public.catering_is_admin();
$$;

create or replace function public.catering_push_test(p_device uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.catering_is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.catering_push_subscriptions where id = p_device and user_id = auth.uid() and enabled) then raise exception 'not_subscribed'; end if;
  if exists (select 1 from public.catering_push_deliveries where subscription_id = p_device and kind = 'test' and created_at > now() - interval '1 minute') then return; end if;
  insert into public.catering_push_deliveries(subscription_id, kind, send_after) values (p_device, 'test', now());
end $$;

revoke all on function public.catering_push_register(uuid, jsonb), public.catering_push_disable(uuid), public.catering_push_status(uuid), public.catering_push_test(uuid) from public, anon;
grant execute on function public.catering_push_register(uuid, jsonb), public.catering_push_disable(uuid), public.catering_push_status(uuid), public.catering_push_test(uuid) to authenticated;

-- ---------- Called by the Edge Function (service role only) ----------
create or replace function public.catering_push_enqueue() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Europe/Sofia')::date; v_count integer;
begin
  -- Reminders are due at 09:00 Sofia time, 3 calendar days before the catering.
  -- A catering added later (2 or fewer days before) still gets one reminder right away.
  insert into public.catering_push_deliveries(subscription_id, catering_id, kind, event_date, send_after)
  select s.id, c.id, 'reminder', c.event_date,
         greatest(((c.event_date - 3) + time '09:00') at time zone 'Europe/Sofia', c.created_at)
  from public.caterings c
  join public.catering_push_subscriptions s on s.enabled
  join public.catering_admins a on a.user_id = s.user_id
  where c.status = 'planned'
    and c.event_date between v_today and v_today + 3
    and now() >= ((c.event_date - 3) + time '09:00') at time zone 'Europe/Sofia'
  on conflict do nothing;
  get diagnostics v_count = row_count;
  -- Keep 60 days of history.
  delete from public.catering_push_deliveries where created_at < now() - interval '60 days';
  return v_count;
end $$;

create or replace function public.catering_push_claim()
returns table(id uuid, kind text, endpoint text, p256dh text, auth text, client_name text, event_date date, event_time time, guests integer, address text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- Deliveries for phones that turned notifications off are not sent.
  update public.catering_push_deliveries d set status = 'cancelled', finished_at = now()
  where d.status in ('pending', 'sending')
    and not exists (select 1 from public.catering_push_subscriptions s where s.id = d.subscription_id and s.enabled);
  -- Cancel reminders for caterings that were cancelled, finished, moved or deleted.
  update public.catering_push_deliveries d set status = 'cancelled', finished_at = now()
  where d.kind = 'reminder' and d.status in ('pending', 'sending')
    and not exists (select 1 from public.caterings c where c.id = d.catering_id and c.status = 'planned' and c.event_date = d.event_date);

  return query
  with picked as (
    select d.id from public.catering_push_deliveries d
    where d.attempts < 5 and d.send_after <= now()
      and (d.status = 'pending' or (d.status = 'sending' and d.claimed_at < now() - interval '10 minutes'))
    order by d.send_after limit 50
    for update skip locked
  ), claimed as (
    update public.catering_push_deliveries d set status = 'sending', claimed_at = now(), attempts = d.attempts + 1
    from picked where d.id = picked.id
    returning d.*
  )
  select cl.id, cl.kind, s.endpoint, s.p256dh, s.auth, c.client_name, c.event_date, c.event_time, c.guests, c.address
  from claimed cl
  join public.catering_push_subscriptions s on s.id = cl.subscription_id and s.enabled
  left join public.caterings c on c.id = cl.catering_id;
end $$;

create or replace function public.catering_push_finish(p_id uuid, p_code integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_code between 200 and 299 then
    update public.catering_push_deliveries set status = 'sent', finished_at = now() where id = p_id;
  elsif p_code in (404, 410) then
    -- The phone removed the subscription.
    update public.catering_push_subscriptions set enabled = false where id = (select subscription_id from public.catering_push_deliveries where id = p_id);
    update public.catering_push_deliveries set status = 'failed', finished_at = now() where id = p_id;
  else
    update public.catering_push_deliveries set status = case when attempts >= 5 then 'failed' else 'pending' end,
      send_after = now() + interval '5 minutes' * attempts, finished_at = case when attempts >= 5 then now() end
    where id = p_id;
  end if;
end $$;

revoke all on function public.catering_push_enqueue(), public.catering_push_claim(), public.catering_push_finish(uuid, integer) from public, anon, authenticated;
grant execute on function public.catering_push_enqueue(), public.catering_push_claim(), public.catering_push_finish(uuid, integer) to service_role;

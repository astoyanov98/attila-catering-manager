-- Заявки от сайта и от имейл. Изпълнете веднъж СЛЕД schema.sql и push.sql.

create table if not exists public.catering_requests (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('site', 'email')),
  client_name text not null default '' check (length(client_name) <= 200),
  email text not null default '' check (length(email) <= 254),
  phone text not null default '' check (length(phone) <= 50),
  event_date date,
  event_time time,
  guests integer check (guests is null or guests between 1 and 100000),
  address text not null default '' check (length(address) <= 500),
  subject text not null default '' check (length(subject) <= 300),
  message text not null default '' check (length(message) <= 10000),
  email_message_id text unique check (length(email_message_id) <= 500),
  status text not null default 'new' check (status in ('new', 'confirmed', 'declined')),
  catering_id uuid references public.caterings(id) on delete set null,
  confirmation_sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists catering_requests_status_idx on public.catering_requests(status, created_at desc);

alter table public.catering_requests enable row level security;
drop policy if exists catering_requests_admin on public.catering_requests;
create policy catering_requests_admin on public.catering_requests for all to authenticated
  using (public.catering_is_admin()) with check (public.catering_is_admin());
revoke all on public.catering_requests from anon;
grant select, update, delete on public.catering_requests to authenticated;

-- The website form calls this without logging in. Only inserts, with limits.
create or replace function public.catering_submit_request(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(trim(coalesce(p->>'name', '')), 200);
  v_email text := left(lower(trim(coalesce(p->>'email', ''))), 254);
  v_phone text := left(trim(coalesce(p->>'phone', '')), 50);
  v_date date; v_time time; v_guests integer;
begin
  -- Hidden field that people never fill in; bots do.
  if coalesce(p->>'website', '') <> '' then return; end if;
  if v_name = '' or (v_email = '' and v_phone = '') then raise exception 'name_and_contact_required'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  begin v_date := nullif(p->>'date', '')::date; exception when others then v_date := null; end;
  begin v_time := nullif(p->>'time', '')::time; exception when others then v_time := null; end;
  begin v_guests := nullif(regexp_replace(coalesce(p->>'guests', ''), '\D', '', 'g'), '')::integer; exception when others then v_guests := null; end;
  if v_guests is not null and (v_guests < 1 or v_guests > 100000) then v_guests := null; end if;
  if v_date is not null and (v_date < (now() at time zone 'Europe/Sofia')::date or v_date > (now() at time zone 'Europe/Sofia')::date + 730) then v_date := null; end if;
  -- Flood protection: per contact and overall.
  if (select count(*) from public.catering_requests where created_at > now() - interval '1 hour'
        and ((v_email <> '' and email = v_email) or (v_phone <> '' and phone = v_phone))) >= 5
     or (select count(*) from public.catering_requests where source = 'site' and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too_many_requests';
  end if;
  insert into public.catering_requests(source, client_name, email, phone, event_date, event_time, guests, address, message)
  values ('site', v_name, v_email, v_phone, v_date, v_time, v_guests,
          left(trim(coalesce(p->>'address', '')), 500), left(trim(coalesce(p->>'message', '')), 10000));
end $$;
revoke all on function public.catering_submit_request(jsonb) from public;
grant execute on function public.catering_submit_request(jsonb) to anon, authenticated;

-- Phone notification for every new request.
alter table public.catering_push_deliveries add column if not exists request_id uuid references public.catering_requests(id) on delete cascade;
alter table public.catering_push_deliveries drop constraint if exists catering_push_deliveries_kind_check;
alter table public.catering_push_deliveries add constraint catering_push_deliveries_kind_check check (kind in ('reminder', 'test', 'request'));

create or replace function public.catering_notify_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.catering_push_deliveries(subscription_id, kind, request_id, send_after)
  select s.id, 'request', new.id, now()
  from public.catering_push_subscriptions s join public.catering_admins a on a.user_id = s.user_id
  where s.enabled;
  return new;
end $$;
drop trigger if exists catering_requests_notify on public.catering_requests;
create trigger catering_requests_notify after insert on public.catering_requests for each row execute function public.catering_notify_request();

-- catering_push_claim now also returns the request for 'request' notifications.
drop function if exists public.catering_push_claim();
create or replace function public.catering_push_claim()
returns table(id uuid, kind text, endpoint text, p256dh text, auth text, client_name text, event_date date, event_time time, guests integer, address text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  update public.catering_push_deliveries d set status = 'cancelled', finished_at = now()
  where d.status in ('pending', 'sending')
    and not exists (select 1 from public.catering_push_subscriptions s where s.id = d.subscription_id and s.enabled);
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
  select cl.id, cl.kind, s.endpoint, s.p256dh, s.auth,
         coalesce(c.client_name, r.client_name), coalesce(c.event_date, r.event_date), coalesce(c.event_time, r.event_time),
         coalesce(c.guests, r.guests), coalesce(c.address, r.address)
  from claimed cl
  join public.catering_push_subscriptions s on s.id = cl.subscription_id and s.enabled
  left join public.caterings c on c.id = cl.catering_id
  left join public.catering_requests r on r.id = cl.request_id;
end $$;
revoke all on function public.catering_push_claim() from public, anon, authenticated;
grant execute on function public.catering_push_claim() to service_role;

-- Trigger functions are not meant to be called through the API.
revoke all on function public.catering_notify_request() from public, anon, authenticated;
revoke all on function public.catering_touch_updated_at() from public, anon, authenticated;

-- Where a request came from (guessed; the admin can change it when confirming).
alter table public.catering_requests add column if not exists channel text not null default 'direct' check (channel in ('direct', 'elizium', 'livingroom'));
create or replace function public.catering_guess_channel() returns trigger
language plpgsql set search_path = '' as $$
declare t text := lower(coalesce(new.client_name,'') || ' ' || coalesce(new.email,'') || ' ' || coalesce(new.subject,'') || ' ' || coalesce(new.message,''));
begin
  if new.channel = 'direct' then
    if t ~ '(елизиум|elizium|elysium|elizyum)' then new.channel := 'elizium';
    elsif t ~ '(ливинг|living ?room|livingroom)' then new.channel := 'livingroom';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.catering_guess_channel() from public, anon, authenticated;
drop trigger if exists catering_requests_channel on public.catering_requests;
create trigger catering_requests_channel before insert on public.catering_requests for each row execute function public.catering_guess_channel();

-- Mail that is not a catering request is kept as 'filtered' ("Други писма") and does not notify.
alter table public.catering_requests drop constraint if exists catering_requests_status_check;
alter table public.catering_requests add constraint catering_requests_status_check check (status in ('new', 'confirmed', 'declined', 'filtered'));
create or replace function public.catering_notify_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'new' then return new; end if;
  insert into public.catering_push_deliveries(subscription_id, kind, request_id, send_after)
  select s.id, 'request', new.id, now()
  from public.catering_push_subscriptions s join public.catering_admins a on a.user_id = s.user_id
  where s.enabled;
  return new;
end $$;
revoke all on function public.catering_notify_request() from public, anon, authenticated;
drop trigger if exists catering_requests_notify_update on public.catering_requests;
create trigger catering_requests_notify_update after update of status on public.catering_requests
  for each row when (old.status = 'filtered' and new.status = 'new') execute function public.catering_notify_request();

-- Attila Catering — управление. Изпълнете веднъж в Supabase → SQL Editor.
-- Достъп има само потребителят, записан в public.admins (един администратор).

create extension if not exists pgcrypto;

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create table if not exists public.caterings (
  id uuid primary key default gen_random_uuid(),
  client_name text not null check (length(trim(client_name)) between 1 and 200),
  client_phone text not null default '' check (length(client_phone) <= 50),
  event_date date not null,
  event_time time,
  event_time_to time,
  address text not null default '' check (length(address) <= 500),
  guests integer check (guests is null or guests between 1 and 100000),
  price_per_guest numeric(12,2) check (price_per_guest is null or price_per_guest >= 0),
  total_price numeric(12,2) not null default 0 check (total_price >= 0),
  deposit numeric(12,2) not null default 0 check (deposit >= 0),
  deposit_paid_on date,
  balance_paid_on date,
  cost numeric(12,2) not null default 0 check (cost >= 0),
  menu text not null default '' check (length(menu) <= 5000),
  -- What the catering contains: [{"name":"Мини сандвичи","quantity":50,"price":1.2}]
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 200),
  payment_method text not null default '' check (payment_method in ('', 'cash', 'bank', 'card')),
  notes text not null default '' check (length(notes) <= 5000),
  status text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deposit <= total_price or total_price = 0)
);
-- For databases created with an earlier version of this file.
alter table public.caterings add column if not exists event_time_to time;
alter table public.caterings add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.caterings add column if not exists payment_method text not null default '';
create index if not exists caterings_event_date_idx on public.caterings(event_date);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null default 'Други' check (length(category) between 1 and 80),
  title text not null check (length(trim(title)) between 1 and 200),
  amount numeric(12,2) not null check (amount >= 0),
  catering_id uuid references public.caterings(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists expenses_spent_on_idx on public.expenses(spent_on);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists caterings_touch on public.caterings;
create trigger caterings_touch before update on public.caterings for each row execute function public.touch_updated_at();

alter table public.caterings enable row level security;
alter table public.expenses enable row level security;

drop policy if exists caterings_admin on public.caterings;
create policy caterings_admin on public.caterings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists expenses_admin on public.expenses;
create policy expenses_admin on public.expenses for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.caterings, public.expenses from anon;
grant select, insert, update, delete on public.caterings, public.expenses to authenticated;

-- След като създадете администратора в Authentication → Users, изпълнете
-- (с неговия имейл):
--   insert into public.admins(user_id) select id from auth.users where email = 'ВАШИЯТ@ИМЕЙЛ';

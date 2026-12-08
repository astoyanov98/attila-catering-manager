-- Price list (артикули) from the website menu. Prices are per pack; the piece price is pack_price / pack_size.
-- "Обнови цени" in the app refreshes it from https://www.attila-catering.com/api/menu.
create table if not exists public.catering_products (
  id uuid primary key default gen_random_uuid(),
  category text not null check (length(category) between 1 and 120),
  name text not null check (length(name) between 1 and 200),
  pack_size integer not null default 1 check (pack_size >= 1),
  pack_price numeric(12,2) not null check (pack_price >= 0),
  sort integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (category, name)
);
alter table public.catering_products enable row level security;
drop policy if exists catering_products_admin on public.catering_products;
create policy catering_products_admin on public.catering_products for all to authenticated
  using (public.catering_is_admin()) with check (public.catering_is_admin());
revoke all on public.catering_products from anon;
grant select, insert, update, delete on public.catering_products to authenticated;

-- Requests can carry the ordered items and price (partner order emails list them).
alter table public.catering_requests add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.catering_requests add column if not exists total_price numeric(12,2);
alter table public.catering_requests add column if not exists payment_method text not null default '';
alter table public.catering_requests add column if not exists notes text not null default '';
alter table public.catering_requests add column if not exists order_code text not null default '';

insert into public.catering_products(category, name, pack_size, pack_price, sort) values
('Премиум солени хапки','Премиум хапки с пушена сьомга',30,39.0,0),
('Премиум солени хапки','Премиум хапки с аншоа',30,39.0,1),
('Премиум солени хапки','Премиум хапки с прошуто крудо',30,37.5,2),
('Премиум солени хапки','Премиум хапки с филе "Елена"',30,37.5,3),
('Премиум солени хапки','Премиум хапки с луканка и мус от сирена',30,36.0,4),
('Премиум солени хапки','Тарталети със сьомга',30,42.0,5),
('Премиум солени хапки','Тарталети с прошуто',30,42.0,6),
('Премиум солени хапки','Тарталети със синьо сирене',30,42.0,7),
('Коктейлни шишчета','Чери доматче с бейби моцарела и спанак',30,36.0,100),
('Коктейлни шишчета','Чедър с грозде',30,36.0,101),
('Коктейлни шишчета','Ементал с ягода',30,36.0,102),
('Коктейлни шишчета','Шишчета с коктейлни кюфтенца и чери домат',30,36.0,103),
('Коктейлни шишчета','Парти чаша микс с краставици и моркови',1,1.5,104),
('Бургери, кроасани, тортиля, чабати и баница','Мини бургер',10,26.0,200),
('Бургери, кроасани, тортиля, чабати и баница','Мини кроасан',10,23.0,201),
('Бургери, кроасани, тортиля, чабати и баница','Мини тортиля',10,23.0,202),
('Бургери, кроасани, тортиля, чабати и баница','Мини чабата с прошуто крудо',10,26.0,203),
('Бургери, кроасани, тортиля, чабати и баница','Мини чабата с италиански салам',10,26.0,204),
('Бургери, кроасани, тортиля, чабати и баница','Мини домашна баница с масло и сирене',20,20.0,205),
('Вегетариански и вегански предложения','Мини вегетариански бургер',10,25.0,300),
('Вегетариански и вегански предложения','Мини вегетариански кроасан',10,22.0,301),
('Вегетариански и вегански предложения','Мини веганска чабата',10,23.0,302),
('Семейни пици /50см/','Пица Маргарита',1,16.0,400),
('Семейни пици /50см/','Пица Капричоза',1,17.0,401),
('Семейни пици /50см/','Пица Пеперони',1,17.0,402),
('Премиум сладки хапки','Мини тарталети с крем брюле и боровинки',20,22.0,500),
('Премиум сладки хапки','Петифури с маскарпоне и шоколад "Нутела"',20,26.0,501),
('Премиум сладки хапки','Чийзкейк с боровинки на петифури',20,26.0,502),
('Премиум сладки хапки','Мини мъфин с шоколад "Нутела"',20,24.0,503),
('Премиум сладки хапки','Мини шоколадово брауни с лешници',20,32.0,504),
('Кетъринг на плата','Плато Сирена /350гр/',1,16.0,600),
('Кетъринг на плата','Плато Сирена /800гр/',1,36.0,601),
('Кетъринг на плата','Плато Меса /350гр/',1,22.0,602),
('Кетъринг на плата','Плато Меса /800гр/',1,49.0,603),
('Кетъринг на плата','Плато Микс Сирена и Меса /400гр/',1,20.0,604),
('Кетъринг на плата','Плато Микс Сирена и Меса /1000гр/',1,43.0,605),
('Кетъринг на плата','Плато Топли предястия /1200гр/',1,32.0,606),
('ОФЕРТА ПОСУДА','Чашка за кафе с чинийка',1,0.7,700),
('ОФЕРТА ПОСУДА','Чаша за вода',1,0.4,701),
('ОФЕРТА ПОСУДА','Чаша за концентрат',1,0.7,702),
('ОФЕРТА ПОСУДА','Чаша за вино',1,0.7,703),
('ОФЕРТА ПОСУДА','Чаша за шампанско и просеко',1,0.8,704),
('ОФЕРТА ПОСУДА','Подложна чиния',1,0.8,705),
('ОФЕРТА ПОСУДА','Чиния за десерт',1,0.8,706),
('ОФЕРТА ПОСУДА','Чиния за основно ястие/салата',1,1.0,707),
('ОФЕРТА ПОСУДА','Плата елипсовидни, овални, квадратни, правоъгълни',1,2.5,708),
('ОФЕРТА ПОСУДА','Комплект /вилица, нож и лъжица/',1,0.7,709),
('ОФЕРТА ПОСУДА','Щипка за сервиране',1,0.5,710),
('ОФЕРТА ПОСУДА','Оливерник /солница, зехтин, балсамов оцет/',1,2.5,711),
('ОФЕРТА ПОСУДА','Сосиера',1,0.5,712),
('ОФЕРТА ПОСУДА','Покривка',1,9.0,713)
on conflict (category, name) do update set pack_size = excluded.pack_size, pack_price = excluded.pack_price, sort = excluded.sort, active = true, updated_at = now();

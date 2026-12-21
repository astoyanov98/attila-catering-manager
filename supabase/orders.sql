-- Поръчки от количката на сайта (attila-catering.com/order). Изпълнете веднъж СЛЕД requests.sql и products.sql.
-- The website form may now send the cart as p.items: [{category, name, packs, pack_size, pack_price}].
-- Prices are taken from catering_products (the client's numbers are used only for items not in the price list yet),
-- so the request arrives with the same articles and total the admin would pick by hand.

create or replace function public.catering_submit_request(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(trim(coalesce(p->>'name', '')), 200);
  v_email text := left(lower(trim(coalesce(p->>'email', ''))), 254);
  v_phone text := left(trim(coalesce(p->>'phone', '')), 50);
  v_date date; v_time time; v_guests integer;
  v_items jsonb := '[]'::jsonb; v_total numeric := 0;
  e jsonb; v_item text; v_cat text; v_packs integer; v_size integer; v_price numeric;
  v_product public.catering_products%rowtype;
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

  -- The cart: quantity is stored in pieces and the price per piece, like the items of a catering.
  if jsonb_typeof(p->'items') = 'array' then
    for e in select value from jsonb_array_elements(p->'items') limit 100 loop
      if jsonb_typeof(e) <> 'object' then continue; end if;
      v_item := left(trim(coalesce(e->>'name', '')), 200);
      v_cat := left(trim(coalesce(e->>'category', '')), 120);
      begin v_packs := (e->>'packs')::numeric::integer; exception when others then v_packs := null; end;
      if v_item = '' or v_packs is null or v_packs < 1 or v_packs > 999 then continue; end if;

      v_product := null;
      select * into v_product from public.catering_products where category = v_cat and name = v_item and active limit 1;
      if v_product.id is not null then
        v_size := v_product.pack_size; v_price := v_product.pack_price;
      else
        -- Not in the price list yet ("Обнови цени от сайта" adds it): keep what the site showed.
        begin v_size := (e->>'pack_size')::numeric::integer; exception when others then v_size := null; end;
        begin v_price := (e->>'pack_price')::numeric; exception when others then v_price := null; end;
        if v_size is null or v_size < 1 or v_size > 1000 then v_size := 1; end if;
        if v_price is not null and (v_price < 0 or v_price > 100000) then v_price := null; end if;
      end if;

      v_items := v_items || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'name', v_item, 'quantity', v_packs * v_size,
        'product_id', v_product.id, 'category', case when v_product.id is not null then v_product.category end))
        || jsonb_build_object('price', case when v_price is null then null else round(v_price / v_size, 4) end));
      v_total := v_total + round(v_packs * coalesce(v_price, 0), 2);
    end loop;
  end if;

  insert into public.catering_requests(source, client_name, email, phone, event_date, event_time, guests, address, message, notes, items, total_price)
  values ('site', v_name, v_email, v_phone, v_date, v_time, v_guests,
          left(trim(coalesce(p->>'address', '')), 500), left(trim(coalesce(p->>'message', '')), 10000),
          case when jsonb_array_length(v_items) > 0 then left(trim(coalesce(p->>'notes', '')), 2000) else '' end,
          v_items, case when jsonb_array_length(v_items) > 0 then v_total end);
end $$;
revoke all on function public.catering_submit_request(jsonb) from public;
grant execute on function public.catering_submit_request(jsonb) to anon, authenticated;

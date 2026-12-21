-- Една заявка за едно изпращане от сайта. Изпълнете веднъж СЛЕД orders.sql.
-- The website saves every request/order straight into catering_requests (source 'site') and also emails the
-- office through Web3Forms. That notification email is forwarded to inbound-email and would show up as a
-- second request. It is skipped here when the same client's site request is already in the table.
-- If the site request did not arrive (the direct save failed), the email is kept, so nothing is lost.

create or replace function public.catering_skip_site_copy() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_text text := lower(coalesce(new.subject, '') || ' ' || coalesce(new.message, ''));
  v_digits text := regexp_replace(coalesce(new.message, ''), '\D', '', 'g');
begin
  if new.source <> 'email' then return new; end if;
  -- Web3Forms notification: by sender, or by the subjects the website uses.
  if not (lower(coalesce(new.email, '') || ' ' || coalesce(new.client_name, '')) like '%web3forms%'
          or v_text like '%web3forms%'
          or lower(coalesce(new.subject, '')) like '%нова поръчка от сайта%'
          or lower(coalesce(new.subject, '')) like '%ново запитване от attila catering%') then
    return new;
  end if;
  if exists (
    select 1 from public.catering_requests r
    where r.source = 'site' and r.created_at > now() - interval '24 hours'
      and ((r.email <> '' and position(r.email in v_text) > 0)
        or (length(regexp_replace(r.phone, '\D', '', 'g')) >= 6 and position(regexp_replace(r.phone, '\D', '', 'g') in v_digits) > 0))
  ) then
    return null; -- already in "Заявки" from the site
  end if;
  return new;
end $$;
revoke all on function public.catering_skip_site_copy() from public, anon, authenticated;

drop trigger if exists catering_requests_skip_site_copy on public.catering_requests;
create trigger catering_requests_skip_site_copy before insert on public.catering_requests
  for each row execute function public.catering_skip_site_copy();

-- New workshops get a 5-day free trial (was 30 days). Run after 0034.
--
-- Workshops that already exist keep the trial end date they have.

create or replace function public.start_trial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.subscriptions (shop_id, status, trial_ends_at)
  values (new.id, 'trial', (new.created_at at time zone 'Asia/Kolkata')::date + 5)
  on conflict (shop_id) do nothing;
  return new;
end;
$$;

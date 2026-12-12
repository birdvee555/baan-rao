-- Persist the calendar anchor so plans do not shift each day.
alter table public.meal_plans add column if not exists start_date date;
update public.meal_plans set start_date = (now() at time zone 'Asia/Bangkok')::date where start_date is null;

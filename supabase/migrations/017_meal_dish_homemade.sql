-- Mark dishes cooked at home; existing dishes remain unmarked.
alter table public.meal_dishes
  add column if not exists homemade boolean not null default false;

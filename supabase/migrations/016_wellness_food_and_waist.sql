begin;

create table if not exists public.wellness_food (
  family_id uuid not null references public.families(id) on delete cascade,
  day date not null,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  food text not null check (char_length(trim(food)) between 1 and 240),
  primary key (family_id, day, meal)
);

create table if not exists public.wellness_waist (
  family_id uuid not null references public.families(id) on delete cascade,
  day date not null,
  centimeters numeric(5,2) not null check (centimeters > 0 and centimeters <= 999),
  primary key (family_id, day)
);

alter table public.wellness_food enable row level security;
alter table public.wellness_waist enable row level security;
revoke all on public.wellness_food, public.wellness_waist from anon, authenticated;
grant select, insert, update, delete on public.wellness_food, public.wellness_waist to service_role;

commit;

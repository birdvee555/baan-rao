create table public.wellness_weights (
  family_id uuid not null references public.families(id) on delete cascade,
  day date not null,
  kilograms numeric(6,2) not null check (kilograms > 0 and kilograms <= 999),
  primary key (family_id, day)
);

create table public.wellness_habits (
  family_id uuid not null references public.families(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (family_id, id),
  unique (family_id, title)
);

create table public.wellness_habit_checks (
  family_id uuid not null,
  habit_id uuid not null,
  day date not null,
  primary key (family_id, habit_id, day),
  foreign key (family_id, habit_id) references public.wellness_habits(family_id, id) on delete cascade
);

create index wellness_habit_checks_family_day on public.wellness_habit_checks (family_id, day);

alter table public.wellness_weights enable row level security;
alter table public.wellness_habits enable row level security;
alter table public.wellness_habit_checks enable row level security;

revoke all on public.wellness_weights, public.wellness_habits, public.wellness_habit_checks from anon, authenticated;
grant select, insert, update, delete on public.wellness_weights, public.wellness_habits, public.wellness_habit_checks to service_role;

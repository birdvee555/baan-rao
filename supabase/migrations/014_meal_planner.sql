-- 014_meal_planner.sql
-- เพิ่มฟีเจอร์: จัดเมนูอาหารแต่ละมื้อ พร้อมเงื่อนไข (ไม่แตะตารางเดิม)

create table if not exists public.meal_dishes (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  name         text not null,
  grp          text,                              -- หมวด เช่น ก๋วยเตี๋ยว, ข้าวจานเดียว
  meals        text[] not null default '{}',      -- ใช้ได้เฉพาะมื้อ (ว่าง = ทุกมื้อ)
  created_at   timestamptz not null default now()
);
create index if not exists idx_meal_dishes_family on public.meal_dishes (family_id);

create table if not exists public.meal_rules (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  kind         text not null check (kind in ('repeat', 'gap', 'max', 'perday')),
  grp          text,                              -- ใช้กับ gap / max / perday
  n            int  not null check (n >= 1),
  created_at   timestamptz not null default now()
);
create index if not exists idx_meal_rules_family on public.meal_rules (family_id);

-- แผนปัจจุบัน 1 แถวต่อครอบครัว: slots = [[{id, lock}, ...มื้อ], ...วัน]
create table if not exists public.meal_plans (
  family_id    uuid primary key references public.families(id) on delete cascade,
  days         int  not null default 7 check (days between 1 and 31),
  meals        text[] not null default '{เช้า,กลางวัน,เย็น}',
  slots        jsonb not null default '[]'::jsonb,
  updated_at   timestamptz not null default now()
);

alter table public.meal_dishes enable row level security;
alter table public.meal_rules  enable row level security;
alter table public.meal_plans  enable row level security;

create policy "service_role full access on meal_dishes"
  on public.meal_dishes for all to service_role using (true) with check (true);
create policy "service_role full access on meal_rules"
  on public.meal_rules for all to service_role using (true) with check (true);
create policy "service_role full access on meal_plans"
  on public.meal_plans for all to service_role using (true) with check (true);

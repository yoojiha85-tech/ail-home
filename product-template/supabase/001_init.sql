-- 상품 상세페이지 템플릿 2단계: Supabase 스키마 (초안, 아직 어떤 프로젝트에도 적용하지 않음)
-- 비유: 표 = 엑셀 시트, 한 줄 = 상품/호텔 1건, product_id = 상품을 가리키는 연결고리(Foreign Key)

create extension if not exists pgcrypto;

-- 관리자 명단 (여기에 등록된 로그인 계정만 수정 가능)
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- 상품 (시트 1: 상품 1건 = 1줄)
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),   -- 주소용 이름 (예: matsuyama-golf-2027)
  title text not null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  company jsonb not null default '{}',   -- 상호, 주소, 전화, 관광사업자 등록번호
  hero jsonb not null default '{}',      -- 첫 화면 문구
  theme jsonb not null default '{}',     -- 첫 화면 색상
  fare_period daterange,                 -- 요금 적용 기간
  calc jsonb not null default '{}',      -- 계산기 문구, 인원별 안내
  updated_at timestamptz not null default now()
);

-- 호텔 (상품별, 요금표 열)
create table public.product_hotels (
  product_id uuid not null references public.products(id) on delete cascade,
  hotel_key text not null,               -- 요금표에서 쓰는 짧은 키 (예: city, onsen)
  label text not null,
  short text,
  sub text,
  full_name text,
  position int not null default 0,
  primary key (product_id, hotel_key)
);

-- 요일별 요금 규칙 (화·목 2박3일, 토 3박4일 …)
create table public.fare_weekday_rules (
  product_id uuid not null references public.products(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),   -- 0=일 … 6=토
  nights int not null check (nights between 1 and 14),
  prices jsonb not null,                                   -- {"city": 1000000, "onsen": 1100000}
  primary key (product_id, weekday)
);

-- 날짜별 예외: sp=특가, hol=추가요금
create table public.fare_overrides (
  product_id uuid not null references public.products(id) on delete cascade,
  depart_date date not null,
  tone text not null check (tone in ('sp','hol')),
  label text,
  prices jsonb not null,
  primary key (product_id, depart_date)
);

-- 화면 구역 (장점, 항공, 호텔, 골프장, 일정, 안내 …) — 내용은 구역별 JSON
create table public.product_sections (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  position int not null,
  type text not null check (type in ('why','flights','lineup','fares','itinerary','hotels','facilities','sights','guide')),
  section_key text,                      -- 화면 id (일정표는 itin)
  nav text,
  options jsonb not null default '{}',   -- tight, band, bandTop
  content jsonb not null default '{}',
  unique (product_id, position)
);

create index on public.product_sections (product_id, position);

-- 보안(RLS): 고객은 '공개' 상품 조회만, 수정은 관리자만
alter table public.admins enable row level security;
alter table public.products enable row level security;
alter table public.product_hotels enable row level security;
alter table public.fare_weekday_rules enable row level security;
alter table public.fare_overrides enable row level security;
alter table public.product_sections enable row level security;

create policy admins_self on public.admins for select using (user_id = auth.uid());

create policy products_read on public.products for select
  using (status = 'published' or public.is_admin());
create policy products_write on public.products for all
  using (public.is_admin()) with check (public.is_admin());

do $$
declare t text;
begin
  foreach t in array array['product_hotels','fare_weekday_rules','fare_overrides','product_sections'] loop
    execute format($f$create policy %1$s_read on public.%1$s for select using (
      public.is_admin() or exists (select 1 from public.products p where p.id = %1$s.product_id and p.status = 'published'))$f$, t);
    execute format($f$create policy %1$s_write on public.%1$s for all
      using (public.is_admin()) with check (public.is_admin())$f$, t);
  end loop;
end $$;

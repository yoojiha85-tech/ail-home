-- 상품 상세페이지 템플릿 2단계: Supabase 스키마
-- 기존 테이블과 섞이지 않도록 전용 스키마(product_pages) 안에 만든다. (엑셀 파일 하나를 따로 만드는 개념)
-- 표 = 시트, 한 줄 = 상품/호텔 1건, product_id = 상품을 가리키는 연결고리(Foreign Key)

create schema if not exists product_pages;
revoke all on schema product_pages from public, anon;

-- 관리자 명단 (등록된 로그인 계정만 수정 가능)
create table product_pages.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function product_pages.is_admin() returns boolean
language sql stable security definer set search_path = product_pages, pg_temp as $$
  select exists (select 1 from product_pages.admins where user_id = auth.uid());
$$;

create table product_pages.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  company jsonb not null default '{}',
  hero jsonb not null default '{}',
  theme jsonb not null default '{}',
  fare_period daterange,
  calc jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table product_pages.product_hotels (
  product_id uuid not null references product_pages.products(id) on delete cascade,
  hotel_key text not null,
  label text not null,
  short text,
  sub text,
  full_name text,
  position int not null default 0,
  primary key (product_id, hotel_key)
);

create table product_pages.fare_weekday_rules (
  product_id uuid not null references product_pages.products(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),
  nights int not null check (nights between 1 and 14),
  prices jsonb not null,
  primary key (product_id, weekday)
);

create table product_pages.fare_overrides (
  product_id uuid not null references product_pages.products(id) on delete cascade,
  depart_date date not null,
  tone text not null check (tone in ('sp','hol')),
  label text,
  prices jsonb not null,
  primary key (product_id, depart_date)
);

create table product_pages.product_sections (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references product_pages.products(id) on delete cascade,
  position int not null,
  type text not null check (type in ('why','flights','lineup','fares','itinerary','hotels','facilities','sights','guide')),
  section_key text,
  nav text,
  options jsonb not null default '{}',
  content jsonb not null default '{}',
  unique (product_id, position)
);

create or replace function product_pages.touch() returns trigger language plpgsql set search_path = pg_temp as $$
begin new.updated_at = now(); return new; end $$;
create trigger products_touch before update on product_pages.products
  for each row execute function product_pages.touch();

-- 보안(RLS): 로그인한 관리자만 표에 직접 접근. 고객은 아래 공개 함수로만 '공개' 상품 조회
alter table product_pages.admins enable row level security;
alter table product_pages.products enable row level security;
alter table product_pages.product_hotels enable row level security;
alter table product_pages.fare_weekday_rules enable row level security;
alter table product_pages.fare_overrides enable row level security;
alter table product_pages.product_sections enable row level security;

create policy admins_self on product_pages.admins for select to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['products','product_hotels','fare_weekday_rules','fare_overrides','product_sections'] loop
    execute format('create policy %1$s_admin on product_pages.%1$s for all to authenticated using (product_pages.is_admin()) with check (product_pages.is_admin())', t);
  end loop;
end $$;

grant usage on schema product_pages to authenticated;
grant select, insert, update, delete on all tables in schema product_pages to authenticated;
grant execute on function product_pages.is_admin() to authenticated;

-- 고객용 조회 함수: 공개(published) 상품 1건을 build.py가 쓰는 product.json 형태에 가깝게 반환
create or replace function public.pp_get_published_product(p_slug text) returns jsonb
language sql stable security definer set search_path = product_pages, pg_temp as $$
  select jsonb_build_object(
    'slug', p.slug, 'title', p.title, 'company', p.company, 'hero', p.hero, 'theme', p.theme,
    'farePeriod', p.fare_period::text, 'calc', p.calc,
    'hotels', coalesce((select jsonb_agg(jsonb_build_object('id',h.hotel_key,'label',h.label,'short',h.short,'sub',h.sub,'fullName',h.full_name) order by h.position)
                        from product_hotels h where h.product_id = p.id), '[]'),
    'weekdays', coalesce((select jsonb_object_agg(r.weekday::text, jsonb_build_object('nights',r.nights,'prices',r.prices))
                          from fare_weekday_rules r where r.product_id = p.id), '{}'),
    'overrides', coalesce((select jsonb_agg(jsonb_build_object('date',o.depart_date,'tone',o.tone,'label',o.label,'prices',o.prices) order by o.depart_date)
                           from fare_overrides o where o.product_id = p.id), '[]'),
    'sections', coalesce((select jsonb_agg(jsonb_build_object('type',s.type,'id',s.section_key,'nav',s.nav,'options',s.options,'content',s.content) order by s.position)
                          from product_sections s where s.product_id = p.id), '[]'))
  from product_pages.products p where p.slug = p_slug and p.status = 'published';
$$;
revoke all on function public.pp_get_published_product(text) from public;
grant execute on function public.pp_get_published_product(text) to anon, authenticated;

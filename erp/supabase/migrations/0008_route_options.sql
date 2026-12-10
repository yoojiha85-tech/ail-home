-- 예약 경로(손님이 어디서 왔는지: 웨딩홀·플래너 등) 고르기 목록
-- 예약에는 글자 그대로 저장(bookings.route) → 목록을 고쳐도 지난 예약은 그대로
create table if not exists route_options (
  id         serial primary key,
  name       text not null unique,
  sort_order int not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table route_options enable row level security;
drop policy if exists staff_all on route_options;
create policy staff_all on route_options for all to authenticated using (is_staff()) with check (is_staff());
insert into route_options (name, sort_order) values
  ('아모르아트', 10), ('메리다', 20), ('아르떼', 30), ('더빈', 40), ('밸리스', 50), ('에스가든', 60)
on conflict (name) do nothing;

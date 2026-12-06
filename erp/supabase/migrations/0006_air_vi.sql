-- 항공 발권 VI: 월별 발권총액과 VI(항공사 장려금) 금액 (연도·월마다 한 줄)
create table if not exists air_vi_monthly (
  year         int not null check (year between 2000 and 2100),
  month        int not null check (month between 1 and 12),
  ticket_total numeric(14,0) not null default 0,
  vi_amount    numeric(14,0) not null default 0,
  memo         text,
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  primary key (year, month)
);
alter table air_vi_monthly enable row level security;
drop policy if exists staff_all on air_vi_monthly;
create policy staff_all on air_vi_monthly for all to authenticated using (is_staff()) with check (is_staff());
insert into air_vi_monthly (year,month,ticket_total,vi_amount) values (2024,1,21918200,400000),(2024,2,45187700,800000),(2024,3,24456200,400000),(2024,4,68876100,1300000),(2024,5,25352000,500000),(2024,6,9379100,100000),(2024,7,57565600,1100000),(2024,8,24051400,400000),(2024,9,7142400,100000),(2024,10,23401300,400000),(2024,11,24211000,400000),(2024,12,11185100,200000),(2025,1,68563400,1300000),(2025,2,35830700,700000),(2025,3,14740200,200000),(2025,4,23901300,400000),(2025,5,16767300,300000),(2025,6,18980100,300000),(2025,7,5764400,100000),(2025,8,2480200,0),(2025,9,30670400,600000),(2025,10,6748300,100000),(2025,11,12295800,200000),(2025,12,16996000,300000),(2026,1,16424100,300000),(2026,2,31236400,600000),(2026,3,64900900,1200000),(2026,4,655000,0),(2026,5,8000000,100000),(2026,6,9584300,100000),(2026,7,31040200,600000),(2026,8,16809800,300000) on conflict (year,month) do nothing;

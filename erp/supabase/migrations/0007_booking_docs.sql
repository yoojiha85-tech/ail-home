-- 계약서·예약확인서·예약의뢰서: 예약마다 서류에만 쓰는 칸(호텔·식사·약관 등)을 보관
create table if not exists booking_docs (
  booking_id  uuid primary key references bookings(id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
alter table booking_docs enable row level security;
drop policy if exists staff_all on booking_docs;
create policy staff_all on booking_docs for all to authenticated using (is_staff()) with check (is_staff());

-- 회사 직인·담당자 도장 같은 설정 (로그인한 직원만 볼 수 있음: 사이트 파일에 넣지 않음)
create table if not exists doc_settings (
  key         text primary key,
  value       text not null,
  updated_at  timestamptz not null default now()
);
alter table doc_settings enable row level security;
drop policy if exists staff_read on doc_settings;
create policy staff_read on doc_settings for select to authenticated using (is_staff());
drop policy if exists admin_write on doc_settings;
create policy admin_write on doc_settings for all to authenticated using (is_admin()) with check (is_admin());

-- =====================================================================
-- 0005 상담일지 (상담 → 예약으로 넘기기)
--   예전 상담일지 화면(Vercel)과 같은 칸 + 예약 연결
-- =====================================================================

create table if not exists consultations (
  id               uuid primary key default gen_random_uuid(),
  consult_code     text unique,                 -- CS-2026-0001 (자동)
  consult_date     date not null default current_date,  -- 상담일
  channel          text not null default 'visit',      -- visit 방문 / phone 전화 / web 홈페이지 / kakao 카톡
  staff_id         uuid references staff(id),          -- 상담 담당자
  manager_name     text,                                -- 계정 없는 담당자 이름 (예전 기록)
  -- 예식
  wedding_date     date,
  wedding_time     text,
  wedding_hall     text,
  -- 신혼여행 예정
  destination      text,                -- 예정 여행지
  depart_on        date,                -- 출발 예정일
  duration         text,                -- 여행기간 (5박7일)
  customer_name    text,                -- 대표 고객 (신랑·신부 구분 없이 받은 경우)
  -- 신랑·신부
  groom_name text, groom_phone text, groom_birth date, groom_email text,
  bride_name text, bride_phone text, bride_birth date, bride_email text,
  -- 상담 내용·진행
  memo             text,                -- 상담 메모
  remark_memo      text,                -- 리마크 사항
  flags            text[] not null default '{}',  -- 홀딩 / 발권 / 계약 / 보류 / 취소
  privacy_consent    boolean not null default false,  -- 개인정보 수집·이용 동의
  privacy_consent_at timestamptz,
  booking_id       uuid references bookings(id) on delete set null,  -- 예약으로 넘긴 경우
  converted_at     timestamptz,
  legacy_source    text,                -- 예전 시스템에서 옮긴 경우 (검수용)
  legacy_id        text,
  deleted_at       timestamptz,
  created_by       uuid references staff(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (legacy_source, legacy_id)
);
create index if not exists consultations_date_idx on consultations (consult_date desc);

-- 상담번호 자동: CS-연도-순번
create or replace function set_consult_code() returns trigger
language plpgsql set search_path = public as $$
declare y text := to_char(coalesce(new.consult_date, current_date), 'YYYY');
begin
  if new.consult_code is null then
    select 'CS-' || y || '-' || lpad((coalesce(max(split_part(consult_code, '-', 3)::int), 0) + 1)::text, 4, '0')
      into new.consult_code
      from consultations where consult_code like 'CS-' || y || '-%';
  end if;
  if new.privacy_consent and new.privacy_consent_at is null then new.privacy_consent_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists consult_code on consultations;
create trigger consult_code before insert or update on consultations
  for each row execute function set_consult_code();

alter table consultations enable row level security;
drop policy if exists staff_all on consultations;
create policy staff_all on consultations for all to authenticated using (is_staff()) with check (is_staff());

-- 담당자 이름이 같으면 자동 연결 (0004와 같은 규칙)
create or replace function link_manager_bookings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update bookings set staff_id = new.id
   where staff_id is null and deleted_at is null
     and replace(manager_name, ' ', '') = replace(new.name, ' ', '');
  update consultations set staff_id = new.id
   where staff_id is null and deleted_at is null
     and replace(manager_name, ' ', '') = replace(new.name, ' ', '');
  return new;
end $$;

-- 상담 → 예약으로 넘기기 (버튼 하나). 만든 예약 id를 돌려줌
create or replace function convert_consultation(cid uuid) returns uuid
language plpgsql set search_path = public as $$
declare c consultations; bid uuid; n int;
begin
  select * into c from consultations where id = cid and deleted_at is null;
  if c.id is null then raise exception '상담을 찾을 수 없어요'; end if;
  if c.booking_id is not null then return c.booking_id; end if;
  n := nullif(substring(c.duration from '(\d+)\s*박'), '')::int;
  insert into bookings (product, status, title, region, staff_id, booked_on, contracted_on, depart_on, nights, pax, memo, created_by)
  values ('honeymoon',
          case when '계약' = any(c.flags) then 'contracted'::booking_status else 'consulting'::booking_status end,
          coalesce(nullif(c.destination, ''), '허니문') || coalesce(' ' || nullif(c.duration, ''), ''),
          nullif(c.destination, ''), coalesce(c.staff_id, auth.uid()), current_date,
          case when '계약' = any(c.flags) then current_date end,
          c.depart_on, n, 2,
          '상담 ' || c.consult_code || '에서 넘어옴' || coalesce(E'\n' || nullif(c.remark_memo, ''), ''),
          auth.uid())
  returning id into bid;
  insert into honeymoon_details (booking_id) values (bid);
  insert into travelers (booking_id, role, name_ko, phone, sort_order) values
    (bid, 'groom', coalesce(c.groom_name, c.customer_name), c.groom_phone, 0),
    (bid, 'bride', c.bride_name, c.bride_phone, 1);
  update consultations set booking_id = bid, converted_at = now() where id = cid;
  return bid;
end $$;
revoke execute on function convert_consultation(uuid) from public, anon;
grant execute on function convert_consultation(uuid) to authenticated;
revoke execute on function set_consult_code() from public, anon, authenticated;

-- =====================================================================
-- 아일항공여행사 예약관리 프로그램 - 첫 번째 DB 설계 (서랍장)
-- 설계서: https://claude.ai/artifact/FGoKcLJXhMK1qheRSMEiPi
--
-- 쉬운 비유
--   테이블(table) = 엑셀 시트 한 장
--   한 줄(row)    = 데이터 한 건
--   bookings      = 서랍장 (서랍 1칸 = 예약 1건)
--   travelers     = 서랍 안 여행자 명단
--   payments_in   = 들어온 돈 봉투
--   expenses      = 나간 돈 봉투
--   tasks         = 오늘 할 일 종
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 정해진 선택지 (드롭다운 목록)
-- ---------------------------------------------------------------------
create type product_type as enum ('honeymoon', 'package', 'air', 'group', 'fit');
-- 허니문 / 해외패키지 / 항공권 / 단체 / FIT

create type booking_status as enum ('consulting', 'contracted', 'ticketed', 'departed', 'settled', 'cancelled');
-- 상담 / 계약 / 발권 / 출발 / 정산완료 / 취소

create type staff_role as enum ('admin', 'staff');
create type payment_kind as enum ('deposit', 'interim', 'balance', 'extra', 'refund');
-- 계약금 / 중도금 / 잔금 / 추가금 / 환불(마이너스)
create type pay_method as enum ('card', 'deposit', 'transfer', 'cash', 'other');
-- 카드 / 입금 / 송금 / 현금 / 기타
create type expense_category as enum (
  'land', 'air', 'middle_air', 'insurance', 'luggage', 'local_hotel',
  'incheon_hotel', 'album', 'frame', 'commission', 'other'
);
-- 랜드사 / 항공 / 중간구간항공 / 보험료 / 여행가방 / 현지호텔 / 인천호텔 / 앨범 / 액자 / 수수료 / 기타
create type partner_kind as enum ('land', 'air_issuer', 'airline', 'resort', 'insurance', 'gift', 'other');
create type segment_kind as enum ('international', 'domestic', 'middle');
create type traveler_role as enum ('groom', 'bride', 'leader', 'lead', 'member');
-- 신랑 / 신부 / 인솔자 / 대표자 / 일반

-- ---------------------------------------------------------------------
-- 1. 직원 (4명)  — 로그인 계정과 1:1
-- ---------------------------------------------------------------------
create table staff (
  id          uuid primary key references auth.users(id) on delete cascade,
  name        text not null,
  role        staff_role not null default 'staff',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. 거래처 (랜드사·발권처·리조트 등)
-- ---------------------------------------------------------------------
create table partners (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        partner_kind not null default 'land',
  region      text,                    -- 푸켓, 발리 ...
  memo        text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (name, kind)
);

create table partner_contacts (
  id          uuid primary key default gen_random_uuid(),
  partner_id  uuid not null references partners(id) on delete cascade,
  name        text not null,
  title       text,                    -- 직급
  phone       text,
  other       text,                    -- 카톡·이메일 등
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. 예약 = 서랍 (이름표: 모든 상품 공통)
-- ---------------------------------------------------------------------
create sequence booking_seq;

create table bookings (
  id              uuid primary key default gen_random_uuid(),
  booking_code    text unique,         -- HM-2026-0001 (자동)
  product         product_type not null,
  status          booking_status not null default 'consulting',
  title           text not null,       -- 상품명 (예: 발리 (물리아-오션풀빌라))
  region          text,                -- 여행지역 (발리)
  route           text,                -- 경로 (메리다 등, 허니문 시트 '경로')
  partner_id      uuid references partners(id),   -- 협력사·랜드사
  staff_id        uuid references staff(id),      -- 담당자
  booked_on       date,                -- 예약일
  contracted_on   date,                -- 계약일
  depart_on       date,                -- 출발일
  return_on       date,                -- 도착일
  nights          int,                 -- 숙박 수 (기내박 때문에 손으로 입력, 예: 5박)
  days            int generated always as (return_on - depart_on + 1) stored, -- 여행일수 (날짜로 자동)
  cancel_deadline date,                -- 취소마감
  pax             int not null default 1,           -- 인원
  price_per_person numeric(12,0),      -- 1인 금액
  extra_amount    numeric(12,0) not null default 0, -- 추가금액
  fx_adjustment   numeric(12,0) not null default 0, -- 환율변동액
  total_price     numeric(12,0),       -- 총 판매가 (비우면 1인금액×인원+추가+환율)
  memo            text,
  -- 시트에서 옮겨온 경우 원본 위치 (검수용)
  source_sheet    text,
  source_row      int,
  deleted_at      timestamptz,         -- 휴지통 (30일 보관)
  created_by      uuid references staff(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint return_after_depart check (return_on is null or depart_on is null or return_on >= depart_on)
);
create index on bookings (depart_on);
create index on bookings (product, status);
create index on bookings (staff_id);

-- 예약번호 자동 부여: HM / PK / AIR / GRP / FIT - 출발연도 - 순번
create or replace function set_booking_code() returns trigger language plpgsql as $$
begin
  if new.booking_code is null then
    new.booking_code :=
      case new.product
        when 'honeymoon' then 'HM' when 'package' then 'PK' when 'air' then 'AIR'
        when 'group' then 'GRP' else 'FIT' end
      || '-' || coalesce(extract(year from new.depart_on)::text, to_char(now(), 'YYYY'))
      || '-' || lpad(nextval('booking_seq')::text, 4, '0');
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_booking_code before insert or update on bookings
  for each row execute function set_booking_code();

-- ---------------------------------------------------------------------
-- 4. 여행자 명단
-- ---------------------------------------------------------------------
create table travelers (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references bookings(id) on delete cascade,
  role             traveler_role not null default 'member',
  name_ko          text,               -- 김명순
  name_en          text,               -- KIM/MYEONGSUN MS
  phone            text,
  pax_type         text not null default 'ADT',  -- ADT 성인 / CHD 아동 / INF 유아
  passport_checked boolean not null default false,
  price            numeric(12,0),      -- 사람마다 금액이 다를 때 (패키지 판매금액)
  fuel_surcharge   numeric(12,0),      -- 유류할증료
  sort_order       int not null default 0,
  created_at       timestamptz not null default now()
);
create index on travelers (booking_id);

-- ---------------------------------------------------------------------
-- 5. 상품별 상세 (서랍 안 물건)
-- ---------------------------------------------------------------------
-- 허니문
create table honeymoon_details (
  booking_id      uuid primary key references bookings(id) on delete cascade,
  resort_room     text,                -- 리조트-객실
  gift            text,                -- 사은품 (선택 1/2/3)
  briefing_at     timestamptz,         -- 설명회 일시
  insurance_done  boolean not null default false
);

-- 해외패키지 (모두투어 커미션 방식)
create table package_details (
  booking_id      uuid primary key references bookings(id) on delete cascade,
  supplier_ref    text,                -- 패키지 예약번호 (48387750)
  commission_rate numeric(5,2),        -- 커미션 % (3.0)
  vat_included    boolean not null default true  -- 커미션의 10% 부가세 별도 지급 여부 (순이익에는 안 들어감)
);

-- 단체 / FIT (같은 칸 사용)
create table group_details (
  booking_id      uuid primary key references bookings(id) on delete cascade,
  is_domestic     boolean not null default false, -- 국내/해외
  leader_name     text,                -- 인솔자
  free_pax        int not null default 0           -- 9+1 의 '+1'
);

-- 항공 구간 (항공권·허니문·단체 공통, 한 예약에 여러 개 가능)
create table flight_segments (
  id              uuid primary key default gen_random_uuid(),
  booking_id      uuid not null references bookings(id) on delete cascade,
  kind            segment_kind not null default 'international',
  airline         text,                -- 7C, KE ...
  route           text,                -- ICN-FSZ(RT)
  pnr             text,                -- 예약번호
  ticket_limit    date,                -- 발권 마감 TL
  issuer_id       uuid references partners(id),   -- 발권처 (모두투어 등)
  ticketed        boolean not null default false, -- 발권 OK
  reconfirmed     boolean not null default false, -- 리컨펌
  created_at      timestamptz not null default now()
);
create index on flight_segments (booking_id);
create index on flight_segments (pnr);

-- ---------------------------------------------------------------------
-- 6. 돈 봉투 2개
-- ---------------------------------------------------------------------
create table payments_in (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references bookings(id) on delete cascade,
  kind          payment_kind not null,
  paid_on       date,
  method        pay_method,
  amount        numeric(12,0) not null,
  cash_receipt  boolean not null default false,  -- 현금영수증
  memo          text,
  created_by    uuid references staff(id),
  created_at    timestamptz not null default now()
);
create index on payments_in (booking_id);

create table expenses (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references bookings(id) on delete cascade,
  category      expense_category not null,
  partner_id    uuid references partners(id),
  paid_on       date,
  method        pay_method,
  amount        numeric(12,0) not null,
  memo          text,
  created_by    uuid references staff(id),
  created_at    timestamptz not null default now()
);
create index on expenses (booking_id);

-- ---------------------------------------------------------------------
-- 7. 오늘 할 일 (규칙 + 실제 할 일)
-- ---------------------------------------------------------------------
create table task_rules (
  code          text primary key,
  title         text not null,
  products      product_type[] not null,
  anchor        text not null check (anchor in ('depart', 'return', 'contract', 'ticket_limit', 'cancel_deadline')),
  offset_days   int not null,           -- 기준일 기준 며칠 (전 = 음수)
  active        boolean not null default true,
  sort_order    int not null default 0
);

-- 설계서 초안 기준 (화면에서 바꿀 수 있음)
insert into task_rules (code, title, products, anchor, offset_days, sort_order) values
  ('ticket_limit',   '항공 발권 마감',  '{air,honeymoon,group,fit}', 'ticket_limit',    -3,  10),
  ('cancel_deadline','취소 마감 확인',  '{honeymoon,package}',       'cancel_deadline', -7,  20),
  ('passport',       '여권 확인',       '{honeymoon,package,air,group,fit}', 'contract', 7, 30),
  ('balance_notice', '잔금 안내',       '{honeymoon,package,group,fit}', 'depart',      -45, 40),
  ('final_check',    '파이널 체크',     '{honeymoon}',               'depart',          -45, 50),
  ('gift',           '사은품 발송',     '{honeymoon}',               'depart',          -30, 60),
  ('insurance',      '보험 가입',       '{honeymoon,group,fit}',     'depart',          -14, 70),
  ('briefing',       '설명회 잡기',     '{honeymoon}',               'depart',          -15, 80),
  ('reconfirm',      '리컨펌',          '{air,honeymoon}',           'depart',           -7, 90),
  ('land_payment',   '랜드사 송금',     '{honeymoon,group,fit}',     'depart',           -7, 100),
  ('settlement',     '정산 마감',       '{honeymoon,package,air,group,fit}', 'return',   7, 110);

create table tasks (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references bookings(id) on delete cascade,
  rule_code   text references task_rules(code),
  title       text not null,
  due_on      date,
  done_at     timestamptz,
  done_by     uuid references staff(id),
  created_at  timestamptz not null default now(),
  unique (booking_id, rule_code)
);
create index on tasks (due_on) where done_at is null;

-- 예약을 저장할 때마다 할 일 날짜를 다시 계산 (끝난 할 일은 그대로 둠)
create or replace function sync_booking_tasks(p_booking uuid) returns void language plpgsql as $$
declare
  b bookings%rowtype;
  tl date;
begin
  select * into b from bookings where id = p_booking;
  if not found or b.deleted_at is not null or b.status = 'cancelled' then
    delete from tasks where booking_id = p_booking and done_at is null and rule_code is not null;
    return;
  end if;
  select min(ticket_limit) into tl from flight_segments where booking_id = p_booking and not ticketed;

  insert into tasks (booking_id, rule_code, title, due_on)
  select b.id, r.code, r.title,
         case r.anchor
           when 'depart'          then b.depart_on
           when 'return'          then b.return_on
           when 'contract'        then b.contracted_on
           when 'ticket_limit'    then tl
           when 'cancel_deadline' then b.cancel_deadline
         end + r.offset_days
  from task_rules r
  where r.active and b.product = any (r.products)
  on conflict (booking_id, rule_code) do update
    set due_on = excluded.due_on, title = excluded.title
    where tasks.done_at is null;

  -- 기준일이 없어서 날짜를 못 정한 할 일은 지움
  delete from tasks where booking_id = p_booking and due_on is null and done_at is null;
end $$;

create or replace function trg_sync_tasks() returns trigger language plpgsql as $$
begin
  perform sync_booking_tasks(coalesce(new.booking_id, old.booking_id));
  return null;
end $$;

create or replace function trg_sync_tasks_booking() returns trigger language plpgsql as $$
begin
  perform sync_booking_tasks(new.id);
  return null;
end $$;

create trigger trg_bookings_tasks after insert or update on bookings
  for each row execute function trg_sync_tasks_booking();
create trigger trg_segments_tasks after insert or update or delete on flight_segments
  for each row execute function trg_sync_tasks();

-- ---------------------------------------------------------------------
-- 8. 변경 기록 (누가 언제 무엇을 바꿨는지)
-- ---------------------------------------------------------------------
create table change_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  row_id      uuid,
  action      text not null,            -- INSERT / UPDATE / DELETE
  before      jsonb,
  after       jsonb,
  changed_by  uuid default auth.uid(),
  changed_at  timestamptz not null default now()
);

create or replace function log_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into change_log (table_name, row_id, action, before, after)
  values (tg_table_name,
          coalesce((to_jsonb(new)->>'id')::uuid, (to_jsonb(old)->>'id')::uuid,
                   (to_jsonb(new)->>'booking_id')::uuid, (to_jsonb(old)->>'booking_id')::uuid),
          tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

create trigger log_bookings    after insert or update or delete on bookings        for each row execute function log_change();
create trigger log_travelers   after insert or update or delete on travelers       for each row execute function log_change();
create trigger log_payments    after insert or update or delete on payments_in     for each row execute function log_change();
create trigger log_expenses    after insert or update or delete on expenses        for each row execute function log_change();
create trigger log_segments    after insert or update or delete on flight_segments for each row execute function log_change();

-- ---------------------------------------------------------------------
-- 9. 예약 요약 (돈 자동 계산)  — 화면은 이걸 보고 그림
-- ---------------------------------------------------------------------
create view booking_summary with (security_invoker = true) as
select
  b.*,
  s.name                                   as staff_name,
  p.name                                   as partner_name,
  coalesce(b.total_price,
           coalesce(b.price_per_person, 0) * b.pax + b.extra_amount + b.fx_adjustment) as sale_total,
  coalesce(pi.paid, 0)                     as paid_total,
  coalesce(ex.spent, 0)                    as expense_total,
  coalesce(b.total_price,
           coalesce(b.price_per_person, 0) * b.pax + b.extra_amount + b.fx_adjustment)
    - coalesce(pi.paid, 0)                 as receivable,
  -- 패키지: 시트와 같은 방식
  --   1인 커미션 = 판매금액(유류할증료 제외) × 커미션율, 10원 미만 버림
  --   순이익 = 1인 커미션 합계 (부가세 10%는 따로 표시만)
  case
    when b.product = 'package' then coalesce(cm.commission, 0)
    -- 그 외: 시트와 같이 판매가 - 지출 (취소 건은 받은 돈 - 쓴 돈)
    when b.status = 'cancelled' then coalesce(pi.paid, 0) - coalesce(ex.spent, 0)
    else coalesce(b.total_price,
                  coalesce(b.price_per_person, 0) * b.pax + b.extra_amount + b.fx_adjustment)
         - coalesce(ex.spent, 0)
  end                                      as profit,
  case when b.product = 'package' then round(coalesce(cm.commission, 0) * 0.1) end as commission_vat
from bookings b
left join staff s           on s.id = b.staff_id
left join partners p        on p.id = b.partner_id
left join package_details pd on pd.booking_id = b.id
left join (select booking_id, sum(amount) paid  from payments_in group by booking_id) pi on pi.booking_id = b.id
left join (select booking_id, sum(amount) spent from expenses    group by booking_id) ex on ex.booking_id = b.id
left join lateral (
  select sum(floor(coalesce(t.price, 0) * coalesce(pd.commission_rate, 0) / 100 / 10) * 10) as commission
  from travelers t where t.booking_id = b.id
) cm on b.product = 'package'
where b.deleted_at is null;

-- 오늘 할 일 화면용
create view todo_list with (security_invoker = true) as
select t.id, t.booking_id, t.title, t.due_on, t.done_at,
       t.due_on < current_date as overdue,
       b.booking_code, b.product, b.title as booking_title, b.depart_on, b.staff_id,
       s.name as staff_name,
       (select coalesce(tr.name_ko, tr.name_en) from travelers tr
         where tr.booking_id = b.id order by tr.sort_order limit 1) as lead_name
from tasks t
join bookings b on b.id = t.booking_id and b.deleted_at is null
left join staff s on s.id = b.staff_id;

-- ---------------------------------------------------------------------
-- 10. 보안 (RLS) — 로그인한 '활성 직원'만 볼 수 있음
--     2026-12-06 결정: 직원도 지출·순이익을 모두 볼 수 있음.
--     관리자만 직원 계정을 추가·수정할 수 있음.
-- ---------------------------------------------------------------------
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where id = auth.uid() and active);
$$;
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where id = auth.uid() and active and role = 'admin');
$$;

do $$
declare t text;
begin
  foreach t in array array['partners','partner_contacts','bookings','travelers','honeymoon_details',
                           'package_details','group_details','flight_segments','payments_in','expenses',
                           'task_rules','tasks']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy staff_all on %I for all to authenticated using (is_staff()) with check (is_staff())', t);
  end loop;
end $$;

alter table staff enable row level security;
create policy staff_read  on staff for select to authenticated using (is_staff());
create policy staff_admin on staff for all    to authenticated using (is_admin()) with check (is_admin());

alter table change_log enable row level security;
create policy log_read on change_log for select to authenticated using (is_staff());


revoke execute on function sync_booking_tasks(uuid) from public, anon;
grant execute on function sync_booking_tasks(uuid) to authenticated;  -- 직원 저장 시 트리거가 사용

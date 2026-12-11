-- 0011: 예약을 구글 시트 '프로그램_자동' 탭에 자동으로 적기 (프로그램 → 시트, 한 방향)
-- ※ 저장소 사본: CHANGE_ME_SECRET 은 실제 적용 때 Apps Script 코드와 같은 비밀 문자열로 바꿈 (실제 값은 저장소에 두지 않음)
-- 원리: 예약·여행자·입금·지출·항공이 바뀌면 → 그 예약 한 줄을 만들어 → 구글 Apps Script 주소로 보냄
-- 저장이 실패해도 예약 저장은 막지 않음 (보내기 오류는 조용히 넘어감)

create extension if not exists pg_net;

-- 설정 (주소·비밀번호·켜기/끄기). 직원 화면에서는 안 보임(RLS, 정책 없음)
create table if not exists public.sheet_sync_settings (
  id int primary key default 1 check (id = 1),
  url text,
  secret text not null,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.sheet_sync_settings enable row level security;
insert into public.sheet_sync_settings (id, secret)
values (1, 'CHANGE_ME_SECRET')
on conflict (id) do nothing;

-- 예약 한 줄 만들기 (시트 칸 순서와 같은 이름)
create or replace function public.sheet_sync_row(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when b.id is null then jsonb_build_object('id', p_id, 'deleted', true)
  else jsonb_build_object(
    'id', b.id,
    'code', b.booking_code,
    'product', case b.product when 'honeymoon' then '허니문' when 'package' then '패키지'
                 when 'air' then '항공권' when 'group' then '단체' when 'fit' then 'FIT' end,
    'status', case when b.deleted_at is not null then '삭제됨' else
               case b.status when 'consulting' then '상담중' when 'contracted' then '계약'
                 when 'ticketed' then '발권완료' when 'departed' then '출발' when 'settled' then '정산완료'
                 when 'cancelled' then '취소' end end,
    'route', b.route,
    'partner', p.name,
    'region', b.region,
    'title', b.title,
    'period', case when b.nights is not null and b.days is not null then b.nights || '박' || b.days || '일'
                   when b.days is not null then b.days || '일' end,
    'depart', b.depart_on,
    'return', b.return_on,
    'manager', coalesce(s.name, b.manager_name),
    'name1', t1.name_ko, 'name2', case when t2.name_ko is not null then t2.name_ko
                                       when tc.n > 1 then '외 ' || (tc.n - 1) || '명' end,
    'phone1', t1.phone, 'phone2', t2.phone,
    'pax', b.pax,
    'contracted', b.contracted_on,
    'price_pp', b.price_per_person,
    'cancel_deadline', b.cancel_deadline,
    'extra', b.extra_amount,
    'fx', b.fx_adjustment,
    'sale', coalesce(bs.sale_total, coalesce(b.total_price, coalesce(b.price_per_person,0)*coalesce(b.pax,0) + coalesce(b.extra_amount,0) + coalesce(b.fx_adjustment,0))),
    'paid', coalesce(pi.paid, 0),
    'receivable', bs.receivable,
    'spent', coalesce(ex.spent, 0),
    'profit', bs.profit,
    'pnr', fs.pnrs,
    'memo', b.memo,
    'ver', (extract(epoch from clock_timestamp()) * 1000)::bigint
  ) end
  from (select p_id as want) w
  left join bookings b on b.id = w.want
  left join booking_summary bs on bs.id = b.id
  left join partners p on p.id = b.partner_id
  left join staff s on s.id = b.staff_id
  left join lateral (select sum(amount) paid from payments_in where booking_id = b.id) pi on true
  left join lateral (select sum(amount) spent from expenses where booking_id = b.id) ex on true
  left join lateral (select count(*) n from travelers where booking_id = b.id) tc on true
  left join lateral (select name_ko, phone from travelers where booking_id = b.id
                     order by case role when 'groom' then 0 when 'lead' then 1 when 'leader' then 1 else 5 end,
                              sort_order nulls last, created_at limit 1) t1 on true
  left join lateral (select name_ko, phone from travelers where booking_id = b.id and role = 'bride'
                     order by sort_order nulls last limit 1) t2 on true
  left join lateral (select string_agg(pnr, ', ' order by created_at) pnrs from flight_segments
                     where booking_id = b.id and kind = 'international' and coalesce(pnr,'') <> '') fs on true;
$$;

-- 여러 예약을 한 번에 보내기 (100건씩 나눠서)
create or replace function public.sheet_sync_send(p_ids uuid[])
returns int language plpgsql security definer set search_path = public, extensions as $$
declare cfg record; chunk uuid[]; i int := 1; sent int := 0;
begin
  select * into cfg from sheet_sync_settings where id = 1;
  if cfg is null or not cfg.enabled or coalesce(cfg.url,'') = '' or p_ids is null then return 0; end if;
  while i <= coalesce(array_length(p_ids, 1), 0) loop
    chunk := p_ids[i : i + 99];
    perform net.http_post(
      url := cfg.url,
      body := jsonb_build_object('secret', cfg.secret,
                'rows', (select jsonb_agg(sheet_sync_row(x)) from unnest(chunk) x)),
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 60000);
    sent := sent + 1;
    i := i + 100;
  end loop;
  return sent;
exception when others then
  raise warning 'sheet_sync_send 실패: %', sqlerrm;
  return 0;
end $$;

-- 바뀐 줄의 예약 번호를 모아 보내는 트리거 (한 번 저장에 한 번만 보냄)
create or replace function public.sheet_sync_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare col text := tg_argv[0]; ids uuid[]; more uuid[];
begin
  if tg_op in ('INSERT','UPDATE') then
    execute format('select array_agg(distinct %I) from new_rows where %I is not null', col, col) into ids;
  end if;
  if tg_op in ('DELETE','UPDATE') then
    execute format('select array_agg(distinct %I) from old_rows where %I is not null', col, col) into more;
    ids := array(select distinct unnest(coalesce(ids,'{}') || coalesce(more,'{}')));
  end if;
  perform sheet_sync_send(ids);
  return null;
exception when others then
  raise warning 'sheet_sync_trigger 실패: %', sqlerrm;
  return null;
end $$;

do $$
declare t record;
begin
  for t in select * from (values ('bookings','id'), ('travelers','booking_id'), ('payments_in','booking_id'),
                                 ('expenses','booking_id'), ('flight_segments','booking_id')) v(tbl, col) loop
    execute format('drop trigger if exists sheet_sync_ins on public.%I', t.tbl);
    execute format('drop trigger if exists sheet_sync_upd on public.%I', t.tbl);
    execute format('drop trigger if exists sheet_sync_del on public.%I', t.tbl);
    execute format('create trigger sheet_sync_ins after insert on public.%I referencing new table as new_rows
                    for each statement execute function public.sheet_sync_trigger(%L)', t.tbl, t.col);
    execute format('create trigger sheet_sync_upd after update on public.%I referencing old table as old_rows new table as new_rows
                    for each statement execute function public.sheet_sync_trigger(%L)', t.tbl, t.col);
    execute format('create trigger sheet_sync_del after delete on public.%I referencing old table as old_rows
                    for each statement execute function public.sheet_sync_trigger(%L)', t.tbl, t.col);
  end loop;
end $$;

-- 처음 한 번 채우기: 이 날짜 이후 출발 예약 전부 보내기
create or replace function public.sheet_sync_all(p_from date default '2026-01-01')
returns int language sql security definer set search_path = public as $$
  select sheet_sync_send(array(select id from bookings where deleted_at is null
                                and (depart_on is null or depart_on >= p_from) order by depart_on nulls last));
$$;

-- 직원 화면(웹)에서 이 함수들을 직접 부르지 못하게
revoke all on function public.sheet_sync_row(uuid) from public, anon, authenticated;
revoke all on function public.sheet_sync_send(uuid[]) from public, anon, authenticated;
revoke all on function public.sheet_sync_all(date) from public, anon, authenticated;
revoke all on function public.sheet_sync_trigger() from public, anon, authenticated;

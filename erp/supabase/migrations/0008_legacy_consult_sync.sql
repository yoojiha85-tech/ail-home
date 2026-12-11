-- =====================================================================
-- 0008 예전 상담일지(Vercel, 옛 DB honeytrip_consultations) → 새 상담(consultations) 자동 옮기기
--   옛 DB가 저장할 때마다 이 함수를 불러 같은 상담을 넣거나 고침
--   비밀 열쇠(private.sync_keys)가 맞을 때만 받음. 열쇠 값은 파일에 적지 않음
--   규칙: 이름이 둘 다 비면 건너뜀 / 빈 칸은 새 프로그램 값을 지우지 않음 / 진행 체크는 그대로 덮음
--         예약으로 넘긴 것·휴지통·상담번호·상담방법은 건드리지 않음
-- =====================================================================
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.sync_keys (name text primary key, key text not null);

create or replace function public.sync_legacy_consult(k text, rid uuid, p jsonb, created timestamptz default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  mgr text := nullif(trim(regexp_replace(coalesce(p->>'manager',''), '\s*(대표이사|총괄이사|이사|과장|실장|대리|사원)\s*$', '')), '');
  sid uuid;
  d  date; dep date; wd date; gb date; bb date;
  v  text;
begin
  if k is null or k is distinct from (select key from private.sync_keys where name = 'consult_journal') then
    raise exception 'denied';
  end if;
  if coalesce(trim(p->>'groom_name'),'') = '' and coalesce(trim(p->>'bride_name'),'') = '' then
    return 'skip: no name';
  end if;
  select id into sid from staff where replace(name,' ','') = replace(mgr,' ','') limit 1;
  -- 날짜는 형식이 틀리면 비워 둠 (저장 자체는 막지 않음)
  begin d   := nullif(p->>'consult_date','')::date;   exception when others then d := null; end;
  begin dep := nullif(p->>'departure_date','')::date; exception when others then dep := null; end;
  begin wd  := nullif(p->>'wedding_date','')::date;   exception when others then wd := null; end;
  begin gb  := nullif(p->>'groom_birth','')::date;    exception when others then gb := null; end;
  begin bb  := nullif(p->>'bride_birth','')::date;    exception when others then bb := null; end;

  insert into consultations as c (legacy_source, legacy_id, consult_date, channel, manager_name, staff_id,
    wedding_date, wedding_time, wedding_hall, destination, depart_on, duration,
    groom_name, groom_phone, groom_birth, groom_email, bride_name, bride_phone, bride_birth, bride_email,
    memo, remark_memo, flags, privacy_consent, privacy_consent_at, created_at)
  values ('honeytrip_consultations', rid::text, coalesce(d, current_date), 'visit', mgr, sid,
    wd, nullif(trim(p->>'wedding_time'),''), nullif(trim(p->>'wedding_hall'),''), nullif(trim(p->>'destination'),''), dep, nullif(trim(p->>'duration'),''),
    nullif(trim(p->>'groom_name'),''), nullif(trim(p->>'groom_phone'),''), gb, nullif(trim(p->>'groom_email'),''),
    nullif(trim(p->>'bride_name'),''), nullif(trim(p->>'bride_phone'),''), bb, nullif(trim(p->>'bride_email'),''),
    nullif(p->>'consult_memo',''), nullif(p->>'remark_memo',''),
    coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(p->'remark_flags')='array' then p->'remark_flags' else '[]' end)), '{}'),
    coalesce((p->>'ops_privacy_consent_confirmed')::boolean, false),
    case when coalesce((p->>'ops_privacy_consent_confirmed')::boolean, false) then coalesce(created, now()) end,
    coalesce(created, now()))
  on conflict (legacy_source, legacy_id) do update set
    consult_date = coalesce(d, c.consult_date),
    manager_name = coalesce(excluded.manager_name, c.manager_name),
    staff_id     = coalesce(excluded.staff_id, c.staff_id),
    wedding_date = coalesce(excluded.wedding_date, c.wedding_date),
    wedding_time = coalesce(excluded.wedding_time, c.wedding_time),
    wedding_hall = coalesce(excluded.wedding_hall, c.wedding_hall),
    destination  = coalesce(excluded.destination, c.destination),
    depart_on    = coalesce(excluded.depart_on, c.depart_on),
    duration     = coalesce(excluded.duration, c.duration),
    groom_name   = coalesce(excluded.groom_name, c.groom_name),
    groom_phone  = coalesce(excluded.groom_phone, c.groom_phone),
    groom_birth  = coalesce(excluded.groom_birth, c.groom_birth),
    groom_email  = coalesce(excluded.groom_email, c.groom_email),
    bride_name   = coalesce(excluded.bride_name, c.bride_name),
    bride_phone  = coalesce(excluded.bride_phone, c.bride_phone),
    bride_birth  = coalesce(excluded.bride_birth, c.bride_birth),
    bride_email  = coalesce(excluded.bride_email, c.bride_email),
    memo         = coalesce(excluded.memo, c.memo),
    remark_memo  = coalesce(excluded.remark_memo, c.remark_memo),
    flags        = excluded.flags,
    privacy_consent = c.privacy_consent or excluded.privacy_consent
  returning consult_code into v;
  return 'ok ' || v;
end $$;
revoke execute on function public.sync_legacy_consult(text, uuid, jsonb, timestamptz) from public;
grant execute on function public.sync_legacy_consult(text, uuid, jsonb, timestamptz) to anon, authenticated;
-- 열쇠 넣기 (값은 따로): insert into private.sync_keys values ('consult_journal', '<열쇠>') on conflict (name) do update set key = excluded.key;

-- 0012: 여행자 명단에 이메일 칸 추가
-- 1) travelers 표에 email 칸
alter table travelers add column if not exists email text;

-- 2) 이미 상담에서 넘어온 예약은 상담에 적힌 이메일을 채워 넣기 (빈 칸만)
update travelers t set email = c.groom_email
  from consultations c
 where c.booking_id = t.booking_id and t.role = 'groom'
   and t.email is null and nullif(trim(c.groom_email), '') is not null;
update travelers t set email = c.bride_email
  from consultations c
 where c.booking_id = t.booking_id and t.role = 'bride'
   and t.email is null and nullif(trim(c.bride_email), '') is not null;

-- 3) 상담 → 예약 넘기기: 이메일도 같이 넘기기 (나머지는 0005와 같음)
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
  insert into travelers (booking_id, role, name_ko, phone, email, sort_order) values
    (bid, 'groom', coalesce(c.groom_name, c.customer_name), c.groom_phone, nullif(trim(c.groom_email), ''), 0),
    (bid, 'bride', c.bride_name, c.bride_phone, nullif(trim(c.bride_email), ''), 1);
  update consultations set booking_id = bid, converted_at = now() where id = cid;
  return bid;
end $$;
revoke execute on function convert_consultation(uuid) from public, anon;
grant execute on function convert_consultation(uuid) to authenticated;

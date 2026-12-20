-- 2026-12-20 할 일 목록 정리 (사용자 요청)
--  1) '리컨펌' 할 일 삭제
--  2) '파이널 체크' 할 일 삭제 (취소 마감 확인과 같은 일)
--  3) '설명회 완료' 할 일 추가 (허니문)
--     날짜 = 예약 상세의 '설명회 일시' 날짜(한국시간). 비어 있으면 출발 7일 전.

begin;

-- 1+2) 규칙 끄기 + 이미 만들어진 할 일(완료된 것 포함) 지우기
update task_rules set active = false where code in ('reconfirm', 'final_check');
delete from tasks where rule_code in ('reconfirm', 'final_check');

-- 3) 새 기준일 '설명회' 허용 + 규칙 추가
alter table task_rules drop constraint task_rules_anchor_check;
alter table task_rules add constraint task_rules_anchor_check
  check (anchor in ('depart', 'return', 'contract', 'ticket_limit', 'cancel_deadline', 'briefing'));

insert into task_rules (code, title, products, anchor, offset_days, sort_order)
values ('briefing_done', '설명회 완료', '{honeymoon}', 'briefing', 0, 85)
on conflict (code) do update
  set title = excluded.title, products = excluded.products, anchor = excluded.anchor,
      offset_days = excluded.offset_days, sort_order = excluded.sort_order, active = true;

-- 할 일 날짜 계산: '설명회' 기준일 추가, 꺼진 규칙의 남은 할 일은 지움
create or replace function sync_booking_tasks(p_booking uuid) returns void
language plpgsql set search_path = public as $$
declare
  b bookings%rowtype;
  tl date;
  br date;
begin
  select * into b from bookings where id = p_booking;
  if not found or b.deleted_at is not null or b.status = 'cancelled' then
    delete from tasks where booking_id = p_booking and done_at is null and rule_code is not null;
    return;
  end if;
  select min(ticket_limit) into tl from flight_segments where booking_id = p_booking and not ticketed;
  select (briefing_at at time zone 'Asia/Seoul')::date into br from honeymoon_details where booking_id = p_booking;

  insert into tasks (booking_id, rule_code, title, due_on)
  select b.id, r.code, r.title,
         case r.anchor
           when 'depart'          then b.depart_on
           when 'return'          then b.return_on
           when 'contract'        then b.contracted_on
           when 'ticket_limit'    then tl
           when 'cancel_deadline' then b.cancel_deadline
           when 'briefing'        then coalesce(br, b.depart_on - 7)
         end + r.offset_days
  from task_rules r
  where r.active and b.product = any (r.products)
  on conflict (booking_id, rule_code) do update
    set due_on = excluded.due_on, title = excluded.title
    where tasks.done_at is null;

  -- 꺼진 규칙의 끝나지 않은 할 일은 지움
  delete from tasks t using task_rules r
   where t.booking_id = p_booking and t.done_at is null and t.rule_code = r.code and not r.active;

  -- 기준일이 없어서 날짜를 못 정한 할 일은 지움
  delete from tasks where booking_id = p_booking and due_on is null and done_at is null;
end $$;

-- 설명회 일시를 넣거나 바꾸면 날짜 다시 계산
drop trigger if exists trg_honeymoon_tasks on honeymoon_details;
create trigger trg_honeymoon_tasks after insert or update of briefing_at on honeymoon_details
  for each row execute function trg_sync_tasks();

-- 지금 있는 예약에 '설명회 완료' 만들기
select sync_booking_tasks(id) from bookings where deleted_at is null;

-- 이미 출발한 예약은 설명회가 끝난 것이므로 완료 처리
update tasks t set done_at = now()
  from bookings b
 where t.booking_id = b.id and t.rule_code = 'briefing_done' and t.done_at is null
   and b.depart_on < current_date;

commit;

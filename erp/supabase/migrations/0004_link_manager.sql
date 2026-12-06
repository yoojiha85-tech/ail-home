-- 직원 이름이 예약의 담당자 이름(manager_name)과 같으면 자동으로 연결
-- (예: 직원 화면에서 이름을 '박수연'으로 바꾸면 박수연 담당 예약이 모두 연결됨)
create or replace function link_manager_bookings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update bookings set staff_id = new.id
   where staff_id is null and deleted_at is null
     and replace(manager_name, ' ', '') = replace(new.name, ' ', '');
  return new;
end $$;

drop trigger if exists staff_link_bookings on staff;
create trigger staff_link_bookings after insert or update of name on staff
  for each row execute function link_manager_bookings();

revoke execute on function link_manager_bookings() from public, anon, authenticated;

-- 이미 있는 직원도 한 번 연결
update bookings b set staff_id = s.id
  from staff s
 where b.staff_id is null and b.deleted_at is null
   and replace(b.manager_name, ' ', '') = replace(s.name, ' ', '');

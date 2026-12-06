-- 보안 점검(Supabase Advisor) 후속 조치 — 2026-12-06 ail-booking-erp 에 적용 완료
alter function public.set_booking_code() set search_path = public;
alter function public.trg_sync_tasks() set search_path = public;
alter function public.trg_sync_tasks_booking() set search_path = public;
alter function public.sync_booking_tasks(uuid) set search_path = public;
-- 변경기록 함수는 트리거 전용: 직접 호출 금지
revoke execute on function public.log_change() from public, anon, authenticated;
-- 직원 확인 함수는 로그인한 사람만 (보안 규칙에서 사용, 결과는 본인 여부 true/false 뿐)
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;

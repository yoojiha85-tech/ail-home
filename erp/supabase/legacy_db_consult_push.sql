create or replace function private.push_consult_to_erp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  -- 새 예약관리 프로그램으로 상담 보내기. 실패해도 예전 화면 저장은 절대 막지 않음
  begin
    select * into s from private.erp_sync_settings where name = 'consult_journal';
    if s.url is not null and new.request_payload is not null then
      perform net.http_post(
        url := s.url,
        headers := jsonb_build_object('apikey', s.apikey, 'Content-Type', 'application/json'),
        body := jsonb_build_object('k', s.key, 'rid', new.id, 'p', new.request_payload, 'created', new.created_at));
    end if;
  exception when others then
    raise warning 'erp consult sync skipped: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function private.push_consult_to_erp() from public, anon, authenticated;

drop trigger if exists trg_push_consult_to_erp on public.honeytrip_consultations;
create trigger trg_push_consult_to_erp after insert or update on public.honeytrip_consultations
  for each row when (new.source_page = 'internal-consultation-journal')
  execute function private.push_consult_to_erp();

-- 아래 '여기에_웹앱_주소' 부분만 복사한 웹 앱 주소(https://script.google.com/macros/s/.../exec)로 바꾸고 실행하세요.
update public.sheet_sync_settings
   set url = '여기에_웹앱_주소', enabled = true, updated_at = now()
 where id = 1;

-- 2026-01-01 이후 출발 예약을 시트에 처음 한 번 채우기 (1~2분 뒤 시트에 나타남)
select public.sheet_sync_all('2026-01-01');

-- (나중에 자동 입력을 잠시 끄고 싶을 때)
-- update public.sheet_sync_settings set enabled = false where id = 1;

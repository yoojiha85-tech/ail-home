-- 예전 예약의 경로 이름을 새 목록 이름으로 맞추기 (12-10 사용자 결정)
update bookings set route = '아모르아트' where route = '아모르';
update bookings set route = '밸리스'   where route = '벨리스';
update bookings set route = '에스가든' where route = 'S 가든';

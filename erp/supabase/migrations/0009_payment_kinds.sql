-- 들어온 돈 종류에 신청금·항공요금 추가 (기존 값은 그대로)
alter type payment_kind add value if not exists 'application';  -- 신청금
alter type payment_kind add value if not exists 'airfare';      -- 항공요금

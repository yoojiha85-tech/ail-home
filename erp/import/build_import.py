"""
2026년 이후 출발 예약을 새 예약관리 DB로 옮기는 SQL을 만든다.

입력 (모두 읽기 전용으로 받아온 자료)
  src.json      : 기존 운영센터(ops_*)에서 내보낸 2026-01-01 이후 출발 예약 + 명단·입금·지출·항공
                  (운영센터는 구글시트와 매일 동기화됨, 2026-12-06 03:50 UTC 마지막 동기화)
  hm_sheet.json : 구글시트 '2026년 허니문 예약현황' A1:BS400 (원래 여행기간 표기, 시트 순이익 대조용)
  pk_sheet.json : 구글시트 '2026년 해외패키지 예약현황(NEW)' (1인 판매금액·유류할증료·커미션율)
출력
  import.sql    : 새 DB SQL 편집기에 붙여넣어 실행
  report.json   : 검수 결과 (시트 금액과 비교, 확인 필요 목록)

사용: python3 -I build_import.py <자료 폴더>
"""
import json, re, sys, collections, datetime

D = sys.argv[1]
TODAY = datetime.date(2026, 12, 6)
src = json.load(open(f'{D}/src.json', encoding='utf-8'))
hm = json.load(open(f'{D}/hm_sheet.json', encoding='utf-8'))['values']
pk = json.load(open(f'{D}/pk_sheet.json', encoding='utf-8'))['values']

def q(v):
    if v is None or v == '':
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return str(int(v)) if float(v).is_integer() else str(v)
    return "'" + str(v).replace("'", "''") + "'"

def won(s):
    if not s:
        return None
    s = s.replace('₩', '').replace(',', '').strip()
    neg = s.startswith('-')
    s = s.lstrip('-')
    try:
        n = float(s)
    except ValueError:
        return None
    return -n if neg else n

def d(s):
    return datetime.date.fromisoformat(s[:10]) if s else None

issues = []          # 확인 필요 목록
def flag(code, msg):
    issues.append({'예약': code, '내용': msg})

res = src['res']
byid = {r['id']: r for r in res}
trav = collections.defaultdict(list)
for t in src['trav']:
    trav[t['r']].append(t)
pays = collections.defaultdict(list)
for p in src['pay']:
    pays[p['r']].append(p)
exps = collections.defaultdict(list)
for e in src['exp']:
    exps[e['r']].append(e)
# 운영센터에 '기존 엑셀 이관'으로 한 번 더 들어간 같은 금액 줄은 빼기 (같은 돈이 두 번 잡혀 있었음)
def dedupe(rows):
    real = [x for x in rows if '이관' not in (x.get('n') or '')]
    left = [x['a'] for x in real]
    out = list(real)
    for x in rows:
        if '이관' in (x.get('n') or ''):
            if x['a'] in left:
                left.remove(x['a'])
            else:
                out.append(x)
    return out
DUP_DROPPED = collections.Counter()
for dct, nm in ((pays, 'pay'), (exps, 'exp')):
    for k in list(dct):
        new_rows = dedupe(dct[k])
        DUP_DROPPED[nm] += len(dct[k]) - len(new_rows)
        dct[k] = new_rows
airs = collections.defaultdict(list)
for a in src['air']:
    airs[a['r']].append(a)

# ---------- 패키지 시트: 예약별 여행자(판매금액·유류할증료·커미션율) ----------
pk_by_code = {}
cur = None
for row in pk[2:]:
    row = row + [''] * (31 - len(row))
    if row[2].strip():            # 예약 첫 줄 (상품명이 있는 줄)
        cur = {'ref': row[1].strip(), 'people': [], 'net': won(row[25]), 'code': row[30].strip()}
        if cur['code']:
            pk_by_code[cur['code']] = cur
    if cur is not None and row[6].strip():
        rate = row[21].replace('%', '').strip()
        cur['people'].append({'name': row[6].strip(), 'price': won(row[16]) or won(row[7]),
                              'fuel': won(row[17]) or won(row[8]), 'rate': float(rate) if rate else None})

# ---------- 허니문 시트: 신랑·신부 이름으로 줄 찾기 → 원래 여행기간, 총지출·총매출·순이익 ----------
# (운영센터의 행번호·코드는 시트가 바뀌면서 어긋난 곳이 있어 이름으로 찾음)
hm_by_name = {}
for i, row in enumerate(hm[3:], start=4):
    row = row + [''] * (71 - len(row))
    k = (row[13].strip(), row[14].strip())
    if k != ('', ''):
        hm_by_name.setdefault(k, {'dur': row[5], 'exp': won(row[67]), 'sale': won(row[68]),
                                  'net': won(row[69]), 'row': i, 'memo': row[4], 'raw': row})
def hm_row(r0):
    return hm_by_name.get(((r0.get('gn') or '').strip(), (r0.get('bn') or '').strip()))

# 운영센터에만 두 번 들어간 줄(시트에는 한 줄) → 옮기지 않음
SKIP = {'HM-XLSX-0306'}
# 시트에서 취소로 바뀐 예약
CANCELLED = {'HM-XLSX-0308'}
# 운영센터 돈 기록이 섞인 예약 → 시트 값 사용
SHEET_MONEY = {'HM-XLSX-0320'}

# ---------- 항공권: 같은 PNR·같은 날짜는 예약 1건으로 묶기 ----------
groups = collections.OrderedDict()
for r in res:
    if r['pt'] == 'air':
        m = re.search(r'PNR\s*(\S+)', r.get('memo', ''))
        key = (m.group(1) if m else r['c'], r['dd'], r['rd'])
        groups.setdefault(key, []).append(r)
    elif r['c'] not in SKIP:
        groups[(r['c'],)] = [r]

# ---------- 거래처 ----------
partners = {}   # (name, kind) -> True
def partner(name, kind):
    if not name:
        return None
    name = name.strip()
    partners[(name, kind)] = True
    return (name, kind)

EXP_KIND = {'land': ('land', 'land'), 'international_air': ('air', 'air_issuer'), 'domestic_air': ('air', 'air_issuer'),
            'insurance': ('insurance', 'insurance'), 'gift': ('other', 'gift'), 'hotel': ('local_hotel', 'resort'),
            'other': ('other', 'other')}
PAY_KIND = {'deposit': 'deposit', 'interim': 'interim', 'balance': 'balance'}
METHOD = {'card': 'card', 'cash': 'cash', 'transfer': 'transfer'}

out = []
W = out.append
W('-- 자동 생성: erp/import/build_import.py  (2026-12-06)')
W('-- 2026-01-01 이후 출발 예약을 새 DB로 옮깁니다. 한 번만 실행하세요.')
W('begin;')
W("""
-- 아직 계정이 없는 담당자 이름을 보관할 칸 (계정이 생기면 staff_id로 연결)
alter table bookings add column if not exists manager_name text;
drop view if exists todo_list;
drop view if exists booking_summary;
create view booking_summary with (security_invoker = true) as
select
  b.*,
  coalesce(s.name, b.manager_name) as staff_name,
  p.name as partner_name,
  coalesce(b.total_price, coalesce(b.price_per_person, 0) * b.pax + b.extra_amount + b.fx_adjustment) as sale_total,
  coalesce(pi.paid, 0) as paid_total,
  coalesce(ex.spent, 0) as expense_total,
  coalesce(b.total_price, coalesce(b.price_per_person, 0) * b.pax + b.extra_amount + b.fx_adjustment) - coalesce(pi.paid, 0) as receivable,
  case when b.product = 'package' then coalesce(cm.commission, 0) when b.status = 'cancelled' then coalesce(pi.paid, 0) - coalesce(ex.spent, 0) else coalesce(b.total_price, coalesce(b.price_per_person, 0) * b.pax + b.extra_amount + b.fx_adjustment) - coalesce(ex.spent, 0) end as profit,
  case when b.product = 'package' then round(coalesce(cm.commission, 0) * 0.1) end as commission_vat
from bookings b
left join staff s on s.id = b.staff_id
left join partners p on p.id = b.partner_id
left join package_details pd on pd.booking_id = b.id
left join (select booking_id, sum(amount) paid from payments_in group by booking_id) pi on pi.booking_id = b.id
left join (select booking_id, sum(amount) spent from expenses group by booking_id) ex on ex.booking_id = b.id
left join lateral (
  select sum(floor(coalesce(t.price, 0) * coalesce(pd.commission_rate, 0) / 100 / 10) * 10) as commission
  from travelers t where t.booking_id = b.id
) cm on b.product = 'package'
where b.deleted_at is null;
create view todo_list with (security_invoker = true) as
select t.id, t.booking_id, t.title, t.due_on, t.done_at,
       t.due_on < current_date as overdue,
       b.booking_code, b.product, b.title as booking_title, b.depart_on, b.staff_id,
       coalesce(s.name, b.manager_name) as staff_name,
       (select coalesce(tr.name_ko, tr.name_en) from travelers tr where tr.booking_id = b.id order by tr.sort_order limit 1) as lead_name
from tasks t
join bookings b on b.id = t.booking_id and b.deleted_at is null
left join staff s on s.id = b.staff_id;
""")

body = []           # 거래처 다음에 넣을 예약 SQL
B = body.append
report = {'hm_compare': [], 'pk_compare': [], 'counts': collections.Counter()}

for key, rows in groups.items():
    r0 = rows[0]
    code = r0['c']
    pt = r0['pt']
    dd, rd = d(r0['dd']), d(r0.get('rd'))
    ids = [r['id'] for r in rows]

    # 진행 상태
    if code in CANCELLED:
        status = 'cancelled'
        flag(code, '시트에는 취소로 적혀 있어 취소로 옮김 (운영센터엔 진행중으로 남아 있었음)')
    elif r0.get('ss') == 'confirmed' and rd and rd < TODAY:
        status = 'settled'
    elif rd and rd < TODAY:
        status = 'departed'
    else:
        status = 'contracted'

    cd = d(r0.get('cd'))
    if cd and not (datetime.date(2024, 1, 1) <= cd <= dd + datetime.timedelta(days=1)):
        flag(code, f"계약일이 이상해서 비워둠 ({r0.get('cd')})")
        cd = None

    nights = None
    if pt == 'honeymoon':
        h = hm_row(r0)
        dur = (h or {}).get('dur') or r0.get('du', '')
    else:
        dur = r0.get('du', '')
    m = re.match(r'\s*(\d+)\s*박', dur or '')
    if m:
        nights = int(m.group(1))

    pax = sum(r.get('n') or 1 for r in rows) if pt == 'air' else (r0.get('n') or 1)
    total = sum((r.get('sa') or 0) for r in rows)
    if not total:
        total = None
        if pt != 'group' or not r0.get('pp'):
            flag(code, '판매가(총액)가 0원 → 1인 금액×인원으로 자동 계산')
    memo = r0.get('memo', '')
    if re.fullmatch(r'\d+', memo or ''):
        memo = ''                      # 허니문 시트 비고의 순번 숫자는 버림
    if pt == 'air':
        memo = ''
    m_ref = re.search(r'예약번호\s*(\d+)', r0.get('memo', ''))

    pkey = partner(r0.get('pn'), 'land' if pt in ('honeymoon', 'group') else 'other')
    region = r0.get('d') if pt in ('honeymoon',) else None
    title = r0.get('t') or code
    if pt == 'air':
        title = f"{r0['t']} ({len(rows)}명)"

    B(f"-- {code}")
    B("with b as (insert into bookings (product,status,title,region,route,partner_id,staff_id,manager_name,booked_on,contracted_on,"
      "depart_on,return_on,nights,cancel_deadline,pax,price_per_person,extra_amount,fx_adjustment,total_price,memo,source_sheet,source_row) values ("
      f"{q(pt)},{q(status)},{q(title)},{q(region)},{q((r0.get('ch') or '').strip() or None if pt == 'honeymoon' else None)},"
      + (f"(select id from partners where name={q(pkey[0])} and kind={q(pkey[1])})" if pkey else 'null') + ","
      f"(select id from staff where name={q(r0.get('m'))} limit 1),{q(r0.get('m'))},{q(cd)},{q(cd)},"
      f"{q(r0['dd'])},{q(r0.get('rd'))},{q(nights)},{q(r0.get('fc'))},{pax},{q(r0.get('pp') or None)},"
      f"{q(r0.get('aa') or 0)},{q(r0.get('fx') or 0)},{q(total)},{q(memo)},{q(r0.get('sh'))},{q(r0.get('sr'))}) returning id)")
    B("select id from b \\gset" if False else "")  # (placeholder, not used)
    body.pop()
    # 하위 데이터는 booking_code 대신 source 로 찾아서 연결
    ref = f"(select id from bookings where source_sheet={q(r0.get('sh'))} and source_row={q(r0.get('sr'))})"
    B("select 1 from b;")

    # 상품별 상세
    if pt == 'honeymoon':
        B(f"insert into honeymoon_details (booking_id, briefing_at, insurance_done) values ({ref},{q(r0.get('bt'))},{q(bool(r0.get('ins')))});")
    elif pt == 'package':
        sheet = pk_by_code.get(code)
        rate = None
        if sheet:
            rates = [p['rate'] for p in sheet['people'] if p['rate'] is not None]
            if not rates:
                flag(code, '시트에 커미션율이 비어 있음 → 순이익 0원으로 보임, 커미션율 입력 필요')
            else:
                rate = rates[0]
                if len(set(rates)) > 1:
                    flag(code, f'사람마다 커미션율이 다름 {sorted(set(rates))} → 첫 값 {rate}% 사용')
        else:
            flag(code, '패키지 시트에서 이 예약을 못 찾음 (커미션율 없음)')
        B(f"insert into package_details (booking_id, supplier_ref, commission_rate) values ({ref},{q((sheet or {}).get('ref') or (m_ref.group(1) if m_ref else None))},{q(rate)});")
    elif pt == 'group':
        fm = re.search(r'(\d+)\s*\+\s*(\d+)', title)
        B(f"insert into group_details (booking_id, free_pax, leader_name) values ({ref},{fm.group(2) if fm else 0},"
          f"{q(re.search(r'/\s*(\S+)\s*인솔', title).group(1) if re.search(r'/\s*(\S+)\s*인솔', title) else None)});")

    # 여행자 명단
    order = 0
    def tr(role, ko, en, phone, ptype='ADT', pc=False, price=None, fuel=None):
        global order
        B(f"insert into travelers (booking_id,role,name_ko,name_en,phone,pax_type,passport_checked,price,fuel_surcharge,sort_order) values "
          f"({ref},{q(role)},{q(ko)},{q(en)},{q(phone)},{q(ptype)},{q(bool(pc))},{q(price)},{q(fuel)},{order});")
        order += 1
    if pt == 'honeymoon':
        tl = sorted(trav[r0['id']], key=lambda t: (not t.get('pr'), t.get('role') != 'groom'))
        if tl:
            for t in tl:
                role = t.get('role') if t.get('role') in ('groom', 'bride') else 'member'
                tr(role, t.get('fn'), t.get('en'), t.get('ph'), 'ADT', t.get('pc'))
        else:
            if r0.get('gn'): tr('groom', r0['gn'], None, r0.get('gp'), pc=r0.get('gpc'))
            if r0.get('bn'): tr('bride', r0['bn'], None, r0.get('bp'), pc=r0.get('bpc'))
    elif pt == 'package':
        sheet = pk_by_code.get(code)
        if sheet and sheet['people']:
            for i, p in enumerate(sheet['people']):
                tr('lead' if i == 0 else 'member', p['name'], None, None, price=p['price'], fuel=p['fuel'])
            if len(sheet['people']) != (r0.get('n') or 0):
                flag(code, f"인원 {r0.get('n')}명인데 시트 명단은 {len(sheet['people'])}명")
        else:
            for i, n in enumerate([x.strip() for x in (r0.get('cn') or '').split('외') if x.strip()]):
                tr('lead' if i == 0 else 'member', n, None, None)
    elif pt == 'air':
        for i, r in enumerate(rows):
            en = r.get('cn')
            ko = None
            km = re.search(r'\(([가-힣]+)\)', en or '')
            if km:
                ko = km.group(1)
            ptype = 'CHD' if 'CHD' in (en or '') else 'INF' if 'INF' in (en or '') else 'ADT'
            tr('lead' if i == 0 else 'member', ko, en, r.get('cp'), ptype)
    elif pt == 'group':
        tr('lead', r0.get('cn'), None, r0.get('cp'))

    # 항공 구간
    seen = set()
    for rid in ids:
        for a in airs[rid]:
            k = (a.get('pnr'), a.get('al'), a.get('st'))
            if k in seen:
                continue
            seen.add(k)
            ik = partner(a.get('is'), 'air_issuer')
            route = '-'.join(x for x in [a.get('da'), a.get('aa')] if x) or None
            B(f"insert into flight_segments (booking_id,kind,airline,route,pnr,ticket_limit,issuer_id,ticketed) values ({ref},"
              f"{q('domestic' if a.get('st') == 'domestic' else 'international')},{q(a.get('al'))},{q(route)},{q(a.get('pnr'))},"
              f"{q((a.get('tl') or '')[:10] or None)},"
              + (f"(select id from partners where name={q(ik[0])} and kind='air_issuer')" if ik else 'null')
              + f",{q(bool(a.get('tk')))});")
    if pt == 'air' and not seen:
        m = re.search(r'PNR\s*(\S+)\s*/\s*항공사\s*(\S+)', r0.get('memo', ''))
        ik = partner(r0.get('pn'), 'air_issuer')
        B(f"insert into flight_segments (booking_id,kind,airline,route,pnr,issuer_id,ticketed) values ({ref},'international',"
          f"{q(m.group(2) if m else None)},{q(r0['t'])},{q(m.group(1) if m else None)},"
          + (f"(select id from partners where name={q(ik[0])} and kind='air_issuer')" if ik else 'null')
          + f",{q(status != 'contracted')});")

    if code in SHEET_MONEY:
        h = hm_row(r0)
        flag(code, '운영센터의 입금·지출 줄이 다른 예약과 섞여 있어(입금이 판매가의 4배) 시트 값으로 옮김')
        sr = h['raw']
        pays[ids[0]] = [{'ty': k, 'm': ('card' if '카드' in sr[c + 1] else 'transfer'), 'a': int(won(sr[c + 2])),
                         'n': '시트에서 옮김', 'd': None}
                        for k, c in (('deposit', 36), ('interim', 39), ('interim', 42), ('balance', 45)) if won(sr[c + 2])]
        exps[ids[0]] = [{'ty': t, 'v': (sr[vc] if vc else None), 'a': int(won(sr[c])), 'n': n}
                        for t, c, vc, n in (('land', 50, 48, None), ('land', 53, 48, None), ('international_air', 58, 55, None),
                                            ('international_air', 59, None, '중간구간항공'), ('insurance', 60, None, None),
                                            ('other', 61, None, '여행가방'), ('hotel', 62, None, None), ('hotel', 63, None, '인천호텔'),
                                            ('other', 64, None, '앨범'), ('other', 65, None, '기타'), ('other', 66, None, '액자'))
                        if won(sr[c])]
    # 입금
    psum = 0
    for rid in ids:
        for p in pays[rid]:
            psum += p['a']
            B(f"insert into payments_in (booking_id,kind,paid_on,method,amount,memo) values ({ref},{q(PAY_KIND.get(p.get('ty'), 'extra'))},"
              f"{q(p.get('d'))},{q(METHOD.get(p.get('m')))},{q(p['a'])},{q(p.get('n'))});")
    # 지출
    esum = 0
    for rid in ids:
        for e in exps[rid]:
            esum += e['a']
            cat, kind = EXP_KIND.get(e.get('ty'), ('other', 'other'))
            vk = partner(e.get('v'), kind)
            note = e.get('n') or ''
            if e.get('ty') == 'domestic_air':
                note = ('국내항공 ' + note).strip()
            if e.get('ty') == 'gift':
                note = ('사은품 ' + note).strip()
            B(f"insert into expenses (booking_id,category,partner_id,paid_on,method,amount,memo) values ({ref},{q(cat)},"
              + (f"(select id from partners where name={q(vk[0])} and kind={q(vk[1])})" if vk else 'null')
              + f",{q(e.get('d'))},{q(METHOD.get(e.get('m')))},{q(e['a'])},{q(note)});")

    # 할 일: 이미 끝난 예약은 전부 완료, 진행 중인 예약은 시트 체크박스대로 완료
    if status in ('settled', 'departed'):
        B(f"update tasks set done_at = now() where booking_id = {ref} and done_at is null;")
        if status == 'departed':
            B(f"update tasks set done_at = null where booking_id = {ref} and rule_code = 'settlement';")
    else:
        done = []
        if r0.get('bnd'): done.append('balance_notice')
        if r0.get('fcd'): done.append('final_check')
        if r0.get('ins'): done.append('insurance')
        if r0.get('g'): done.append('gift')
        if r0.get('bnd2'): done.append('briefing')
        if r0.get('tk'): done.append('ticket_limit')
        if r0.get('rc'): done.append('reconfirm')
        if r0.get('prd'): done.append('land_payment')
        if r0.get('gpc') and (r0.get('bpc') or pt != 'honeymoon'): done.append('passport')
        if cd is None: done.append('passport') if 'passport' not in done else None
        if done:
            B(f"update tasks set done_at = now() where booking_id = {ref} and rule_code in ({','.join(q(x) for x in done)});")

    # 취소 마감일이 이미 지난 예약은 '취소 마감 확인'을 끝난 것으로
    if status not in ('settled', 'departed'):
        B(f"update tasks set done_at = now() where booking_id = {ref} and rule_code = 'cancel_deadline' and due_on < current_date and done_at is null;")

    # ---- 검수: 시트 값과 비교 ----
    report['counts'][pt] += 1
    if pt == 'honeymoon':
        h = hm_row(r0) or {}
        mine = psum - esum
        report['hm_compare'].append({'code': code, 'sheet_net': h.get('net'), 'mine': mine,
                                     'sheet_sale': h.get('sale'), 'paid': psum, 'sheet_exp': h.get('exp'), 'exp': esum})
        if code not in CANCELLED and total and psum > total:
            flag(code, f"받은 돈({psum:,})이 판매가({total:,})보다 {psum - total:,}원 많음 → 추가금·중복 입금 확인 필요")
        if code not in CANCELLED and h.get('sale'):
            if h['sale'] != total:
                flag(code, f"판매금액이 시트({int(h['sale']):,})와 운영센터({total:,})가 다름 → 운영센터 값으로 옮김")
            if (h.get('exp') or 0) != esum:
                flag(code, f"지출 합계가 시트({int(h.get('exp') or 0):,})와 운영센터({esum:,})가 다름 → 운영센터 지출 내역대로 옮김")
    elif pt == 'package':
        sheet = pk_by_code.get(code)
        if sheet:
            com = sum((int(p['price'] * (p['rate'] or 0) / 100 / 10) * 10) for p in sheet['people'] if p['price'])
            report['pk_compare'].append({'code': code, 'sheet_net': sheet['net'], 'mine': com})

# 같은 패키지 예약번호가 두 번 나오는지
refs = collections.defaultdict(list)
for r in res:
    m = re.search(r'예약번호\s*(\d+)', r.get('memo', ''))
    if m:
        refs[m.group(1)].append(r['c'])
for k, v in refs.items():
    if len(v) > 1:
        flag(', '.join(v), f'패키지 예약번호 {k}가 두 줄에 중복 (같은 예약을 두 번 적었을 가능성)')

W('-- 거래처')
for (name, kind) in partners:
    W(f"insert into partners (name, kind) values ({q(name)},{q(kind)}) on conflict (name, kind) do nothing;")
out.extend(body)
W('commit;')
open(f'{D}/import.sql', 'w', encoding='utf-8').write('\n'.join(out) + '\n')

report['issues'] = issues
report['partners'] = len(partners)
report['bookings'] = len(groups)
json.dump(report, open(f'{D}/report.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
print('dup dropped', dict(DUP_DROPPED)); print('bookings', len(groups), dict(report['counts']), 'partners', len(partners), 'issues', len(issues))

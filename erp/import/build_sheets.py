"""
[지난 예약 2차] 예전 구글시트 파일에만 있는 예약을 새 DB로 옮기는 SQL을 만든다.
  - 2023년 예약 현황: 허니문(2023 출발분), 해외패키지, 해외 항공권, 23년 하반기 국내/외단체
  - 2024년 예약 현황: 해외패키지(2024 출발 + 운영센터에 없는 2025 출발), 해외 항공권, 24년 상반기 국내/외단체
  - 2024~2025 허니문은 운영센터 기록(build_history.py)으로 이미 옮김 → 여기선 안 함
  - 2023년 항공 VI

입력 (자료 폴더)
  hm23.json  : '2023년 허니문 예약현황' get_values 결과
  y2023.json : 2023 파일의 패키지·항공권·단체 탭 (grid2vals.py 로 바꾼 것)
  y2024.json : 2024 파일의 패키지·항공권·단체 탭
  ../src.json, ../pk_sheet.json : 운영센터 2024~2025 예약 / 2026 시트 패키지 탭 (중복 확인용)
출력: import2.sql, report2.json

사용: python3 -I build_sheets.py <자료 폴더>
"""
import json, re, sys, collections, datetime

D = sys.argv[1]
TODAY = datetime.date(2026, 12, 6)
hm23 = json.load(open(f'{D}/hm23.json', encoding='utf-8'))['values']
y23 = json.load(open(f'{D}/y2023.json', encoding='utf-8'))
y24 = json.load(open(f'{D}/y2024.json', encoding='utf-8'))
ops = json.load(open(f'{D}/../src.json', encoding='utf-8'))
pk26 = json.load(open(f'{D}/../pk_sheet.json', encoding='utf-8'))['values']


def q(v):
    if v is None or v == '':
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return str(int(v)) if float(v).is_integer() else str(v)
    return "'" + str(v).replace("'", "''") + "'"


def won(s):
    s = (s or '').replace('₩', '').replace(',', '').strip()
    if not s or s in ('-',):
        return None
    neg = s.startswith('-')
    try:
        n = float(s.lstrip('-'))
    except ValueError:
        return None
    return -n if neg else n


def md(s):
    """'1/7', '01/07' → (1, 7)"""
    m = re.fullmatch(r'\s*(\d{1,2})\s*/\s*(\d{1,2})\s*', s or '')
    if not m:
        return None
    mo, da = int(m.group(1)), int(m.group(2))
    return (mo, da) if 1 <= mo <= 12 and 1 <= da <= 31 else None


def mkdate(y, mo, da):
    try:
        return datetime.date(y, mo, da)
    except ValueError:
        return datetime.date(y, mo, 28)


def near(s, base, before=400, after=150):
    """연도 없는 날짜를 기준일(출발일) 가까운 해로"""
    p = md(s)
    if not p or not base:
        return None
    best = None
    for y in (base.year - 1, base.year, base.year + 1):
        d = mkdate(y, *p)
        if base - datetime.timedelta(days=before) <= d <= base + datetime.timedelta(days=after):
            if best is None or abs((d - base).days) < abs((best - base).days):
                best = d
    return best


def method(s):
    s = s or ''
    if '카드' in s:
        return 'card'
    if '현금' in s:
        return 'cash'
    if any(k in s for k in ('입금', '이체', '송금')):
        return 'transfer'
    return None


issues = []
def flag(code, msg):
    issues.append({'예약': code, '내용': msg})

partners = collections.OrderedDict()
def partner(name, kind):
    name = (name or '').strip()
    if not name or name in ('-', 'x', 'X'):
        return None
    partners[(name, kind)] = True
    return f"(select id from partners where name={q(name)} and kind={q(kind)})"

PREFIX = {'honeymoon': 'HM', 'package': 'PK', 'air': 'AIR', 'group': 'GRP'}
# 1차(build_history.py)에서 이미 쓴 번호 다음부터
seq = collections.Counter({('package', 2025): 45, ('group', 2025): 2})
bookings = []   # dict 들

def new_booking(pt, dd, **kw):
    seq[(pt, dd.year)] += 1
    b = dict(pt=pt, dd=dd, code=f"{PREFIX[pt]}-{dd.year}-{seq[(pt, dd.year)]:04d}", trav=[], pays=[], exps=[], segs=[],
             detail={}, memo='', status='settled')
    b.update(kw)
    bookings.append(b)
    return b


# =====================================================================
# 1. 2023 허니문 (2023 파일, 출발이 2023년인 줄만 — 뒤쪽 2024 줄은 운영센터 기록으로 이미 옮김)
# =====================================================================
year, prevm = 2023, 0
for i, r in enumerate(hm23[3:], start=4):
    r = r + [''] * (80 - len(r))
    if not (r[15].strip() or r[16].strip()):
        continue
    p = md(r[10])
    if p:
        if prevm and p[0] < prevm - 5:
            year += 1
        prevm = p[0]
    if year != 2023:
        continue
    if not p:
        flag(f'2023 허니문 {i}행', f'출발일이 비어 있어 옮기지 않음 ({r[15]} · {r[16]})')
        continue
    dd = mkdate(2023, *p)
    rp = md(r[11])
    rd = mkdate(dd.year + (1 if rp and rp[0] < p[0] else 0), *rp) if rp else None
    sale = won(r[38])
    net = won(r[73])
    cancel = '취소' in (r[74] + r[4] + r[5])
    nights = re.match(r'\s*(\d+)\s*박', r[5] or r[4] or '')
    title = r[4].strip() or '허니문'
    region = re.split(r'[\s(]', title)[0] if title else None
    b = new_booking('honeymoon', dd, rd=rd, title=title, region=region, route=r[1].strip() or None,
                    pn=partner(r[3], 'land'), m=r[14].strip() or None, cd=near(r[20], dd, 400, 1),
                    fc=near(r[24], dd, 400, 1), nights=int(nights.group(1)) if nights else None, pax=2,
                    pp=won(r[22]), aa=won(r[36]) or 0, fx=won(r[37]) or 0, total=sale,
                    src=('2023년 허니문 예약현황', i), sheet_net=net, sheet_exp=won(r[71]))
    if cancel:
        b['status'] = 'cancelled'
    if r[74].strip() and not re.fullmatch(r'\d+', r[74].strip()):
        b['memo'] = r[74].strip()
    if won(r[39]):
        b['memo'] = (b['memo'] + f" 할인 {int(won(r[39])):,}원").strip()
    if r[15].strip():
        b['trav'].append(dict(role='groom', ko=r[15].strip(), phone=r[17].strip() or None, pc=r[25] == 'TRUE'))
    if r[16].strip():
        b['trav'].append(dict(role='bride', ko=r[16].strip(), phone=r[18].strip() or None, pc=r[26] == 'TRUE'))
    b['detail'] = dict(insurance_done=r[8] == 'TRUE')
    if r[29].strip():
        b['segs'].append(dict(kind='international', pnr=r[29].strip(), ticketed='OK' in r[31].upper() or r[31].strip() == '',
                              issuer=r[32].strip()))
    if r[33].strip():
        b['segs'].append(dict(kind='domestic', pnr=r[33].strip(), ticketed=True, issuer=r[35].strip()))
    for kind, c in (('deposit', 41), ('interim', 44), ('interim', 47), ('balance', 50)):
        a = won(r[c + 2])
        if a:
            b['pays'].append(dict(kind=kind, d=near(r[c], dd), m=method(r[c + 1]), a=a))
    land = won(r[55])
    if land:
        b['exps'].append(dict(cat='land', pn=partner(r[53], 'land'), d=near(r[54], dd), a=land, memo=r[56].strip() or None))
    air = won(r[60])
    if air:
        b['exps'].append(dict(cat='air', pn=partner(r[57], 'air_issuer'), d=near(r[58], dd), m=method(r[59]), a=air))
    for cat, c, memo in (('middle_air', 61, None), ('insurance', 62, None), ('other', 63, '상품권'), ('luggage', 64, None),
                         ('local_hotel', 65, None), ('incheon_hotel', 66, None), ('album', 67, None), ('other', 68, '기타'),
                         ('frame', 69, None)):
        a = won(r[c])
        if a:
            b['exps'].append(dict(cat=cat, a=a, memo=memo))


# =====================================================================
# 2. 해외패키지 (2023 파일 / 2024 파일)
# =====================================================================
# 운영센터에 이미 있는 2025 패키지: 시트 예약번호·대표자 이름으로 확인
ops_refs, ops_names = set(), set()
ops_pk = {r['c'] for r in ops['res'] if r['pt'] == 'package'}
for row in pk26[2:]:
    row = row + [''] * 31
    if row[30].strip() in ops_pk and row[1].strip():
        ops_refs.add(row[1].strip())
for r in ops['res']:
    if r['pt'] == 'package':
        ops_names.add((r.get('cn') or '').split('외')[0].strip())
        m = re.search(r'예약번호\s*(\d+)', r.get('memo') or '')
        if m:
            ops_refs.add(m.group(1))


def packages(rows, start_year, label):
    year, prevm, cur = start_year, 0, None
    for i, r in enumerate(rows[1:], start=2):
        r = r + [''] * (21 - len(r))
        p = md(r[4])
        if p:                                   # 출발일이 있으면 새 예약
            if prevm and p[0] < prevm - 5:
                year += 1
            prevm = p[0]
            dd = mkdate(year, *p)
            ref = r[1].strip()
            sup = None
            if ref and not re.fullmatch(r'\d+', ref):
                sup, ref = ref, None            # 'CC트래블' 처럼 거래처 이름이 적힌 칸
            lead = r[7].strip()
            if year >= 2025 and (ref in ops_refs or lead in ops_names):
                cur = None                      # 운영센터 기록으로 이미 옮김
                continue
            title = r[2].replace('\t', ' ').replace('\r', ' ').strip() or '해외패키지'
            cur = new_booking('package', dd, rd=None, title=re.sub(r'\s+', ' ', title), region=None, route=None,
                              pn=partner(sup or '모두투어', 'land' if sup else 'other'), m=r[6].strip() or None,
                              cd=near(r[3], dd, 400, 1), fc=None, nights=None, pax=0,
                              pp=None, aa=0, fx=won(r[10]) or 0, total=won(r[17]) or won(r[11]),
                              src=(label, i), sheet_net=won(r[19]), sheet_exp=won(r[18]), ref=ref)
            if year >= 2025:
                flag(cur['code'], f'{label}에만 있는 2025년 출발 패키지 (운영센터에 없음) → 금액·순이익이 정산 전 값일 수 있음')
            # 계약금 / 잔금
            dep, bal = won(r[13]), won(r[15])
            if dep:
                cur['pays'].append(dict(kind='deposit', d=near(r[12], dd), m=method(r[14]) or method(r[12]), a=dep))
            if bal:
                cur['pays'].append(dict(kind='balance', d=near(r[14], dd), m=method(r[14]), a=bal))
        elif cur is not None:
            # 같은 예약의 다음 사람 줄 (추가 입금이 적힌 줄도 있음)
            if r[2].strip() and not r[7].strip():
                cur['memo'] = (cur['memo'] + ' ' + r[2].strip()).strip()
            a = won(r[13])
            if a:
                cur['pays'].append(dict(kind='interim', d=near(r[12], cur['dd']), m=method(r[14]), a=a))
            if won(r[19]) and r[19] != '-':     # 순이익이 두 줄로 나뉘어 적힌 예약
                cur['sheet_net'] = (cur['sheet_net'] or 0) + won(r[19])
            if '취소' in r[2]:
                flag(cur['code'], f'시트 메모: "{r[2].strip()}" → 인원·금액 확인 필요')
        if cur is not None and r[7].strip() and not re.fullmatch(r'\(.*\)', r[7].strip()):
            cur['trav'].append(dict(role='lead' if not cur['trav'] else 'member', ko=r[7].strip(),
                                    phone=r[8].strip() or None, price=won(r[9])))


packages(y23['2023년 해외패키지 예약현황']['values'], 2023, '2023 패키지')
packages(y24['2024년 해외패키지 예약현황']['values'], 2024, '2024 패키지')


# =====================================================================
# 3. 해외 항공권
# =====================================================================
def airs(rows, start_year, label, cols):
    # cols: ref, title, cd, dd, rd, mgr, name, phone, airline, issuer, pp, total, depd, depa, depm, bal, sale, exp, net
    cur = None
    for i, r in enumerate(rows[1:], start=2):
        r = r + [''] * (23 - len(r))
        g = {k: (r[v] if v is not None else '') for k, v in cols.items()}
        p = md(g['dd'])
        if p:
            dd = mkdate(start_year, *p)
            rp = md(g['rd'])
            cur = new_booking('air', dd, rd=mkdate(dd.year + (1 if rp and rp[0] < p[0] else 0), *rp) if rp else None,
                              title=g['title'].strip() or '항공권', region=None, route=None,
                              pn=None, m=g['mgr'].strip() or None, cd=near(g['cd'], dd, 400, 1), fc=None, nights=None,
                              pax=0, pp=None, aa=0, fx=0, total=won(g['sale']) or won(g['total']),
                              src=(label, i), sheet_net=won(g['net']), sheet_exp=won(g['exp']), ref=g['ref'].strip())
            cur['segs'].append(dict(kind='international', pnr=g['ref'].strip() or None, airline=g['airline'].strip() or None,
                                    route=cur['title'], ticketed=True, issuer=(g['issuer'] or '').strip()))
            a = won(g['depa'])
            if a:
                cur['pays'].append(dict(kind='deposit', d=near(g['depd'], dd), m=method(g['depm']), a=a))
        elif cur is not None and (g['name'].strip() or g['title'].strip()):
            if g['title'].strip() and g['ref'].strip() == (cur.get('ref') or '') and '취소' in g['title']:
                flag(cur['code'], f'시트에 "{g["title"].strip()}" 줄이 따로 있음 (순이익 {g["net"]}) → 확인 필요')
                continue
            if g['title'].strip():               # 같은 손님의 추가 항공권 (편도 등)
                cur['memo'] = (cur['memo'] + ' + ' + g['title'].strip()).strip(' +')
                cur['total'] = (cur['total'] or 0) + (won(g['total']) or 0)
                if won(g['net']):
                    cur['sheet_net'] = (cur['sheet_net'] or 0) + won(g['net'])
            a = won(g['depa'])
            if a:
                cur['pays'].append(dict(kind='interim', d=near(g['depd'], cur['dd']), m=method(g['depm']), a=a))
        if cur is not None and g['name'].strip() and g['name'].strip() not in ('x',):
            en = g['name'].strip()
            ko = en if re.search(r'[가-힣]', en) else None
            cur['trav'].append(dict(role='lead' if not cur['trav'] else 'member', ko=ko, en=None if ko else en,
                                    phone=g['phone'].strip() if re.search(r'\d{3}-\d{3,4}-\d{4}', g['phone']) else None))


airs(y23['해외 항공권 예약현황']['values'], 2023, '2023 항공권',
     dict(ref=1, title=2, cd=3, dd=4, rd=None, mgr=6, name=7, phone=8, airline=None, issuer=9, pp=10, total=12,
          depd=13, depa=14, depm=15, bal=16, sale=18, exp=19, net=20))
airs(y24['해외 항공권 예약현황']['values'], 2024, '2024 항공권',
     dict(ref=1, title=2, cd=3, dd=4, rd=5, mgr=6, name=7, phone=8, airline=9, issuer=10, pp=11, total=13,
          depd=14, depa=15, depm=16, bal=17, sale=19, exp=20, net=21))


# =====================================================================
# 4. 국내/외 단체
# =====================================================================
def groups(rows, year, label, pax_col=None):
    cur = None
    for i, r in enumerate(rows[1:], start=2):
        r = r + [''] * (21 - len(r))
        p = md(r[4])
        if p and r[2].strip():
            dd = mkdate(year, *p)
            rp = md(r[5])
            title = r[2].strip()
            pm = re.search(r'(\d+)\s*\+\s*(\d+)', title)
            pax = None
            if pax_col is not None:
                m = re.search(r'\d+', r[pax_col])
                pax = int(m.group()) if m else None
            if pax is None:
                m = re.search(r'외\s*(\d+)', r[7]) or re.search(r'(\d+)\s*명', r[7] + ' ' + title)
                pax = (int(m.group(1)) + (1 if '외' in (m.group(0)) else 0)) if m else 1
            cur = new_booking('group', dd, rd=mkdate(dd.year + (1 if rp and rp[0] < p[0] else 0), *rp) if rp else None,
                              title=title, region=None, route=None, pn=None, m=r[6].strip() or None,
                              cd=near(r[3], dd, 400, 1), fc=None, nights=None, pax=pax, pp=won(r[9]), aa=0, fx=0,
                              total=won(r[17]) or won(r[11]), src=(label, i), sheet_net=won(r[19]),
                              sheet_exp=won(r[18]), ref=r[1].strip())
            cur['detail'] = dict(free_pax=int(pm.group(2)) if pm else 0)
            cur['trav'].append(dict(role='lead', ko=re.split(r'\s*외|\d', r[7])[0].strip() or None,
                                    phone=r[8].strip() if re.search(r'\d{3}-\d{3,4}-\d{4}', r[8]) else None))
            dep, bal = won(r[13]), won(r[15])
            if dep:
                cur['pays'].append(dict(kind='deposit', d=near(r[12].split(',')[0], dd), m=method(r[14]), a=dep))
            if bal:
                cur['pays'].append(dict(kind='refund' if bal < 0 else 'balance', d=None, m=method(r[14]), a=bal))
        elif cur is not None and r[7].strip().startswith('('):
            cur['memo'] = (cur['memo'] + ' ' + r[7].strip() + ' ' + r[9].strip() + ' ' + r[11].strip()).strip()


groups(y23['23년 하반기 국내/외단체예약현황']['values'], 2023, '2023 단체')
groups(y24['24년 상반기 국내/외단체예약현황']['values'], 2024, '2024 단체', pax_col=10)


# =====================================================================
# 지출: 허니문은 항목별, 나머지는 시트 '판매가액 − 순이익' (순이익이 정답으로 맞춰지게)
# =====================================================================
for b in bookings:
    if b['pt'] == 'honeymoon':
        continue
    sale, net, exp = b.get('total'), b.get('sheet_net'), b.get('sheet_exp')
    if b['pt'] == 'package':
        base = sum(t.get('price') or 0 for t in b['trav'])
        b['pax'] = len(b['trav']) or 1
        if net is not None and base and not (b['dd'].year >= 2025 and sale and abs(net - sale) < 1):
            b['detail'] = dict(supplier_ref=b.get('ref'), commission_rate=round(net / base * 100, 2))
        else:
            b['detail'] = dict(supplier_ref=b.get('ref'), commission_rate=None)
            flag(b['code'], '시트 순이익이 비어 있거나 정산 전 값이라 순이익 0원으로 보임 → 커미션율 입력 필요')
        if exp:
            b['exps'].append(dict(cat='other', a=exp, memo='시트 지출 합계'))
        continue
    if b['pt'] == 'air':
        b['pax'] = len(b['trav']) or 1
    if sale is not None and net is not None:
        e = sale - net
        if exp is not None and abs(e - exp) > 1000:
            flag(b['code'], f'시트 지출({int(exp):,})이 판매가−순이익({int(e):,})과 다름 → 순이익에 맞춰 지출 {int(e):,}원으로 넣음')
        exp = e
    if exp:
        b['exps'].append(dict(cat='land' if b['pt'] == 'group' else 'air', a=exp, memo='시트 지출 합계'))
    if not b['pays']:
        flag(b['code'], '시트에 손님 입금 기록이 없음 → 받을 돈이 남은 것처럼 보임')


# =====================================================================
# SQL
# =====================================================================
out = []
W = out.append
W('-- 자동 생성: erp/import/build_sheets.py  (2026-12-06)')
W('-- 예전 시트 파일에만 있는 지난 예약(2023 전체, 2024 패키지·항공권·단체 등)과 2023년 항공 VI를 옮깁니다.')
W('begin;')
W("do $$ begin if exists (select 1 from bookings where booking_code like 'HM-2023-%' or booking_code like 'PK-2024-%') then "
  "raise exception '이미 옮겨진 예약이 있어요. 다시 실행하지 마세요.'; end if; "
  "if not exists (select 1 from bookings where booking_code like 'HM-2024-%') then "
  "raise exception '먼저 지난예약_2024-2025_올리기.sql 을 실행해 주세요.'; end if; end $$;")
W('-- 거래처')
for (name, kind) in partners:
    W(f"insert into partners (name, kind) values ({q(name)},{q(kind)}) on conflict (name, kind) do nothing;")

counts = collections.Counter()
for b in bookings:
    counts[(b['pt'], b['dd'].year)] += 1
    ref = f"(select id from bookings where booking_code={q(b['code'])})"
    W(f"-- {b['code']}  ({b['src'][0]} {b['src'][1]}행)")
    W("insert into bookings (booking_code,product,status,title,region,route,partner_id,staff_id,manager_name,booked_on,contracted_on,"
      "depart_on,return_on,nights,cancel_deadline,pax,price_per_person,extra_amount,fx_adjustment,total_price,memo,source_sheet,source_row) values ("
      f"{q(b['code'])},{q(b['pt'])},{q(b['status'])},{q(b['title'])},{q(b.get('region'))},{q(b.get('route'))},"
      f"{b.get('pn') or 'null'},(select id from staff where name={q(b.get('m'))} limit 1),{q(b.get('m'))},"
      f"{q(b.get('cd'))},{q(b.get('cd'))},{q(b['dd'])},{q(b.get('rd'))},{q(b.get('nights'))},{q(b.get('fc'))},"
      f"{max(1, b.get('pax') or 1)},{q(b.get('pp'))},{q(b.get('aa') or 0)},{q(b.get('fx') or 0)},{q(b.get('total'))},"
      f"{q(b['memo'] or None)},{q(b['src'][0])},{b['src'][1]});")
    dt = b['detail']
    if b['pt'] == 'honeymoon':
        W(f"insert into honeymoon_details (booking_id, insurance_done) values ({ref},{q(dt.get('insurance_done', False))});")
    elif b['pt'] == 'package':
        W(f"insert into package_details (booking_id, supplier_ref, commission_rate) values ({ref},{q(dt.get('supplier_ref'))},{q(dt.get('commission_rate'))});")
    elif b['pt'] == 'group':
        W(f"insert into group_details (booking_id, free_pax) values ({ref},{dt.get('free_pax', 0)});")
    for n, t in enumerate(b['trav']):
        W(f"insert into travelers (booking_id,role,name_ko,name_en,phone,passport_checked,price,sort_order) values ({ref},"
          f"{q(t['role'])},{q(t.get('ko'))},{q(t.get('en'))},{q(t.get('phone'))},{q(bool(t.get('pc', True)))},{q(t.get('price'))},{n});")
    for s in b['segs']:
        W(f"insert into flight_segments (booking_id,kind,airline,route,pnr,issuer_id,ticketed) values ({ref},{q(s['kind'])},"
          f"{q(s.get('airline'))},{q(s.get('route'))},{q(s.get('pnr'))},{partner(s.get('issuer'), 'air_issuer') or 'null'},{q(bool(s.get('ticketed')))});")
    for p in b['pays']:
        W(f"insert into payments_in (booking_id,kind,paid_on,method,amount,memo) values ({ref},{q(p['kind'])},{q(p.get('d'))},"
          f"{q(p.get('m'))},{q(p['a'])},'시트에서 옮김');")
    for e in b['exps']:
        W(f"insert into expenses (booking_id,category,partner_id,paid_on,method,amount,memo) values ({ref},{q(e['cat'])},"
          f"{e.get('pn') or 'null'},{q(e.get('d'))},{q(e.get('m'))},{q(e['a'])},{q(e.get('memo'))});")
    W(f"update tasks set done_at = now() where booking_id = {ref} and done_at is null;")

# 늦게 추가된 거래처(항공 발권처)도 위에서 만들도록 거래처 줄을 다시 정리
partner_sql = [f"insert into partners (name, kind) values ({q(n)},{q(k)}) on conflict (name, kind) do nothing;" for (n, k) in partners]
i0 = out.index('-- 거래처') + 1
i1 = i0
while i1 < len(out) and out[i1].startswith('insert into partners'):
    i1 += 1
out[i0:i1] = partner_sql

# 2023년 항공 VI (시트 '23년 하반기 항공VI')
vi = y23.get('vi') or []
W('-- 2023년 항공 VI (항공 VI 표가 있을 때만)')
vals = ','.join(f"(2023,{mo},{t},{v})" for mo, t, v in vi)
W("do $$ begin if to_regclass('public.air_vi_monthly') is not null then "
  f"insert into air_vi_monthly (year,month,ticket_total,vi_amount) values {vals} on conflict (year,month) do nothing; end if; end $$;")
W('commit;')
open(f'{D}/import2.sql', 'w', encoding='utf-8').write('\n'.join(out) + '\n')

rep = {'counts': {f'{k[0]} {k[1]}': v for k, v in sorted(counts.items())}, 'issues': issues,
       'compare': [dict(code=b['code'], pt=b['pt'], sale=b.get('total'), sheet_net=b.get('sheet_net'),
                        pays=sum(p['a'] for p in b['pays']), exps=sum(e['a'] for e in b['exps']),
                        status=b['status']) for b in bookings]}
json.dump(rep, open(f'{D}/report2.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
print(len(bookings), rep['counts'], 'partners', len(partners), 'issues', len(issues))

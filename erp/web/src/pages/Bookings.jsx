import { useEffect, useMemo, useState } from 'react'
import { supabase, PRODUCT, STATUS, won, md } from '../lib.js'
import { useColWidths } from '../colwidth.jsx'
import { useRouteOptions } from '../routeopts.jsx'

// 목록 칸: 키, 제목, 기본 너비(px), 정렬
const COLS = [
  ['code', '예약번호', 120], ['cust', '고객명', 140], ['route', '경로', 90], ['product', '상품', 80], ['status', '상태', 60],
  ['title', '상품명', 300], ['dday', 'D-DAY', 72, 'dd'], ['dates', '출발~도착', 110], ['staff', '담당', 70], ['pax', '인원', 50],
  ['sale', '판매가', 115, 'num'], ['recv', '미수금', 115, 'num'], ['profit', '순이익', 115, 'num'],
]
// 고객 이름 만들기: 허니문은 신랑·신부, 그 외는 대표자(첫 사람) + 외 N명
const ROLE_ORDER = { groom: 0, bride: 1, lead: 2, leader: 3, member: 4 }
const custName = (list) => {
  if (!list?.length) return ''
  const l = [...list].sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.sort_order - b.sort_order)
  const nm = (t) => t.name_ko || t.name_en || ''
  const couple = l.filter((t) => t.role === 'groom' || t.role === 'bride').map(nm).filter(Boolean)
  if (couple.length) return couple.join('·') + (l.length > couple.length ? ` 외 ${l.length - couple.length}명` : '')
  const named = l.map(nm).filter(Boolean)
  return named.length ? named[0] + (l.length > 1 ? ` 외 ${l.length - 1}명` : '') : ''
}

// 시즌(허니문 실무 기준, 출발월로 나눔). 겨울은 해를 넘기므로 12월이 속한 해로 묶음
const SEASONS = [
  { k: 'w', name: '겨울 비수기', months: '12~3월', tag: '비수기' },
  { k: 'sp', name: '봄 웨딩시즌', months: '4~6월', tag: '성수기' },
  { k: 'su', name: '여름 휴가철', months: '7~8월', tag: '항공 성수기' },
  { k: 'fa', name: '가을 웨딩시즌', months: '9~11월', tag: '성수기' },
]
const seasonOf = (d) => {
  const y = +d.slice(0, 4), m = +d.slice(5, 7)
  if (m === 12) return [y, 0]
  if (m <= 3) return [y - 1, 0]
  return [y, m <= 6 ? 1 : m <= 8 ? 2 : 3]
}
const groupKey = (view, d) => {
  if (!d) return ['zz', '출발일 없음', '']
  if (view === 'year') return [d.slice(0, 4), `${d.slice(0, 4)}년`, '']
  if (view === 'month') return [d.slice(0, 7), `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월`, '']
  const [y, i] = seasonOf(d), s = SEASONS[i]
  return [`${y}-${i}`, `${i === 0 ? `${y}~${String(y + 1).slice(2)}` : y}년 ${s.name}`, `${s.months} · ${s.tag}`]
}
// 오늘 날짜는 한국시간 기준 (컴퓨터 시계가 다른 나라여도 같게)
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
const today = kstToday()
// D-DAY: 출발 전 D-n / 출발 당일 D-DAY / 출발~도착 사이 여행중 / 도착 후·취소는 비움
const dayNo = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5
const dday = (r, t) => {
  if (r.status === 'cancelled' || !r.depart_on) return null
  const n = dayNo(r.depart_on) - dayNo(t)
  if (n > 0) return { text: `D-${n}`, cls: n <= 7 ? 'dd-soon' : n <= 30 ? 'dd-near' : 'dd-far' }
  if (n === 0) return { text: 'D-DAY', cls: 'dd-today' }
  if (t <= (r.return_on || r.depart_on)) return { text: '여행중', cls: 'dd-trip' }
  return null
}
const VIEWS = [['month', '월별'], ['season', '시즌별'], ['year', '년도별'], ['list', '그냥 목록']]

// 한 번 눌러 고르는 버튼 줄 (맨 앞 '전체' = 거르지 않음, 고른 버튼은 주황)
function Pick({ label, value, set, items, title }) {
  return (
    <div className="pick" title={title}>
      <span className="muted">{label}</span>
      <div className="seg wrap">
        <button className={!value ? 'on' : ''} onClick={() => set('')}>전체</button>
        {items.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => set(value === k ? '' : k)}>{l}</button>)}
      </div>
    </div>
  )
}

// 2. 예약 목록: 골라 보기, 찾기, 엑셀(CSV) 내려받기
export default function Bookings() {
  const [rows, setRows] = useState([])
  // 고른 거르기(상품·상태·년도·경로)는 이 컴퓨터에 기억해 두었다가 다음에 그대로 보여 줌
  const saved = (() => { try { return JSON.parse(localStorage.getItem('bk-filters')) || {} } catch { return {} } })()
  const [product, setProduct] = useState(saved.product || '')
  const [status, setStatus] = useState(saved.status || '')
  const [month, setMonth] = useState('')
  const [q, setQ] = useState('')
  const [route, setRoute] = useState(saved.route || '')
  const routeOpts = useRouteOptions()
  const [view, setView] = useState(localStorage.getItem('bk-view') || 'month')
  const [year, setYear] = useState(saved.year || '')
  useEffect(() => { localStorage.setItem('bk-filters', JSON.stringify({ product, status, year, route })) }, [product, status, year, route])
  const filtered = product || status || year || route
  const [newest, setNewest] = useState(localStorage.getItem('bk-newest') !== '0')
  const [open, setOpen] = useState({})
  // 화면을 켜 둔 채 자정이 지나면 D-DAY가 하루 바뀌도록 1분마다 날짜 확인
  const [now, setNow] = useState(kstToday)
  useEffect(() => { const t = setInterval(() => setNow(kstToday()), 60e3); return () => clearInterval(t) }, [])
  useEffect(() => { localStorage.setItem('bk-view', view); setOpen({}) }, [view])
  useEffect(() => { localStorage.setItem('bk-newest', newest ? '1' : '0') }, [newest])

  useEffect(() => {
    let query = supabase.from('booking_summary').select('*').order('depart_on', { ascending: true })
    if (product) query = query.eq('product', product)
    if (status) query = query.eq('status', status)
    if (year && !month) query = query.gte('depart_on', `${year}-01-01`).lte('depart_on', `${year}-12-31`)
    if (month) {
      const [y, m] = month.split('-').map(Number)
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
      query = query.gte('depart_on', `${month}-01`).lte('depart_on', end)
    }
    query.then(({ data }) => setRows(data || []))
  }, [product, status, month, year])

  // 고객 이름: 보이는 예약들의 명단을 100건씩 나눠 가져옴
  const [names, setNames] = useState({})
  useEffect(() => {
    const ids = rows.map((r) => r.id).filter((id) => !(id in names))
    if (!ids.length) return
    let stop = false
    ;(async () => {
      const got = {}
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100)
        const { data } = await supabase.from('travelers').select('booking_id,role,name_ko,name_en,sort_order').in('booking_id', part)
        const by = {}
        for (const t of data || []) (by[t.booking_id] ||= []).push(t)
        for (const id of part) got[id] = custName(by[id])
      }
      if (!stop) setNames((n) => ({ ...n, ...got }))
    })()
    return () => { stop = true }
  }, [rows])
  const cw = useColWidths('bk-colw', COLS)

  // 이름·전화·예약번호·상품명으로 찾기 (명단까지)
  const [hits, setHits] = useState(null)
  useEffect(() => {
    if (!q.trim()) return setHits(null)
    const t = setTimeout(async () => {
      const like = `%${q.trim()}%`
      const { data } = await supabase.from('travelers').select('booking_id')
        .or(`name_ko.ilike.${like},name_en.ilike.${like},phone.ilike.${like}`)
      setHits(new Set((data || []).map((r) => r.booking_id)))
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  // 경로 골라 보기: 목록 이름 / 목록에 없는 경로(직접입력) / 비어 있음
  const routeOk = (r) => !route || (route === '__other__' ? !!r.route && !routeOpts.includes(r.route)
    : route === '__none__' ? !r.route : r.route === route)
  const shown = rows.filter((r) => routeOk(r) && (!q.trim() || hits?.has(r.id)
    || r.booking_code?.includes(q.trim()) || r.title?.includes(q.trim()) || r.route?.includes(q.trim())))

  // 묶음 만들기: 묶음 안은 출발일 순, 묶음 순서는 오래된 먼저/최근 먼저
  const groups = useMemo(() => {
    if (view === 'list') return null
    const m = new Map()
    for (const r of shown) {
      const [k, label, sub] = groupKey(view, r.depart_on)
      if (!m.has(k)) m.set(k, { k, label, sub, rows: [], last: r.depart_on || '' })
      const g = m.get(k); g.rows.push(r); if ((r.depart_on || '') > g.last) g.last = r.depart_on || ''
    }
    const list = [...m.values()].sort((a, b) => a.k.localeCompare(b.k))
    return newest ? list.reverse() : list
  }, [shown, view, newest])
  // 처음엔 지금·앞으로 출발하는 묶음만 펼침 (지난 묶음은 접어 둠)
  const isOpen = (g) => open[g.k] ?? (g.last >= today.slice(0, view === 'year' ? 4 : 7) || g.k === 'zz' || groups.length <= 3)
  const toggle = (g) => setOpen((o) => ({ ...o, [g.k]: !isOpen(g) }))
  const setAll = (v) => setOpen(Object.fromEntries((groups || []).map((g) => [g.k, v])))
  const sum = (l, k) => l.reduce((a, r) => a + Number(r[k] || 0), 0)
  const yearsList = Array.from({ length: new Date().getFullYear() - 2023 + 2 }, (_, i) => 2023 + i).reverse()

  const Line = ({ r }) => { const dd = dday(r, now); return (
    <tr onClick={() => (location.hash = `booking/${r.id}`)} className={`click ${r.status === 'cancelled' ? 'dim' : ''}`}>
      <td>{r.booking_code}</td><td className="cust" title={names[r.id]}>{names[r.id]}</td><td title={r.route}>{r.route}</td>
      <td>{PRODUCT[r.product]}</td><td>{STATUS[r.status]}</td><td title={r.title}>{r.title}</td>
      <td className="dd">{dd && <span className={`dd-tag ${dd.cls}`}>{dd.text}</span>}</td>
      <td>{md(r.depart_on)}~{md(r.return_on)}</td><td>{r.staff_name}</td><td>{r.pax}</td>
      <td className="num">{won(r.sale_total)}</td>
      <td className={`num ${r.receivable > 0 ? 'error' : ''}`}>{won(r.receivable)}</td>
      <td className="num">{won(r.profit)}</td>
    </tr>
  ) }

  const csv = () => {
    const head = ['예약번호', '고객명', '경로', '상품', '상태', '상품명', '출발', '도착', '담당', '인원', '판매가', '입금', '지출', '미수금', '순이익']
    const lines = shown.map((r) => [r.booking_code, names[r.id], r.route, PRODUCT[r.product], STATUS[r.status], r.title, r.depart_on, r.return_on,
      r.staff_name, r.pax, r.sale_total, r.paid_total, r.expense_total, r.receivable, r.profit]
      .map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
    const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '예약목록.csv'; a.click()
  }

  return (
    <section>
      <div className="row">
        <h2>예약 목록</h2>
        <input type="month" value={month} onChange={(e) => { setMonth(e.target.value); if (e.target.value) setYear('') }} title="한 달만 보기 (고르면 년도 거르기는 풀려요)" />
        <input placeholder="이름·전화·예약번호 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        {(filtered || month) && <button className="clear-btn" onClick={() => { setProduct(''); setStatus(''); setYear(''); setRoute(''); setMonth('') }}>✕ 거르기 모두 풀기</button>}
        <span className="spacer" />
        <button onClick={csv}>엑셀로 받기</button>
      </div>
      <div className="filter-bar">
        <Pick label="상품" value={product} set={setProduct} items={Object.entries(PRODUCT)} />
        <Pick label="상태" value={status} set={setStatus} items={Object.entries(STATUS)} />
        <Pick label="년도" value={year} set={(v) => { setYear(v); setMonth('') }} items={yearsList.map((y) => [String(y), `${y}`])} />
        <Pick label="경로" value={route} set={setRoute} title="손님이 어디서 왔는지(웨딩홀·플래너 등)"
          items={[...routeOpts.map((o) => [o, o]), ['__other__', '그 밖의 경로'], ['__none__', '비어 있음']]} />
      </div>
      <div className="row view-bar">
        <span className="muted">보기</span>
        <div className="seg">
          {VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
        </div>
        {view !== 'list' && <>
          <div className="seg">
            <button className={!newest ? 'on' : ''} onClick={() => setNewest(false)}>오래된 먼저</button>
            <button className={newest ? 'on' : ''} onClick={() => setNewest(true)}>최근 먼저</button>
          </div>
          <button onClick={() => setAll(true)}>모두 펼치기</button>
          <button onClick={() => setAll(false)}>모두 접기</button>
        </>}
        <span className="spacer" />
        <button onClick={cw.reset} disabled={!cw.changed} title="끌어서 바꾼 칸 너비를 처음 모양으로 되돌려요">칸 너비 원래대로</button>
        {view === 'season' && <span className="muted small">겨울 12~3월 비수기 · 봄 4~6월 성수기 · 여름 7~8월 휴가철 · 가을 9~11월 성수기</span>}
      </div>
      <div className="card">
        <p className="muted small col-tip">칸 제목 사이의 경계선을 마우스로 끌면 칸을 넓히거나 줄일 수 있어요. 바꾼 너비는 이 컴퓨터에 기억돼요.</p>
        <div className="tbl-scroll">
        <table className="fit-cols" style={cw.tableStyle}>
          {cw.colgroup}
          {cw.head}
          {!groups && <tbody>{shown.map((r) => <Line key={r.id} r={r} />)}</tbody>}
          {groups && groups.map((g) => {
            const live = g.rows.filter((r) => r.status !== 'cancelled'), o = isOpen(g)
            return (
              <tbody key={g.k} className="grp">
                <tr className="grp-head" onClick={() => toggle(g)}>
                  <td colSpan={7}><span className="caret">{o ? '▾' : '▸'}</span> <b>{g.label}</b> {g.sub && <small className="muted">{g.sub}</small>}
                    <small className="cnt">{live.length}건{g.rows.length > live.length ? ` (+취소 ${g.rows.length - live.length})` : ''}</small></td>
                  <td colSpan={2} className="muted small">{Object.entries(PRODUCT).map(([k, v]) => { const c = live.filter((r) => r.product === k).length; return c ? `${v} ${c}` : null }).filter(Boolean).join(' · ')}</td>
                  <td>{sum(live, 'pax')}</td>
                  <td className="num">{won(sum(live, 'sale_total'))}</td>
                  <td className={`num ${sum(live, 'receivable') > 0 ? 'error' : ''}`}>{won(sum(live, 'receivable'))}</td>
                  <td className="num">{won(sum(g.rows, 'profit'))}</td>
                </tr>
                {o && g.rows.map((r) => <Line key={r.id} r={r} />)}
              </tbody>
            )
          })}
        </table>
        </div>
        <p className="muted">{shown.length}건{groups ? ` · ${groups.length}묶음 · 묶음 줄을 누르면 접고 펼쳐요 (합계는 취소 제외, 순이익은 취소 수수료 포함)` : ''}</p>
      </div>
    </section>
  )
}

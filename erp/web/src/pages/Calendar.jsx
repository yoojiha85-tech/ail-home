import { useEffect, useMemo, useState } from 'react'
import { supabase, PRODUCT, STATUS, won, md } from '../lib.js'

// 출발 캘린더: 예약의 출발일을 달력 칸에 붙여 보여줌 (예약을 고치면 자동으로 바뀜)
const PRODUCT_COLOR = { honeymoon: '#257de0', package: '#00b894', air: '#f2a600', group: '#f47230', fit: '#6a4ce2' }
const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const todayStr = ymd(new Date())
const daysTo = (d) => Math.round((new Date(d) - new Date(todayStr)) / 864e5)

// 카드에 보일 이름: 허니문은 신랑·신부, 나머지는 대표자 외 n명
const who = (b, list = []) => {
  const nm = (t) => t.name_ko || t.name_en || ''
  if (b.product === 'honeymoon') {
    const g = list.find((t) => t.role === 'groom'), r = list.find((t) => t.role === 'bride')
    const s = [g, r].filter(Boolean).map(nm).filter(Boolean).join(' · ')
    if (s) return s
  }
  const first = list.find((t) => nm(t))
  if (!first) return b.title || b.booking_code
  return list.length > 1 ? `${nm(first)} 외 ${list.length - 1}명` : nm(first)
}

export default function Calendar() {
  const now = new Date()
  const [ym, setYm] = useState([now.getFullYear(), now.getMonth()]) // 월은 0부터
  const [product, setProduct] = useState('')
  const [staff, setStaff] = useState('')
  const [showCancel, setShowCancel] = useState(false)
  const [rows, setRows] = useState([])
  const [people, setPeople] = useState({})
  const [loading, setLoading] = useState(true)

  const [y, m] = ym
  const first = new Date(y, m, 1)
  const last = new Date(y, m + 1, 0)
  const move = (k) => setYm(([yy, mm]) => { const d = new Date(yy, mm + k, 1); return [d.getFullYear(), d.getMonth()] })

  useEffect(() => {
    setLoading(true)
    supabase.from('booking_summary')
      .select('id,booking_code,product,status,title,depart_on,return_on,pax,staff_name,receivable')
      .gte('depart_on', ymd(first)).lte('depart_on', ymd(last))
      .order('depart_on')
      .then(async ({ data }) => {
        const bs = data || []
        setRows(bs)
        const map = {}
        if (bs.length) {
          const { data: tr } = await supabase.from('travelers')
            .select('booking_id,name_ko,name_en,role,sort_order,passport_checked')
            .in('booking_id', bs.map((b) => b.id)).order('sort_order')
          for (const t of tr || []) (map[t.booking_id] ||= []).push(t)
        }
        setPeople(map)
        setLoading(false)
      })
  }, [y, m])

  const staffNames = useMemo(() => [...new Set(rows.map((r) => r.staff_name).filter(Boolean))].sort(), [rows])

  // 확인할 것: 잔금 남음 / 출발 30일 안인데 여권 확인 안 됨
  const flags = (b) => {
    const f = []
    if (b.status === 'cancelled') return f
    if (Number(b.receivable) > 0) f.push('잔금')
    const d = daysTo(b.depart_on)
    if (d >= 0 && d <= 30 && (people[b.id] || []).some((t) => !t.passport_checked)) f.push('여권')
    return f
  }

  const shown = rows.filter((r) => (showCancel || r.status !== 'cancelled')
    && (!product || r.product === product) && (!staff || r.staff_name === staff))
  const live = shown.filter((r) => r.status !== 'cancelled')
  const byDay = {}
  for (const r of shown) (byDay[r.depart_on] ||= []).push(r)

  const kpi = {
    teams: live.length,
    pax: live.reduce((s, r) => s + Number(r.pax || 0), 0),
    balance: live.filter((r) => flags(r).includes('잔금')).length,
    passport: live.filter((r) => flags(r).includes('여권')).length,
    staff: new Set(live.map((r) => r.staff_name).filter(Boolean)).size,
  }

  // 달력 칸: 첫 주 일요일부터 마지막 주 토요일까지
  const cells = []
  for (let i = 0; i < first.getDay(); i++) cells.push(null)
  for (let d = 1; d <= last.getDate(); d++) cells.push(new Date(y, m, d))
  while (cells.length % 7) cells.push(null)

  const Card = ({ b }) => {
    const f = flags(b)
    const back = b.return_on ? ` ~${md(b.return_on)}` : ''
    return (
      <a href={`#booking/${b.id}`} className={`cal-item ${b.status === 'cancelled' ? 'cancel' : ''}`}
        style={{ '--c': PRODUCT_COLOR[b.product] }}
        title={`${b.booking_code} · ${b.title || ''}\n담당 ${b.staff_name || '-'} · ${STATUS[b.status]}${Number(b.receivable) > 0 ? `\n잔금 ${won(b.receivable)}` : ''}`}>
        <b>{who(b, people[b.id])}</b>
        <small>{PRODUCT[b.product]} · {b.pax || 0}명{back}{b.staff_name ? ` · ${b.staff_name}` : ''}</small>
        {(f.length > 0 || b.status === 'cancelled') && (
          <span className="cal-flags">
            {b.status === 'cancelled' && <i className="gray">취소</i>}
            {f.map((x) => <i key={x}>{x === '잔금' ? '💰 잔금' : '🛂 여권'}</i>)}
          </span>
        )}
      </a>
    )
  }

  return (
    <section className="cal">
      <div className="row">
        <h2>출발 캘린더</h2>
        <span className="muted">예약의 출발일·상태가 자동으로 반영돼요. 카드를 누르면 예약으로 가요.</span>
      </div>

      <div className="kpis five">
        <div className="kpi" style={{ '--k': '#257de0' }}><span>{m + 1}월 출발</span><b>{kpi.teams}팀</b></div>
        <div className="kpi" style={{ '--k': '#00b894' }}><span>출발 인원</span><b>{kpi.pax}명</b></div>
        <div className="kpi" style={{ '--k': '#cf1124' }}><span>💰 잔금 남은 예약</span><b>{kpi.balance}건</b></div>
        <div className="kpi" style={{ '--k': '#f2a600' }}><span>🛂 여권 미확인 (D-30)</span><b>{kpi.passport}건</b></div>
        <div className="kpi" style={{ '--k': '#6a4ce2' }}><span>담당자</span><b>{kpi.staff}명</b></div>
      </div>

      <div className="card cal-card">
        <div className="row cal-head">
          <button onClick={() => move(-1)} aria-label="이전 달">‹</button>
          <h3>{y}년 {m + 1}월</h3>
          <button onClick={() => move(1)} aria-label="다음 달">›</button>
          <button onClick={() => setYm([now.getFullYear(), now.getMonth()])}>이번 달</button>
          <span className="spacer" />
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            <option value="">전체 상품</option>
            {Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={staff} onChange={(e) => setStaff(e.target.value)}>
            <option value="">전체 담당자</option>
            {staffNames.map((s) => <option key={s}>{s}</option>)}
          </select>
          <label className="chk"><input type="checkbox" checked={showCancel} onChange={(e) => setShowCancel(e.target.checked)} /> 취소 포함</label>
        </div>
        <div className="cal-legend">
          {Object.entries(PRODUCT).map(([k, v]) => <span key={k}><i style={{ background: PRODUCT_COLOR[k] }} />{v}</span>)}
        </div>

        <div className="cal-grid">
          {WEEK.map((w, i) => <div key={w} className={`cal-wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}`}>{w}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={i} className="cal-day empty" />
            const k = ymd(d), list = byDay[k] || []
            return (
              <div key={i} className={`cal-day ${k === todayStr ? 'today' : ''}`}>
                <div className={`cal-num ${d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''}`}>
                  {d.getDate()}{list.length > 1 && <small>{list.length}팀</small>}
                </div>
                {list.map((b) => <Card key={b.id} b={b} />)}
              </div>
            )
          })}
        </div>

        {/* 휴대폰: 달력 대신 날짜별 목록 */}
        <div className="cal-list">
          {Object.keys(byDay).length === 0 && <p className="muted">{loading ? '불러오는 중…' : '이 달에 출발하는 예약이 없어요.'}</p>}
          {Object.entries(byDay).map(([k, list]) => (
            <div key={k} className="cal-list-day">
              <div className={`cal-num ${k === todayStr ? 'today' : ''}`}>{md(k)} ({WEEK[new Date(k).getDay()]})</div>
              {list.map((b) => <Card key={b.id} b={b} />)}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

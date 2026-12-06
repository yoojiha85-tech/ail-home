import { useEffect, useMemo, useState } from 'react'
import { supabase, PRODUCT, won } from '../lib.js'
import Accounting from './Accounting.jsx'
import Report from './Report.jsx'

// 통합 예약 현황 (대시보드): 출발일 기준, 취소 제외
// 색: 매출=파랑, 입금=청록, 순이익=주황 (색약 검사 통과한 3색), 상품은 고정 순서
const C = { sale: '#257de0', paid: '#00b894', profit: '#f47230' }
const PRODUCT_COLOR = { honeymoon: '#257de0', package: '#00b894', air: '#f2a600', group: '#f47230', fit: '#6a4ce2' }
const PERIODS = { year: '연도별', quarter: '분기별', half: '상·하반기', month: '월별' }
const PRODUCT_ORDER = ['honeymoon', 'package', 'air', 'group', 'fit']

const n = (v) => Number(v || 0)
const short = (v) => {
  const a = Math.abs(v)
  if (a >= 1e8) return `${+(v / 1e8).toFixed(2)}억`
  if (a >= 1e7) return `${+(v / 1e7).toFixed(1)}천만`
  if (a >= 1e4) return `${Math.round(v / 1e4).toLocaleString('ko-KR')}만`
  return v.toLocaleString('ko-KR')
}

function useTip() {
  const [tip, setTip] = useState(null)
  const show = (e, html) => setTip({ x: e.clientX, y: e.clientY, html })
  const hide = () => setTip(null)
  const el = tip && (
    <div className="viz-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>{tip.html}</div>
  )
  return { show, hide, el }
}

export { MonthBars, HBars, short }
export default function Dashboard() {
  const [all, setAll] = useState([])
  const [year, setYear] = useState(new Date().getFullYear())
  const [period, setPeriod] = useState('year')
  const [part, setPart] = useState(1)
  const [product, setProduct] = useState('')
  const tip = useTip()
  const [view, setView] = useState('booking')

  useEffect(() => {
    supabase.from('booking_summary')
      .select('id,booking_code,product,status,depart_on,region,title,staff_name,pax,sale_total,paid_total,expense_total,profit')
      .neq('status', 'cancelled').not('depart_on', 'is', null)
      .then(({ data }) => setAll(data || []))
  }, [])

  const years = useMemo(() => [...new Set(all.map((r) => +r.depart_on.slice(0, 4)))].sort(), [all])

  // 선택한 기간에 속하는지
  const inPeriod = (r) => inDate(r.depart_on)
  const inDate = (d) => {
    if (!d) return false
    const y = +d.slice(0, 4), m = +d.slice(5, 7)
    if (y !== year) return false
    if (period === 'quarter') return Math.ceil(m / 3) === part
    if (period === 'half') return (m <= 6 ? 1 : 2) === part
    if (period === 'month') return m === part
    return true
  }
  const yearRows = all.filter((r) => +r.depart_on.slice(0, 4) === year && (!product || r.product === product))
  const rows = yearRows.filter(inPeriod)

  const sum = (list, k) => list.reduce((s, r) => s + n(r[k]), 0)
  const sale = sum(rows, 'sale_total'), paid = sum(rows, 'paid_total'), spent = sum(rows, 'expense_total'), profit = sum(rows, 'profit')
  const unpaid = rows.reduce((s, r) => s + Math.max(n(r.sale_total) - n(r.paid_total), 0), 0)
  const over = rows.reduce((s, r) => s + Math.max(n(r.paid_total) - n(r.sale_total), 0), 0)
  const pax = sum(rows, 'pax')

  // 월별 (연도 전체, 선택 기간은 진하게)
  const months = Array.from({ length: 12 }, (_, i) => {
    const list = yearRows.filter((r) => +r.depart_on.slice(5, 7) === i + 1)
    return { m: i + 1, count: list.length, sale: sum(list, 'sale_total'), paid: sum(list, 'paid_total'), profit: sum(list, 'profit'),
      on: inPeriod({ depart_on: `${year}-${String(i + 1).padStart(2, '0')}-01` }) }
  })

  const groupBy = (keyFn) => {
    const m = new Map()
    for (const r of rows) { const k = keyFn(r) || '미지정'; m.set(k, (m.get(k) || 0) + n(r.sale_total)) }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const byProduct = PRODUCT_ORDER.map((p) => [p, rows.filter((r) => r.product === p).reduce((s, r) => s + n(r.sale_total), 0)]).filter(([, v]) => v > 0)
  const byRegion = groupBy((r) => r.region || PRODUCT[r.product]).slice(0, 5)
  const byStaff = groupBy((r) => r.staff_name)

  const periodLabel = period === 'year' ? `${year}년 전체` : period === 'quarter' ? `${year}년 ${part}분기`
    : period === 'half' ? `${year}년 ${part === 1 ? '상반기' : '하반기'}` : `${year}년 ${part}월`

  return (
    <section className="dash">
      <div className="dash-head">
        <small>RESERVATION CONTROL</small>
        <h2>통합 예약 현황</h2>
        <p className="muted">{view === 'account' ? '입금일·지출일 기준 · 실제로 돈이 오간 날로 셈' : '출발일 기준 · 취소 제외 · 패키지 순이익은 커미션'}</p>
      </div>

      <div className="card dash-filter">
        <div className="seg views">
          <button className={view === 'booking' ? 'on' : ''} onClick={() => setView('booking')}>예약통계</button>
          <button className={view === 'account' ? 'on' : ''} onClick={() => setView('account')}>회계통계</button>
        </div>
        <button className={`outline ${view === 'report' ? 'on' : ''}`} onClick={() => setView('report')}>수익 보고서</button>
        <span className="break" />
        <label>연도
          <select value={year} onChange={(e) => setYear(+e.target.value)}>
            {(years.length ? years : [year]).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <div className="seg">
          {Object.entries(PERIODS).map(([k, v]) => (
            <button key={k} className={period === k ? 'on' : ''} onClick={() => { setPeriod(k); setPart(k === 'month' ? new Date().getMonth() + 1 : 1) }}>{v}</button>
          ))}
        </div>
        {period === 'quarter' && <select value={part} onChange={(e) => setPart(+e.target.value)}>{[1, 2, 3, 4].map((q) => <option key={q} value={q}>{q}분기</option>)}</select>}
        {period === 'half' && <select value={part} onChange={(e) => setPart(+e.target.value)}><option value={1}>상반기</option><option value={2}>하반기</option></select>}
        {period === 'month' && <select value={part} onChange={(e) => setPart(+e.target.value)}>{months.map(({ m }) => <option key={m} value={m}>{m}월</option>)}</select>}
        <label>상품
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            <option value="">전체 예약</option>
            {PRODUCT_ORDER.map((p) => <option key={p} value={p}>{PRODUCT[p]}</option>)}
          </select>
        </label>
        <span className="spacer" />
        <span className="pill">{periodLabel}</span>
      </div>

      {view === 'account' && <Accounting inDate={inDate} year={year} product={product} periodLabel={periodLabel} tip={tip} MonthBars={MonthBars} HBars={HBars} />}
      {view === 'report' && <Report rows={rows} periodLabel={periodLabel} />}
      {view === 'booking' && <>
      <div className="kpis">
        <div className="kpi" style={{ '--k': '#257de0' }}><span>예약 건수</span><b>{rows.length.toLocaleString()}건</b><small>총 {pax.toLocaleString()}명</small></div>
        <div className="kpi" style={{ '--k': '#1f3a5f' }}><span>총 매출</span><b>{won(sale)}</b><small>출발일 기준 판매금액</small></div>
        <div className="kpi" style={{ '--k': '#00a888' }}><span>받은 돈 (누적 입금)</span><b>{won(paid)}</b><small>못 받은 돈 {won(unpaid)}</small></div>
        <div className="kpi" style={{ '--k': '#f2a600' }}><span>예상 순이익</span><b>{won(profit)}</b><small>총 지출 {won(spent)}</small></div>
      </div>

      <div className="dash-grid two">
        <div className="card">
          <div className="card-head"><div><h3>월별 추이</h3><p className="muted">출발일 기준 · 매출 / 입금 / 예상 순이익</p></div>
            <div className="legend"><i style={{ background: C.sale }} />매출<i style={{ background: C.paid }} />입금<i style={{ background: C.profit }} />예상 순이익</div></div>
          <MonthBars months={months} tip={tip} />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>상품별 매출 비중</h3><p className="muted">{periodLabel}</p></div></div>
          <Donut data={byProduct} total={sale} tip={tip} />
        </div>
      </div>

      <div className="dash-grid three">
        <div className="card"><h3>지역별 매출 TOP 5</h3><p className="muted">선택 기간 매출 기준</p><HBars data={byRegion} tip={tip} /></div>
        <div className="card"><h3>담당자별 매출</h3><p className="muted">예약 담당자 기준</p><HBars data={byStaff} tip={tip} /></div>
        <div className="card"><h3>입금 현황</h3><p className="muted">선택 기간 예약의 누적 입금</p>
          <Gauge rate={sale ? paid / sale : 0} />
          <ul className="paylist">
            <li><i style={{ background: C.paid }} />받은 돈<b>{won(paid)}</b></li>
            <li><i style={{ background: '#e4e7eb' }} />못 받은 돈<b>{won(unpaid)}</b></li>
            <li><i style={{ background: 'transparent', border: '1px solid #b8bcc4' }} />더 받은 돈<b>{won(over)}</b></li>
          </ul>
        </div>
      </div>

      <div className="card">
        <h3>월별 표</h3>
        <table>
          <thead><tr><th>월</th><th className="num">건수</th><th className="num">매출</th><th className="num">입금</th><th className="num">예상 순이익</th></tr></thead>
          <tbody>
            {months.map((g) => (
              <tr key={g.m}><td>{g.m}월</td><td className="num">{g.count}</td><td className="num">{won(g.sale)}</td><td className="num">{won(g.paid)}</td><td className="num">{won(g.profit)}</td></tr>
            ))}
            <tr className="total"><td>합계</td><td className="num">{yearRows.length}</td><td className="num">{won(sum(yearRows, 'sale_total'))}</td><td className="num">{won(sum(yearRows, 'paid_total'))}</td><td className="num">{won(sum(yearRows, 'profit'))}</td></tr>
          </tbody>
        </table>
      </div>
      </>}
      {tip.el}
    </section>
  )
}

// 월별 묶음 막대 (매출·입금·순이익). 한 개의 축만 사용
const SALES_SERIES = [['sale', '매출', C.sale], ['paid', '입금', C.paid], ['profit', '예상 순이익', C.profit]]
function MonthBars({ months, tip, series = SALES_SERIES, W = 720 }) {
  const H = 300, top = 12, bottom = 24, left = 44
  const drawn = series.filter(([, , c]) => c)
  const raw = Math.max(1, ...months.flatMap((m) => drawn.map(([k]) => m[k])))
  // 눈금은 보기 좋은 숫자로 (예: 0, 5천만, 1억, 1.5억, 2억)
  const mag = 10 ** Math.floor(Math.log10(raw / 4))
  const stepV = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v * 4 >= raw)
  const max = stepV * 4
  const ticks = [0, 1, 2, 3, 4].map((t) => t * stepV)
  const y = (v) => H - bottom - (Math.max(v, 0) / max) * (H - top - bottom)
  const step = (W - left) / 12, bw = Math.min(10, step / 5)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="viz">
      {ticks.map((t) => (
        <g key={t}><line x1={left} x2={W} y1={y(t)} y2={y(t)} className="grid" /><text x={left - 6} y={y(t) + 4} className="axis" textAnchor="end">{short(t)}</text></g>
      ))}
      {months.map((m, i) => {
        const cx = left + step * i + step / 2
        return (
          <g key={m.m} opacity={m.on ? 1 : 0.35}
            onMouseMove={(e) => tip.show(e, <><b>{m.m}월</b>{m.count != null && ` · ${m.count}건`}{series.map(([k, label]) => <div key={k}>{label} {won(m[k])}</div>)}</>)}
            onMouseLeave={tip.hide}>
            <rect x={cx - step / 2} y={top} width={step} height={H - top - bottom} fill="transparent" />
            {drawn.map(([k, , color], j) => {
              const v = Math.max(m[k], 0), h = H - bottom - y(v)
              const x = cx + (j - (drawn.length - 1) / 2) * (bw + 2) - bw / 2
              return h > 0 && <path key={k} d={roundTop(x, y(v), bw, h, Math.min(4, bw / 2, h))} fill={color} />
            })}
            <text x={cx} y={H - 6} className="axis" textAnchor="middle">{m.m}월</text>
          </g>
        )
      })}
      <line x1={left} x2={W} y1={H - bottom} y2={H - bottom} className="base" />
    </svg>
  )
}
const roundTop = (x, y, w, h, r) => `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`

function Donut({ data, total, tip }) {
  const R = 70, r = 46, cx = 80, cy = 80
  let a0 = -Math.PI / 2
  const arcs = data.map(([k, v]) => {
    const a1 = a0 + (total ? (v / total) * Math.PI * 2 : 0)
    const gap = data.length > 1 ? 0.012 : 0
    const p = arc(cx, cy, R, r, a0 + gap, a1 - gap)
    a0 = a1
    return { k, v, p }
  })
  return (
    <div className="donut">
      <svg viewBox="0 0 160 160" className="viz" style={{ maxWidth: 180 }}>
        {arcs.map(({ k, v, p }) => (
          <path key={k} d={p} fill={PRODUCT_COLOR[k]} onMouseMove={(e) => tip.show(e, <><b>{PRODUCT[k]}</b><br />{won(v)} · {total ? ((v / total) * 100).toFixed(1) : 0}%</>)} onMouseLeave={tip.hide} />
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" className="axis">총 매출</text>
        <text x={cx} y={cy + 14} textAnchor="middle" className="center">{short(total)}원</text>
      </svg>
      <ul>
        {data.map(([k, v]) => (
          <li key={k}><i style={{ background: PRODUCT_COLOR[k] }} /><span>{PRODUCT[k]}<small>{won(v)}</small></span><b>{total ? ((v / total) * 100).toFixed(1) : 0}%</b></li>
        ))}
        {!data.length && <li className="muted">자료 없음</li>}
      </ul>
    </div>
  )
}
const arc = (cx, cy, R, r, a0, a1) => {
  if (a1 - a0 >= Math.PI * 2 - 0.001) a1 = a0 + Math.PI * 2 - 0.001
  const p = (rad, a) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`
  const big = a1 - a0 > Math.PI ? 1 : 0
  return `M${p(R, a0)}A${R},${R} 0 ${big} 1 ${p(R, a1)}L${p(r, a1)}A${r},${r} 0 ${big} 0 ${p(r, a0)}Z`
}

function HBars({ data, tip }) {
  const max = Math.max(1, ...data.map(([, v]) => v))
  return (
    <div className="hbars">
      {data.map(([k, v]) => (
        <div key={k} className="hbar" onMouseMove={(e) => tip.show(e, <><b>{k}</b><br />{won(v)}</>)} onMouseLeave={tip.hide}>
          <span className="lbl">{k}</span>
          <span className="track"><span style={{ width: `${(v / max) * 100}%` }} /></span>
          <b>{won(v)}</b>
        </div>
      ))}
      {!data.length && <p className="muted">자료 없음</p>}
    </div>
  )
}

function Gauge({ rate }) {
  const R = 70, r = 50, cx = 90, cy = 86
  const v = Math.min(Math.max(rate, 0), 1)
  const a0 = Math.PI, a1 = Math.PI + Math.PI * v
  return (
    <svg viewBox="0 0 180 96" className="viz" style={{ maxWidth: 220, display: 'block', margin: '8px auto' }}>
      <path d={arc(cx, cy, R, r, Math.PI, Math.PI * 2)} fill="#e4e7eb" />
      {v > 0 && <path d={arc(cx, cy, R, r, a0, a1)} fill={C.paid} />}
      <text x={cx} y={cy - 12} textAnchor="middle" className="center big">{(rate * 100).toFixed(1)}%</text>
      <text x={cx} y={cy + 4} textAnchor="middle" className="axis">입금률</text>
    </svg>
  )
}

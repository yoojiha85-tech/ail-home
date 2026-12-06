import { useEffect, useState } from 'react'
import { supabase, PRODUCT, METHOD, EXPENSE, won } from '../lib.js'

// 회계통계: 돈이 실제로 들어오고 나간 날(입금일·지출일) 기준
// 날짜가 비어 있는 줄은 그 예약의 출발일로 셈 (예전 시트에서 날짜 없이 옮겨온 지출이 많음)
const IN = '#00b894', OUT = '#f47230', NET = '#257de0'
const n = (v) => Number(v || 0)

export default function Accounting({ inDate, year, product, periodLabel, tip, MonthBars, HBars }) {
  const [pays, setPays] = useState([])
  const [exps, setExps] = useState([])

  useEffect(() => {
    const sel = 'amount,paid_on,method,booking:bookings!booking_id(product,depart_on,status,deleted_at)'
    supabase.from('payments_in').select(sel + ',kind').then(({ data }) => setPays(data || []))
    supabase.from('expenses').select(sel + ',category').then(({ data }) => setExps(data || []))
  }, [])

  const keep = (r) => r.booking && !r.booking.deleted_at && (!product || r.booking.product === product)
  const dateOf = (r) => r.paid_on || r.booking?.depart_on
  const P = pays.filter(keep), E = exps.filter(keep)
  const p = P.filter((r) => inDate(dateOf(r))), e = E.filter((r) => inDate(dateOf(r)))
  const sum = (l) => l.reduce((s, r) => s + n(r.amount), 0)
  const inSum = sum(p), outSum = sum(e)
  const noDateE = e.filter((r) => !r.paid_on), noDateP = p.filter((r) => !r.paid_on)

  const months = Array.from({ length: 12 }, (_, i) => {
    const mm = `${year}-${String(i + 1).padStart(2, '0')}`
    const a = sum(P.filter((r) => dateOf(r)?.startsWith(mm))), b = sum(E.filter((r) => dateOf(r)?.startsWith(mm)))
    return { m: i + 1, in: a, out: b, net: a - b, on: inDate(`${mm}-01`) }
  })

  const group = (list, key, labels) => {
    const m = new Map()
    for (const r of list) { const k = labels[r[key]] || '기타'; m.set(k, (m.get(k) || 0) + n(r.amount)) }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }

  return (
    <>
      <div className="kpis">
        <div className="kpi" style={{ '--k': IN }}><span>들어온 돈</span><b>{won(inSum)}</b><small>입금 {p.length}건</small></div>
        <div className="kpi" style={{ '--k': OUT }}><span>나간 돈</span><b>{won(outSum)}</b><small>지출 {e.length}건</small></div>
        <div className="kpi" style={{ '--k': NET }}><span>차액 (들어온 돈 − 나간 돈)</span><b>{won(inSum - outSum)}</b><small>통장 기준 남은 돈</small></div>
        <div className="kpi" style={{ '--k': '#9aa5b1' }}><span>날짜 없는 기록</span><b>{noDateP.length + noDateE.length}건</b>
          <small>출발일로 셈 · 지출 {won(sum(noDateE))}</small></div>
      </div>

      <div className="card">
        <div className="card-head"><div><h3>월별 돈 흐름</h3><p className="muted">입금일·지출일 기준 · {year}년</p></div>
          <div className="legend"><i style={{ background: IN }} />들어온 돈<i style={{ background: OUT }} />나간 돈</div></div>
        <MonthBars months={months} tip={tip} W={1100} series={[['in', '들어온 돈', IN], ['out', '나간 돈', OUT], ['net', '차액', null]]} />
      </div>

      <div className="dash-grid three">
        <div className="card"><h3>입금 방법</h3><p className="muted">{periodLabel}</p><HBars data={group(p, 'method', METHOD)} tip={tip} /></div>
        <div className="card"><h3>지출 항목</h3><p className="muted">{periodLabel}</p><HBars data={group(e, 'category', EXPENSE)} tip={tip} /></div>
        <div className="card"><h3>상품별 들어온 돈</h3><p className="muted">{periodLabel}</p>
          <HBars data={group(p.map((r) => ({ ...r, prod: r.booking.product })), 'prod', PRODUCT)} tip={tip} /></div>
      </div>

      <div className="card">
        <h3>월별 표</h3>
        <table>
          <thead><tr><th>월</th><th className="num">들어온 돈</th><th className="num">나간 돈</th><th className="num">차액</th></tr></thead>
          <tbody>
            {months.map((g) => (
              <tr key={g.m}><td>{g.m}월</td><td className="num">{won(g.in)}</td><td className="num">{won(g.out)}</td><td className="num">{won(g.net)}</td></tr>
            ))}
            <tr className="total"><td>합계</td><td className="num">{won(months.reduce((s, g) => s + g.in, 0))}</td>
              <td className="num">{won(months.reduce((s, g) => s + g.out, 0))}</td><td className="num">{won(months.reduce((s, g) => s + g.net, 0))}</td></tr>
          </tbody>
        </table>
        {noDateE.length > 0 && <p className="muted">※ 날짜가 비어 있는 지출은 그 예약의 출발월에 넣었어요. 예약 화면에서 지출 날짜를 넣으면 정확해져요.</p>}
        <p className="muted">※ 단체 입금과 손님이 랜드사에 직접 낸 패키지 요금은 입금 기록이 없어서, 나간 돈이 더 크게 보일 수 있어요.</p>
      </div>
    </>
  )
}

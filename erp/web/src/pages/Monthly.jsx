import { useEffect, useState } from 'react'
import { supabase, PRODUCT, won } from '../lib.js'

// 6. 월별 현황: 출발월 기준 상품별·담당자별 건수, 매출, 순이익
export default function Monthly() {
  const [year, setYear] = useState(new Date().getFullYear())
  const [rows, setRows] = useState([])

  useEffect(() => {
    supabase.from('booking_summary').select('product,status,depart_on,staff_name,sale_total,profit')
      .gte('depart_on', `${year}-01-01`).lte('depart_on', `${year}-12-31`).neq('status', 'cancelled')
      .then(({ data }) => setRows(data || []))
  }, [year])

  const group = (keyFn) => {
    const m = new Map()
    for (const r of rows) {
      const k = keyFn(r)
      const g = m.get(k) || { count: 0, sale: 0, profit: 0 }
      g.count += 1; g.sale += Number(r.sale_total || 0); g.profit += Number(r.profit || 0)
      m.set(k, g)
    }
    return [...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  }

  const Block = ({ title, data, label = (k) => k }) => (
    <div className="card">
      <h3>{title}</h3>
      <table>
        <thead><tr><th /><th className="num">건수</th><th className="num">매출</th><th className="num">순이익</th></tr></thead>
        <tbody>
          {data.map(([k, g]) => (
            <tr key={k}><td>{label(k)}</td><td className="num">{g.count}</td><td className="num">{won(g.sale)}</td><td className="num">{won(g.profit)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <section>
      <div className="row">
        <h2>월별 현황</h2>
        <select value={year} onChange={(e) => setYear(+e.target.value)}>
          {[2026, 2027].map((y) => <option key={y}>{y}</option>)}
        </select>
        <span className="muted">출발일 기준, 취소 제외. 패키지 매출은 판매가, 순이익은 커미션</span>
      </div>
      <Block title="월별" data={group((r) => r.depart_on.slice(0, 7))} label={(k) => `${Number(k.slice(5))}월`} />
      <Block title="상품별" data={group((r) => r.product)} label={(k) => PRODUCT[k]} />
      <Block title="담당자별" data={group((r) => r.staff_name || '미지정')} />
    </section>
  )
}

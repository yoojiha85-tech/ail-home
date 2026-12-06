import { useEffect, useState } from 'react'
import { supabase, PRODUCT, STATUS, won, md } from '../lib.js'

// 2. 예약 목록: 골라 보기, 찾기, 엑셀(CSV) 내려받기
export default function Bookings() {
  const [rows, setRows] = useState([])
  const [product, setProduct] = useState('')
  const [status, setStatus] = useState('')
  const [month, setMonth] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    let query = supabase.from('booking_summary').select('*').order('depart_on', { ascending: true })
    if (product) query = query.eq('product', product)
    if (status) query = query.eq('status', status)
    if (month) {
      const [y, m] = month.split('-').map(Number)
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
      query = query.gte('depart_on', `${month}-01`).lte('depart_on', end)
    }
    query.then(({ data }) => setRows(data || []))
  }, [product, status, month])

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

  const shown = rows.filter((r) => !q.trim() || hits?.has(r.id)
    || r.booking_code?.includes(q.trim()) || r.title?.includes(q.trim()))

  const csv = () => {
    const head = ['예약번호', '상품', '상태', '상품명', '출발', '도착', '담당', '인원', '판매가', '입금', '지출', '미수금', '순이익']
    const lines = shown.map((r) => [r.booking_code, PRODUCT[r.product], STATUS[r.status], r.title, r.depart_on, r.return_on,
      r.staff_name, r.pax, r.sale_total, r.paid_total, r.expense_total, r.receivable, r.profit]
      .map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
    const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '예약목록.csv'; a.click()
  }

  return (
    <section>
      <div className="row">
        <h2>예약 목록</h2>
        <select value={product} onChange={(e) => setProduct(e.target.value)}>
          <option value="">전체 상품</option>
          {Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">전체 상태</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <input placeholder="이름·전화·예약번호 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button onClick={csv}>엑셀로 받기</button>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>예약번호</th><th>상품</th><th>상태</th><th>상품명</th><th>출발~도착</th><th>담당</th><th>인원</th><th className="num">판매가</th><th className="num">미수금</th><th className="num">순이익</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => (location.hash = `booking/${r.id}`)} className="click">
                <td>{r.booking_code}</td><td>{PRODUCT[r.product]}</td><td>{STATUS[r.status]}</td><td className="title-cut" title={r.title}>{r.title}</td>
                <td>{md(r.depart_on)}~{md(r.return_on)}</td><td>{r.staff_name}</td><td>{r.pax}</td>
                <td className="num">{won(r.sale_total)}</td>
                <td className={`num ${r.receivable > 0 ? 'error' : ''}`}>{won(r.receivable)}</td>
                <td className="num">{won(r.profit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">{shown.length}건</p>
      </div>
    </section>
  )
}

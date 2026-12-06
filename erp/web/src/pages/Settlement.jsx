import { useEffect, useMemo, useState } from 'react'
import { supabase, won } from '../lib.js'

// 허니문 정산서: 예전 시트 "OO년 상반기 허니문 정산" 탭과 같은 모양
// 출발일 기준 · 취소 제외 · 지출은 항목별로 나눠 보여 줌
const n = (v) => Number(v || 0)
const PERIODS = {
  q1: ['1분기', 1, 3], q2: ['2분기', 4, 6], q3: ['3분기', 7, 9], q4: ['4분기', 10, 12],
  h1: ['상반기', 1, 6], h2: ['하반기', 7, 12], y: ['연간', 1, 12],
}
// 지출 항목 → 정산서 칸
const COLS = [
  ['air', '항공비', ['air']],
  ['middle_air', '중간구간항공', ['middle_air']],
  ['land', '지상비', ['land']],
  ['insurance', '보험료', ['insurance']],
  ['luggage', '여행가방', ['luggage']],
  ['hotel', '호텔', ['local_hotel', 'incheon_hotel']],
  ['etc', '기타', ['album', 'frame', 'commission', 'other']],
]
const num = (v) => (n(v) ? n(v).toLocaleString('ko-KR') : '')
const korDate = (d) => (d ? `${+d.slice(0, 4)}년 ${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일` : '')
const pad = (m) => String(m).padStart(2, '0')
const lastDay = (y, m) => new Date(y, m, 0).getDate()

export default function Settlement() {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [period, setPeriod] = useState(`q${Math.floor(now.getMonth() / 3) + 1}`)
  const [staff, setStaff] = useState('')
  const [byStaff, setByStaff] = useState(true)
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')

  const [label, m1, m2] = PERIODS[period]
  const from = `${year}-${pad(m1)}-01`
  const to = `${year}-${pad(m2)}-${lastDay(year, m2)}`

  useEffect(() => {
    let off = false
    setRows(null); setErr('')
    ;(async () => {
      const { data: bs, error } = await supabase.from('booking_summary')
        .select('id,booking_code,title,region,depart_on,return_on,pax,staff_name,status,sale_total,expense_total')
        .eq('product', 'honeymoon').neq('status', 'cancelled').is('deleted_at', null)
        .gte('depart_on', from).lte('depart_on', to).order('depart_on')
      if (error) return !off && setErr(error.message)
      const ids = bs.map((b) => b.id)
      const ex = {}, tv = {}
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100)
        const [{ data: es }, { data: ts }] = await Promise.all([
          supabase.from('expenses').select('booking_id,category,amount').in('booking_id', part),
          supabase.from('travelers').select('booking_id,role,name_ko').in('booking_id', part).in('role', ['groom', 'bride']),
        ])
        ;(es || []).forEach((e) => { const o = (ex[e.booking_id] ||= {}); o[e.category] = n(o[e.category]) + n(e.amount) })
        ;(ts || []).forEach((t) => { const o = (tv[t.booking_id] ||= {}); o[t.role] ||= t.name_ko })
      }
      const list = bs.map((b) => {
        const e = ex[b.id] || {}
        const r = { ...b, couple: [tv[b.id]?.groom, tv[b.id]?.bride].filter(Boolean).join(' / ') || b.title, sale: n(b.sale_total) }
        COLS.forEach(([k, , cats]) => { r[k] = cats.reduce((s, c) => s + n(e[c]), 0) })
        r.spent = n(b.expense_total)
        r.profit = r.sale - r.spent
        return r
      })
      if (!off) setRows(list)
    })()
    return () => { off = true }
  }, [from, to])

  const staffNames = useMemo(() => [...new Set((rows || []).map((r) => r.staff_name || '미지정'))].sort(), [rows])
  const shown = (rows || []).filter((r) => !staff || (r.staff_name || '미지정') === staff)
  const groups = byStaff
    ? staffNames.filter((s) => !staff || s === staff).map((s) => [s, shown.filter((r) => (r.staff_name || '미지정') === s)]).filter(([, l]) => l.length)
    : [['', shown]]
  const sum = (l, k) => l.reduce((s, r) => s + n(r[k]), 0)
  const title = `${year}년 ${m1}~${m2}월 허니문 여행경비 정산서`

  const csv = () => {
    const head = ['담당', '예약번호', '신랑/신부', '여행일자', '행선지', '2인판매금', ...COLS.map((c) => c[1]), '지출계', '수익']
    const lines = shown.map((r) => [r.staff_name, r.booking_code, r.couple, r.depart_on, r.region || r.title, r.sale, ...COLS.map((c) => r[c[0]]), r.spent, r.profit])
    lines.push(['총수익', '', '', '', '', sum(shown, 'sale'), ...COLS.map((c) => sum(shown, c[0])), sum(shown, 'spent'), sum(shown, 'profit')])
    const text = [[title], head, ...lines].map((a) => a.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }))
    a.download = `허니문정산서_${year}_${label}${staff ? '_' + staff : ''}.csv`; a.click()
  }

  const Row = ({ r }) => (
    <tr className="click" onClick={() => (location.hash = `booking/${r.id}`)} title={r.booking_code}>
      <td>{r.staff_name || '-'}</td><td className="couple">{r.couple}</td><td>{korDate(r.depart_on)}</td><td className="dest">{r.region || r.title}</td>
      <td className="num">{num(r.sale)}</td>
      {COLS.map(([k]) => <td key={k} className="num">{num(r[k])}</td>)}
      <td className="num b">{num(r.spent)}</td><td className={`num b ${r.profit < 0 ? 'neg' : ''}`}>{num(r.profit)}</td>
    </tr>
  )
  const Total = ({ l, name, cls }) => (
    <tr className={cls}>
      <td colSpan={4}>{name} <small>({l.length}건)</small></td>
      <td className="num">{num(sum(l, 'sale'))}</td>
      {COLS.map(([k]) => <td key={k} className="num">{num(sum(l, k))}</td>)}
      <td className="num">{num(sum(l, 'spent'))}</td><td className="num">{num(sum(l, 'profit'))}</td>
    </tr>
  )

  return (
    <div className="settle">
      <div className="card noprint settle-bar">
        <h2>🧾 허니문 정산서</h2>
        <select value={year} onChange={(e) => setYear(+e.target.value)}>
          {Array.from({ length: now.getFullYear() - 2023 + 2 }, (_, i) => 2023 + i).map((y) => <option key={y} value={y}>{y}년</option>)}
        </select>
        <select value={period} onChange={(e) => setPeriod(e.target.value)}>
          {Object.entries(PERIODS).map(([k, [l, a, b]]) => <option key={k} value={k}>{l} ({a}~{b}월)</option>)}
        </select>
        <select value={staff} onChange={(e) => setStaff(e.target.value)}>
          <option value="">담당 전체</option>
          {staffNames.map((s) => <option key={s}>{s}</option>)}
        </select>
        <label className="chk"><input type="checkbox" checked={byStaff} onChange={(e) => setByStaff(e.target.checked)} /> 담당자별로 묶기</label>
        <span className="grow" />
        <button onClick={csv} disabled={!shown.length}>엑셀로 받기</button>
        <button className="primary" onClick={() => window.print()} disabled={!shown.length}>인쇄 / PDF</button>
      </div>

      <div className="card settle-sheet">
        <div className="settle-title"><small>Invoice</small><h3>{title}</h3>
          <p className="muted">출발일 기준 · 취소 제외 · {staff ? `담당 ${staff}` : '담당 전체'} · 수익 = 판매금 − 지출계</p></div>
        {err && <p className="error">{err}</p>}
        {!rows && !err && <p className="muted">불러오는 중…</p>}
        {rows && !shown.length && <p className="muted">이 기간에 출발한 허니문이 없어요.</p>}
        {!!shown.length && (
          <>
            <div className="settle-kpi">
              <div><span>팀 수</span><b>{shown.length}팀</b></div>
              <div><span>판매금 합계</span><b>{won(sum(shown, 'sale'))}</b></div>
              <div><span>지출 합계</span><b>{won(sum(shown, 'spent'))}</b></div>
              <div><span>총수익</span><b>{won(sum(shown, 'profit'))}</b></div>
              <div><span>팀당 평균 수익</span><b>{won(Math.round(sum(shown, 'profit') / shown.length))}</b></div>
            </div>
            <div className="table-wrap">
              <table className="settle-table">
                <thead><tr><th>담당</th><th>신랑/신부</th><th>여행일자</th><th>행선지</th><th className="num">2인판매금</th>
                  {COLS.map(([k, l]) => <th key={k} className="num">{l}</th>)}<th className="num">지출계</th><th className="num">수익</th></tr></thead>
                <tbody>
                  {groups.map(([s, l]) => [
                    ...l.map((r) => <Row key={r.id} r={r} />),
                    byStaff && groups.length > 1 && <Total key={s + '-t'} l={l} name={`${s} 소계`} cls="sub" />,
                  ])}
                  <Total l={shown} name="총수익" cls="total" />
                </tbody>
              </table>
            </div>
            <p className="muted small">금액 단위: 원 · 기타 = 앨범·액자·수수료·기타 지출 · 호텔 = 현지호텔 + 인천호텔 · 줄을 누르면 예약 상세로 이동</p>
          </>
        )}
      </div>
    </div>
  )
}

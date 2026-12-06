import { PRODUCT, STATUS, won, md } from '../lib.js'

// 수익 보고서: 고른 기간(출발일 기준) 예약을 상품별로 묶어 매출·지출·순이익 소계. 인쇄·엑셀 가능
const ORDER = ['honeymoon', 'package', 'air', 'group', 'fit']
const n = (v) => Number(v || 0)

export default function Report({ rows, periodLabel }) {
  const groups = ORDER.map((p) => [p, rows.filter((r) => r.product === p).sort((a, b) => a.depart_on.localeCompare(b.depart_on))])
    .filter(([, l]) => l.length)
  const tot = (l, k) => l.reduce((s, r) => s + n(r[k]), 0)
  const rate = (l) => (tot(l, 'sale_total') ? ((tot(l, 'profit') / tot(l, 'sale_total')) * 100).toFixed(1) + '%' : '-')

  const csv = () => {
    const head = ['상품', '예약번호', '출발일', '상품명', '담당', '인원', '매출', '입금', '지출', '순이익']
    const lines = groups.flatMap(([p, l]) => l.map((r) => [PRODUCT[p], r.booking_code, r.depart_on, r.title, r.staff_name, r.pax,
      r.sale_total, r.paid_total, r.expense_total, r.profit]))
    const text = [head, ...lines].map((a) => a.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }))
    a.download = `수익보고서_${periodLabel}.csv`; a.click()
  }

  return (
    <div className="card report">
      <div className="card-head">
        <div><h3>수익 보고서 · {periodLabel}</h3><p className="muted">출발일 기준 · 취소 제외 · 패키지 순이익은 커미션(부가세 별도)</p></div>
        <div className="noprint"><button onClick={csv}>엑셀로 받기</button> <button className="primary" onClick={() => window.print()}>인쇄 / PDF</button></div>
      </div>

      <table className="sum">
        <thead><tr><th>상품</th><th className="num">건수</th><th className="num">인원</th><th className="num">매출</th><th className="num">지출</th><th className="num">순이익</th><th className="num">이익률</th></tr></thead>
        <tbody>
          {groups.map(([p, l]) => (
            <tr key={p}><td>{PRODUCT[p]}</td><td className="num">{l.length}</td><td className="num">{tot(l, 'pax')}</td><td className="num">{won(tot(l, 'sale_total'))}</td>
              <td className="num">{won(tot(l, 'expense_total'))}</td><td className="num">{won(tot(l, 'profit'))}</td><td className="num">{rate(l)}</td></tr>
          ))}
          <tr className="total"><td>합계</td><td className="num">{rows.length}</td><td className="num">{tot(rows, 'pax')}</td><td className="num">{won(tot(rows, 'sale_total'))}</td>
            <td className="num">{won(tot(rows, 'expense_total'))}</td><td className="num">{won(tot(rows, 'profit'))}</td><td className="num">{rate(rows)}</td></tr>
        </tbody>
      </table>

      {groups.map(([p, l]) => (
        <div key={p} className="report-group">
          <h4>{PRODUCT[p]} <span className="muted">{l.length}건</span></h4>
          <table>
            <thead><tr><th>예약번호</th><th>출발</th><th>상품명</th><th>담당</th><th>상태</th><th className="num">인원</th><th className="num">매출</th><th className="num">입금</th><th className="num">지출</th><th className="num">순이익</th></tr></thead>
            <tbody>
              {l.map((r) => (
                <tr key={r.id} className="click" onClick={() => (location.hash = `booking/${r.id}`)}>
                  <td>{r.booking_code}</td><td>{md(r.depart_on)}</td><td className="title">{r.title}</td><td>{r.staff_name}</td><td>{STATUS[r.status]}</td>
                  <td className="num">{r.pax}</td><td className="num">{won(r.sale_total)}</td><td className="num">{won(r.paid_total)}</td>
                  <td className="num">{won(r.expense_total)}</td><td className={`num ${n(r.profit) < 0 ? 'neg' : ''}`}>{won(r.profit)}</td>
                </tr>
              ))}
              <tr className="total"><td colSpan={5}>{PRODUCT[p]} 소계</td><td className="num">{tot(l, 'pax')}</td><td className="num">{won(tot(l, 'sale_total'))}</td>
                <td className="num">{won(tot(l, 'paid_total'))}</td><td className="num">{won(tot(l, 'expense_total'))}</td><td className="num">{won(tot(l, 'profit'))}</td></tr>
            </tbody>
          </table>
        </div>
      ))}
      {!rows.length && <p className="muted">이 기간에 출발하는 예약이 없어요.</p>}
    </div>
  )
}

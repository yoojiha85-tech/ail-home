import { useEffect, useState } from 'react'
import { supabase, md } from '../lib.js'

// 상담 목록: 상담일 최신순, 진행 상태로 골라 보기, 이름·전화·여행지로 찾기
export const FLAGS = ['홀딩', '발권', '계약', '보류', '취소']
export const CHANNEL = { visit: '방문', phone: '전화', web: '홈페이지', kakao: '카톡' }

export const consultState = (c) =>
  c.booking_id ? '예약됨' : c.flags?.includes('취소') ? '취소' : c.flags?.includes('보류') ? '보류' : '상담중'

export default function Consults() {
  const [rows, setRows] = useState([])
  const [state, setState] = useState('')
  const [month, setMonth] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    let query = supabase.from('consultations').select('*, staff!staff_id(name)').is('deleted_at', null)
      .order('consult_date', { ascending: false }).order('created_at', { ascending: false })
    if (month) {
      const [y, m] = month.split('-').map(Number)
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
      query = query.gte('consult_date', `${month}-01`).lte('consult_date', end)
    }
    query.then(({ data }) => setRows(data || []))
  }, [month])

  const t = q.trim()
  const shown = rows.filter((c) => (!state || consultState(c) === state) && (!t || [c.consult_code, c.customer_name, c.groom_name, c.bride_name,
    c.groom_phone, c.bride_phone, c.destination, c.wedding_hall].some((v) => v?.includes(t))))

  const count = (s) => rows.filter((c) => consultState(c) === s).length

  return (
    <section>
      <div className="row">
        <h2>상담</h2>
        <select value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">전체 ({rows.length})</option>
          {['상담중', '보류', '예약됨', '취소'].map((s) => <option key={s} value={s}>{s} ({count(s)})</option>)}
        </select>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <input placeholder="이름·전화·여행지·웨딩홀 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <a className="btn primary" href="#consult/new">+ 상담 적기</a>
      </div>
      <div className="card">
        <table>
          <thead>
            <tr><th>상담번호</th><th>상담일</th><th>신랑 · 신부</th><th>여행지</th><th>출발 예정</th><th>예식일</th><th>웨딩홀</th><th>담당</th><th>진행</th></tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} className="click" onClick={() => (location.hash = `consult/${c.id}`)}>
                <td>{c.consult_code}</td>
                <td>{md(c.consult_date)}</td>
                <td>{[c.groom_name, c.bride_name].filter(Boolean).join(' · ') || c.customer_name}</td>
                <td>{c.destination}{c.duration ? ` ${c.duration}` : ''}</td>
                <td>{c.depart_on}</td>
                <td>{c.wedding_date}</td>
                <td>{c.wedding_hall}</td>
                <td>{c.staff?.name || c.manager_name}</td>
                <td>
                  <span className={`tag s-${consultState(c)}`}>{consultState(c)}</span>
                  {c.flags?.filter((f) => f !== '취소' && f !== '보류').map((f) => <span key={f} className="tag">{f}</span>)}
                  {!c.privacy_consent && <span className="tag s-보류">동의 미확인</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">{shown.length}건</p>
      </div>
    </section>
  )
}

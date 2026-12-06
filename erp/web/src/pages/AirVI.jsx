import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib.js'

// 항공 발권 VI: 연도를 고르고 12달의 발권총액·VI를 적어 한 번에 저장
const n = (v) => Number(String(v ?? '').replace(/[^\d-]/g, '')) || 0
const comma = (v) => (v === '' || v == null ? '' : n(v).toLocaleString('ko-KR'))
const pct = (vi, t) => (t ? `${((vi / t) * 100).toFixed(2)}%` : '-')
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)

export default function AirVI() {
  const thisYear = new Date().getFullYear()
  const [all, setAll] = useState([])
  const [year, setYear] = useState(thisYear)
  const [form, setForm] = useState({})
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data, error } = await supabase.from('air_vi_monthly').select('*').order('year').order('month')
    if (error) setSaved('⚠️ 항공 VI 표가 아직 없어요. 관리자에게 SQL 적용을 부탁해 주세요.')
    setAll(data || [])
  }
  useEffect(() => { load() }, [])

  // 고른 연도의 값을 입력칸에 채움 (없는 달은 빈칸)
  useEffect(() => {
    const f = {}
    for (const m of MONTHS) {
      const r = all.find((x) => x.year === year && x.month === m)
      f[m] = { t: r ? comma(r.ticket_total) : '', vi: r ? comma(r.vi_amount) : '' }
    }
    setForm(f); setSaved('')
  }, [year, all])

  const years = useMemo(() => {
    const s = new Set(all.map((r) => r.year)); s.add(thisYear); s.add(thisYear + 1); s.add(year)
    return [...s].sort((a, b) => b - a)
  }, [all, year])

  const set = (m, k, v) => { setForm({ ...form, [m]: { ...form[m], [k]: comma(v) } }); setSaved('') }
  const sumT = MONTHS.reduce((s, m) => s + n(form[m]?.t), 0)
  const sumV = MONTHS.reduce((s, m) => s + n(form[m]?.vi), 0)
  // 작년 같은 달끼리 비교 (올해 적은 달만)
  const filled = MONTHS.filter((m) => n(form[m]?.t))
  const prevT = all.filter((r) => r.year === year - 1 && filled.includes(r.month)).reduce((s, r) => s + n(r.ticket_total), 0)
  const sameMonths = (y, months) => all.filter((r) => r.year === y && months.includes(r.month)).reduce((s, r) => s + n(r.ticket_total), 0)

  const save = async () => {
    setBusy(true)
    const rows = MONTHS.filter((m) => form[m].t !== '' || form[m].vi !== '')
      .map((m) => ({ year, month: m, ticket_total: n(form[m].t), vi_amount: n(form[m].vi), updated_at: new Date().toISOString() }))
    const { error } = await supabase.from('air_vi_monthly').upsert(rows, { onConflict: 'year,month' })
    setBusy(false)
    if (error) return setSaved(`⚠️ 저장 못 했어요: ${error.message}`)
    setSaved(`✅ ${year}년 ${rows.length}개월 저장했어요.`)
    load()
  }

  // 연도별 합계 (아래 표)
  const byYear = years.map((y) => {
    const rs = all.filter((r) => r.year === y)
    return { y, months: rs.length, ms: rs.filter((r) => n(r.ticket_total)).map((r) => r.month), t: rs.reduce((s, r) => s + n(r.ticket_total), 0), vi: rs.reduce((s, r) => s + n(r.vi_amount), 0) }
  }).filter((r) => r.months)

  return (
    <section>
      <div className="row">
        <h2>{year}년 항공 발권 VI</h2>
        <span className="muted">달마다 발권총액과 VI(항공사 장려금)를 적고 저장해요.</span>
        <span className="spacer" />
        <label className="field-inline">연도
          <select value={year} onChange={(e) => setYear(+e.target.value)}>
            {years.map((y) => <option key={y} value={y}>{y}년{all.some((r) => r.year === y) ? '' : ' (새로)'}</option>)}
          </select>
        </label>
      </div>

      <div className="kpis">
        <div className="kpi" style={{ '--k': '#257de0' }}><span>{year}년 발권총액</span><b>{sumT.toLocaleString('ko-KR')}원</b>
          <small>{prevT ? `작년 같은 달(${filled.length}개월)보다 ${sumT >= prevT ? '▲' : '▼'} ${Math.abs(Math.round((sumT / prevT - 1) * 100))}%` : '작년 기록 없음'}</small></div>
        <div className="kpi" style={{ '--k': '#00b894' }}><span>{year}년 VI 합계</span><b>{sumV.toLocaleString('ko-KR')}원</b>
          <small>발권총액의 {pct(sumV, sumT)}</small></div>
        <div className="kpi" style={{ '--k': '#f2a600' }}><span>적은 달</span><b>{MONTHS.filter((m) => n(form[m]?.t)).length} / 12개월</b>
          <small>발권총액이 있는 달</small></div>
        <div className="kpi" style={{ '--k': '#6a4ce2' }}><span>한 달 평균 발권</span>
          <b>{Math.round(sumT / Math.max(1, MONTHS.filter((m) => n(form[m]?.t)).length)).toLocaleString('ko-KR')}원</b>
          <small>적은 달 기준</small></div>
      </div>

      <div className="card vi-card">
        <div className="vi-grid">
          {MONTHS.map((m) => (
            <div key={m} className="vi-month">
              <h3>{m}월 {n(form[m]?.t) > 0 && <small>{pct(n(form[m]?.vi), n(form[m]?.t))}</small>}</h3>
              <label className="field">발권총액
                <input inputMode="numeric" placeholder="0" value={form[m]?.t ?? ''} onChange={(e) => set(m, 't', e.target.value)} />
              </label>
              <label className="field">VI
                <input inputMode="numeric" placeholder="0" value={form[m]?.vi ?? ''} onChange={(e) => set(m, 'vi', e.target.value)} />
              </label>
            </div>
          ))}
        </div>
        <div className="vi-foot">
          <b>합계</b>
          <span className="spacer" />
          <span>발권총액 <b>{sumT.toLocaleString('ko-KR')}원</b></span>
          <span>VI <b>{sumV.toLocaleString('ko-KR')}원</b></span>
          <button className="primary" disabled={busy} onClick={save}>{busy ? '저장 중…' : `${year}년 전체 저장`}</button>
        </div>
        {saved && <p className={saved.startsWith('✅') ? 'muted' : 'error'}>{saved}</p>}
      </div>

      <div className="card">
        <h3>연도별 비교</h3>
        <table>
          <thead><tr><th>연도</th><th>적은 달</th><th className="num">발권총액</th><th className="num">VI</th><th className="num">VI 비율</th><th className="num">작년 같은 달 대비</th></tr></thead>
          <tbody>
            {byYear.map((r) => {
              const pt = sameMonths(r.y - 1, r.ms)
              return (
                <tr key={r.y} className="click" onClick={() => setYear(r.y)}>
                  <td>{r.y}년</td><td>{r.months}개월</td>
                  <td className="num">{r.t.toLocaleString('ko-KR')}원</td>
                  <td className="num">{r.vi.toLocaleString('ko-KR')}원</td>
                  <td className="num">{pct(r.vi, r.t)}</td>
                  <td className="num">{pt ? `${r.t >= pt ? '▲' : '▼'} ${Math.abs(Math.round((r.t / pt - 1) * 100))}%` : '-'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

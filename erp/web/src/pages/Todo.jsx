import { useEffect, useState } from 'react'
import { supabase, PRODUCT, md, dday } from '../lib.js'

// 1. 오늘 할 일: 로그인하면 제일 먼저 보는 화면
export default function Todo({ me }) {
  const [rows, setRows] = useState([])
  const [mine, setMine] = useState(true)
  const [days, setDays] = useState(7)

  const load = async () => {
    const until = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
    let q = supabase.from('todo_list').select('*').is('done_at', null).lte('due_on', until).order('due_on')
    if (mine) q = q.eq('staff_id', me.id)
    const { data } = await q
    setRows(data || [])
  }
  useEffect(() => { load() }, [mine, days])

  const done = async (id) => {
    await supabase.from('tasks').update({ done_at: new Date().toISOString(), done_by: me.id }).eq('id', id)
    load()
  }

  const late = rows.filter((r) => r.overdue)
  const soon = rows.filter((r) => !r.overdue)

  const Table = ({ list }) => (
    <table>
      <thead><tr><th>날짜</th><th>할 일</th><th>예약</th><th>고객</th><th>출발</th><th>담당</th><th /></tr></thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id} className={r.overdue ? 'late' : ''}>
            <td>{md(r.due_on)} <small>{dday(r.due_on)}</small></td>
            <td><b>{r.title}</b></td>
            <td><a href={`#booking/${r.booking_id}`}>{PRODUCT[r.product]} · {r.booking_title}</a></td>
            <td>{r.lead_name}</td>
            <td>{md(r.depart_on)}</td>
            <td>{r.staff_name}</td>
            <td><button onClick={() => done(r.id)}>완료</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <section>
      <div className="row">
        <h2>오늘 할 일</h2>
        <label><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> 내 담당만</label>
        <select value={days} onChange={(e) => setDays(+e.target.value)}>
          <option value={0}>오늘까지</option><option value={7}>7일 안</option><option value={30}>30일 안</option>
        </select>
      </div>
      {late.length > 0 && (<div className="card"><h3 className="error">늦은 일 {late.length}건</h3><Table list={late} /></div>)}
      <div className="card"><h3>다가오는 일 {soon.length}건</h3>{soon.length ? <Table list={soon} /> : <p className="muted">할 일이 없어요.</p>}</div>
    </section>
  )
}

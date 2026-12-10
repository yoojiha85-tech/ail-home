import { useEffect, useState } from 'react'
import { supabase } from '../lib.js'

// 예약 경로 목록 고치기: 이름 바꾸기·순서·숨기기·새로 넣기
// 예약에는 글자 그대로 적혀 있어서, 여기서 이름을 바꿔도 지난 예약 글자는 그대로예요
export default function RouteOptionsEditor() {
  const [rows, setRows] = useState(null)
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const load = () => supabase.from('route_options').select('*').order('sort_order').order('name')
    .then(({ data, error }) => setRows(error ? 'missing' : data || []))
  useEffect(() => { load() }, [])
  const update = async (id, patch) => {
    const { error } = await supabase.from('route_options').update(patch).eq('id', id)
    setMsg(error ? `저장 못 했어요: ${error.message}` : '저장했어요'); load()
  }
  const add = async () => {
    const n = name.trim(); if (!n) return
    const max = Math.max(0, ...rows.map((r) => r.sort_order))
    const { error } = await supabase.from('route_options').insert({ name: n, sort_order: max + 10 })
    setMsg(error ? (error.code === '23505' ? '이미 있는 이름이에요' : `저장 못 했어요: ${error.message}`) : `"${n}" 넣었어요`)
    setName(''); load()
  }
  if (rows === null) return null
  return (
    <div className="card">
      <h3>예약 경로 목록</h3>
      {rows === 'missing' ? <p className="error">아직 DB에 경로 목록 표가 없어요. 안내받은 SQL을 먼저 붙여넣어 주세요. (그 전에는 기본 6개가 보여요)</p> : <>
        <table>
          <thead><tr><th>순서</th><th>이름</th><th>고르기에 보이기</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.active ? '' : 'dim'}>
                <td><input type="number" style={{ width: 70 }} defaultValue={r.sort_order} onBlur={(e) => +e.target.value !== r.sort_order && update(r.id, { sort_order: +e.target.value })} /></td>
                <td><input defaultValue={r.name} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.name && update(r.id, { name: e.target.value.trim() })} /></td>
                <td><input type="checkbox" checked={r.active} onChange={(e) => update(r.id, { active: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row">
          <input placeholder="새 경로 이름" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button onClick={add}>넣기</button>
          <span className="muted small">{msg || '숫자가 작을수록 위에 보여요. 체크를 끄면 고르기 목록에서만 숨어요.'}</span>
        </div>
      </>}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { supabase } from '../lib.js'
import RouteOptionsEditor from './RouteOptionsEditor.jsx'

// 직원 관리 (관리자만)
// 새 직원 추가 방법: Supabase 화면 > Authentication > Users 에서 이메일로 초대
//   → 초대된 사람이 여기 "대기 중"에 보이면 이름을 넣고 등록
export default function Staff() {
  const [rows, setRows] = useState([])
  const load = () => supabase.from('staff').select('*').order('created_at').then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])
  const update = async (id, patch) => { await supabase.from('staff').update(patch).eq('id', id); load() }

  return (
    <section>
      <h2>직원</h2>
      <div className="card">
        <table>
          <thead><tr><th>이름</th><th>역할</th><th>사용</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><input defaultValue={r.name} onBlur={(e) => e.target.value !== r.name && update(r.id, { name: e.target.value })} /></td>
                <td>
                  <select value={r.role} onChange={(e) => update(r.id, { role: e.target.value })}>
                    <option value="admin">관리자</option><option value="staff">직원</option>
                  </select>
                </td>
                <td><input type="checkbox" checked={r.active} onChange={(e) => update(r.id, { active: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">새 직원은 Supabase 화면의 Authentication에서 이메일로 초대하면 자동으로 여기 추가됩니다.</p>
      </div>
      <RouteOptionsEditor />
    </section>
  )
}

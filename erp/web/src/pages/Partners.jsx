import { useEffect, useState } from 'react'
import { supabase, PARTNER_KIND, clean } from '../lib.js'

// 5. 거래처: 랜드사·발권처·리조트와 담당자 연락처
export default function Partners() {
  const [rows, setRows] = useState([])
  const [draft, setDraft] = useState({ name: '', kind: 'land', region: '' })
  const [contact, setContact] = useState({})

  const load = async () => {
    const { data } = await supabase.from('partners').select('*, partner_contacts(*)').order('region').order('name')
    setRows(data || [])
  }
  useEffect(() => { load() }, [])

  const add = async () => {
    if (!draft.name) return
    const { error } = await supabase.from('partners').insert(clean(draft))
    if (error) return alert(error.message)
    setDraft({ name: '', kind: 'land', region: '' }); load()
  }
  const addContact = async (pid) => {
    const c = contact[pid] || {}
    if (!c.name) return
    await supabase.from('partner_contacts').insert(clean({ ...c, partner_id: pid }))
    setContact({ ...contact, [pid]: {} }); load()
  }
  const toggle = async (r) => { await supabase.from('partners').update({ active: !r.active }).eq('id', r.id); load() }

  // 이 거래처를 쓰고 있는 기록 수 (예약·지출·발권)
  const usage = async (id) => {
    const cnt = async (table, col) => {
      const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq(col, id)
      if (error) throw error
      return count || 0
    }
    const [bookings, expenses, flights] = await Promise.all([
      cnt('bookings', 'partner_id'), cnt('expenses', 'partner_id'), cnt('flight_segments', 'issuer_id'),
    ])
    return { bookings, expenses, flights, total: bookings + expenses + flights }
  }

  // 안전한 삭제: 쓰인 곳이 있으면 지우지 않고 '숨기기'를 권함
  const remove = async (r) => {
    let u
    try { u = await usage(r.id) } catch (e) { return alert('확인 중 문제가 생겼습니다: ' + e.message) }
    if (u.total > 0) {
      const parts = [u.bookings && `예약 ${u.bookings}건`, u.expenses && `지출 ${u.expenses}건`, u.flights && `발권 ${u.flights}건`].filter(Boolean).join(', ')
      const msg = `'${r.name}'은(는) ${parts}에 연결되어 있어 삭제할 수 없습니다.\n(지우면 그 예약·정산 기록의 거래처가 비게 됩니다)\n\n`
      if (!r.active) return alert(msg + '이미 숨김 상태입니다.')
      if (window.confirm(msg + '대신 숨기기 할까요? 목록·선택창에서 안 보이고, 지난 기록은 그대로 남습니다.')) toggle(r)
      return
    }
    const n = r.partner_contacts.length
    if (!window.confirm(`'${r.name}' 거래처를 삭제할까요?${n ? `\n등록된 담당자 ${n}명도 함께 지워집니다.` : ''}\n\n삭제하면 되돌릴 수 없습니다.`)) return
    const { error } = await supabase.from('partners').delete().eq('id', r.id)
    if (error) {
      if (error.code === '23503') return alert('다른 기록에 연결되어 있어 삭제할 수 없습니다. 숨기기를 사용해 주세요.')
      return alert(error.message)
    }
    load()
  }
  const removeContact = async (c) => {
    if (!window.confirm(`담당자 '${c.name}'을(를) 삭제할까요?`)) return
    const { error } = await supabase.from('partner_contacts').delete().eq('id', c.id)
    if (error) return alert(error.message)
    load()
  }

  return (
    <section>
      <h2>거래처</h2>
      <div className="card row">
        <input placeholder="거래처명" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
          {Object.entries(PARTNER_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input placeholder="지역 (푸켓 등)" value={draft.region} onChange={(e) => setDraft({ ...draft, region: e.target.value })} />
        <button className="primary" onClick={add}>거래처 추가</button>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>지역</th><th>거래처</th><th>종류</th><th>담당자</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.active ? '' : 'muted'}>
                <td>{r.region}</td><td><b>{r.name}</b></td><td>{PARTNER_KIND[r.kind]}</td>
                <td>
                  {r.partner_contacts.map((c) => (
                    <div key={c.id}>{c.name} {c.title} · {c.phone} {c.other}{' '}
                      <button className="link danger" title="담당자 삭제" onClick={() => removeContact(c)}>×</button>
                    </div>
                  ))}
                  <div className="row small">
                    {['name', 'title', 'phone'].map((k) => (
                      <input key={k} placeholder={{ name: '이름', title: '직급', phone: '연락처' }[k]} value={contact[r.id]?.[k] || ''}
                        onChange={(e) => setContact({ ...contact, [r.id]: { ...contact[r.id], [k]: e.target.value } })} />
                    ))}
                    <button onClick={() => addContact(r.id)}>+</button>
                  </div>
                </td>
                <td>
                  <button onClick={() => toggle(r)}>{r.active ? '숨기기' : '다시 쓰기'}</button>{' '}
                  <button className="danger" onClick={() => remove(r)}>삭제</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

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
                  {r.partner_contacts.map((c) => <div key={c.id}>{c.name} {c.title} · {c.phone} {c.other}</div>)}
                  <div className="row small">
                    {['name', 'title', 'phone'].map((k) => (
                      <input key={k} placeholder={{ name: '이름', title: '직급', phone: '연락처' }[k]} value={contact[r.id]?.[k] || ''}
                        onChange={(e) => setContact({ ...contact, [r.id]: { ...contact[r.id], [k]: e.target.value } })} />
                    ))}
                    <button onClick={() => addContact(r.id)}>+</button>
                  </div>
                </td>
                <td><button onClick={() => toggle(r)}>{r.active ? '숨기기' : '다시 쓰기'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

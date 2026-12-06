import { useEffect, useState } from 'react'
import { supabase, clean } from '../lib.js'
import { FLAGS, CHANNEL, consultState } from './Consults.jsx'

// 상담 적기 / 상담 보기 — 예전 상담일지와 같은 칸 + "예약으로 넘기기"
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
const EMPTY = {
  consult_date: '', channel: 'visit', staff_id: '',
  wedding_date: '', wedding_time: '', wedding_hall: '',
  destination: '', depart_on: '', duration: '',
  customer_name: '', groom_name: '', groom_phone: '', groom_birth: '', groom_email: '',
  bride_name: '', bride_phone: '', bride_birth: '', bride_email: '',
  memo: '', remark_memo: '', flags: [], privacy_consent: false,
}
const Field = ({ label, children, wide }) => <label className={`field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}</label>

export default function ConsultDetail({ id, me }) {
  const [c, setC] = useState({ ...EMPTY, consult_date: today(), staff_id: me.id })
  const [staff, setStaff] = useState([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('staff').select('id,name').eq('active', true).order('name').then(({ data }) => setStaff(data || []))
    if (!id) return
    supabase.from('consultations').select('*').eq('id', id).single().then(({ data }) => {
      if (data) setC(Object.fromEntries(Object.entries({ ...EMPTY, ...data }).map(([k, v]) => [k, v ?? ''])))
    })
  }, [id])

  const set = (k) => (e) => setC({ ...c, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const toggle = (f) => setC({ ...c, flags: c.flags.includes(f) ? c.flags.filter((x) => x !== f) : [...c.flags, f] })

  const save = async () => {
    if (!c.groom_name && !c.bride_name && !c.customer_name) return setMsg('신랑이나 신부 이름은 꼭 넣어주세요.'), null
    if (!c.privacy_consent) return setMsg('고객 개인정보 수집·이용 동의를 확인해 주세요.'), null
    setBusy(true)
    const { id: _id, consult_code, created_at, updated_at, created_by, converted_at, booking_id, deleted_at,
      privacy_consent_at, legacy_source, legacy_id, manager_name, ...rest } = c
    const row = clean(rest)
    const res = id
      ? await supabase.from('consultations').update(row).eq('id', id).select().single()
      : await supabase.from('consultations').insert(row).select().single()
    setBusy(false)
    if (res.error) return setMsg('저장하지 못했어요: ' + res.error.message), null
    setMsg('저장했어요.')
    if (!id) location.hash = `consult/${res.data.id}`
    return res.data
  }

  const convert = async () => {
    if (!confirmBox) return setConfirmBox(true)
    const saved = await save()
    if (!saved) return
    setBusy(true)
    const { data, error } = await supabase.rpc('convert_consultation', { cid: saved.id })
    setBusy(false)
    if (error) return setMsg('예약으로 넘기지 못했어요: ' + error.message)
    location.hash = `booking/${data}`
  }
  const [confirmBox, setConfirmBox] = useState(false)

  const remove = async () => {
    await supabase.from('consultations').update({ deleted_at: new Date().toISOString() }).eq('id', id)
    location.hash = 'consults'
  }

  const state = consultState(c)

  return (
    <section>
      <div className="row">
        <h2>{id ? `${c.consult_code} 상담` : '상담 적기'}</h2>
        {id && <span className={`tag s-${state}`}>{state}</span>}
        <span className="spacer" />
        {msg && <span className="muted">{msg}</span>}
        <button className="primary" onClick={save} disabled={busy}>저장</button>
        {id && !c.booking_id && <button onClick={remove}>휴지통</button>}
      </div>

      {c.booking_id ? (
        <div className="card note">
          이 상담은 예약으로 넘어갔어요. <a href={`#booking/${c.booking_id}`}>예약 보러 가기 →</a>
        </div>
      ) : (
        <div className="card note">
          손님이 계약하기로 했나요? <b>예약으로 넘기기</b>를 누르면 신랑·신부, 여행지, 출발일이 담긴 허니문 예약이 만들어져요.
          {confirmBox
            ? <> <button className="primary" onClick={convert} disabled={busy}>네, 예약 만들기</button> <button onClick={() => setConfirmBox(false)}>취소</button></>
            : <> <button onClick={convert} disabled={busy}>예약으로 넘기기</button></>}
        </div>
      )}

      <div className="card">
        <h3>상담 기본정보</h3>
        <div className="grid">
          <Field label="상담일"><input type="date" value={c.consult_date} onChange={set('consult_date')} /></Field>
          <Field label="상담 방법">
            <select value={c.channel} onChange={set('channel')}>
              {Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="상담 담당자">
            <select value={c.staff_id} onChange={set('staff_id')}>
              <option value="">{c.manager_name ? `${c.manager_name} (계정 없음)` : '-'}</option>
              {staff.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        </div>

        <h3>예식정보</h3>
        <div className="grid">
          <Field label="예식일"><input type="date" value={c.wedding_date} onChange={set('wedding_date')} /></Field>
          <Field label="예식시간"><input type="time" value={c.wedding_time} onChange={set('wedding_time')} /></Field>
          <Field label="웨딩홀" wide><input value={c.wedding_hall} onChange={set('wedding_hall')} placeholder="예: OO웨딩홀" /></Field>
        </div>

        <h3>신혼여행 예정</h3>
        <div className="grid">
          <Field label="예정 여행지" wide><input value={c.destination} onChange={set('destination')} placeholder="예: 몰디브" /></Field>
          <Field label="출발 예정일"><input type="date" value={c.depart_on} onChange={set('depart_on')} /></Field>
          <Field label="여행기간"><input value={c.duration} onChange={set('duration')} placeholder="예: 5박7일" /></Field>
        </div>

        <h3>신랑 · 신부</h3>
        {c.customer_name && <div className="grid"><Field label="대표 고객 (예전 기록)"><input value={c.customer_name} onChange={set('customer_name')} /></Field></div>}
        <div className="grid">
          <Field label="신랑 이름"><input value={c.groom_name} onChange={set('groom_name')} /></Field>
          <Field label="신랑 전화"><input value={c.groom_phone} onChange={set('groom_phone')} placeholder="010-0000-0000" /></Field>
          <Field label="신랑 생년월일"><input type="date" value={c.groom_birth} onChange={set('groom_birth')} /></Field>
          <Field label="신랑 이메일"><input type="email" value={c.groom_email} onChange={set('groom_email')} /></Field>
        </div>
        <div className="grid">
          <Field label="신부 이름"><input value={c.bride_name} onChange={set('bride_name')} /></Field>
          <Field label="신부 전화"><input value={c.bride_phone} onChange={set('bride_phone')} placeholder="010-0000-0000" /></Field>
          <Field label="신부 생년월일"><input type="date" value={c.bride_birth} onChange={set('bride_birth')} /></Field>
          <Field label="신부 이메일"><input type="email" value={c.bride_email} onChange={set('bride_email')} /></Field>
        </div>

        <h3>상담내용 · 진행</h3>
        <Field label="상담 메모" wide><textarea rows={5} value={c.memo} onChange={set('memo')} /></Field>
        <div className="flags">
          <span className="muted">진행사항</span>
          {FLAGS.map((f) => (
            <label key={f} className={`chip ${c.flags.includes(f) ? 'on' : ''}`}>
              <input type="checkbox" checked={c.flags.includes(f)} onChange={() => toggle(f)} />{f}
            </label>
          ))}
        </div>
        <Field label="리마크 사항" wide><textarea rows={2} value={c.remark_memo} onChange={set('remark_memo')} /></Field>
        <label className="consent">
          <input type="checkbox" checked={!!c.privacy_consent} onChange={set('privacy_consent')} />
          고객에게 개인정보 수집·이용 동의를 받았어요
        </label>
      </div>
    </section>
  )
}

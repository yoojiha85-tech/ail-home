import { useEffect, useState } from 'react'
import { RoutePicker } from '../routeopts.jsx'
import { supabase, PRODUCT, STATUS, PAY_KIND, METHOD, EXPENSE, ROLE, won, md, clean, NOT_NULL } from '../lib.js'

// 3+4. 예약 등록 / 예약 상세 — 이름표, 상품별 상세, 명단, 항공, 입금·지출, 할 일을 한 화면에

const DETAIL_TABLE = { honeymoon: 'honeymoon_details', package: 'package_details', group: 'group_details', fit: 'group_details' }
const EMPTY = { product: 'honeymoon', status: 'consulting', title: '', region: '', route: '', partner_id: '', staff_id: '',
  booked_on: '', contracted_on: '', depart_on: '', return_on: '', nights: '', cancel_deadline: '', pax: 2,
  price_per_person: '', extra_amount: 0, fx_adjustment: 0, total_price: '', memo: '' }

const Field = ({ label, children, wide }) => <label className={`field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}</label>

export default function BookingDetail({ id, me }) {
  const [b, setB] = useState({ ...EMPTY, staff_id: me.id })
  const [detail, setDetail] = useState({})
  const [sum, setSum] = useState(null)
  const [partners, setPartners] = useState([])
  const [staff, setStaff] = useState([])
  const [lists, setLists] = useState({ travelers: [], flight_segments: [], payments_in: [], expenses: [], tasks: [] })
  const [msg, setMsg] = useState('')

  const loadLists = async () => {
    if (!id) return
    const get = (t, order) => supabase.from(t).select('*').eq('booking_id', id).order(order)
    const [tr, fs, pi, ex, tk, s] = await Promise.all([
      get('travelers', 'sort_order'), get('flight_segments', 'created_at'), get('payments_in', 'paid_on'),
      get('expenses', 'paid_on'), get('tasks', 'due_on'),
      supabase.from('booking_summary').select('*').eq('id', id).maybeSingle(),
    ])
    setLists({ travelers: tr.data || [], flight_segments: fs.data || [], payments_in: pi.data || [], expenses: ex.data || [], tasks: tk.data || [] })
    setSum(s.data)
  }

  useEffect(() => {
    supabase.from('partners').select('id,name,kind').eq('active', true).order('name').then(({ data }) => setPartners(data || []))
    supabase.from('staff').select('id,name').eq('active', true).order('name').then(({ data }) => setStaff(data || []))
    if (!id) return
    supabase.from('bookings').select('*').eq('id', id).single().then(async ({ data }) => {
      if (!data) return
      setB(Object.fromEntries(Object.entries({ ...EMPTY, ...data }).map(([k, v]) => [k, v ?? ''])))
      const t = DETAIL_TABLE[data.product]
      if (t) {
        const { data: d } = await supabase.from(t).select('*').eq('booking_id', id).maybeSingle()
        setDetail(d || {})
      }
    })
    loadLists()
  }, [id])

  const set = (k) => (e) => setB({ ...b, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setD = (k) => (e) => setDetail({ ...detail, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const save = async () => {
    if (!b.title || !b.depart_on) return setMsg('상품명과 출발일은 꼭 넣어주세요.')
    const { id: _id, days, created_at, updated_at, booking_code, deleted_at, ...rest } = b
    const row = clean(rest, NOT_NULL.bookings)
    const res = id
      ? await supabase.from('bookings').update(row).eq('id', id).select().single()
      : await supabase.from('bookings').insert({ ...row, created_by: me.id }).select().single()
    if (res.error) return setMsg(`저장 실패: ${res.error.message}`)
    const t = DETAIL_TABLE[b.product]
    if (t) {
      const { booking_id, ...d } = detail
      const r2 = await supabase.from(t).upsert(clean({ ...d, booking_id: res.data.id }, NOT_NULL[t]))
      if (r2.error) return setMsg(`상세 저장 실패: ${r2.error.message}`)
    }
    setMsg('저장했어요.')
    if (!id) location.hash = `booking/${res.data.id}`
    else loadLists()
  }

  const trash = async () => {
    if (!confirm('이 예약을 휴지통으로 옮길까요? (30일 보관)')) return
    await supabase.from('bookings').update({ deleted_at: new Date().toISOString() }).eq('id', id)
    location.hash = 'bookings'
  }

  // 명단·항공·입금·지출: 한 줄 추가 / 고치기 / 지우기
  const addRow = async (table, row) => { await supabase.from(table).insert(clean({ ...row, booking_id: id }, NOT_NULL[table])); loadLists() }
  const editRow = async (table, rid, patch) => { await supabase.from(table).update(clean(patch, NOT_NULL[table])).eq('id', rid); loadLists() }
  const delRow = async (table, rid) => { if (confirm('이 줄을 지울까요?')) { await supabase.from(table).delete().eq('id', rid); loadLists() } }

  const p = b.product
  return (
    <section>
      <div className="row">
        <h2>{id ? `${b.booking_code} · ${b.title}` : '예약 등록'}</h2>
        <span className="spacer" />
        {msg && <span className="muted">{msg}</span>}
        <button className="primary" onClick={save}>저장</button>
        {id && <button onClick={trash}>휴지통</button>}
      </div>

      {sum && (
        <div className="stats">
          <div><span>판매가</span><b>{won(sum.sale_total)}</b></div>
          <div><span>들어온 돈</span><b>{won(sum.paid_total)}</b></div>
          <div><span>받을 돈</span><b className={sum.receivable > 0 ? 'error' : ''}>{won(sum.receivable)}</b></div>
          <div><span>나간 돈</span><b>{won(sum.expense_total)}</b></div>
          <div><span>순이익</span><b>{won(sum.profit)}</b>{sum.commission_vat != null && <small> (부가세 {won(sum.commission_vat)} 별도)</small>}</div>
        </div>
      )}

      {id && (
        <div className={`doc-bar ${['contracted', 'ticketed'].includes(b.status) ? 'hot' : ''}`}>
          <b>📄 서류</b>
          <a className="btn" href={`#doc/${id}/contract`}>계약서</a>
          <a className="btn" href={`#doc/${id}/confirm`}>예약확인서</a>
          <a className="btn" href={`#doc/${id}/request`}>예약의뢰서</a>
          <span className="muted">{['contracted', 'ticketed'].includes(b.status)
            ? '계약된 예약이에요. 이름·날짜·금액·항공이 자동으로 채워져요.'
            : '상태를 "계약"으로 저장하면 계약서를 만들 차례예요.'}</span>
        </div>
      )}

      <div className="card">
        <h3>이름표</h3>
        <div className="grid">
          <Field label="상품 종류">
            <select value={p} onChange={set('product')} disabled={!!id}>
              {Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="진행 상태">
            <select value={b.status} onChange={set('status')}>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="상품명" wide><input value={b.title} onChange={set('title')} placeholder="예: 발리 풀빌라 5박7일" /></Field>
          <Field label="여행지역"><input value={b.region} onChange={set('region')} /></Field>
          {p === 'honeymoon' && <Field label="경로"><RoutePicker value={b.route} onChange={(v) => setB((x) => ({ ...x, route: v }))} /></Field>}
          <Field label="협력사·랜드사">
            <select value={b.partner_id} onChange={set('partner_id')}>
              <option value="">-</option>
              {partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="담당자">
            <select value={b.staff_id} onChange={set('staff_id')}>
              <option value="">{b.manager_name ? `${b.manager_name} (계정 없음)` : '-'}</option>
              {staff.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="예약일"><input type="date" value={b.booked_on} onChange={set('booked_on')} /></Field>
          <Field label="계약일"><input type="date" value={b.contracted_on} onChange={set('contracted_on')} /></Field>
          <Field label="출발일"><input type="date" value={b.depart_on} onChange={set('depart_on')} /></Field>
          <Field label="도착일"><input type="date" value={b.return_on} onChange={set('return_on')} /></Field>
          <Field label={`박수 (${b.days ? `${b.days}일` : '일수 자동'})`}><input type="number" value={b.nights} onChange={set('nights')} placeholder="숫자만" /></Field>
          <Field label="취소마감"><input type="date" value={b.cancel_deadline} onChange={set('cancel_deadline')} /></Field>
          <Field label="인원"><input type="number" value={b.pax} onChange={set('pax')} /></Field>
          <Field label="1인 금액"><input type="number" value={b.price_per_person} onChange={set('price_per_person')} /></Field>
          <Field label="추가금액"><input type="number" value={b.extra_amount} onChange={set('extra_amount')} /></Field>
          <Field label="환율변동액"><input type="number" value={b.fx_adjustment} onChange={set('fx_adjustment')} /></Field>
          <Field label="총 판매가 (비우면 자동)"><input type="number" value={b.total_price} onChange={set('total_price')} /></Field>
          <Field label="비고" wide><input value={b.memo} onChange={set('memo')} /></Field>
        </div>

        {p === 'honeymoon' && (<><h3>허니문 상세</h3><div className="grid">
          <Field label="리조트·객실" wide><input value={detail.resort_room || ''} onChange={setD('resort_room')} /></Field>
          <Field label="사은품"><input value={detail.gift || ''} onChange={setD('gift')} placeholder="예: 앨범" /></Field>
          <Field label="설명회 일시"><input type="datetime-local" value={(detail.briefing_at || '').slice(0, 16)} onChange={setD('briefing_at')} /></Field>
          <Field label="보험 가입"><input type="checkbox" checked={!!detail.insurance_done} onChange={setD('insurance_done')} /></Field>
        </div></>)}
        {p === 'package' && (<><h3>패키지 상세</h3><div className="grid">
          <Field label="패키지 예약번호"><input value={detail.supplier_ref || ''} onChange={setD('supplier_ref')} /></Field>
          <Field label="커미션 %"><input type="number" step="0.1" value={detail.commission_rate ?? ''} onChange={setD('commission_rate')} /></Field>
        </div></>)}
        {(p === 'group' || p === 'fit') && (<><h3>{PRODUCT[p]} 상세</h3><div className="grid">
          <Field label="국내 여행"><input type="checkbox" checked={!!detail.is_domestic} onChange={setD('is_domestic')} /></Field>
          <Field label="인솔자"><input value={detail.leader_name || ''} onChange={setD('leader_name')} /></Field>
          <Field label="무료 인원 (+1)"><input type="number" value={detail.free_pax ?? 0} onChange={setD('free_pax')} /></Field>
        </div></>)}
      </div>

      {!id && <p className="muted">저장하면 명단·항공·입금·지출을 넣을 수 있어요.</p>}

      {id && (<>
        <ListCard title="여행자 명단" rows={lists.travelers} table="travelers" onAdd={addRow} onEdit={editRow} onDel={delRow}
          blank={{ role: p === 'honeymoon' ? 'groom' : 'member', name_ko: '', name_en: '', phone: '', email: '', pax_type: 'ADT', passport_checked: false, price: '', fuel_surcharge: '', sort_order: lists.travelers.length }}
          cols={[
            ['role', '구분', { options: ROLE }], ['name_ko', '이름'], ['name_en', '여권 영문'], ['phone', '연락처'], ['email', '이메일', { email: true }],
            ['pax_type', 'ADT/CHD', { options: { ADT: 'ADT', CHD: 'CHD', INF: 'INF' } }], ['passport_checked', '여권확인', { check: true }],
            ...(p === 'package' ? [['price', '판매금액', { num: true }], ['fuel_surcharge', '유류할증료', { num: true }]] : []),
          ]} />
        {['honeymoon', 'air', 'group', 'fit'].includes(p) && (
          <ListCard title="항공" rows={lists.flight_segments} table="flight_segments" onAdd={addRow} onEdit={editRow} onDel={delRow}
            blank={{ kind: 'international', airline: '', route: '', pnr: '', ticket_limit: '', issuer_id: '', ticketed: false, reconfirmed: false }}
            cols={[
              ['kind', '구분', { options: { international: '국제', domestic: '국내', middle: '중간구간' } }], ['airline', '항공사'], ['route', '구간'],
              ['pnr', 'PNR'], ['ticket_limit', 'TL', { date: true }],
              ['issuer_id', '발권처', { options: Object.fromEntries(partners.map((x) => [x.id, x.name])) }],
              ['ticketed', '발권', { check: true }], ['reconfirmed', '리컨펌', { check: true }],
            ]} />
        )}
        <ListCard title="들어온 돈 (입금)" rows={lists.payments_in} table="payments_in" onAdd={addRow} onEdit={editRow} onDel={delRow}
          blank={{ kind: 'deposit', paid_on: '', method: 'card', amount: '', cash_receipt: false, memo: '' }}
          cols={[['kind', '종류', { options: PAY_KIND }], ['paid_on', '날짜', { date: true }], ['method', '방법', { options: METHOD }],
            ['amount', '금액', { num: true }], ['cash_receipt', '현금영수증', { check: true }], ['memo', '메모']]} />
        <ListCard title="나간 돈 (지출)" rows={lists.expenses} table="expenses" onAdd={addRow} onEdit={editRow} onDel={delRow}
          blank={{ category: 'land', partner_id: '', paid_on: '', method: 'transfer', amount: '', memo: '' }}
          cols={[['category', '항목', { options: EXPENSE }], ['partner_id', '거래처', { options: Object.fromEntries(partners.map((x) => [x.id, x.name])) }],
            ['paid_on', '날짜', { date: true }], ['method', '방법', { options: METHOD }], ['amount', '금액', { num: true }], ['memo', '메모']]} />
        <div className="card">
          <h3>할 일</h3>
          <table><tbody>
            {lists.tasks.map((t) => (
              <tr key={t.id} className={!t.done_at && t.due_on < new Date().toISOString().slice(0, 10) ? 'late' : ''}>
                <td>{md(t.due_on)}</td><td>{t.title}</td>
                <td>{t.done_at ? <span className="muted">완료 {md(t.done_at.slice(0, 10))}</span>
                  : <button onClick={() => editRow('tasks', t.id, { done_at: new Date().toISOString(), done_by: me.id })}>완료</button>}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      </>)}
    </section>
  )
}

// 표 한 장: 줄마다 바로 고치면 저장됨
function ListCard({ title, rows, table, cols, blank, onAdd, onEdit, onDel }) {
  const [draft, setDraft] = useState(blank)
  const input = (c, value, onChange) => {
    const [, , o = {}] = c
    if (o.options) return (
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">-</option>
        {Object.entries(o.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    )
    if (o.check) return <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
    return <input type={o.date ? 'date' : o.num ? 'number' : o.email ? 'email' : 'text'} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
  }
  const total = cols.some((c) => c[0] === 'amount') ? rows.reduce((s, r) => s + Number(r.amount || 0), 0) : null
  return (
    <div className="card">
      <h3>{title} {total != null && <small className="muted">합계 {won(total)}</small>}</h3>
      <table>
        <thead><tr>{cols.map((c) => <th key={c[0]}>{c[1]}</th>)}<th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {cols.map((c) => <td key={c[0]}>{input(c, r[c[0]], (v) => onEdit(table, r.id, { [c[0]]: v }))}</td>)}
              <td><button onClick={() => onDel(table, r.id)}>삭제</button></td>
            </tr>
          ))}
          <tr className="new">
            {cols.map((c) => <td key={c[0]}>{input(c, draft[c[0]], (v) => setDraft({ ...draft, [c[0]]: v }))}</td>)}
            <td><button className="primary" onClick={() => { onAdd(table, draft); setDraft(blank) }}>추가</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

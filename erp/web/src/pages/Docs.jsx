import { useEffect, useMemo, useState } from 'react'
import { supabase, won } from '../lib.js'

// 계약서 · 예약확인서 · 예약의뢰서
// 예약 정보(이름·날짜·금액·항공)는 자동으로 채워지고, 서류에만 쓰는 칸(호텔·식사·약관 등)은 여기서 적어 저장.
// 자동 칸도 고칠 수 있음(이 서류에만 적용). "예약 정보로 되돌리기"를 누르면 다시 자동 값.

const KINDS = { contract: '계약서', confirm: '예약확인서', request: '예약의뢰서' }

const COMPANY = {
  reg: '301-81-32215', name: '㈜아일항공여행사', addr: '충북 청주시 상당구 남사로 93번길 5-1',
  ceo: '이경수', tel: '043-250-7777', fax: '043-250-7779',
}
const DEFAULTS = {
  account: '신한은행 110-213-003810  예금주 : 이경수',
  meals: '일정표 기재 : 조식(   )회, 중식(   )회, 석식(   )회',
  shopping: '무',
  insurance: '해외(3억원-휴대품손해 50만원)',
  special_terms: `※본 약관은 당사에서 규정하는 특별약관이며 본 상품에 명시가 됨으로써 일반약관보다 우선적으로 효력이 발생합니다.
[호텔 (리조트) 풀빌라 취소료 규정]
*이상품은 호텔(리조트) / 풀빌라 객실에 대한 비용을 전액 선납 해 놓은 상품으로서 별도의 취소료가 적용됨을 양해해 주시기 바랍니다.
*호텔(리조트)또는 풀빌라 요금을 완납후 또는 파이널체크 또는 출발 45일전은 리조트에서 취소시 선납한 전액을 취소료로 청구 되어 환불되지 않아 부득이 리조트 취소 규정을 적용하여 취소료가 적용됨을 양해해 주시기 바랍니다.
*항공선발권,열차,중간항공 및 여행 개시 46일전 업무시간까지 취소 통보시 : 계약금 전액환불
*항공선발권,열차,중간항공 및 여행 개시 45일~31일전 업무시간전까지 취소 통보시 : 여행요금의 50%배상
*항공선발권,열차,중간항공 및 여행 개시 30일~22일전 업무시간전까지 취소 통보시 : 여행 요금의 70%배상
*항공선발권,열차,중간항공 및 여행 개시 21일~08일전 업무시간전까지 통보시 : 여행요금의 80% 배상
*항공선발권,열차,중간항공 및 여행 개시 07일~출발당일 업무시간전까지 통보시 : 여행요금의 100% 배상
*항공권,열차,중간항공은 선발권 후 46일전이라도 항공사 규정에 의하여 별도의 취소 수수료는 발생됩니다.
*항공권,열차,중간항공발권후 취소 위약금
본 상품은 고객이 요청하는 시점에 항공권을 선(先)발권하는 허니문 상품이며 발권 이후에는 항공사의 규정에 따른 선(先)발권 취소료가 적용됩니다.
항공사 취소 위약금은 항공사별로 상이하며 일부 항공은 전액 환불되지 않습니다.
특히 아래와 같은 경우 전액 위약금이 발생되며, 전액 환불받을 수 없습니다.
- 사전에 확보해 놓은 블록 항공에 대한 선납금 및 항공료
- 일부항공의 사전고지된 항공편에 대한 선납금 및 항공
발권 후 고객의 귀책사유로 인한 영문변경과 스케줄 변경시에도 항공발권 취소 후 다시 재발권해야 함으로 위와 같은 취소 규정이 적용됨을 원칙으로 합니다.
*임신으로 인한 취소시에도 특별약관이 적용됨을 알려드립니다.`,
  fx_terms: `※ 환율변동에 의해 추가요금이 발생되실 수 있습니다. (국외여행 표준약관 제12조 참조)
※ 여행요금의 변경(국외여행 표준약관 제 12조 참조)
① 국외여행을 실시함에 있어서 이용운송.숙박기관에 지급하여야 할 요금이 계약체결시보다 5%이상 증감하거나 여행요금에 적용된 외화환율이 계약체결시보다 2% 이상 증감한 경우 여행업자 또는 여행자는 그 증감된 금액 범위 내에서 여행요금의 증감을 상대방에게 청구할 수 있습니다.`,
  closing: `(주) 아일항공 여행사(모두투어)와 여행자는 국내, 외 여행조건을 상기와 같이 체결합니다.
본 허니문 상품은 모두투어본사 상품과는 다른 아일항공여행사 허니문 직영 상품입니다.`,
}
const EURO_FX = `★ 상품예약시의 환율 기준으로 책정된 상품가로 예약시점 이후 국제정세 및 다양한 사유로 인해 1유로= 30원이상의 환율의 급격한 인상시에는 상품가의 환율인상비를 추가 요청합니다.(현금 살 때 환율 기준)
* ~29원까지 당사 부담 / 30원 인상=1인 2만 / 40원=4만원 / 50원=6만 / 60원=8만 / 70원=10만 / 80원=12만 / 90원=14만 / 100원=16만씩 1인당 추가 요청 합니다.`

const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)
const addDays = (d, n) => { if (!d) return ''; const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) }
const kdate = (d) => (d ? `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일` : '')
const num = (v) => Number(String(v ?? '').replace(/[^\d-]/g, '')) || 0
const title = (en = '', role) => (/\b(MR|MS|MRS|MISS|MSTR)$/i.test(en.trim()) ? '' : role === 'bride' ? 'MS' : role === 'groom' ? 'MR' : '')

export default function Docs({ id, kind = 'contract' }) {
  const [src, setSrc] = useState(null)       // 예약에서 온 값
  const [data, setData] = useState({})       // 서류에만 쓰는 값 / 고친 값
  const [assets, setAssets] = useState({})
  const [msg, setMsg] = useState('')
  const [dirty, setDirty] = useState(false)
  const [noTable, setNoTable] = useState(false)

  useEffect(() => {
    (async () => {
      const [b, s, tr, fs, pi, hd, doc, cs, st] = await Promise.all([
        supabase.from('bookings').select('*').eq('id', id).single(),
        supabase.from('booking_summary').select('sale_total,paid_total,receivable,staff_name,partner_name').eq('id', id).maybeSingle(),
        supabase.from('travelers').select('*').eq('booking_id', id).order('sort_order'),
        supabase.from('flight_segments').select('*').eq('booking_id', id).order('created_at'),
        supabase.from('payments_in').select('*').eq('booking_id', id).order('paid_on'),
        supabase.from('honeymoon_details').select('*').eq('booking_id', id).maybeSingle(),
        supabase.from('booking_docs').select('data').eq('booking_id', id).maybeSingle(),
        supabase.from('consultations').select('wedding_date,wedding_hall,groom_email,bride_email').eq('booking_id', id).maybeSingle(),
        supabase.from('doc_settings').select('key,value'),
      ])
      const bk = b.data || {}
      let contact = ''
      if (bk.partner_id) {
        const { data: pc } = await supabase.from('partner_contacts').select('name,title').eq('partner_id', bk.partner_id).limit(1)
        contact = pc?.[0] ? `${pc[0].name}${pc[0].title ? ' ' + pc[0].title : ''}` : ''
      }
      setSrc({ b: bk, s: s.data || {}, tr: tr.data || [], fs: fs.data || [], pi: pi.data || [], hd: hd.data || {}, cs: cs.data || {}, contact })
      if (doc.error) setNoTable(true)
      setData(doc.data?.data || {})
      setAssets(Object.fromEntries((st.data || []).map((r) => [r.key, r.value])))
    })()
  }, [id])

  // 자동으로 채울 값
  const auto = useMemo(() => {
    if (!src) return {}
    const { b, s, tr, fs, pi, hd, cs, contact } = src
    const g = tr.find((t) => t.role === 'groom') || tr[0] || {}
    const r = tr.find((t) => t.role === 'bride') || (tr[1] !== g ? tr[1] : null) || {}
    const deposit = pi.filter((p) => p.kind === 'deposit').reduce((a, p) => a + num(p.amount), 0)
    const airlines = [...new Set(fs.map((f) => f.airline).filter(Boolean))].join(' + ')
    return {
      doc_date: b.contracted_on || today(),
      title: b.title || '',
      depart_on: b.depart_on || '', return_on: b.return_on || '',
      period: [b.nights ? `${b.nights}박` : '', b.days ? `${b.days}일` : ''].filter(Boolean).join(' '),
      wedding_date: cs.wedding_date || '',
      price_pp: b.price_per_person ? won(b.price_per_person) : '',
      total: won(s.sale_total), deposit: deposit ? won(deposit) : won(s.paid_total),
      paid: won(s.paid_total), balance: won(s.receivable),
      final_due: addDays(b.depart_on, -45),
      groom_ko: g.name_ko || '', groom_en: g.name_en || '', groom_phone: g.phone || '', groom_email: cs.groom_email || '',
      bride_ko: r.name_ko || '', bride_en: r.name_en || '', bride_phone: r.phone || '', bride_email: cs.bride_email || '',
      hotels: hd.resort_room || '',
      airline: airlines,
      flights: fs.map((f) => [f.airline, f.route, f.pnr && `PNR ${f.pnr}`].filter(Boolean).join('  ')).join('\n'),
      benefits: hd.gift || '',
      staff_name: s.staff_name || '',
      partner_name: s.partner_name || '', partner_contact: contact,
      pax: b.pax || tr.length,
      booking_code: b.booking_code || '',
      payments: pi.map((p) => `${p.paid_on || ''}  ${({ deposit: '계약금', interim: '중도금', balance: '잔금', extra: '추가금', refund: '환불' })[p.kind] || ''}  ${won(p.amount)}`).join('\n'),
      ...DEFAULTS,
    }
  }, [src])

  const v = (k) => (data[k] ?? auto[k] ?? '')
  const put = (k, val) => { setData({ ...data, [k]: val }); setDirty(true); setMsg('') }
  const changed = (k) => data[k] !== undefined && data[k] !== auto[k]

  // 화면에선 입력칸, 인쇄하면 글자만
  const F = ({ k, w, ph, area, rows = 3, cls = '' }) => {
    const c = `doc-in ${changed(k) ? 'chg' : ''} ${cls}`
    if (!area) return (<>
      <input className={`${c} no-print`} value={v(k)} placeholder={ph || ' '} onChange={(e) => put(k, e.target.value)} style={w ? { width: w } : undefined} />
      <span className="print-only-inline">{v(k)}</span>
    </>)
    const lines = String(v(k)).split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 90)), 0)
    return (<>
      <textarea className={`${c} no-print`} rows={Math.max(rows, lines)} value={v(k)} placeholder={ph || ' '} onChange={(e) => put(k, e.target.value)} />
      {v(k) && <div className={`print-only doc-print ${cls}`}>{v(k)}</div>}
    </>)
  }

  const save = async () => {
    // 자동 값과 같은 칸은 저장하지 않음 → 예약을 고치면 서류도 따라 바뀜
    const keep = Object.fromEntries(Object.entries(data).filter(([k, val]) => val !== auto[k]))
    const { error } = await supabase.from('booking_docs').upsert({ booking_id: id, data: keep, updated_at: new Date().toISOString() })
    if (error) return setMsg(`⚠️ 저장 못 했어요: ${error.message}`)
    setData(keep); setDirty(false); setMsg('✅ 저장했어요.')
  }
  const reset = () => {
    const keep = Object.fromEntries(Object.entries(data).filter(([k]) => !(k in auto) || k in DEFAULTS))
    setData(keep); setDirty(true); setMsg('예약 정보로 되돌렸어요. 저장을 눌러 주세요.')
  }

  if (!src) return <p className="muted">불러오는 중…</p>
  const staffStamp = assets[`stamp:${v('staff_name')}`]

  return (
    <section className="docs">
      <div className="row no-print">
        <a href={`#booking/${id}`}>← 예약으로</a>
        <div className="seg">
          {Object.entries(KINDS).map(([k, label]) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => (location.hash = `doc/${id}/${k}`)}>{label}</button>
          ))}
        </div>
        <span className="spacer" />
        {msg && <span className={msg.startsWith('⚠️') ? 'error' : 'muted'}>{msg}</span>}
        <button onClick={reset}>예약 정보로 되돌리기</button>
        <button onClick={save} className={dirty ? 'primary' : ''}>저장</button>
        <button className="primary" onClick={() => { if (dirty) save(); setTimeout(() => print(), 50) }}>인쇄 / PDF</button>
      </div>
      {noTable && <p className="error no-print">⚠️ 서류 저장 표가 아직 없어요. "서류양식_올리기.sql"을 SQL 편집기에 붙여넣어 주세요. (보기·인쇄는 돼요)</p>}
      <p className="muted no-print doc-help">파란 글씨 = 예약에서 자동으로 온 값 · 노란 칸 = 이 서류에서 고친 값. 빈칸은 눌러서 적으면 돼요.</p>

      <div className="paper">
        <img className="doc-header" src="/doc-header.png" alt="허니트립 ㈜아일항공여행사" />

        {kind === 'contract' && (<>
          <div className="doc-title">신혼여행 (국외) 계약서 <small>계약일 {F({ k: 'doc_date', w: 110 })}</small></div>
          <table className="doc-t">
            <tbody>
              <tr><th>여행상품</th><td colSpan={5}>{F({ k: 'title' })}</td></tr>
              <tr><th>여행기간</th><td colSpan={3}>{F({ k: 'depart_on', w: 110 })} ~ {F({ k: 'return_on', w: 110 })} ({F({ k: 'period', w: 90 })})</td>
                <th>예식일</th><td>{F({ k: 'wedding_date', w: 110 })}</td></tr>
              <tr><th rowSpan={3}>여행요금</th><th className="sub">1인요금</th><td>{F({ k: 'price_pp' })}</td><th className="sub">신청금</th><td>{F({ k: 'deposit' })}</td>
                <td>최종결제일 {F({ k: 'final_due', w: 110 })}</td></tr>
              <tr><th className="sub">총 액</th><td>{F({ k: 'total' })}</td><th className="sub">잔 액</th><td colSpan={2}>{F({ k: 'balance' })}</td></tr>
              <tr><th className="sub">계좌번호</th><td colSpan={4}>{F({ k: 'account' })}</td></tr>
              <tr><th rowSpan={4}>성 명<br /><small>(한글/영문)</small></th><th className="sub" rowSpan={2}>신 랑</th>
                <td>{F({ k: 'groom_ko', ph: '한글' })}</td><th className="sub">전화번호</th><td colSpan={2}>{F({ k: 'groom_phone' })}</td></tr>
              <tr><td>{F({ k: 'groom_en', ph: '영문' })}</td><th className="sub">E-메일</th><td colSpan={2}>{F({ k: 'groom_email' })}</td></tr>
              <tr><th className="sub" rowSpan={2}>신 부</th>
                <td>{F({ k: 'bride_ko', ph: '한글' })}</td><th className="sub">전화번호</th><td colSpan={2}>{F({ k: 'bride_phone' })}</td></tr>
              <tr><td>{F({ k: 'bride_en', ph: '영문' })}</td><th className="sub">E-메일</th><td colSpan={2}>{F({ k: 'bride_email' })}</td></tr>
              <tr><th rowSpan={4}>여행조건</th><th className="sub">호 텔</th><td colSpan={4}>{F({ k: 'hotels', area: true, rows: 2, ph: '예: 오스트리아(비엔나 2박 - 할슈타트 1박), 체코(체스키크룸로프 1박 - 프라하 2박)' })}</td></tr>
              <tr><th className="sub">식 사</th><td colSpan={4}>{F({ k: 'meals' })}</td></tr>
              <tr><th className="sub">쇼 핑</th><td>{F({ k: 'shopping', w: 60 })}</td><th className="sub">항 공</th><td colSpan={2}>{F({ k: 'airline', ph: '예: 대한항공+아시아나항공' })}</td></tr>
              <tr><th className="sub">여행보험</th><td colSpan={4}>{F({ k: 'insurance' })}</td></tr>
              <tr><th>특별약관</th><td colSpan={5}>{F({ k: 'special_terms', area: true, rows: 14, cls: 'small' })}</td></tr>
              <tr><th>환 율</th><td colSpan={5}>
                {F({ k: 'fx_terms', area: true, rows: 4, cls: 'small' })}
                <div className="doc-line">기준환율 {F({ k: 'fx_rate', w: 220, ph: '예: 1유로 = 1,675원 / 현찰 살 때' })}
                  {!v('fx_extra') && <button className="no-print mini" onClick={() => put('fx_extra', EURO_FX)}>+ 유럽 환율규정 넣기</button>}</div>
                {(v('fx_extra') || '') && F({ k: 'fx_extra', area: true, rows: 3, cls: 'small' })}
              </td></tr>
              <tr><th>기 타</th><td colSpan={5}>{F({ k: 'benefits', area: true, rows: 2, ph: '허니문 사은품 / 계약자 특전 등' })}</td></tr>
            </tbody>
          </table>
          <div className="doc-closing">{F({ k: 'closing', area: true, rows: 2, cls: 'center' })}</div>
          <div className="doc-date">{kdate(v('doc_date'))}</div>
          <div className="doc-sign">
            <div className="co">
              <p>여행업자 등록번호 : {COMPANY.reg}</p>
              <p>상 호 : {COMPANY.name}</p>
              <p>주 소 : {COMPANY.addr}</p>
              <p>대 표 자 : {COMPANY.ceo} <span className="seal-at">(인){assets['seal:company'] && <img className="seal" src={assets['seal:company']} alt="" />}</span></p>
              <p>전 화 : {COMPANY.tel}</p>
              <p>담당자 : {F({ k: 'staff_name', w: 80 })} <span className="seal-at">(서명){staffStamp && <img className="stamp" src={staffStamp} alt="" />}</span></p>
            </div>
            <div className="cu">
              <p>여 행 자 성 명 : ______________________ (서명)</p>
              <p>주민번호 : ____________ - ____________</p>
            </div>
          </div>
        </>)}

        {kind === 'confirm' && (<>
          <div className="doc-title">허니문 예약확인서 <small>발행일 {F({ k: 'doc_date', w: 110 })}</small></div>
          <p className="doc-lead">{v('groom_ko')}{v('bride_ko') && ` · ${v('bride_ko')}`} 님, 아일항공여행사에서 예약해 주셔서 감사합니다. 아래 내용으로 예약이 확정되었습니다.</p>
          <table className="doc-t">
            <tbody>
              <tr><th>예약번호</th><td>{v('booking_code')}</td><th>담당자</th><td>{F({ k: 'staff_name' })} ({COMPANY.tel})</td></tr>
              <tr><th>여행상품</th><td colSpan={3}>{F({ k: 'title' })}</td></tr>
              <tr><th>여행기간</th><td colSpan={3}>{F({ k: 'depart_on', w: 110 })} ~ {F({ k: 'return_on', w: 110 })} ({F({ k: 'period', w: 90 })})</td></tr>
            </tbody>
          </table>
          <h4>여행자</h4>
          <table className="doc-t">
            <thead><tr><th></th><th>한글 이름</th><th>영문 이름 (여권과 같아야 해요)</th><th>연락처</th></tr></thead>
            <tbody>
              <tr><th>신랑</th><td>{F({ k: 'groom_ko' })}</td><td>{F({ k: 'groom_en' })}</td><td>{F({ k: 'groom_phone' })}</td></tr>
              <tr><th>신부</th><td>{F({ k: 'bride_ko' })}</td><td>{F({ k: 'bride_en' })}</td><td>{F({ k: 'bride_phone' })}</td></tr>
            </tbody>
          </table>
          <h4>항공</h4>
          {F({ k: 'pnr_text', area: true, rows: 5, cls: 'mono', ph: '항공 예약 내용 (예: KE 937 07DEC ICN-VIE 11:55-16:55)' })}
          {!v('pnr_text') && v('flights') && <pre className="doc-pre">{v('flights')}</pre>}
          <h4>호텔 · 일정</h4>
          {F({ k: 'hotels', area: true, rows: 3 })}
          <h4>포함 사항 · 특전</h4>
          {F({ k: 'benefits', area: true, rows: 2 })}
          {F({ k: 'local_notes', area: true, rows: 3, ph: '현지 지불 사항 (예: 비엔나 가이드 투어 1인 100유로 현지 직불)' })}
          <h4>요금</h4>
          <table className="doc-t">
            <tbody>
              <tr><th>총 여행요금</th><td>{F({ k: 'total' })}</td><th>입금하신 금액</th><td>{F({ k: 'paid' })}</td></tr>
              <tr><th>남은 금액</th><td><b>{F({ k: 'balance' })}</b></td><th>잔금 마감일</th><td>{F({ k: 'final_due', w: 110 })}</td></tr>
              <tr><th>입금 계좌</th><td colSpan={3}>{F({ k: 'account' })}</td></tr>
            </tbody>
          </table>
          <h4>꼭 확인해 주세요</h4>
          {F({ k: 'confirm_notes', area: true, rows: 4, ph: '', cls: 'small' })}
          {!data.confirm_notes && <ul className="doc-ul">
            <li>여권 영문 이름이 위와 다르면 바로 알려 주세요. 발권 후 이름을 바꾸면 수수료가 생길 수 있어요.</li>
            <li>여권 남은 기간이 출발일 기준 6개월 이상인지 확인해 주세요.</li>
            <li>취소·변경은 계약서의 특별약관을 따릅니다.</li>
          </ul>}
          <div className="doc-foot">{COMPANY.name} · {COMPANY.addr} · T.{COMPANY.tel} · F.{COMPANY.fax}</div>
        </>)}

        {kind === 'request' && (<>
          <div className="doc-title">&lt;&lt; 허니문 예약 의뢰서 &gt;&gt;</div>
          <table className="doc-t">
            <tbody>
              <tr><th>발 신</th><td>아일항공여행사</td><th>담 당</th><td>{F({ k: 'staff_name' })} ({COMPANY.tel})</td></tr>
              <tr><th>수 신</th><td>{F({ k: 'partner_name', ph: '랜드사' })}</td><th>담 당</th><td>{F({ k: 'partner_contact' })}</td></tr>
              <tr><th>예약일</th><td colSpan={3}>{F({ k: 'doc_date', w: 110 })}</td></tr>
            </tbody>
          </table>
          <table className="doc-t">
            <thead><tr><th>성별</th><th>NAME-한</th><th>NAME-영</th><th>타이틀</th><th>연락처</th><th>기타</th></tr></thead>
            <tbody>
              <tr><td className="c">男</td><td>{F({ k: 'groom_ko' })}</td><td>{F({ k: 'groom_en' })}</td><td className="c">{title(v('groom_en'), 'groom')}</td><td>{F({ k: 'groom_phone' })}</td><td>{F({ k: 'groom_etc' })}</td></tr>
              <tr><td className="c">女</td><td>{F({ k: 'bride_ko' })}</td><td>{F({ k: 'bride_en' })}</td><td className="c">{title(v('bride_en'), 'bride')}</td><td>{F({ k: 'bride_phone' })}</td><td>{F({ k: 'bride_etc' })}</td></tr>
            </tbody>
          </table>
          <table className="doc-t">
            <tbody>
              <tr><th>상 품 명</th><td>{F({ k: 'title' })}</td></tr>
              <tr><th>출 발 일</th><td>{F({ k: 'depart_on', w: 110 })}</td></tr>
              <tr><th>도 착 일</th><td>{F({ k: 'return_on', w: 110 })}</td></tr>
              <tr><th>항 공</th><td>{F({ k: 'airline' })}</td></tr>
              <tr><th>호 텔</th><td>{F({ k: 'hotels', area: true, rows: 3 })}</td></tr>
            </tbody>
          </table>
          <p className="doc-center">위와 같이 허니문 예약 하여 주시기 바랍니다.</p>
          <h4>&lt;기타 요청 사항&gt;</h4>
          {F({ k: 'pnr_text', area: true, rows: 6, cls: 'mono', ph: 'PNR 내용을 붙여넣으세요' })}
          {!v('pnr_text') && v('flights') && <pre className="doc-pre">{v('flights')}</pre>}
          {F({ k: 'requests', area: true, rows: 5, ph: '요금·기준환율·현지 직불 투어·특별 요청 등' })}
          <div className="doc-foot">{COMPANY.name} · T.{COMPANY.tel} · F.{COMPANY.fax}</div>
        </>)}
      </div>
    </section>
  )
}

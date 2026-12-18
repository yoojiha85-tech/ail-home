import { useEffect, useMemo, useState } from 'react'
import { supabase, won, PAY_KIND } from '../lib.js'
import { parsePnr, splitStays, splitItems, prettyDate, AIRPORT } from '../docparse.js'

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
    const deposit = pi.filter((p) => ['deposit', 'application'].includes(p.kind)).reduce((a, p) => a + num(p.amount), 0)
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
      groom_ko: g.name_ko || '', groom_en: g.name_en || '', groom_phone: g.phone || '', groom_email: g.email || cs.groom_email || '',
      bride_ko: r.name_ko || '', bride_en: r.name_en || '', bride_phone: r.phone || '', bride_email: r.email || cs.bride_email || '',
      hotels: hd.resort_room || '',
      airline: airlines,
      flights: fs.map((f) => [f.airline, f.route, f.pnr && `PNR ${f.pnr}`].filter(Boolean).join('  ')).join('\n'),
      benefits: hd.gift || '',
      staff_name: s.staff_name || '',
      partner_name: s.partner_name || '', partner_contact: contact,
      pax: b.pax || tr.length,
      booking_code: b.booking_code || '',
      payments: pi.map((p) => `${p.paid_on || ''}  ${PAY_KIND[p.kind] || ''}  ${won(p.amount)}`).join('\n'),
      ...DEFAULTS,
    }
  }, [src])

  const v = (k) => (data[k] ?? auto[k] ?? '')
  const put = (k, val) => { setData({ ...data, [k]: val }); setDirty(true); setMsg('') }
  const changed = (k) => data[k] !== undefined && data[k] !== auto[k]

  // 화면에선 입력칸, 인쇄하면 글자만
  const F = ({ k, w, ph, area, rows = 3, cls = '', fmt }) => {
    const c = `doc-in ${changed(k) ? 'chg' : ''} ${cls}`
    if (!area) return (<>
      <input className={`${c} no-print`} value={v(k)} placeholder={ph || ' '} onChange={(e) => put(k, e.target.value)} style={w ? { width: w } : undefined} />
      <span className="print-only-inline">{fmt ? fmt(v(k)) : v(k)}</span>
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

        {kind === 'confirm' && <Confirm F={F} v={v} data={data} />}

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

// ───────── 허니문 예약확인서 (고객용) ─────────
// 위에서 아래로: 인사 → 한눈에 요약 → 여행자 → 항공 → 숙박 → 포함사항 → 요금 → 꼭 확인
// 항공·호텔·포함사항은 줄글을 표/목록으로 바꿔 보여 주고, 원문은 "고치기"를 눌러 수정.
const NOTES = [
  '여권 영문 이름이 위와 다르면 바로 알려 주세요. 발권 후 이름을 바꾸면 수수료가 생길 수 있어요.',
  '여권 남은 기간이 출발일 기준 6개월 이상인지 확인해 주세요.',
  '취소·변경은 계약서의 특별약관을 따릅니다.',
]
const addD = (d, n) => { if (!d) return ''; const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
const md = (d) => prettyDate(d, false)

function Edit({ label, open, children }) {
  return (
    <details className="cf-edit no-print" open={open}>
      <summary>✏️ {label}</summary>
      {children}
    </details>
  )
}

function Confirm({ F, v, data }) {
  const pnrSrc = v('pnr_text')
  const air = parsePnr(pnrSrc, v('depart_on') || v('doc_date'))
  const stays = splitStays(v('hotels'))
  const items = splitItems(v('benefits'))
  const notes = data.confirm_notes ? String(data.confirm_notes).split('\n').map((x) => x.replace(/^[-*•·]\s*/, '').trim()).filter(Boolean) : NOTES
  const names = [v('groom_ko'), v('bride_ko')].filter(Boolean).join(' · ')

  // 검수: 항공 날짜와 여행기간이 맞는지 (화면에만 보임)
  const warn = []
  if (air?.segs.length) {
    const first = air.segs[0]; const last = air.segs[air.segs.length - 1]
    const backOn = addD(last.date, last.plus)
    if (v('depart_on') && first.date !== v('depart_on')) warn.push(`첫 항공편 날짜(${md(first.date)})와 출발일(${md(v('depart_on'))})이 달라요.`)
    if (v('return_on') && backOn !== v('return_on')) warn.push(`마지막 항공편 도착(${md(backOn)})과 여행기간 도착일(${md(v('return_on'))})이 달라요.`)
  }

  return (<>
    <div className="cf-head">
      <div>
        <div className="cf-eyebrow">HONEYMOON CONFIRMATION</div>
        <div className="cf-title">허니문 예약확인서</div>
      </div>
      <dl className="cf-meta">
        <div><dt>예약번호</dt><dd>{v('booking_code') || '-'}</dd></div>
        <div><dt>발행일</dt><dd>{F({ k: 'doc_date', w: 110, fmt: (d) => prettyDate(d) })}</dd></div>
      </dl>
    </div>

    <div className="cf-hello">
      <b>{names || '고객'} 님,</b> 아일항공여행사에서 예약해 주셔서 감사합니다.<br />
      아래 내용으로 허니문 예약이 <em>확정</em>되었습니다.
    </div>

    <div className="cf-sum">
      <div className="cf-sum-main">
        <span className="cf-lbl">여행상품</span>
        <div className="big">{F({ k: 'title' })}</div>
      </div>
      <div>
        <span className="cf-lbl">여행기간</span>
        <div className="mid">
          {F({ k: 'depart_on', w: 104, fmt: (d) => prettyDate(d) })} ~ {F({ k: 'return_on', w: 104, fmt: (d) => prettyDate(d, false) })}
        </div>
        <div className="cf-badge">{F({ k: 'period', w: 90 })}</div>
      </div>
      <div>
        <span className="cf-lbl">담당자</span>
        <div className="mid">{F({ k: 'staff_name', w: 110 })}</div>
        <div className="cf-sub">T. {COMPANY.tel}</div>
      </div>
    </div>
    {warn.length > 0 && <div className="cf-warn no-print">⚠️ 확인해 주세요 (인쇄엔 안 나와요)<br />{warn.map((w) => <div key={w}>· {w}</div>)}</div>}

    <h4 className="cf-h"><i>01</i>여행자</h4>
    <table className="cf-t">
      <colgroup><col style={{ width: '13%' }} /><col style={{ width: '22%' }} /><col style={{ width: '37%' }} /><col style={{ width: '28%' }} /></colgroup>
      <thead><tr><th></th><th>한글 이름</th><th>영문 이름 <small>(여권 기준)</small></th><th>연락처</th></tr></thead>
      <tbody>
        <tr><th>신랑</th><td>{F({ k: 'groom_ko' })}</td><td className="en">{F({ k: 'groom_en' })}</td><td>{F({ k: 'groom_phone' })}</td></tr>
        <tr><th>신부</th><td>{F({ k: 'bride_ko' })}</td><td className="en">{F({ k: 'bride_en' })}</td><td>{F({ k: 'bride_phone' })}</td></tr>
      </tbody>
    </table>

    <h4 className="cf-h"><i>02</i>항공 일정{air?.locator && <span className="cf-h-r">항공 예약번호 <b>{air.locator}</b></span>}</h4>
    {air ? (
      <table className="cf-t cf-air">
        <colgroup><col style={{ width: '17%' }} /><col style={{ width: '22%' }} /><col style={{ width: '29%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /></colgroup>
        <thead><tr><th>날짜</th><th>항공편</th><th>구간</th><th>출발</th><th>도착</th></tr></thead>
        <tbody>
          {air.segs.map((s, i) => (
            <tr key={i}>
              <td className="c">{md(s.date)}</td>
              <td><b>{s.flight}</b> <small>{s.airline}</small>{s.operated && <div className="cf-op">실제 운항 {s.operated}</div>}</td>
              <td>{AIRPORT[s.from] || s.from} <small>{s.from}</small> → {AIRPORT[s.to] || s.to} <small>{s.to}</small></td>
              <td className="c t">{s.dep}</td>
              <td className="c t">{s.arr}{s.plus > 0 && <sup>+{s.plus}</sup>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : pnrSrc ? <div className="doc-print mono cf-box">{pnrSrc}</div>
      : v('flights') ? <pre className="doc-pre">{v('flights')}</pre> : <p className="cf-empty">항공 일정은 확정되면 따로 안내해 드려요.</p>}
    {air && <p className="cf-foot-note">모든 시간은 현지 시간이에요. <sup>+1</sup> 은 다음 날 도착이에요.</p>}
    <Edit label="항공 예약 원문(PNR) 붙여넣기 · 고치기" open={!pnrSrc}>
      {F({ k: 'pnr_text', area: true, rows: 5, cls: 'mono', ph: '항공 예약 내용을 그대로 붙여넣으면 위에 표로 바뀌어요 (예: 3  EK 323 U 11APR 7 ICNDXB HK2  2355 0425  12APR)' })}
    </Edit>

    <h4 className="cf-h"><i>03</i>숙박</h4>
    {stays.length ? (
      <ol className="cf-stays">
        {stays.map((s, i) => (
          <li key={i}>
            <span className="n">{i + 1}</span>
            <div className="what"><b>{s.name}</b>{(s.room || s.meal) && <small>{[s.room, s.meal].filter(Boolean).join(' · ')}</small>}</div>
            {s.nights && <span className="cf-badge">{s.nights}박</span>}
          </li>
        ))}
      </ol>
    ) : <p className="cf-empty">숙박 정보는 확정되면 따로 안내해 드려요.</p>}
    <Edit label="숙박 내용 고치기 (호텔마다 + 로 나눠 적기)" open={!v('hotels')}>
      {F({ k: 'hotels', area: true, rows: 2, ph: '예: 럭스 그랑고브(주니어 스윗/HB) 2박+포시즌(가든 풀 빌라/HB) 2박' })}
    </Edit>

    <h4 className="cf-h"><i>04</i>포함 사항 · 특전</h4>
    {items.length ? <ul className="cf-chips">{items.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="cf-empty">포함 사항은 따로 안내해 드려요.</p>}
    {v('local_notes') && <div className="cf-note"><b>현지에서 내실 금액</b><div className="doc-print">{v('local_notes')}</div></div>}
    <Edit label="포함 사항 · 현지 지불 고치기" open={!v('benefits')}>
      {F({ k: 'benefits', area: true, rows: 2, ph: '쉼표(,)로 나눠 적기. 예: 허니문 사은품 택1, 핵심 3종 투어, 리조트 간 이동' })}
      {F({ k: 'local_notes', area: true, rows: 2, ph: '현지 지불 사항 (예: 비엔나 가이드 투어 1인 100유로 현지 직불)' })}
    </Edit>

    <h4 className="cf-h"><i>05</i>요금</h4>
    <div className="cf-pay">
      <div><span className="cf-lbl">총 여행요금</span><b>{F({ k: 'total' })}</b></div>
      <div><span className="cf-lbl">입금하신 금액</span><b>{F({ k: 'paid' })}</b></div>
      <div className="hot"><span className="cf-lbl">남은 금액</span><b>{F({ k: 'balance' })}</b></div>
    </div>
    <table className="cf-t cf-paybank">
      <colgroup><col style={{ width: '18%' }} /><col /></colgroup>
      <tbody>
        <tr><th>잔금 마감일</th><td>{F({ k: 'final_due', w: 110, fmt: (d) => prettyDate(d) })} <small className="muted">까지 입금해 주세요</small></td></tr>
        <tr><th>입금 계좌</th><td>{F({ k: 'account' })}</td></tr>
      </tbody>
    </table>

    <h4 className="cf-h"><i>06</i>꼭 확인해 주세요</h4>
    <ul className="cf-check">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
    <Edit label="안내 문구 바꾸기 (줄마다 한 가지, 비우면 기본 문구)">
      {F({ k: 'confirm_notes', area: true, rows: 4, cls: 'small', ph: NOTES.join('\n') })}
    </Edit>

    <div className="cf-thanks">행복한 허니문이 되도록 끝까지 함께하겠습니다.</div>
    <div className="doc-foot">{COMPANY.name} · {COMPANY.addr} · T.{COMPANY.tel} · F.{COMPANY.fax}</div>
  </>)
}

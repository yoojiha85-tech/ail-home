// 예약확인서에서 쓰는 "글 → 보기 좋은 표" 도우미
// 항공 PNR 원문, 호텔 줄글, 포함사항 줄글을 고객이 읽기 쉬운 모양으로 나눔.
// 못 알아보는 모양이면 null/원문 그대로 돌려줌 → 화면은 원문을 보여 줌.

const WD = '일월화수목금토'
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 }

export const AIRPORT = {
  ICN: '인천', GMP: '김포', PUS: '부산', CJU: '제주', TAE: '대구', CJJ: '청주',
  DXB: '두바이', DOH: '도하', AUH: '아부다비', IST: '이스탄불', CMB: '콜롬보',
  MRU: '모리셔스', MLE: '몰디브', SEZ: '세이셸', PPT: '타히티', NAN: '피지',
  SIN: '싱가포르', BKK: '방콕', HKT: '푸켓', USM: '코사무이', DPS: '발리', KUL: '쿠알라룸푸르', BKI: '코타키나발루',
  CEB: '세부', MNL: '마닐라', DAD: '다낭', CXR: '나트랑', PQC: '푸꾸옥', SGN: '호찌민', HAN: '하노이',
  HKG: '홍콩', TPE: '타이베이', NRT: '도쿄 나리타', HND: '도쿄 하네다', KIX: '오사카', FUK: '후쿠오카', OKA: '오키나와',
  GUM: '괌', SPN: '사이판', HNL: '호놀룰루', OGG: '마우이', KOA: '코나', LIH: '카우아이',
  LAX: 'LA', SFO: '샌프란시스코', LAS: '라스베이거스', JFK: '뉴욕', SEA: '시애틀', CUN: '칸쿤', YVR: '밴쿠버',
  SYD: '시드니', BNE: '브리즈번', OOL: '골드코스트', MEL: '멜버른', CNS: '케언스', AKL: '오클랜드', ZQN: '퀸스타운',
  CDG: '파리', FCO: '로마', VCE: '베네치아', MXP: '밀라노', NAP: '나폴리', FLR: '피렌체', NCE: '니스',
  VIE: '비엔나', PRG: '프라하', BUD: '부다페스트', ZRH: '취리히', GVA: '제네바', MUC: '뮌헨', FRA: '프랑크푸르트',
  AMS: '암스테르담', LHR: '런던', BCN: '바르셀로나', MAD: '마드리드', LIS: '리스본', ATH: '아테네', JTR: '산토리니',
  DBV: '두브로브니크', ZAG: '자그레브', SPU: '스플리트', HEL: '헬싱키', WAW: '바르샤바',
}
export const AIRLINE = {
  KE: '대한항공', OZ: '아시아나항공', '7C': '제주항공', LJ: '진에어', TW: '티웨이항공', BX: '에어부산', ZE: '이스타항공', RS: '에어서울',
  EK: '에미레이트항공', QR: '카타르항공', EY: '에티하드항공', TK: '터키항공', MK: '에어모리셔스', UL: '스리랑카항공',
  SQ: '싱가포르항공', TG: '타이항공', CX: '캐세이퍼시픽', GA: '가루다항공', VN: '베트남항공', PR: '필리핀항공', MH: '말레이시아항공',
  JL: '일본항공', NH: '전일본공수', HA: '하와이안항공', DL: '델타항공', UA: '유나이티드항공', AA: '아메리칸항공', AC: '에어캐나다',
  QF: '콴타스항공', NZ: '에어뉴질랜드', AF: '에어프랑스', KL: 'KLM', LH: '루프트한자', BA: '영국항공', AY: '핀에어', LO: '폴란드항공',
  AZ: 'ITA항공', OS: '오스트리아항공', LX: '스위스항공', TN: '에어타히티누이', FJ: '피지항공',
}
const OPERATED = { EMIRATES: '에미레이트항공', 'QATAR AIRWAYS': '카타르항공', 'KOREAN AIR': '대한항공', 'ASIANA AIRLINES': '아시아나항공' }

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// 2027-04-11 → 2027.04.11 (일)
export const prettyDate = (s, withYear = true) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return s || ''
  const d = new Date(`${s.slice(0, 10)}T00:00:00`)
  return `${withYear ? s.slice(0, 4) + '.' : ''}${s.slice(5, 7)}.${s.slice(8, 10)} (${WD[d.getDay()]})`
}

// "11APR" → 날짜. 연도는 기준일(출발일)과 가까운 쪽으로.
const pnrDate = (ddmon, base) => {
  const m = /^(\d{2})([A-Z]{3})$/.exec(ddmon || '')
  if (!m || !MON[m[2]]) return ''
  const b = base ? new Date(`${base}T00:00:00`) : new Date()
  let d = new Date(b.getFullYear(), MON[m[2]] - 1, +m[1])
  if (d - b < -180 * 864e5) d = new Date(b.getFullYear() + 1, MON[m[2]] - 1, +m[1])
  if (d - b > 185 * 864e5) d = new Date(b.getFullYear() - 1, MON[m[2]] - 1, +m[1])
  return iso(d)
}
const hhmm = (t) => `${t.slice(0, 2)}:${t.slice(2)}`

// 아마데우스/갈릴레오 PNR 원문 → { locator, segs: [{date, flight, airline, from, to, dep, arr, arrDate, plus, operated}] }
// 예: "3  EK 323 U 11APR 7 ICNDXB HK2  2355 0425  12APR  E  EK/DJW4PN"
const SEG = /^\s*\d{1,2}\s+([A-Z0-9]{2})\s*(\d{1,4})\s+[A-Z]\s+(\d{2}[A-Z]{3})\s+(?:\d\s+)?\*?([A-Z]{3})([A-Z]{3})\s+[A-Z]{2}\d{0,2}\s+(\d{4})\s+(\d{4})(?:\s*\+(\d))?(?:\s+(\d{2}[A-Z]{3}))?/
export function parsePnr(text, base) {
  if (!text) return null
  const segs = []
  let locator = ''
  for (const raw of String(text).split('\n')) {
    const line = raw.toUpperCase()
    const m = SEG.exec(line)
    if (m) {
      const [, al, no, dd, from, to, dep, arr, plus, arrDd] = m
      const date = pnrDate(dd, base)
      const arrDate = arrDd ? pnrDate(arrDd, date) : ''
      let days = plus ? +plus : 0
      if (arrDate && date) days = Math.round((new Date(arrDate) - new Date(date)) / 864e5)
      else if (!plus && arr < dep) days = 1
      segs.push({ date, flight: `${al}${no}`, airline: AIRLINE[al] || al, from, to, dep: hhmm(dep), arr: hhmm(arr), plus: days, operated: '' })
      continue
    }
    const op = /OPERATED BY\s+(.+)$/.exec(line)
    if (op && segs.length) { const n = op[1].trim(); segs[segs.length - 1].operated = OPERATED[n] || n; continue }
    if (!segs.length && !locator && /^\s*[A-Z0-9]{6}\s*$/.test(line)) locator = line.trim()
  }
  return segs.length ? { locator, segs } : null
}

// 괄호 밖의 + , 줄바꿈으로 나누기
const splitOut = (s, seps) => {
  const out = []; let cur = ''; let depth = 0
  for (const ch of String(s || '')) {
    if ('([（'.includes(ch)) depth++
    if (')]）'.includes(ch)) depth = Math.max(0, depth - 1)
    if (depth === 0 && seps.includes(ch)) { if (cur.trim()) out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const MEAL = { HB: '하프보드 (조식·석식)', FB: '풀보드 (삼식)', AI: '올인클루시브', AL: '올인클루시브', BB: '조식 포함', RO: '룸 온리', SC: '룸 온리' }
// "럭스 그랑고브(웰니스 주니어 스윗/HB) 2박+일로세프…" → [{name, room, meal, nights}]
export function splitStays(text) {
  return splitOut(text, '+\n').map((s) => {
    const nights = (/(\d+)\s*박/.exec(s) || [])[1] || ''
    const inner = (/[(（]([^)）]*)[)）]/.exec(s) || [])[1] || ''
    const name = s.replace(/[(（][^)）]*[)）]/g, '').replace(/\d+\s*박/, '').replace(/^[\s\d.\-·]+/, '').trim()
    const parts = inner.split('/').map((x) => x.trim()).filter(Boolean)
    let meal = ''
    const rest = parts.filter((p) => { const k = p.toUpperCase().replace(/\s/g, ''); if (MEAL[k]) { meal = MEAL[k]; return false } return true })
    return { name: name || s, room: rest.join(' / '), meal, nights }
  })
}

// "허니문 사은품 한가지 택일,핵심3종투어,리조트간 이동" → ['…', '…']
export const splitItems = (text) => splitOut(text, ',\n').map((x) => x.replace(/^[-*•✓]\s*/, ''))

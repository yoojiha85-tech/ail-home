import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)

// 화면에 보이는 한글 이름 (DB 값 → 한글)
export const PRODUCT = { honeymoon: '허니문', package: '해외패키지', air: '항공권', group: '단체', fit: 'FIT' }
export const STATUS = { consulting: '상담', contracted: '계약', ticketed: '발권', departed: '출발', settled: '정산완료', cancelled: '취소' }
export const PAY_KIND = { application: '신청금', deposit: '계약금', interim: '중도금', balance: '잔금', airfare: '항공요금', extra: '추가금', refund: '환불' }
export const METHOD = { card: '카드', deposit: '입금', transfer: '송금', cash: '현금', other: '기타' }
export const EXPENSE = {
  land: '랜드사', air: '항공', middle_air: '중간구간항공', insurance: '보험료', luggage: '여행가방',
  local_hotel: '현지호텔', incheon_hotel: '인천호텔', album: '앨범', frame: '액자', commission: '수수료', other: '기타',
}
export const PARTNER_KIND = { land: '랜드사', air_issuer: '발권처', airline: '항공사', resort: '리조트', insurance: '보험', gift: '사은품', other: '기타' }
export const ROLE = { groom: '신랑', bride: '신부', leader: '인솔자', lead: '대표자', member: '일반' }

export const won = (n) => (n == null || n === '' ? '' : `${Number(n).toLocaleString('ko-KR')}원`)
export const md = (d) => (d ? d.slice(5).replace('-', '/') : '')
export const dday = (d) => {
  if (!d) return ''
  const diff = Math.round((new Date(d) - new Date(new Date().toDateString())) / 864e5)
  return diff === 0 ? 'D-DAY' : diff > 0 ? `D-${diff}` : `D+${-diff}`
}
// 빈 문자열은 DB에 null로
export const clean = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v === '' ? null : v]))

// 저장 안 한 내용이 있을 때 다른 화면으로 가기 전에 물어보기 (상담 화면 등에서 켬)
export const leaveGuard = { dirty: false, message: '저장하지 않은 내용이 있어요. 저장하지 않고 나갈까요?' }

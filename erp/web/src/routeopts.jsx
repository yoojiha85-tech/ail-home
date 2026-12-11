import { useEffect, useState } from 'react'
import { supabase } from './lib.js'

// 예약 경로(웨딩홀·플래너 등) 고르기 목록. DB 표(route_options)에서 읽고, 표가 아직 없으면 기본 목록 사용
export const DEFAULT_ROUTES = ['아모르아트', '메리다', '아르떼', '더빈', '밸리스', '에스가든']
const SELF = '__self__'

export function useRouteOptions() {
  const [list, setList] = useState(DEFAULT_ROUTES)
  useEffect(() => {
    supabase.from('route_options').select('name').eq('active', true).order('sort_order').order('name')
      .then(({ data, error }) => { if (!error && data?.length) setList(data.map((r) => r.name)) })
  }, [])
  return list
}

// 고르기 칸 + "직접입력"을 고르면 글 쓰는 칸이 열림. 목록에 없는 예전 값은 직접입력 칸에 그대로 보임
export function RoutePicker({ value, onChange, placeholder = '경로를 직접 적어 주세요' }) {
  const opts = useRouteOptions()
  const [self, setSelf] = useState(false)
  const inList = !!value && opts.includes(value)
  const typing = self || (!!value && !inList)
  return (
    <span className="route-pick">
      <select value={typing ? SELF : value || ''} onChange={(e) => {
        const v = e.target.value
        if (v === SELF) { setSelf(true); if (inList) onChange('') }
        else { setSelf(false); onChange(v) }
      }}>
        <option value="">-</option>
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={SELF}>직접입력</option>
      </select>
      {typing && <input value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={self} />}
    </span>
  )
}

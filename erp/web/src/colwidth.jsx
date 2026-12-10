import { useState } from 'react'

// 표의 칸 너비를 마우스로 끌어서 바꾸고, 브라우저에 기억해 두는 도구
// cols = [['code', '예약번호', 120, 'num'?], ...]  (키, 제목, 기본 너비, 추가 class)
export function useColWidths(storeKey, cols) {
  const base = Object.fromEntries(cols.map(([k, , w]) => [k, w]))
  const [w, setW] = useState(() => {
    try { return { ...base, ...JSON.parse(localStorage.getItem(storeKey) || '{}') } } catch { return base }
  })
  const save = (next) => { setW(next); localStorage.setItem(storeKey, JSON.stringify(next)) }
  const reset = () => { localStorage.removeItem(storeKey); setW(base) }
  const changed = cols.some(([k, , d]) => w[k] !== d)
  const total = cols.reduce((a, [k]) => a + (w[k] || 0), 0)

  const start = (k) => (e) => {
    e.preventDefault(); e.stopPropagation()
    const x0 = e.clientX, w0 = w[k]
    let cur = w
    const move = (ev) => { cur = { ...cur, [k]: Math.max(40, Math.round(w0 + ev.clientX - x0)) }; setW(cur) }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      document.body.classList.remove('col-dragging'); save(cur)
    }
    document.body.classList.add('col-dragging')
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const colgroup = <colgroup>{cols.map(([k]) => <col key={k} style={{ width: w[k] }} />)}</colgroup>
  const head = (
    <thead><tr>{cols.map(([k, label, d, cls]) => (
      <th key={k} className={cls}>{label}
        <span className="col-grip" title="끌면 칸 너비가 바뀌어요 · 두 번 누르면 이 칸만 원래대로"
          onPointerDown={start(k)} onDoubleClick={() => save({ ...w, [k]: d })} />
      </th>
    ))}</tr></thead>
  )
  return { colgroup, head, reset, changed, tableStyle: { width: total } }
}

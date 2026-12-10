import { useEffect, useState } from 'react'
import { supabase, leaveGuard } from './lib.js'
import Todo from './pages/Todo.jsx'
import Bookings from './pages/Bookings.jsx'
import BookingDetail from './pages/BookingDetail.jsx'
import Partners from './pages/Partners.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Calendar from './pages/Calendar.jsx'
import AirVI from './pages/AirVI.jsx'
import Settlement from './pages/Settlement.jsx'
import Docs from './pages/Docs.jsx'
import Staff from './pages/Staff.jsx'
import Consults from './pages/Consults.jsx'
import ConsultDetail from './pages/ConsultDetail.jsx'

// 주소 뒤 #todo, #bookings, #booking/<id>, #new, #partners, #monthly, #staff 로 화면 이동
const useHash = () => {
  const [hash, setHash] = useState(location.hash.slice(1) || 'todo')
  useEffect(() => {
    let prev = location.hash
    const on = () => {
      // 저장 안 한 내용이 있으면 한 번 물어보고, '취소'면 원래 화면에 머무름
      if (leaveGuard.dirty && location.hash !== prev && !confirm(leaveGuard.message)) {
        history.pushState(null, '', prev || '#')
        return
      }
      leaveGuard.dirty = false
      prev = location.hash
      setHash(location.hash.slice(1) || 'todo')
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setErr('이메일 또는 비밀번호를 확인해 주세요.')
  }
  return (
    <form className="login card" onSubmit={submit}>
      <h1>아일항공여행사 예약관리</h1>
      <input placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input placeholder="비밀번호" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {err && <p className="error">{err}</p>}
      <button className="primary">로그인</button>
    </form>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [me, setMe] = useState(null)
  const hash = useHash()
  const [todoCount, setTodoCount] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return setMe(null)
    supabase.from('staff').select('*').eq('id', session.user.id).maybeSingle().then(({ data }) => setMe(data))
  }, [session])

  // 오늘까지 해야 하는데 아직 안 한 일 개수 (메뉴 옆 숫자)
  useEffect(() => {
    if (!me) return
    const today = new Date().toISOString().slice(0, 10)
    supabase.from('todo_list').select('id', { count: 'exact', head: true })
      .is('done_at', null).lte('due_on', today)
      .then(({ count }) => setTodoCount(count || 0))
  }, [me, hash])

  if (session === undefined) return null
  if (!session) return <Login />
  if (me === null) return <div className="card">직원 등록이 필요합니다. 관리자에게 문의해 주세요.</div>

  const [page, arg, arg2] = hash.split('/')
  const tabs = [
    ['todo', '✅', '오늘 할 일'],
    ['consults', '💬', '상담'],
    ['bookings', '📋', '예약 목록'],
    ['calendar', '📅', '출발 캘린더'],
    ['new', '➕', '예약 등록'],
    ['partners', '🤝', '거래처'],
    ['monthly', '📊', '통합 현황'],
    ['settle', '🧾', '허니문 정산서'],
    ['airvi', '✈️', '항공 발권 VI'],
  ]
  if (me.role === 'admin') tabs.push(['staff', '👤', '직원'])
  const current = page === 'booking' || page === 'doc' ? 'bookings' : page === 'consult' ? 'consults' : page

  return (
    <div className="layout">
      <aside className="side">
        <div className="brand">아일항공<small>예약관리</small></div>
        <div className="menu">
          {tabs.map(([k, icon, label]) => (
            <a key={k} href={`#${k}`} className={current === k ? 'on' : ''}>
              <span className="ico">{icon}</span>{label}
              {k === 'todo' && todoCount > 0 && <span className="badge">{todoCount}</span>}
            </a>
          ))}
        </div>
        <div className="me">
          <span>{me.name}<small>{me.role === 'admin' ? '관리자' : '직원'}</small></span>
          <button onClick={() => supabase.auth.signOut()}>로그아웃</button>
        </div>
      </aside>
      <main>
        {page === 'todo' && <Todo me={me} />}
        {page === 'bookings' && <Bookings />}
        {page === 'new' && <BookingDetail key="new" me={me} />}
        {page === 'booking' && <BookingDetail key={arg} id={arg} me={me} />}
        {page === 'consults' && <Consults />}
        {page === 'consult' && <ConsultDetail key={arg} id={arg === 'new' ? undefined : arg} me={me} />}
        {page === 'calendar' && <Calendar />}
        {page === 'airvi' && <AirVI />}
        {page === 'settle' && <Settlement />}
        {page === 'doc' && <Docs key={arg + arg2} id={arg} kind={arg2 || 'contract'} />}
        {page === 'partners' && <Partners />}
        {page === 'monthly' && <Dashboard />}
        {page === 'staff' && me.role === 'admin' && <Staff />}
      </main>
    </div>
  )
}

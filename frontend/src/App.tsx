import { useEffect, useMemo, useState } from 'react'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001'

type Role = 'admin' | 'warehouse' | 'sales' | 'finance'

type User = {
  id: number
  username: string
  fullName: string
  phone?: string
  role: Role
  isActive?: boolean
  lastLoginAt?: string
}

type AuditLog = {
  id: number
  operator: string
  action: string
  target: string
  result: string
  time: string
}

const permissions: Record<Role, string[]> = {
  admin: ['dashboard', 'users', 'logs'],
  warehouse: ['dashboard', 'logs'],
  sales: ['dashboard'],
  finance: ['dashboard', 'logs'],
}

function authHeaders() {
  const token = localStorage.getItem('token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [tab, setTab] = useState('dashboard')
  const [loginForm, setLoginForm] = useState({ username: 'admin', password: '123456' })
  const [loginError, setLoginError] = useState('')
  const [loading, setLoading] = useState(false)
  const [users, setUsers] = useState<User[]>([])
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [newUser, setNewUser] = useState({ username: '', password: '123456', fullName: '', phone: '', role: 'warehouse' as Role })
  const [passwordForm, setPasswordForm] = useState({ oldPassword: '', newPassword: '' })
  const [message, setMessage] = useState('')

  const allowedTabs = useMemo(() => (user ? permissions[user.role] : []), [user])

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) return
    fetch(`${API_BASE}/api/auth/me`, { headers: authHeaders() })
      .then(async (res) => {
        if (!res.ok) throw new Error('会话失效')
        return res.json()
      })
      .then((data) => setUser(data))
      .catch(() => {
        localStorage.removeItem('token')
        setUser(null)
      })
  }, [])

  useEffect(() => {
    if (!user) return
    if (allowedTabs.length && !allowedTabs.includes(tab)) setTab(allowedTabs[0])
    if (user.role === 'admin') loadUsers()
    if (user.role === 'admin' || user.role === 'warehouse' || user.role === 'finance') loadLogs()
  }, [user])

  async function handleLogin() {
    setLoading(true)
    setLoginError('')
    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || '登录失败')
      localStorage.setItem('token', data.token)
      setUser(data.user)
    } catch (err: any) {
      setLoginError(err.message || '登录失败')
    } finally {
      setLoading(false)
    }
  }

  function handleLogout() {
    localStorage.removeItem('token')
    setUser(null)
    setUsers([])
    setLogs([])
  }

  async function loadUsers() {
    const res = await fetch(`${API_BASE}/api/users`, { headers: authHeaders() })
    if (res.ok) setUsers(await res.json())
  }

  async function loadLogs() {
    const res = await fetch(`${API_BASE}/api/audit-logs`, { headers: authHeaders() })
    if (res.ok) setLogs(await res.json())
  }

  async function createUser() {
    setMessage('')
    const res = await fetch(`${API_BASE}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(newUser),
    })
    const data = await res.json()
    if (!res.ok) return setMessage(data.message || '新增失败')
    setMessage('新增成功')
    setNewUser({ username: '', password: '123456', fullName: '', phone: '', role: 'warehouse' })
    loadUsers()
  }

  async function toggleStatus(u: User) {
    await fetch(`${API_BASE}/api/users/${u.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ isActive: !u.isActive }),
    })
    loadUsers()
  }

  async function resetPassword(u: User) {
    const res = await fetch(`${API_BASE}/api/users/${u.id}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({}),
    })
    const data = await res.json()
    setMessage(`已重置 ${u.username} 密码为 ${data.newPassword}`)
  }

  async function changeRole(userId: number, role: Role) {
    await fetch(`${API_BASE}/api/users/${userId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ role }),
    })
    loadUsers()
  }

  async function changeMyPassword() {
    setMessage('')
    const res = await fetch(`${API_BASE}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(passwordForm),
    })
    const data = await res.json()
    setMessage(res.ok ? '密码修改成功' : (data.message || '修改失败'))
    if (res.ok) setPasswordForm({ oldPassword: '', newPassword: '' })
  }

  if (!user) {
    return (
      <div className="container" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div className="card" style={{ width: '100%', maxWidth: 420 }}>
          <h1 style={{ marginTop: 0 }}>Baxter Star 系统登录</h1>
          <p className="muted">真实后端登录 + MySQL 用户 + JWT 权限控制</p>
          <div className="grid">
            <input placeholder="用户名" value={loginForm.username} onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })} />
            <input type="password" placeholder="密码" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
            <button onClick={handleLogin}>{loading ? '登录中...' : '登录'}</button>
            {loginError ? <div className="error">{loginError}</div> : null}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="container">
      <div className="card header">
        <div>
          <h1 style={{ margin: 0 }}>Baxter Star 管理后台</h1>
          <div className="muted">当前登录：{user.fullName} / {user.role}</div>
        </div>
        <button className="danger" onClick={handleLogout}>退出登录</button>
      </div>

      <div className="tabs">
        {allowedTabs.includes('dashboard') && <button className={`tab ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>主页</button>}
        {allowedTabs.includes('users') && <button className={`tab ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>用户管理</button>}
        {allowedTabs.includes('logs') && <button className={`tab ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>操作日志</button>}
        <button className={`tab ${tab === 'password' ? 'active' : ''}`} onClick={() => setTab('password')}>修改密码</button>
      </div>

      {tab === 'dashboard' && (
        <div className="grid grid-4">
          <div className="card"><div className="muted">公司</div><h2>Baxter Star</h2></div>
          <div className="card"><div className="muted">电话</div><h2>7867718888</h2></div>
          <div className="card"><div className="muted">角色</div><h2>{user.role}</h2></div>
          <div className="card"><div className="muted">权限页面</div><h2>{allowedTabs.length + 1}</h2></div>
        </div>
      )}

      {tab === 'users' && user.role === 'admin' && (
        <div className="grid grid-2">
          <div className="card">
            <h3>新增员工</h3>
            <div className="grid">
              <input placeholder="姓名" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} />
              <input placeholder="账号" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} />
              <input placeholder="电话" value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} />
              <input placeholder="初始密码" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
              <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })}>
                <option value="warehouse">warehouse</option>
                <option value="sales">sales</option>
                <option value="finance">finance</option>
                <option value="admin">admin</option>
              </select>
              <button onClick={createUser}>保存账号</button>
              {message ? <div className="muted">{message}</div> : null}
            </div>
          </div>

          <div className="card">
            <h3>用户列表</h3>
            <table className="table">
              <thead>
                <tr>
                  <th>姓名</th>
                  <th>账号</th>
                  <th>角色</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.fullName}</td>
                    <td>{u.username}</td>
                    <td>
                      <select value={u.role} onChange={(e) => changeRole(u.id, e.target.value as Role)}>
                        <option value="warehouse">warehouse</option>
                        <option value="sales">sales</option>
                        <option value="finance">finance</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>{u.isActive ? '启用' : '停用'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button className="secondary" onClick={() => toggleStatus(u)}>{u.isActive ? '停用' : '启用'}</button>
                        <button className="secondary" onClick={() => resetPassword(u)}>重置密码</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'logs' && allowedTabs.includes('logs') && (
        <div className="card">
          <h3>操作日志</h3>
          <table className="table">
            <thead>
              <tr>
                <th>操作人</th>
                <th>动作</th>
                <th>对象</th>
                <th>结果</th>
                <th>时间</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{log.operator}</td>
                  <td>{log.action}</td>
                  <td>{log.target}</td>
                  <td>{log.result}</td>
                  <td>{log.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'password' && (
        <div className="card" style={{ maxWidth: 500 }}>
          <h3>修改我的密码</h3>
          <div className="grid">
            <input type="password" placeholder="旧密码" value={passwordForm.oldPassword} onChange={(e) => setPasswordForm({ ...passwordForm, oldPassword: e.target.value })} />
            <input type="password" placeholder="新密码" value={passwordForm.newPassword} onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })} />
            <button onClick={changeMyPassword}>修改密码</button>
            {message ? <div className="muted">{message}</div> : null}
          </div>
        </div>
      )}
    </div>
  )
}

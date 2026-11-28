import { useEffect, useRef, useState } from 'react'
import { demo, empty } from './model'
import type { Wallet } from './model'

const guestKey = 'cardfolio.local.v1'
type Account = { email: string; version: number; data: Wallet }
class APIError extends Error {
  status: number
  constructor(status: number, text: string) {
    super(text)
    this.status = status
  }
}
async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch('/api/' + url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new APIError(res.status, error.error || '无法连接服务，请稍后重试')
  }
  return res.json()
}
function localAccount(): Account {
  const raw = localStorage.getItem(guestKey)
  const data: Wallet = raw ? { ...empty(), ...JSON.parse(raw) } : demo()
  if (!raw) localStorage.setItem(guestKey, JSON.stringify(data))
  return { data, email: '', version: 0 }
}
function revision(a: Account) {
  return a.email ? a.email + ':' + a.version : JSON.stringify(a.data)
}
async function loadAccount(): Promise<Account> {
  try {
    const a = await request<Account>('wallet')
    return { ...a, data: { ...empty(), ...a.data } }
  } catch (e) {
    if (e instanceof APIError && e.status === 401) return localAccount()
    throw e
  }
}
export function useWallet() {
  const [account, setAccount] = useState<Account>(localAccount)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [reload, setReload] = useState(0)
  const generation = useRef(0)
  const busy = useRef(false)

  useEffect(() => {
    let active = true
    async function refresh() {
      if (busy.current) return
      const ticket = ++generation.current
      try {
        const next = await loadAccount()
        if (active && ticket === generation.current) {
          setAccount(next)
          setReady(true)
          setError('')
        }
      } catch {
        if (active && ticket === generation.current) setError('无法连接云端，请检查连接后刷新。')
      }
    }
    void refresh()
    const visible = () => {
      if (!document.hidden) void refresh()
    }
    const timer = window.setInterval(visible, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('storage', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('storage', refresh)
      clearInterval(timer)
    }
  }, [reload])
  async function exclusive<T>(action: () => Promise<T>) {
    if (busy.current) throw new Error('正在保存，请稍候')
    busy.current = true
    generation.current++
    try {
      return await action()
    } finally {
      busy.current = false
    }
  }
  async function save(data: Wallet, expected: string) {
    await exclusive(async () => {
      if (!ready) throw new Error('正在连接账户，请稍后重试')
      if (revision(account) !== expected) throw new Error('卡包已更新，请关闭窗口后重试')
      if (account.email) {
        try {
          const res = await request<{ version: number }>('wallet', 'PUT', {
            email: account.email,
            version: account.version,
            data,
          })
          setAccount({ ...account, data, version: res.version })
        } catch (e) {
          if (e instanceof APIError && [401, 409].includes(e.status)) setReload((v) => v + 1)
          throw e
        }
      } else {
        if (revision(localAccount()) !== expected) {
          setReload((v) => v + 1)
          throw new Error('另一窗口已更新卡包，请关闭窗口后重试')
        }
        localStorage.setItem(guestKey, JSON.stringify(data))
        setAccount({ ...account, data })
      }
    })
  }
  async function auth(mode: 'login' | 'register', email: string, password: string, carry: boolean) {
    await exclusive(async () => {
      const a = await request<Account>(mode, 'POST', {
        email,
        password,
        ...(mode === 'register' ? { data: carry ? account.data : empty() } : {}),
      })
      setAccount({ ...a, data: { ...empty(), ...a.data } })
      setReady(true)
      setError('')
    })
  }
  async function logout() {
    await exclusive(async () => {
      await request('logout', 'POST')
      setAccount(localAccount())
    })
  }
  return {
    wallet: account.data,
    email: account.email,
    ready,
    error,
    setError,
    version: revision(account),
    save,
    auth,
    logout,
  }
}

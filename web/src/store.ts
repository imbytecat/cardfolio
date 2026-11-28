import { useEffect, useRef, useState } from 'react'
import { empty } from './model'
import type { Wallet } from './model'

type Account = { email: string; revision: string; data: Wallet }
class APIError extends Error {
  status: number
  constructor(status: number, text: string) {
    super(text)
    this.status = status
  }
}
async function request<T>(url: string, method = 'GET', body?: unknown, revision?: string): Promise<T> {
  const res = await fetch('/api/' + url, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(revision ? { 'If-Match': revision } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new APIError(res.status, error.error || '无法连接服务，请稍后重试')
  }
  return res.json()
}
function normalize(account: Account): Account {
  return { ...account, data: { ...empty(), ...account.data } }
}

export function useWallet() {
  const [account, setAccount] = useState<Account | null>(null),
    [ready, setReady] = useState(false),
    [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const generation = useRef(0),
    busy = useRef(false),
    pendingRefresh = useRef(false)
  const channel = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    let active = true
    async function refresh() {
      if (busy.current) {
        pendingRefresh.current = true
        return
      }
      const ticket = ++generation.current
      try {
        const result = await request<Account>('me/wallet')
        if (active && ticket === generation.current) {
          setAccount(normalize(result))
          setReady(true)
          setError('')
        }
      } catch (e) {
        if (!active || ticket !== generation.current) return
        if (e instanceof APIError && e.status === 401) {
          setAccount(null)
          setReady(true)
          setError('')
        } else setError('无法连接服务器，请检查连接后重试。')
      }
    }
    const events =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('cardfolio-session') : null
    channel.current = events
    if (events)
      events.onmessage = () => {
        generation.current++
        setAccount(null)
        setReady(false)
        void refresh()
      }
    const visible = () => {
      if (!document.hidden) void refresh()
    }
    void refresh()
    const timer = window.setInterval(visible, 30000)
    window.addEventListener('focus', visible)
    window.addEventListener('pageshow', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      active = false
      clearInterval(timer)
      events?.close()
      channel.current = null
      window.removeEventListener('focus', visible)
      window.removeEventListener('pageshow', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [reload])
  async function exclusive(action: (ticket: number) => Promise<void>) {
    if (busy.current) throw new Error('正在处理，请稍候')
    busy.current = true
    try {
      await action(++generation.current)
    } finally {
      busy.current = false
      if (pendingRefresh.current) {
        pendingRefresh.current = false
        setReload((v) => v + 1)
      }
    }
  }
  function retry() {
    setReload((v) => v + 1)
  }
  async function auth(mode: 'login' | 'register', email: string, password: string) {
    await exclusive(async (ticket) => {
      const a = await request<Account>(mode, 'POST', { email, password })
      if (ticket === generation.current) {
        setAccount(normalize(a))
        setReady(true)
        setError('')
      }
      channel.current?.postMessage('changed')
    })
  }
  async function logout() {
    await exclusive(async () => {
      await request('logout', 'POST')
      setAccount(null)
      setReady(true)
      setError('')
      channel.current?.postMessage('changed')
    })
  }
  async function save(data: Wallet, expected: string) {
    await exclusive(async (ticket) => {
      if (!account || !ready || account.revision !== expected)
        throw new Error('卡包或账户已变化，请刷新后重试')
      try {
        const r = await request<{ revision: string }>('me/wallet', 'PUT', { data }, expected)
        if (ticket === generation.current) setAccount({ ...account, revision: r.revision, data })
      } catch (e) {
        if (e instanceof APIError && (e.status === 401 || e.status === 409)) {
          if (e.status === 401) setAccount(null)
          pendingRefresh.current = true
        }
        throw e
      }
    })
  }
  return {
    wallet: account?.data ?? empty(),
    email: account?.email ?? '',
    version: account?.revision ?? '',
    ready,
    error,
    setError,
    retry,
    auth,
    logout,
    save,
  }
}

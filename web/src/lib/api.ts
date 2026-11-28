import { QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { normalize, type Wallet } from './model'

type Account = { email: string; revision: string; data: Wallet }

class APIError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown; revision?: string } = {}): Promise<T> {
  const res = await fetch('/api/' + path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.revision ? { 'If-Match': init.revision } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  }).catch(() => {
    throw new APIError(0, '无法连接服务器，请检查网络')
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new APIError(res.status, body.error || '请求失败，请稍后重试')
  }
  return res.json()
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: (n, e) => !(e instanceof APIError && e.status < 500 && e.status > 0) && n < 2 } },
})

const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('cardfolio')
if (tabs) tabs.onmessage = () => void queryClient.invalidateQueries({ queryKey: ['account'] })

const accountQuery = queryOptions({
  queryKey: ['account'],
  queryFn: async (): Promise<Account | null> => {
    try {
      const a = await request<Account>('me/wallet')
      return { ...a, data: normalize(a.data) }
    } catch (e) {
      if (e instanceof APIError && e.status === 401) return null
      throw e
    }
  },
  refetchInterval: 30_000,
})

/** `null` when signed out; undefined while loading. */
export const useAccount = () => useQuery(accountQuery)

/** The signed-in wallet. Only call inside the authenticated shell. */
export function useWallet(): Wallet {
  const { data } = useQuery(accountQuery)
  if (!data) throw new Error('useWallet outside an authenticated view')
  return data.data
}

/**
 * Applies a change to the latest wallet and saves it with the current revision.
 * Mutations share one scope, so quick successive edits run in order instead of conflicting.
 */
export function useUpdate() {
  const client = useQueryClient()
  const mutation = useMutation({
    scope: { id: 'wallet' },
    mutationFn: async ({ change }: { change: (w: Wallet) => Wallet; message?: string }) => {
      for (let attempt = 0; ; attempt++) {
        const account = client.getQueryData(accountQuery.queryKey)
        if (!account) throw new APIError(401, '登录已失效，请重新登录')
        const data = change(account.data)
        try {
          const { revision } = await request<{ revision: string }>('me/wallet', { method: 'PUT', body: { data }, revision: account.revision })
          return { ...account, revision, data }
        } catch (e) {
          // Another tab or an API call saved first: reload and replay the same change on the latest wallet.
          if (!(e instanceof APIError && e.status === 409) || attempt >= 2) throw e
          await client.fetchQuery({ ...accountQuery, staleTime: 0 })
        }
      }
    },
    onSuccess: (account, { message }) => {
      client.setQueryData(accountQuery.queryKey, account)
      tabs?.postMessage('saved')
      if (message) toast.success(message)
    },
    onError: (e) => {
      if (e instanceof APIError && (e.status === 409 || e.status === 401)) void client.invalidateQueries({ queryKey: ['account'] })
      toast.error(e.message)
    },
  })
  return {
    pending: mutation.isPending,
    /** Resolves when saved; rejects (after a toast) when the server refuses. */
    update: (change: (w: Wallet) => Wallet, message?: string) => mutation.mutateAsync({ change, message }),
  }
}

export function useAuth() {
  const client = useQueryClient()
  const signIn = useMutation({
    mutationFn: ({ mode, email, password }: { mode: 'login' | 'register'; email: string; password: string }) =>
      request<Account>(mode, { method: 'POST', body: { email, password } }),
    onSuccess: (a) => {
      const account: Account = { ...a, data: normalize(a.data) }
      client.setQueryData<Account | null>(accountQuery.queryKey, account)
      tabs?.postMessage('auth')
    },
  })
  const signOut = useMutation({
    mutationFn: () => request('logout', { method: 'POST' }),
    onSuccess: () => {
      client.setQueryData(accountQuery.queryKey, null)
      client.removeQueries({ queryKey: ['fx'] })
      tabs?.postMessage('auth')
    },
    onError: (e) => toast.error(e.message),
  })
  return { signIn, signOut }
}

type Quote = { base: string; quote: string; date: string; rate: number }
/** Reference rates from the server's Frankfurter proxy. Past dates never change. */
export function useRates(base: string, date: string, enabled = true) {
  return useQuery({
    queryKey: ['fx', base, date],
    queryFn: () => request<Record<string, Quote>>('fx?' + new URLSearchParams({ base, date })),
    enabled: enabled && !!base && !!date,
    staleTime: Infinity,
    retry: false,
  })
}

export type ApiKey = { id: number; name: string; prefix: string; created: number; lastUsed: number }

export const useApiKeys = () => useQuery({ queryKey: ['keys'], queryFn: () => request<ApiKey[]>('me/keys') })

export function useKeyActions() {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['keys'] })
  const create = useMutation({
    mutationFn: (name: string) => request<ApiKey & { token: string }>('me/keys', { method: 'POST', body: { name } }),
    onSuccess: refresh,
  })
  const revoke = useMutation({
    mutationFn: (id: number) => request(`me/keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void refresh()
      toast.success('密钥已撤销')
    },
    onError: (e) => toast.error(e.message),
  })
  return { create, revoke }
}

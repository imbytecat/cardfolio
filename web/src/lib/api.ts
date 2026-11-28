import { QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { today } from './dates'
import { convert, decimalRate } from './money'
import { normalize, type Expense, type Network, type Person, type Settlement, type Wallet } from './model'

export type Account = { email: string; admin: boolean; revision: string; data: Wallet }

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

/** Drops cached per-account data (keys, links, shared ledgers) when the signed-in account changes. */
function forgetAccountData(client: QueryClient) {
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'account' })
}

function signedIn(client: QueryClient, a: Account) {
  forgetAccountData(client)
  const account: Account = { ...a, data: normalize(a.data) }
  client.setQueryData(accountQuery.queryKey, account)
  tabs?.postMessage('auth')
}

export function useAuth() {
  const client = useQueryClient()
  const signIn = useMutation({
    mutationFn: ({ mode, email, password }: { mode: 'login' | 'register'; email: string; password: string }) =>
      request<Account>(mode, { method: 'POST', body: { email, password } }),
    onSuccess: (a, { mode }) => {
      signedIn(client, a)
      if (mode === 'register' && a.admin)
        toast.success('你是第一个注册的账户，已成为管理员', { description: '头像菜单里可以进入管理后台，管理用户、注册和邮件。', duration: 8000 })
    },
  })
  const signOut = useMutation({
    mutationFn: () => request('logout', { method: 'POST' }),
    onSuccess: () => {
      client.setQueryData(accountQuery.queryKey, null)
      forgetAccountData(client)
      tabs?.postMessage('auth')
    },
    onError: (e) => toast.error(e.message),
  })
  return { signIn, signOut }
}

/** What the sign-in page needs to know: whether sign-up is open and whether email works. */
export const usePublicConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => request<{ registration: boolean; mail: boolean }>('config'), staleTime: 60_000 })

export function usePasswordReset() {
  const client = useQueryClient()
  return {
    /** Emails a reset link; the server answers the same for unknown addresses. */
    forgot: useMutation({ mutationFn: (email: string) => request('password/forgot', { method: 'POST', body: { email } }) }),
    /** Sets a new password from an emailed link and signs this browser in. */
    reset: useMutation({
      mutationFn: (body: { token: string; password: string }) => request<Account>('password/reset', { method: 'POST', body }),
      onSuccess: (a) => signedIn(client, a),
    }),
  }
}

/** Sums amounts in several currencies into `home` with today's reference rates. */
export function useInHome(totals: Map<string, number>, home: string) {
  const foreign = [...totals.keys()].some((c) => c !== home)
  const rates = useRates(home, today(), foreign)
  let total = totals.get(home) ?? 0
  let missing = false
  for (const [code, amount] of totals) {
    if (code === home) continue
    const rate = rates.data?.[code]?.rate
    if (rate) total += convert(amount, code, home, decimalRate(1 / rate))
    else missing = true
  }
  return { total, foreign, missing, pending: foreign && rates.isPending }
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

export type LinkState = { personId: string; email: string; accepted: boolean }
export type SharedCard = { id: string; bank: string; name: string; network: Network }
/** Read-only view of someone else's split ledger: only what they charged to you. */
export type SharedLedger = { id: number; owner: string; person: Person; cards: SharedCard[]; expenses: Expense[]; settlements: Settlement[] }
export type Invite = { id: number; owner: string; person: Person }

export const useSplitLinks = (enabled = true) =>
  useQuery({ queryKey: ['links'], queryFn: () => request<LinkState[]>('me/split/links'), enabled })

export const useSharedWithMe = () =>
  useQuery({ queryKey: ['shared'], queryFn: () => request<{ invites: Invite[]; shared: SharedLedger[] }>('me/split/shared'), refetchInterval: 30_000 })

export function useLinkActions() {
  const client = useQueryClient()
  const done = (key: string, message: string) => () => {
    void client.invalidateQueries({ queryKey: [key] })
    toast.success(message)
  }
  const onError = (e: Error) => toast.error(e.message)
  return {
    invite: useMutation({
      mutationFn: ({ personId, email }: { personId: string; email: string }) =>
        request<LinkState & { emailed: boolean }>(`me/split/links/${personId}`, { method: 'PUT', body: { email } }),
      onSuccess: (link) => done('links', link.emailed ? `邀请邮件已发到 ${link.email}` : '已发出邀请，对方用这个邮箱登录后接受即可')(),
    }),
    unlink: useMutation({ mutationFn: (personId: string) => request(`me/split/links/${personId}`, { method: 'DELETE' }), onSuccess: done('links', '已取消关联'), onError }),
    accept: useMutation({ mutationFn: (id: number) => request(`me/split/shared/${id}/accept`, { method: 'POST' }), onSuccess: done('shared', '已接受，可以查看对方记给你的账了'), onError }),
    leave: useMutation({ mutationFn: (id: number) => request(`me/split/shared/${id}`, { method: 'DELETE' }), onSuccess: done('shared', '已退出'), onError }),
  }
}

export function useAccountActions() {
  const client = useQueryClient()
  return {
    changePassword: useMutation({
      mutationFn: (body: { current: string; next: string }) => request('me/password', { method: 'POST', body }),
      onSuccess: () => toast.success('密码已修改，其他设备需要重新登录'),
    }),
    deleteAccount: useMutation({
      mutationFn: (password: string) => request('me/delete', { method: 'POST', body: { password } }),
      onSuccess: () => {
        client.setQueryData(accountQuery.queryKey, null)
        forgetAccountData(client)
        tabs?.postMessage('auth')
      },
    }),
  }
}

/** `lastSeen` is the last sign-in within the past 30 days, or 0. */
export type AdminUser = { id: number; email: string; admin: boolean; cards: number; lastSeen: number }
export type AdminSystem = { version: string; started: number; databaseBytes: number; secureCookie: boolean }
/** A new account: either a set-password email went out, or here is a temporary password to pass on. */
export type CreatedUser = { user: AdminUser; emailed: boolean; password?: string; mailError?: string }
export type MailProvider = '' | 'smtp' | 'cloudflare'
export type MailSettings = {
  provider: MailProvider
  from: string
  fromName: string
  smtpHost: string
  smtpPort: number
  smtpUser: string
  /** Write-only: blank keeps the saved password. */
  smtpPassword: string
  smtpSecurity: 'tls' | 'starttls' | 'none'
  cfAccount: string
  /** Write-only: blank keeps the saved token. */
  cfToken: string
}
export type SiteSettings = { siteURL: string; registration: boolean; mail: MailSettings }
export type SiteSettingsView = SiteSettings & { smtpPasswordSet: boolean; cfTokenSet: boolean; mailReady: boolean }

export const useAdminUsers = () => useQuery({ queryKey: ['admin', 'users'], queryFn: () => request<AdminUser[]>('admin/users') })
export const useAdminSystem = () => useQuery({ queryKey: ['admin', 'system'], queryFn: () => request<AdminSystem>('admin/system') })
export const useSiteSettings = () => useQuery({ queryKey: ['admin', 'settings'], queryFn: () => request<SiteSettingsView>('admin/settings') })

/** The saved settings as a request body; secrets stay blank so the server keeps them. */
export const settingsBody = ({ siteURL, registration, mail }: SiteSettings): SiteSettings => ({ siteURL, registration, mail })

export function useAdminActions() {
  const client = useQueryClient()
  const users = () => client.invalidateQueries({ queryKey: ['admin', 'users'] })
  const onError = (e: Error) => toast.error(e.message)
  return {
    setRole: useMutation({
      mutationFn: ({ id, admin }: { id: number; admin: boolean }) => request(`admin/users/${id}/role`, { method: 'POST', body: { admin } }),
      onSuccess: (_, { admin }) => {
        void users()
        // Demoting yourself takes the admin page away.
        void client.invalidateQueries({ queryKey: ['account'] })
        toast.success(admin ? '已设为管理员' : '已取消管理员')
      },
      onError,
    }),
    createUser: useMutation({
      mutationFn: (email: string) => request<CreatedUser>('admin/users', { method: 'POST', body: { email } }),
      onSuccess: () => void users(),
    }),
    resetPassword: useMutation({
      mutationFn: (id: number) => request<{ emailed: boolean; password?: string }>(`admin/users/${id}/reset`, { method: 'POST' }),
      onError,
    }),
    deleteUser: useMutation({
      mutationFn: (id: number) => request(`admin/users/${id}`, { method: 'DELETE' }),
      onSuccess: () => {
        void users()
        toast.success('用户已删除')
      },
      onError,
    }),
    save: useMutation({
      mutationFn: (body: SiteSettings) => request<SiteSettingsView>('admin/settings', { method: 'PUT', body }),
      onSuccess: (view) => {
        client.setQueryData(['admin', 'settings'], view)
        void client.invalidateQueries({ queryKey: ['config'] })
      },
      onError,
    }),
    testMail: useMutation({ mutationFn: () => request('admin/mail/test', { method: 'POST' }), onError }),
  }
}

import { Outlet, useRouterState } from '@tanstack/react-router'
import { AppShell } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { LoginPage } from '@/features/login'
import { useAccount } from '@/lib/api'

/** Gate every route behind the session: spinner, retry, login, or the app shell. Reset links open on their own. */
export function Root() {
  const account = useAccount()
  const standalone = useRouterState({ select: (s) => s.location.pathname.startsWith('/reset/') })
  if (standalone) return <Outlet />
  if (account.isPending)
    return (
      <div className="grid min-h-svh place-items-center">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  if (account.isError)
    return (
      <div className="grid min-h-svh place-items-center p-6 text-center">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{account.error.message}</p>
          <Button variant="outline" onClick={() => void account.refetch()}>
            重新连接
          </Button>
        </div>
      </div>
    )
  if (!account.data) return <LoginPage />
  return (
    <AppShell email={account.data.email} admin={account.data.admin}>
      <Outlet />
    </AppShell>
  )
}

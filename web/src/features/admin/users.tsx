import { useState } from 'react'
import { Ellipsis, KeyRound, Search, ShieldCheck, ShieldOff, Trash2, TriangleAlert, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { CopyButton } from '@/components/copy-button'
import { PageHeader, Panel, ToneBadge } from '@/components/page'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { useAccount, useAdminActions, useAdminUsers, useSiteSettings, type AdminUser } from '@/lib/api'
import { relativeDays, toISO } from '@/lib/dates'

/** A one-time password the administrator passes on; the server never shows it again. */
function TemporaryPassword({ email, password, note }: { email: string; password: string; note?: string }) {
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-1.5 text-sm text-warning">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <span>
          {note && <>{note} </>}临时密码只显示这一次。请转告 {email}，登录后到“设置”里改成新密码。
        </span>
      </p>
      <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2.5">
        <code className="min-w-0 flex-1 font-mono text-sm break-all select-all">{password}</code>
        <CopyButton text={password} />
      </div>
    </div>
  )
}

type Pending = 'reset' | 'delete' | 'demote'

function UserRow({ user, self, mail }: { user: AdminUser; self: boolean; mail: boolean }) {
  const { setRole, resetPassword, deleteUser } = useAdminActions()
  const [pending, setPending] = useState<Pending | null>(null)
  const [temporary, setTemporary] = useState<string | null>(null)
  const confirm: Record<Pending, { title: string; text: string; action: string; run: () => void }> = {
    reset: {
      title: `重置 ${user.email} 的密码？`,
      text: mail
        ? '会给 TA 发一封重置邮件，链接 1 小时内有效。TA 用链接设置新密码之前，原密码仍然可用。'
        : '会生成一个临时密码，TA 在所有设备上的登录都会失效。',
      action: mail ? '发送重置邮件' : '生成临时密码',
      run: () =>
        resetPassword.mutate(user.id, {
          onSuccess: (r) => (r.emailed ? toast.success(`重置邮件已发到 ${user.email}`) : setTemporary(r.password ?? '')),
        }),
    },
    delete: {
      title: `删除 ${user.email}？`,
      text: '会永久删除 TA 的卡片、账单、消费、权益、模板、API 密钥和分账关联，无法恢复。',
      action: '永久删除',
      run: () => deleteUser.mutate(user.id),
    },
    demote: {
      title: '取消你自己的管理员身份？',
      text: '取消后你将无法再进入管理后台，需要其他管理员重新授权。',
      action: '取消管理员',
      run: () => setRole.mutate({ id: user.id, admin: false }),
    },
  }
  const current = pending && confirm[pending]
  const seen = user.lastSeen ? `${relativeDays(toISO(new Date(user.lastSeen * 1000)))}登录` : '30 天内没有登录'
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Avatar className="size-8 rounded-lg">
        <AvatarFallback className="rounded-lg">{user.email[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="flex text-sm font-medium">
          <span className="truncate">{user.email}</span>
          {self && <span className="shrink-0 font-normal text-muted-foreground">（你）</span>}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {user.cards ? `${user.cards} 张卡` : '还没有卡片'} · {seen}
        </p>
      </div>
      {user.admin && <ToneBadge tone="info">管理员</ToneBadge>}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`管理 ${user.email}`} />}>
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem onClick={() => (user.admin && self ? setPending('demote') : setRole.mutate({ id: user.id, admin: !user.admin }))}>
            {user.admin ? <ShieldOff /> : <ShieldCheck />}
            {user.admin ? '取消管理员' : '设为管理员'}
          </DropdownMenuItem>
          {!self && (
            <>
              <DropdownMenuItem onClick={() => setPending('reset')}>
                <KeyRound />
                重置密码
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setPending('delete')}>
                <Trash2 />
                删除用户
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          {current && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="break-all">{current.title}</AlertDialogTitle>
                <AlertDialogDescription>{current.text}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>取消</AlertDialogCancel>
                <AlertDialogAction
                  variant={pending === 'reset' ? 'default' : 'destructive'}
                  onClick={() => {
                    current.run()
                    setPending(null)
                  }}
                >
                  {current.action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={temporary !== null} onOpenChange={(o) => !o && setTemporary(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>临时密码</DialogTitle>
            <DialogDescription>TA 在所有设备上的登录都已失效。</DialogDescription>
          </DialogHeader>
          <TemporaryPassword email={user.email} password={temporary ?? ''} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CreateUser({ mail }: { mail: boolean }) {
  const { createUser } = useAdminActions()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const valid = z.email().safeParse(email.trim()).success
  const created = createUser.data
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <UserPlus />
        新建用户
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(o) => {
          if (o) return
          setEmail('')
          createUser.reset()
        }}
      >
        <DialogContent>
          {created?.password ? (
            <>
              <DialogHeader>
                <DialogTitle>已创建 {created.user.email}</DialogTitle>
                <DialogDescription>TA 可以用这个邮箱和临时密码登录。</DialogDescription>
              </DialogHeader>
              <TemporaryPassword
                email={created.user.email}
                password={created.password}
                note={created.mailError ? `设置密码的邮件没有发出去（${created.mailError}）。` : undefined}
              />
            </>
          ) : (
            <form
              className="space-y-6"
              onSubmit={(e) => {
                e.preventDefault()
                if (!valid) return
                createUser.mutate(email.trim(), {
                  onSuccess: (r) => {
                    if (r.emailed) {
                      toast.success(`已创建 ${r.user.email}，设置密码的邮件已发出`)
                      setOpen(false)
                    }
                  },
                })
              }}
            >
              <DialogHeader>
                <DialogTitle>新建用户</DialogTitle>
                <DialogDescription>关闭公开注册后，可以在这里给家人朋友开账户。</DialogDescription>
              </DialogHeader>
              <Field>
                <FieldLabel htmlFor="new-user-email">邮箱</FieldLabel>
                <Input id="new-user-email" type="email" autoFocus placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <FieldDescription className="text-xs">
                  {mail ? '会给这个邮箱发一封邮件，TA 用里面的链接设置密码，链接 3 天内有效。' : '站点没有配置邮件，创建后会给你一个临时密码，由你转告 TA。'}
                </FieldDescription>
              </Field>
              {createUser.error && <p className="text-sm text-destructive">{createUser.error.message}</p>}
              <DialogFooter>
                <Button type="submit" disabled={!valid || createUser.isPending}>
                  {createUser.isPending && <Spinner />}
                  创建
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

export function AdminUsersPage() {
  const account = useAccount()
  const users = useAdminUsers()
  const mail = !!useSiteSettings().data?.mailReady
  const [query, setQuery] = useState('')
  const shown = users.data?.filter((u) => u.email.includes(query.trim().toLowerCase()))
  return (
    <>
      <PageHeader
        title="用户"
        description="第一个注册的账户自动成为管理员。管理员可以授权他人、重置密码和删除用户。"
        actions={<CreateUser mail={mail} />}
      />
      <div className="space-y-3">
        {(users.data?.length ?? 0) > 5 && (
          <InputGroup className="sm:w-72">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput placeholder="搜索邮箱" value={query} onChange={(e) => setQuery(e.target.value)} />
          </InputGroup>
        )}
        <Panel className="divide-y overflow-hidden">
          {shown ? (
            shown.length ? (
              shown.map((u) => <UserRow key={u.id} user={u} self={u.email === account.data?.email} mail={mail} />)
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">没有匹配的用户</p>
            )
          ) : (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">{users.isError ? users.error.message : '加载中…'}</p>
          )}
        </Panel>
        {users.data && <p className="text-xs text-muted-foreground">共 {users.data.length} 个账户。“最近登录”只统计 30 天内。</p>}
      </div>
    </>
  )
}

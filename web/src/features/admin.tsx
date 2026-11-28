import { useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Ellipsis, KeyRound, Send, ShieldCheck, ShieldOff, Trash2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { CopyButton } from '@/components/copy-button'
import { EmptyState, PageHeader, Panel, Section, ToneBadge } from '@/components/page'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  settingsBody, useAccount, useAdminActions, useAdminUsers, useSiteSettings, type AdminUser, type MailProvider, type SiteSettingsView,
} from '@/lib/api'
import { FormField, FormRow } from './forms/shared'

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
        : '会生成一个临时密码，TA 在所有设备上的登录都会失效。请把临时密码转告 TA，登录后到“设置”里改成新密码。',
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
      text: '取消后你将无法再打开管理页，需要其他管理员重新授权。',
      action: '取消管理员',
      run: () => setRole.mutate({ id: user.id, admin: false }),
    },
  }
  const current = pending && confirm[pending]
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
        <p className="text-xs text-muted-foreground">{user.cards ? `${user.cards} 张卡` : '还没有卡片'}</p>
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
            <DialogDescription className="flex items-center gap-1.5 text-warning">
              <TriangleAlert className="size-4 shrink-0" />
              只显示这一次。请转告 {user.email}，登录后到“设置”里改成新密码。
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2.5">
            <code className="min-w-0 flex-1 font-mono text-sm break-all select-all">{temporary}</code>
            <CopyButton text={temporary ?? ''} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Users({ me, mail }: { me: string; mail: boolean }) {
  const users = useAdminUsers()
  return (
    <Section
      title={users.data ? `用户 · ${users.data.length}` : '用户'}
      description="第一个注册的账户自动成为管理员。管理员可以授权他人、重置密码和删除用户。"
    >
      <Panel className="divide-y overflow-hidden">
        {users.data ? (
          users.data.map((u) => <UserRow key={u.id} user={u} self={u.email === me} mail={mail} />)
        ) : (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">{users.isError ? users.error.message : '加载中…'}</p>
        )}
      </Panel>
    </Section>
  )
}

const providers: { value: MailProvider; label: string }[] = [
  { value: '', label: '不发邮件' },
  { value: 'smtp', label: 'SMTP' },
  { value: 'cloudflare', label: 'Cloudflare' },
]
const securities = [
  { value: 'tls', label: 'SSL/TLS', port: '465' },
  { value: 'starttls', label: 'STARTTLS', port: '587' },
  { value: 'none', label: '不加密', port: '25' },
] as const

const toForm = (v: SiteSettingsView) => ({
  siteURL: v.siteURL || location.origin,
  provider: v.mail.provider,
  from: v.mail.from,
  fromName: v.mail.fromName,
  smtpHost: v.mail.smtpHost,
  smtpPort: String(v.mail.smtpPort || 465),
  smtpSecurity: v.mail.smtpSecurity || 'tls',
  smtpUser: v.mail.smtpUser,
  smtpPassword: '',
  cfAccount: v.mail.cfAccount,
  cfToken: '',
})

/** Mirrors the server's checks so most mistakes show up next to the field. */
function schemaFor(saved: SiteSettingsView) {
  return z
    .object({
      siteURL: z
        .string()
        .trim()
        .max(300)
        .refine((v) => v === '' || /^https?:\/\/[^/?#\s@]+(\/[^?#\s]*)?$/.test(v), '须为 http(s) 网址，例如 https://cards.example.com'),
      provider: z.enum(['', 'smtp', 'cloudflare']),
      from: z.string().trim(),
      fromName: z.string().trim().max(60, '最多 60 个字符'),
      smtpHost: z.string().trim(),
      smtpPort: z.string().trim(),
      smtpSecurity: z.enum(['tls', 'starttls', 'none']),
      smtpUser: z.string().trim(),
      smtpPassword: z.string(),
      cfAccount: z.string().trim(),
      cfToken: z.string().trim(),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
      if (!v.provider) return
      if (!v.siteURL) issue('siteURL', '邮件里的链接需要站点地址')
      if (!z.email().safeParse(v.from).success) issue('from', '请输入有效的发件地址')
      if (v.provider === 'smtp') {
        if (!v.smtpHost) issue('smtpHost', '请填写 SMTP 服务器')
        const port = Number(v.smtpPort)
        if (!Number.isInteger(port) || port < 1 || port > 65535) issue('smtpPort', '1–65535')
        if (v.smtpSecurity === 'none' && v.smtpUser) issue('smtpUser', '不加密的连接不能发送密码，请改用 SSL/TLS 或 STARTTLS')
        if (v.smtpUser && !v.smtpPassword && !saved.smtpPasswordSet) issue('smtpPassword', '请填写密码')
      } else {
        if (!/^[0-9a-f]{32}$/i.test(v.cfAccount)) issue('cfAccount', '账户 ID 是 32 位十六进制字符')
        if (!v.cfToken && !saved.cfTokenSet) issue('cfToken', '请填写 API Token')
      }
    })
}

function MailForm({ saved, email }: { saved: SiteSettingsView; email: string }) {
  const { save, testMail } = useAdminActions()
  const schema = useMemo(() => schemaFor(saved), [saved])
  const form = useForm({ resolver: zodResolver(schema), defaultValues: toForm(saved) })
  const provider = useWatch({ control: form.control, name: 'provider' })
  const errors = form.formState.errors
  const submit = form.handleSubmit(({ siteURL, ...mail }) =>
    save.mutate(
      { siteURL, registration: saved.registration, mail: { ...mail, smtpPort: Number(mail.smtpPort) || 465 } },
      {
        onSuccess: (view) => {
          form.reset(toForm(view))
          toast.success(view.mailReady ? '邮件设置已保存，可以发一封测试邮件试试' : '已保存')
        },
      },
    ),
  )
  const secretHint = (set: boolean) => (set ? '已保存，留空则不修改' : undefined)

  return (
    <Panel>
      <form onSubmit={submit} noValidate>
        <div className="space-y-5 p-5">
          <FormField label="站点地址" htmlFor="site-url" error={errors.siteURL?.message} hint="邮件里的链接会指向这个地址，填写别人访问这个站点用的网址。">
            <div className="flex gap-2">
              <Input id="site-url" placeholder="https://cards.example.com" {...form.register('siteURL')} />
              <Button type="button" variant="outline" className="shrink-0" onClick={() => form.setValue('siteURL', location.origin, { shouldDirty: true, shouldValidate: true })}>
                使用当前地址
              </Button>
            </div>
          </FormField>
          <FormField label="发信方式">
            <Controller
              control={form.control}
              name="provider"
              render={({ field }) => (
                <ToggleGroup
                  value={[field.value || 'off']}
                  onValueChange={(x) => x[0] && field.onChange(x[0] === 'off' ? '' : x[0])}
                  variant="outline"
                  size="sm"
                  spacing={0}
                >
                  {providers.map((p) => (
                    <ToggleGroupItem key={p.value || 'off'} value={p.value || 'off'} className="px-4">
                      {p.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              )}
            />
          </FormField>
          {provider === '' && <p className="text-sm text-muted-foreground">不发邮件时，忘记密码的用户需要管理员在上面的用户列表里重置，会得到一个临时密码。</p>}
          {provider !== '' && (
            <FormRow>
              <FormField label="发件地址" htmlFor="mail-from" error={errors.from?.message}>
                <Input id="mail-from" type="email" placeholder="noreply@example.com" {...form.register('from')} />
              </FormField>
              <FormField label="发件人名称" htmlFor="mail-name" error={errors.fromName?.message}>
                <Input id="mail-name" placeholder="Cardfolio 卡簿" {...form.register('fromName')} />
              </FormField>
            </FormRow>
          )}
          {provider === 'smtp' && (
            <>
              <FormRow className="sm:grid-cols-[1fr_8rem]">
                <FormField label="SMTP 服务器" htmlFor="smtp-host" error={errors.smtpHost?.message}>
                  <Input id="smtp-host" placeholder="smtp.example.com" autoComplete="off" {...form.register('smtpHost')} />
                </FormField>
                <FormField label="端口" htmlFor="smtp-port" error={errors.smtpPort?.message}>
                  <Input id="smtp-port" inputMode="numeric" {...form.register('smtpPort')} />
                </FormField>
              </FormRow>
              <FormField label="加密方式">
                <Controller
                  control={form.control}
                  name="smtpSecurity"
                  render={({ field }) => (
                    <ToggleGroup
                      value={[field.value]}
                      onValueChange={(x) => {
                        const next = securities.find((s) => s.value === x[0])
                        if (!next) return
                        field.onChange(next.value)
                        // Follow the usual port unless a custom one was typed.
                        if (securities.some((s) => s.port === form.getValues('smtpPort'))) form.setValue('smtpPort', next.port, { shouldDirty: true })
                      }}
                      variant="outline"
                      size="sm"
                      spacing={0}
                    >
                      {securities.map((s) => (
                        <ToggleGroupItem key={s.value} value={s.value} className="px-3">
                          {s.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  )}
                />
              </FormField>
              <FormRow>
                <FormField label="用户名" htmlFor="smtp-user" error={errors.smtpUser?.message} hint="服务器不需要登录时留空">
                  <Input id="smtp-user" autoComplete="off" {...form.register('smtpUser')} />
                </FormField>
                <FormField label="密码" htmlFor="smtp-password" error={errors.smtpPassword?.message} hint={secretHint(saved.smtpPasswordSet)}>
                  <Input id="smtp-password" type="password" autoComplete="new-password" placeholder={saved.smtpPasswordSet ? '••••••••' : undefined} {...form.register('smtpPassword')} />
                </FormField>
              </FormRow>
            </>
          )}
          {provider === 'cloudflare' && (
            <>
              <FormRow>
                <FormField label="账户 ID" htmlFor="cf-account" error={errors.cfAccount?.message}>
                  <Input id="cf-account" autoComplete="off" className="font-mono" {...form.register('cfAccount')} />
                </FormField>
                <FormField label="API Token" htmlFor="cf-token" error={errors.cfToken?.message} hint={secretHint(saved.cfTokenSet)}>
                  <Input id="cf-token" type="password" autoComplete="new-password" placeholder={saved.cfTokenSet ? '••••••••' : undefined} {...form.register('cfToken')} />
                </FormField>
              </FormRow>
              <p className="text-xs leading-relaxed text-muted-foreground">
                通过 Cloudflare Email Service 的 HTTPS 接口发信，服务器不能连外网 SMTP 端口时也能用。先在 Cloudflare 控制台的 Email Service 里添加并验证发信域名，发件地址须属于这个域名；再创建带有“Email Sending: Edit”权限的 API Token。
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!saved.mailReady || form.formState.isDirty || testMail.isPending}
            onClick={() => testMail.mutate(undefined, { onSuccess: () => toast.success(`测试邮件已发到 ${email}，请查收`) })}
          >
            {testMail.isPending ? <Spinner /> : <Send />}
            发送测试邮件
          </Button>
          {form.formState.isDirty && saved.mailReady && <span className="text-xs text-muted-foreground">先保存再测试</span>}
          <Button type="submit" size="sm" className="ml-auto" disabled={save.isPending}>
            {save.isPending && <Spinner />}
            保存
          </Button>
        </div>
      </form>
    </Panel>
  )
}

function Site({ email }: { email: string }) {
  const settings = useSiteSettings()
  const { save } = useAdminActions()
  if (!settings.data)
    return <p className="text-sm text-muted-foreground">{settings.isError ? settings.error.message : '加载中…'}</p>
  const saved = settings.data
  return (
    <>
      <Section title="注册">
        <Panel className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">开放注册</p>
            <p className="text-xs text-muted-foreground">关闭后只有收到分账邀请的邮箱可以注册；已有账户不受影响。</p>
          </div>
          <Switch
            checked={saved.registration}
            disabled={save.isPending}
            onCheckedChange={(on) =>
              save.mutate({ ...settingsBody(saved), registration: on }, { onSuccess: () => toast.success(on ? '已开放注册' : '已关闭注册') })
            }
          />
        </Panel>
      </Section>
      <Section
        title="邮件"
        description="用于找回密码、管理员重置密码和分账邀请。"
        action={<ToneBadge tone={saved.mailReady ? 'ok' : 'muted'}>{saved.mailReady ? '已启用' : '未启用'}</ToneBadge>}
      >
        <MailForm saved={saved} email={email} />
      </Section>
    </>
  )
}

function Administration({ email }: { email: string }) {
  const settings = useSiteSettings()
  return (
    <>
      <PageHeader title="管理" description="用户、注册和邮件" />
      <div className="space-y-10">
        <Users me={email} mail={!!settings.data?.mailReady} />
        <Site email={email} />
      </div>
    </>
  )
}

export function AdminPage() {
  const account = useAccount()
  if (!account.data?.admin) return <EmptyState icon={ShieldOff} title="需要管理员权限" description="只有管理员可以管理用户和站点设置。" />
  return <Administration email={account.data.email} />
}

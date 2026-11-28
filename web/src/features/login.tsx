import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CardFace } from '@/components/card-face'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/lib/api'

const schema = z.object({
  email: z.email('请输入有效的邮箱'),
  password: z.string().min(8, '至少 8 个字符').max(72, '最多 72 个字符'),
})

const showcase = [
  { bank: '招商银行', name: '经典白金卡', network: 'Visa', last4: '6021', theme: 'midnight', image: '', currencies: ['CNY', 'USD'] },
  { bank: 'HSBC', name: 'Pulse 银联双币', network: 'UnionPay', last4: '3388', theme: 'burgundy', image: '', currencies: ['HKD', 'CNY'] },
  { bank: 'Chase', name: 'Sapphire Reserve', network: 'Visa', last4: '4410', theme: 'titanium', image: '', currencies: ['USD'] },
] as const

export function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [forgot, setForgot] = useState(false)
  const { signIn } = useAuth()
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })
  const submit = form.handleSubmit((v) => signIn.mutate({ mode, ...v }))
  return (
    <main className="grid min-h-svh lg:grid-cols-[1fr_1.1fr]">
      <section className="flex flex-col p-6 md:p-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <form onSubmit={submit} className="w-full max-w-sm space-y-6" noValidate>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight">{mode === 'login' ? '欢迎回来' : '创建账户'}</h1>
              <p className="text-sm text-muted-foreground">管理信用卡、账单、年费和每一项权益。</p>
            </div>
            <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
              <TabsList className="w-full">
                <TabsTrigger value="login">登录</TabsTrigger>
                <TabsTrigger value="register">注册</TabsTrigger>
              </TabsList>
            </Tabs>
            <FieldGroup>
              <Field data-invalid={!!form.formState.errors.email}>
                <FieldLabel htmlFor="email">邮箱</FieldLabel>
                <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" {...form.register('email')} />
                <FieldError errors={[form.formState.errors.email]} />
              </Field>
              <Field data-invalid={!!form.formState.errors.password}>
                <FieldLabel htmlFor="password">密码</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="至少 8 个字符"
                  {...form.register('password')}
                />
                <FieldError errors={[form.formState.errors.password]} />
              </Field>
            </FieldGroup>
            {mode === 'login' && (
              <div className="-mt-2 text-sm">
                <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setForgot(!forgot)}>
                  忘记密码？
                </button>
                {forgot && (
                  <p className="mt-2 rounded-xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
                    这个服务没有接入邮件。请让部署它的人在服务器上运行{' '}
                    <code className="font-mono text-foreground">cardfolio reset-password 你的邮箱</code>
                    ，用得到的临时密码登录后，再到“设置”里改成新密码。
                  </p>
                )}
              </div>
            )}
            {signIn.error && <p className="text-sm text-destructive">{signIn.error.message}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={signIn.isPending}>
              {signIn.isPending && <Spinner />}
              {mode === 'login' ? '登录' : '注册并登录'}
            </Button>
          </form>
        </div>
        <p className="text-xs text-muted-foreground">数据保存在你自己部署的服务器上。</p>
      </section>
      <section className="relative hidden overflow-hidden bg-zinc-950 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_30%,oklch(0.45_0.12_270/0.45),transparent),radial-gradient(50%_40%_at_20%_80%,oklch(0.5_0.1_20/0.35),transparent)]" />
        <div className="relative flex h-full flex-col justify-center gap-10 px-16">
          <div className="relative h-[400px]">
            {showcase.map((c, i) => (
              <div key={c.last4} className="absolute w-[360px]" style={{ left: 40 + i * 70, top: 20 + i * 64, rotate: `${-8 + i * 6}deg` }}>
                <CardFace card={{ ...c, currencies: [...c.currencies] }} className="shadow-2xl" />
              </div>
            ))}
          </div>
          <div className="max-w-md space-y-3 text-zinc-100">
            <h2 className="text-3xl font-semibold tracking-tight">一张卡的价值，不止于额度。</h2>
            <p className="text-zinc-400">记录每笔消费，自动统计年费刷免进度；贵宾厅、延误险、返现额度用了多少、何时清零，一眼看清。</p>
          </div>
        </div>
      </section>
    </main>
  )
}

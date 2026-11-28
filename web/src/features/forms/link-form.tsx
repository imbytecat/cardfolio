import { useState } from 'react'
import { Clock, Link2, ShieldCheck } from 'lucide-react'
import { PersonAvatar } from '@/components/person-avatar'
import { Button } from '@/components/ui/button'
import { DialogClose } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useLinkActions, usePublicConfig, useSplitLinks } from '@/lib/api'
import type { Person } from '@/lib/model'
import { FormBody, FormField } from './shared'

/** Links a person in your split ledger to their own account, which then sees their part read-only. */
export function LinkForm({ person, onDone }: { person: Person; onDone: () => void }) {
  const links = useSplitLinks()
  const { invite, unlink } = useLinkActions()
  const link = links.data?.find((l) => l.personId === person.id)
  const mail = usePublicConfig().data?.mail
  const [email, setEmail] = useState('')

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        invite.mutate({ personId: person.id, email }, { onSuccess: onDone })
      }}
    >
      <FormBody>
        <div className="flex items-center gap-3 rounded-2xl bg-muted/50 p-4">
          <PersonAvatar person={person} className="size-10 text-base" />
          <div className="min-w-0 text-sm">
            <p className="font-medium">{person.name}</p>
            <p className="text-muted-foreground">
              {!link ? '还没有关联账号' : link.accepted ? `已关联 ${link.email}` : `已邀请 ${link.email}，等待对方接受`}
            </p>
          </div>
        </div>
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li className="flex gap-2">
            <Link2 className="mt-0.5 size-4 shrink-0" />
            对方登录后接受邀请，就能看到你划给 TA 的消费、TA 的还款和待还金额；对方还没注册也可以先邀请。
          </li>
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            对方只能查看，看不到你的其他消费和卡号；任何一方都可以随时解除关联。
          </li>
        </ul>
        {!link && (
          <FormField
            label="对方的账号邮箱"
            htmlFor="link-email"
            error={invite.error?.message}
            hint={mail ? '会给这个邮箱发一封邀请邮件。' : '站点没有配置邮件，请自己告诉对方用这个邮箱登录或注册。'}
          >
            <Input id="link-email" type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="her@example.com" />
          </FormField>
        )}
        {link && !link.accepted && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="size-4" />
            对方用 {link.email} 登录后，会在首页看到邀请。
          </p>
        )}
      </FormBody>
      <div className="flex items-center gap-2 border-t bg-muted/30 px-6 py-4">
        {link && (
          <Button type="button" variant="destructive" size="sm" disabled={unlink.isPending} onClick={() => unlink.mutate(person.id, { onSuccess: onDone })}>
            {link.accepted ? '取消关联' : '撤回邀请'}
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <DialogClose render={<Button type="button" variant="outline" />}>{link ? '关闭' : '取消'}</DialogClose>
          {!link && (
            <Button type="submit" disabled={!email.trim() || invite.isPending}>
              {invite.isPending && <Spinner />}
              发送邀请
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}

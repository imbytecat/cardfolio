import { cn } from '@/lib/utils'
import type { Person } from '@/lib/model'
import { personTone } from './person-tones'

/** A person's initial on their colour. */
export function PersonAvatar({ person, className }: { person: Person; className?: string }) {
  return (
    <span title={person.name} className={cn('inline-grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold', personTone[person.color], className)}>
      {Array.from(person.name)[0]}
    </span>
  )
}

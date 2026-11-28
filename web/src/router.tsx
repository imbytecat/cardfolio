import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { Root } from '@/components/root'
import { AdminPage } from '@/features/admin'
import { BillsPage } from '@/features/bills'
import { CardPage } from '@/features/card'
import { CardsPage } from '@/features/cards'
import { ExpensesPage } from '@/features/expenses'
import { OverviewPage } from '@/features/overview'
import { PerksPage } from '@/features/perks'
import { ResetPage } from '@/features/reset'
import { SettingsPage } from '@/features/settings'
import { SplitPage } from '@/features/split'

const root = createRootRoute({ component: Root })
const overview = createRoute({ getParentRoute: () => root, path: '/', component: OverviewPage })
const cards = createRoute({
  getParentRoute: () => root,
  path: '/cards',
  validateSearch: z.object({ view: z.enum(['cards', 'fees']).optional() }),
  component: CardsPage,
})
const card = createRoute({ getParentRoute: () => root, path: '/cards/$cardId', component: CardPage })
const perks = createRoute({
  getParentRoute: () => root,
  path: '/perks',
  validateSearch: z.object({ card: z.string().optional(), type: z.enum(['quota', 'goal', 'info']).optional() }),
  component: PerksPage,
})
const expenses = createRoute({
  getParentRoute: () => root,
  path: '/expenses',
  validateSearch: z.object({ card: z.string().optional() }),
  component: ExpensesPage,
})
const bills = createRoute({
  getParentRoute: () => root,
  path: '/bills',
  validateSearch: z.object({ tab: z.enum(['pending', 'paid', 'all']).optional() }),
  component: BillsPage,
})
const split = createRoute({
  getParentRoute: () => root,
  path: '/split',
  validateSearch: z.object({ person: z.string().optional() }),
  component: SplitPage,
})
const settings = createRoute({ getParentRoute: () => root, path: '/settings', component: SettingsPage })
const admin = createRoute({ getParentRoute: () => root, path: '/admin', component: AdminPage })
const reset = createRoute({ getParentRoute: () => root, path: '/reset/$token', component: ResetPage })
const fallback = createRoute({
  getParentRoute: () => root,
  path: '$',
  beforeLoad: () => {
    throw redirect({ to: '/' })
  },
})

export const router = createRouter({
  routeTree: root.addChildren([overview, cards, card, perks, expenses, bills, split, settings, admin, reset, fallback]),
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

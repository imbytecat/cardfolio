import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { AdminLayout, AppLayout } from '@/components/root'
import { AdminMailPage } from '@/features/admin/mail'
import { AdminOverviewPage } from '@/features/admin/overview'
import { AdminSitePage } from '@/features/admin/site'
import { AdminUsersPage } from '@/features/admin/users'
import { BillsPage } from '@/features/bills'
import { CardPage } from '@/features/card'
import { CardsPage } from '@/features/cards'
import { ExpensesPage } from '@/features/expenses'
import { InvitePage } from '@/features/invite'
import { OverviewPage } from '@/features/overview'
import { PerksPage } from '@/features/perks'
import { ResetPage } from '@/features/reset'
import { SettingsPage } from '@/features/settings'
import { SplitPage } from '@/features/split'

const root = createRootRoute()

// Everyday pages share the app shell.
const app = createRoute({ getParentRoute: () => root, id: '_app', component: AppLayout })
const overview = createRoute({ getParentRoute: () => app, path: '/', component: OverviewPage })
const cards = createRoute({
  getParentRoute: () => app,
  path: '/cards',
  validateSearch: z.object({ view: z.enum(['cards', 'fees']).optional() }),
  component: CardsPage,
})
const card = createRoute({ getParentRoute: () => app, path: '/cards/$cardId', component: CardPage })
const perks = createRoute({
  getParentRoute: () => app,
  path: '/perks',
  validateSearch: z.object({ card: z.string().optional(), type: z.enum(['quota', 'goal', 'info']).optional() }),
  component: PerksPage,
})
const expenses = createRoute({
  getParentRoute: () => app,
  path: '/expenses',
  validateSearch: z.object({ card: z.string().optional() }),
  component: ExpensesPage,
})
const bills = createRoute({
  getParentRoute: () => app,
  path: '/bills',
  validateSearch: z.object({ tab: z.enum(['pending', 'paid', 'all']).optional() }),
  component: BillsPage,
})
const split = createRoute({
  getParentRoute: () => app,
  path: '/split',
  validateSearch: z.object({ person: z.string().optional() }),
  component: SplitPage,
})
const settings = createRoute({ getParentRoute: () => app, path: '/settings', component: SettingsPage })

// The admin console has its own shell and navigation.
const admin = createRoute({ getParentRoute: () => root, path: '/admin', component: AdminLayout })
const adminOverview = createRoute({ getParentRoute: () => admin, path: '/', component: AdminOverviewPage })
const adminUsers = createRoute({ getParentRoute: () => admin, path: 'users', component: AdminUsersPage })
const adminSite = createRoute({ getParentRoute: () => admin, path: 'site', component: AdminSitePage })
const adminMail = createRoute({ getParentRoute: () => admin, path: 'mail', component: AdminMailPage })
const adminFallback = createRoute({
  getParentRoute: () => admin,
  path: '$',
  beforeLoad: () => {
    throw redirect({ to: '/admin' })
  },
})

// Reset and invite links work whether or not this browser is signed in.
const reset = createRoute({ getParentRoute: () => root, path: '/reset/$token', component: ResetPage })
const invite = createRoute({ getParentRoute: () => root, path: '/invite/$token', component: InvitePage })
const fallback = createRoute({
  getParentRoute: () => root,
  path: '$',
  beforeLoad: () => {
    throw redirect({ to: '/' })
  },
})

export const router = createRouter({
  routeTree: root.addChildren([
    app.addChildren([overview, cards, card, perks, expenses, bills, split, settings]),
    admin.addChildren([adminOverview, adminUsers, adminSite, adminMail, adminFallback]),
    reset,
    invite,
    fallback,
  ]),
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

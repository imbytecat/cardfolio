import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowRightLeft,
  ShoppingBag,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Cloud,
  CreditCard,
  Ellipsis,
  Gift,
  Hotel,
  Layers3,
  LayoutDashboard,
  Menu,
  PanelsTopLeft,
  Plane,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  Ticket,
  UserRound,
  Utensils,
  Wallet,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useRates } from './useRates'
import { ExpenseForm, HomeCurrency } from './ExpenseForm'
import { convert, decimalRate, unitName } from './money'
import { ruleProgress } from './rules'
import { regionName } from './regions'
import { CardEntry } from './CardEntry'
import { RulePanel } from './RulePanel'
import { CardFace } from './CardArt'
import { AccountForm, BenefitForm, BillForm, CardFacts, CardForm, Dialog } from './Forms'
import {
  daysUntil,
  money,
  nextFee,
  number,
  offset,
  shortDate,
  symbol,
  usedText,
  isSampleCard,
} from './model'
import type { Benefit, Bill, Card, Page, Wallet as WalletData } from './model'
import { useWallet } from './store'
import './App.css'

const nav: { key: Page; title: string; icon: LucideIcon }[] = [
  { key: 'overview', title: '钱包总览', icon: LayoutDashboard },
  { key: 'cards', title: '我的卡包', icon: Wallet },
  { key: 'expenses', title: '消费记录', icon: ShoppingBag },
  { key: 'bills', title: '账单管理', icon: ReceiptText },
  { key: 'benefits', title: '权益中心', icon: Gift },
  { key: 'fees', title: '年费管理', icon: CalendarDays },
]
function currentPage(): Page {
  return nav.find((x) => x.key === location.hash.slice(1))?.key || 'overview'
}
type View = {
  kind: 'card' | 'detail' | 'bill' | 'benefit' | 'fee' | 'account' | 'alerts' | 'expense' | 'currency'
  id?: string
  cardId?: string
  version: string
}
function Mark() {
  return (
    <span className="brand-mark">
      <Layers3 size={25} strokeWidth={2.4} />
    </span>
  )
}
function LinkButton({
  onClick,
  children = '查看全部',
}: {
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <button className="text-link" onClick={onClick}>
      {children}
      <ArrowRight size={14} />
    </button>
  )
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>
}
function badge(date: string, paid = false) {
  if (paid) return { label: '已还清', tone: 'green' }
  const d = daysUntil(date)
  if (d < 0) return { label: '逾期 ' + Math.abs(d) + ' 天', tone: 'red' }
  if (d === 0) return { label: '今天到期', tone: 'red' }
  return { label: d + ' 天后', tone: d <= 3 ? 'amber' : d <= 10 ? 'blue' : 'neutral' }
}
function BillRows({ bills, cards, open }: { bills: Bill[]; cards: Card[]; open: (b: Bill) => void }) {
  if (!bills.length) return <Empty>暂无此状态的账单</Empty>
  return (
    <div className="table-scroll">
      <table className="bill-table">
        <thead>
          <tr>
            <th>信用卡</th>
            <th>还款日</th>
            <th>账单金额</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {bills.map((b) => {
            const c = cards.find((c) => c.id === b.cardId)!
            const tag = badge(b.due, b.paid)
            return (
              <tr key={b.id}>
                <td>
                  <button className="table-card" onClick={() => open(b)}>
                    <span className={'mini-face ' + c.color}>
                      <i />
                    </span>
                    <span>
                      <strong>{c.name}</strong>
                      <small>
                        {c.bank} · {c.last4}
                      </small>
                    </span>
                  </button>
                </td>
                <td>{shortDate(b.due)}</td>
                <td className="amount-cell">{money(b.amount, b.currency)}</td>
                <td>
                  <span className={'pill ' + tag.tone}>{tag.label}</span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
function perkIcon(b: Benefit) {
  if (/机场|贵宾|航空|机票/.test(b.name)) return <Plane size={18} />
  if (/餐|饮/.test(b.name)) return <Utensils size={18} />
  if (/住宿|酒店/.test(b.name)) return <Hotel size={18} />
  return <Ticket size={18} />
}
function BenefitRow({ b, card, open }: { b: Benefit; card: Card; open: () => void }) {
  return (
    <button className="perk" onClick={open}>
      <span className={'perk-icon ' + card.color}>{perkIcon(b)}</span>
      <span className="perk-main">
        <span className="perk-line">
          <strong>{b.name}</strong>
          <span>{usedText(b)}</span>
        </span>
        <small>
          {card.bank} · {card.name}
        </small>
        <span className="track">
          <i className={card.color} style={{ width: (100 * b.used) / b.total + '%' }} />
        </span>
      </span>
    </button>
  )
}
function Stat({
  icon: Icon,
  tone,
  label,
  value,
  unit,
  detail,
}: {
  icon: LucideIcon
  tone: string
  label: string
  value: string
  unit?: string
  detail: string
}) {
  return (
    <div className="stat">
      <div className="stat-head">
        <span className={'stat-icon ' + tone}>
          <Icon size={18} />
        </span>
        <span>{label}</span>
      </div>
      <div className="stat-value">
        {unit && unit !== '张' && unit !== '项' && <span className="prefix">{unit}</span>}
        {value}
        {unit && (unit === '张' || unit === '项') && <span className="suffix">{unit}</span>}
      </div>
      <div className="stat-detail">{detail}</div>
    </div>
  )
}
function App() {
  const store = useWallet(),
    { wallet } = store
  const [ruleFocus, setRuleFocus] = useState('')
  const [productFocus, setProductFocus] = useState('')
  const [page, setPage] = useState<Page>(currentPage),
    [side, setSide] = useState(false),
    [view, setView] = useState<View | null>(null)
  const [query, setQuery] = useState(''),
    [region, setRegion] = useState('all'),
    [billTab, setBillTab] = useState('pending'),
    [notice, setNotice] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    const change = () => {
      setPage(currentPage())
      setSide(false)
      setView(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    },
    [],
  )
  function go(p: Page) {
    setSide(false)
    setView(null)
    if (page !== p) location.hash = p
  }
  function open(kind: View['kind'], id?: string, cardId?: string) {
    setView({ kind, id, cardId, version: store.version })
  }
  function flash(msg: string) {
    setNotice(msg)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(''), 3200)
  }
  async function save(data: WalletData) {
    await store.save(data, view?.version ?? store.version)
    setView(null)
    flash(store.email ? '已保存到云端' : '已保存到本机')
  }
  function create(kind: 'bill' | 'benefit' | 'expense') {
    if (!wallet.cards.length) {
      flash('请先添加一张信用卡')
      open('card')
    } else open(kind)
  }
  const sorted = [...wallet.bills].sort((a, b) => a.due.localeCompare(b.due)),
    pending = sorted.filter((x) => !x.paid)
  const available = wallet.benefits.filter((b) => b.ends >= offset(0) && b.used < b.total)
  const byMoney = (u: Card['currency']) => pending.filter((b) => b.currency === u)
  const home = wallet.homeCurrency
  const secondUnit =
    pending.find((b) => b.currency !== home)?.currency || (home === 'USD' ? 'CNY' : 'USD')
  const foreign = pending.some((b) => b.currency !== home)
  const today = offset(0)
  const prices = useRates(home, today, foreign && page === 'overview')
  const missing = foreign && pending.some((b) => b.currency !== home && !prices?.rates[b.currency])
  const total = pending.reduce((sum, b) => {
    if (b.currency === home) return sum + b.amount
    const rate = prices?.rates[b.currency]?.rate
    return rate ? sum + convert(b.amount, b.currency, home, decimalRate(1 / rate)) : sum
  }, 0)
  const expenses = [...wallet.expenses].sort((a, b) => b.date.localeCompare(a.date))
  const markets = [...new Set(wallet.cards.map((c) => c.region))]
  const fees = wallet.cards.filter((c) => c.fee > 0).sort((a, b) => a.feeDate.localeCompare(b.feeDate))
  const next = pending[0],
    day = next ? daysUntil(next.due) : 0
  const upcoming = [
    ...pending
      .filter((b) => daysUntil(b.due) <= 14)
      .map((b) => ({
        title: wallet.cards.find((c) => c.id === b.cardId)!.name + ' · 还款',
        detail: money(b.amount, b.currency),
        date: b.due,
        action: () => open('bill', b.id),
      })),
    ...wallet.rules.flatMap((r) => {
      const { period, status } = ruleProgress(r, today)
      if (!period?.end || daysUntil(period.end) > 7 || status === '本期已确认') return []
      return [
        {
          title: r.name,
          detail: '规则周期即将结束',
          date: period.end,
          action: () => {
            setRuleFocus(r.id)
            go('benefits')
          },
        },
      ]
    }),
    ...fees
      .filter((c) => c.feeDate && daysUntil(c.feeDate) <= 30)
      .map((c) => ({
        title: c.name + ' · 年费',
        detail: money(c.fee, c.currency),
        date: c.feeDate,
        action: () => open('fee', c.id),
      })),
    ...available
      .filter((b) => daysUntil(b.ends) <= 30)
      .map((b) => ({
        title: b.name + ' · 权益到期',
        detail: usedText(b),
        date: b.ends,
        action: () => open('benefit', b.id),
      })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const selected = nav.find((x) => x.key === page)!
  const card = wallet.cards.find((c) => c.id === view?.id),
    bill = wallet.bills.find((b) => b.id === view?.id),
    benefit = wallet.benefits.find((b) => b.id === view?.id)
  const cardList = wallet.cards.filter(
    (c) =>
      (region === 'all' || c.region === region) &&
      (c.name + c.bank + c.last4).toLowerCase().includes(query.toLowerCase()),
  )
  const intro = {
    expenses: '记录消费原币和卡片入账金额，保留每笔消费采用的汇率。',
    overview: next
      ? day < 0
        ? '有账单已逾期，请核对还款状态。'
        : day === 0
          ? '今天有账单到期，请核对还款状态。'
          : '下一笔账单将于 ' + shortDate(next.due) + ' 到期，距离还款还有 ' + day + ' 天。'
      : '所有账单已结清，查看卡片和权益的使用情况。',
    cards: '集中管理你的信用卡、账期与年费规则。',
    bills: '按实际出账金额记录账单，跟踪每一笔还款。',
    benefits: '跟踪每期权益额度、使用进度和到期时间。',
    fees: '查看年费扣款日期和各张卡的减免条件。',
  }
  return (
    <div className="app-shell">
      {side && <button className="sidebar-shade" aria-label="关闭导航" onClick={() => setSide(false)} />}
      <aside className={'sidebar ' + (side ? 'mobile-open' : '')}>
        <a className="brand" href="#overview" onClick={() => setSide(false)}>
          <Mark />
          <span>
            Cardfolio<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="nav-label">工作空间</div>
        <nav>
          {nav.map(({ key, title, icon: Icon }) => (
            <a
              href={'#' + key}
              key={key}
              onClick={() => setSide(false)}
              className={'nav-item ' + (page === key ? 'active' : '')}
              aria-current={page === key ? 'page' : undefined}
            >
              <Icon size={19} />
              {title}
              {page === key && <i />}
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sync-panel">
            <span className="sync-cloud">
              <Cloud size={21} />
            </span>
            <strong>{store.email ? '云同步已连接' : '跨设备同步'}</strong>
            <p>{store.email ? '你的卡包已连接到个人账户。' : '在手机和电脑上查看同一个卡包。'}</p>
            <button onClick={() => open('account')}>
              {store.email ? '管理账户' : '登录账户'}
              <ArrowUpRight size={14} />
            </button>
          </div>
          <button className="workspace" onClick={() => open('account')}>
            <span className="workspace-icon">
              <Wallet size={18} />
            </span>
            <span>
              <strong>个人工作区</strong>
              <small>
                {store.email || (wallet.cards.some(isSampleCard) ? '本地卡包 · 含示例数据' : '本地模式')}
              </small>
            </span>
            <ChevronDown size={14} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="crumb">
            <button className="mobile-menu icon-btn" aria-label="打开导航" onClick={() => setSide(true)}>
              <Menu size={20} />
            </button>
            <PanelsTopLeft size={16} className="crumb-icon" />
            <span>工作台</span>
            <ChevronRight size={13} />
            <b>{selected.title}</b>
          </div>
          <div className="top-actions">
            <span className="date">
              <CalendarDays size={15} />
              {new Intl.DateTimeFormat('zh-CN', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                weekday: 'short',
              }).format(new Date(offset(0) + 'T12:00:00'))}
            </span>
            <i className="separator" />
            <button className="bell icon-btn" aria-label="查看提醒" onClick={() => open('alerts')}>
              <Bell size={19} />
              {upcoming.length > 0 && <i />}
            </button>
            <button className="avatar" aria-label="账户与同步" onClick={() => open('account')}>
              {store.email ? store.email[0].toUpperCase() : <UserRound size={17} />}
            </button>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <h1>
                {selected.title}
                {page === 'overview' && !store.email && wallet.cards.some(isSampleCard) && (
                  <span className="sample-label">含示例数据</span>
                )}
              </h1>
              <p>{intro[page]}</p>
            </div>
            <button
              className="primary"
              onClick={() =>
                page === 'expenses'
                  ? create('expense')
                  : page === 'bills'
                    ? create('bill')
                    : page === 'benefits'
                      ? create('benefit')
                      : open('card')
              }
            >
              <Plus size={17} />
              {page === 'expenses'
                ? '记录消费'
                : page === 'bills'
                  ? '添加账单'
                  : page === 'benefits'
                    ? '添加权益'
                    : '添加卡片'}
            </button>
          </div>
          {store.error && (
            <div role="alert" className="banner">
              {store.error}
              <button aria-label="关闭提示" onClick={() => store.setError('')}>
                <X size={15} />
              </button>
            </div>
          )}
          {page === 'overview' && (
            <>
              <div className="stats">
                <Stat
                  icon={CreditCard}
                  tone="mint"
                  label="持有卡片"
                  value={String(wallet.cards.length)}
                  unit="张"
                  detail={
                    markets
                      .map(
                        (code) =>
                          regionName(code) + ' ' + wallet.cards.filter((c) => c.region === code).length,
                      )
                      .join(' · ') || '尚未添加卡片'
                  }
                />
                {[home, secondUnit].map((u, i) => (
                  <Stat
                    key={u}
                    icon={i ? CircleDollarSign : Wallet}
                    tone={i ? 'lavender' : 'sky'}
                    label={unitName(u) + '待还'}
                    unit={symbol(u)}
                    value={number(
                      byMoney(u).reduce((s, b) => s + b.amount, 0),
                      u,
                    )}
                    detail={byMoney(u).length + ' 笔待还账单'}
                  />
                ))}
                <Stat
                  icon={Gift}
                  tone="peach"
                  label="可用权益"
                  value={String(available.length)}
                  unit="项"
                  detail={'共 ' + wallet.benefits.length + ' 项已记录权益'}
                />
              </div>
              <div className="summary-bar">
                <span>
                  {missing
                    ? prices
                      ? '部分币种缺少参考汇率，暂不合计。'
                      : '正在换算待还总额…'
                    : '待还总额约 ' + money(total, home)}
                  {foreign && !missing ? ' · ' + today + ' 查询于 Frankfurter' : ''}
                </span>
                <button className="currency-setting" onClick={() => open('currency')}>
                  常用币种 · {home} ▾
                </button>
              </div>
              <section className="wallet-section">
                <div className="section-head">
                  <div className="section-title">
                    <h2>我的卡包</h2>
                    <span className="count">{wallet.cards.length}</span>
                  </div>
                  <LinkButton onClick={() => go('cards')}>查看卡包</LinkButton>
                </div>
                {wallet.cards.length ? (
                  <div className="cards-grid">
                    {wallet.cards.slice(0, 3).map((c) => (
                      <CardFace key={c.id} card={c} onClick={() => open('detail', c.id)} />
                    ))}
                  </div>
                ) : (
                  <Empty>
                    <button className="text-link" onClick={() => open('card')}>
                      添加第一张信用卡 <Plus size={14} />
                    </button>
                  </Empty>
                )}
              </section>
              <div className="lower-grid">
                <section className="panel">
                  <div className="panel-head">
                    <div className="section-title">
                      <span className="section-icon">
                        <ReceiptText size={18} />
                      </span>
                      <h2>近期还款</h2>
                    </div>
                    <LinkButton
                      onClick={() => {
                        setBillTab('pending')
                        go('bills')
                      }}
                    />
                  </div>
                  <BillRows
                    bills={pending.slice(0, 4)}
                    cards={wallet.cards}
                    open={(b) => open('bill', b.id)}
                  />
                </section>
                <section className="panel">
                  <div className="panel-head">
                    <div className="section-title">
                      <span className="section-icon">
                        <Gift size={18} />
                      </span>
                      <h2>权益追踪</h2>
                    </div>
                    <LinkButton onClick={() => go('benefits')} />
                  </div>
                  <div className="perks">
                    {available.slice(0, 3).map((b) => (
                      <BenefitRow
                        key={b.id}
                        b={b}
                        card={wallet.cards.find((c) => c.id === b.cardId)!}
                        open={() => open('benefit', b.id)}
                      />
                    ))}
                    {!available.length && <Empty>暂无可用权益</Empty>}
                  </div>
                </section>
              </div>
            </>
          )}
          {page === 'cards' && (
            <>
              <div className="toolbar">
                <div className="tabs">
                  {['all', ...markets].map((code) => (
                    <button
                      key={code}
                      className={region === code ? 'on' : ''}
                      onClick={() => setRegion(code)}
                    >
                      {code === 'all' ? '全部' : regionName(code)}
                    </button>
                  ))}
                </div>
                <label className="search">
                  <Search size={16} />
                  <input
                    aria-label="搜索卡片"
                    placeholder="搜索银行、卡名或尾号"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              </div>
              <div className="cards-grid">
                {cardList.map((c) => (
                  <CardFace key={c.id} card={c} onClick={() => open('detail', c.id)} />
                ))}
              </div>
              {!cardList.length && <Empty>没有匹配的卡片</Empty>}
            </>
          )}
          {page === 'bills' && (
            <section className="panel">
              <div className="panel-head">
                <div className="tabs">
                  {['pending', 'paid', 'all'].map((t, i) => (
                    <button key={t} className={billTab === t ? 'on' : ''} onClick={() => setBillTab(t)}>
                      {['待还款', '已还清', '全部'][i]}
                    </button>
                  ))}
                </div>
              </div>
              <BillRows
                bills={sorted.filter((b) => billTab === 'all' || b.paid === (billTab === 'paid'))}
                cards={wallet.cards}
                open={(b) => open('bill', b.id)}
              />
            </section>
          )}
          {page === 'benefits' && (
            <RulePanel
              key={ruleFocus + productFocus}
              wallet={wallet}
              version={store.version}
              save={store.save}
              initial={ruleFocus ? 'track' : 'guide'}
              initialId={ruleFocus}
              productKey={productFocus}
              onDismiss={() => {
                setRuleFocus('')
                setProductFocus('')
              }}
            />
          )}
          {page === 'benefits' && (
            <div className="records-grid">
              {wallet.benefits.map((b) => {
                const c = wallet.cards.find((c) => c.id === b.cardId)!
                return (
                  <section key={b.id} className="panel benefit-record">
                    <BenefitRow b={b} card={c} open={() => open('benefit', b.id)} />
                    <div className="record-foot">
                      <span>
                        <CalendarDays size={14} />
                        {b.ends} 到期
                      </span>
                      <span className={'pill ' + (available.includes(b) ? 'green' : 'neutral')}>
                        {b.ends < offset(0) ? '已过期' : b.used === b.total ? '已用完' : '可使用'}
                      </span>
                    </div>
                  </section>
                )
              })}
              {!wallet.benefits.length && <Empty>暂无权益，添加一项开始跟踪</Empty>}
            </div>
          )}
          {page === 'expenses' && (
            <section className="panel">
              <div className="panel-head">
                <h2>消费明细</h2>
                <button className="currency-setting" onClick={() => open('currency')}>
                  常用币种 · {home} ▾
                </button>
              </div>
              {expenses.map((e) => {
                const c = wallet.cards.find((c) => c.id === e.cardId)!
                return (
                  <button
                    className="list-row expense-row"
                    key={e.id}
                    onClick={() => open('expense', e.id)}
                  >
                    <span className="stat-icon mint">
                      <ArrowRightLeft size={17} />
                    </span>
                    <span className="grow">
                      <strong>{e.name}</strong>
                      <small>
                        {e.date} · {c.name} · {c.last4}
                      </small>
                    </span>
                    <span className="expense-amount">
                      <b>{money(e.original, e.from)}</b>
                      <small>入账估算 {money(e.settled, e.to)}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                )
              })}
              {!expenses.length && <Empty>暂无消费记录，点击「记录消费」开始。</Empty>}
            </section>
          )}
          {page === 'fees' && (
            <section className="panel">
              <div className="panel-head">
                <h2>年费计划</h2>
                <span className="muted">{fees.length} 张收费卡</span>
              </div>
              {fees.map((c) => (
                <button key={c.id} className="list-row" onClick={() => open('fee', c.id)}>
                  <span className={'mini-face ' + c.color}>
                    <i />
                  </span>
                  <span className="grow">
                    <strong>
                      {c.bank} · {c.name}
                    </strong>
                    <small>
                      {c.feeDate ? c.feeDate + ' 到期' : '年费日期待补'}
                      {c.feeNote ? ' · ' + c.feeNote : ''}
                    </small>
                  </span>
                  <b>{money(c.fee, c.currency)}</b>
                  <ChevronRight size={16} />
                </button>
              ))}
              {!fees.length && <Empty>当前卡包没有待跟踪的年费</Empty>}
            </section>
          )}
        </main>
      </div>
      {view && (
        <Dialog
          key={view.kind + '-' + (view.id || '')}
          title={
            view.kind === 'expense'
              ? view.id
                ? '编辑消费'
                : '记录消费'
              : view.kind === 'currency'
                ? '常用币种'
                : view.kind === 'account'
                  ? '账户与同步'
                  : view.kind === 'alerts'
                    ? '近期提醒'
                    : view.kind === 'detail'
                      ? '卡片详情'
                      : view.kind === 'fee'
                        ? '年费详情'
                        : (view.id ? '编辑' : '添加') +
                          { card: '卡片', bill: '账单', benefit: '权益' }[view.kind]
          }
          close={() => setView(null)}
        >
          {view.kind === 'currency' && <HomeCurrency wallet={wallet} save={save} />}
          {view.kind === 'expense' && wallet.cards.length > 0 && (
            <ExpenseForm
              expense={wallet.expenses.find((e) => e.id === view.id)}
              wallet={wallet}
              save={save}
            />
          )}
          {view.kind === 'card' &&
            (card ? (
              <CardForm card={card} wallet={wallet} save={save} />
            ) : (
              <CardEntry wallet={wallet} save={save} />
            ))}
          {view.kind === 'bill' && wallet.cards.length > 0 && (
            <BillForm bill={bill} initial={view.cardId} wallet={wallet} save={save} />
          )}
          {view.kind === 'benefit' && wallet.cards.length > 0 && (
            <BenefitForm benefit={benefit} initial={view.cardId} wallet={wallet} save={save} />
          )}
          {view.kind === 'account' && (
            <AccountForm
              email={store.email}
              auth={async (...args) => {
                await store.auth(...args)
                setView(null)
                flash('已连接云端账户')
              }}
              logout={async () => {
                await store.logout()
                setView(null)
                flash('已退出，当前显示本地卡包')
              }}
            />
          )}
          {view.kind === 'detail' && card && (
            <div className="detail-body">
              <div className="detail-title">
                <div>
                  <small>{card.bank}</small>
                  <h3>{card.name}</h3>
                </div>
                <button className="secondary" onClick={() => open('card', card.id)}>
                  <Ellipsis size={16} />
                  编辑卡片
                </button>
              </div>
              <CardFacts card={card} />
              {card.artSource && (
                <a className="text-link" href={card.artSource} target="_blank" rel="noreferrer">
                  CardArt 作品来源 <ArrowUpRight size={13} />
                </a>
              )}
              {card.feeNote && (
                <p className="note">
                  <ShieldCheck size={16} />
                  {card.feeNote}
                </p>
              )}
              {card.product && (
                <button
                  className="text-link"
                  onClick={() => {
                    setRuleFocus('')
                    setProductFocus(card.product!)
                    go('benefits')
                  }}
                >
                  查看此产品的规则
                </button>
              )}
              <div className="detail-actions">
                <button className="secondary" onClick={() => open('bill', undefined, card.id)}>
                  <ReceiptText size={16} />
                  添加账单
                </button>
                <button className="secondary" onClick={() => open('benefit', undefined, card.id)}>
                  <Gift size={16} />
                  添加权益
                </button>
              </div>
            </div>
          )}
          {view.kind === 'fee' && card && (
            <div className="detail-body">
              <h3>
                {card.bank} · {card.name}
              </h3>
              <CardFacts card={card} />
              <p className="note">{card.feeNote || '未设置年费减免条件'}</p>
              <div className="detail-actions">
                <button className="secondary" onClick={() => open('card', card.id)}>
                  修改规则
                </button>
                <button
                  className="primary"
                  disabled={!card.feeDate}
                  onClick={async () => {
                    try {
                      await save({
                        ...wallet,
                        cards: wallet.cards.map((c) =>
                          c.id === card.id ? { ...c, feeDate: nextFee(c.feeDate) } : c,
                        ),
                      })
                      flash('已处理，下次年费日期已顺延一年')
                    } catch (e) {
                      flash((e as Error).message)
                    }
                  }}
                >
                  <Check size={15} />
                  本年已处理
                </button>
              </div>
            </div>
          )}
          {view.kind === 'alerts' && (
            <div className="alert-list">
              {upcoming.map((a, i) => (
                <button className="list-row" key={i} onClick={a.action}>
                  <span className="stat-icon mint">
                    <Bell size={16} />
                  </span>
                  <span className="grow">
                    <strong>{a.title}</strong>
                    <small>
                      {a.date} · {a.detail}
                    </small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              ))}
              {!upcoming.length && <Empty>暂无近期还款、年费或权益到期提醒</Empty>}
            </div>
          )}
        </Dialog>
      )}
      {notice && (
        <div role="status" className="toast">
          <Check size={16} />
          {notice}
        </div>
      )}
    </div>
  )
}
export default App

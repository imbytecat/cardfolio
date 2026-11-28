import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { BookOpen, ChevronRight, ExternalLink, Plus } from 'lucide-react'
import { CardForm, Dialog } from './Forms'
import { ProductForm } from './ProductForm'
import { definitionOf } from './templates'
import { guide, guideCard } from './guide'
import type { GuideCard, GuideItem } from './guide'
import { categories, rulePeriod, ruleProgress } from './rules'
import type { Rule, RuleCycle, RuleLog } from './rules'
import { money, scale } from './money'
import { UnitSelect } from './MoneyInput'
import { offset, uid } from './model'
import type { Wallet } from './model'

type Screen = {
  kind: 'import' | 'guide' | 'card' | 'edit' | 'log' | 'detail' | 'product' | 'spec'
  product?: GuideCard
  index?: number
  copy?: boolean
  item?: GuideItem
  id?: string
  version: string
}
type Store = (data: Wallet, version: string) => Promise<void>
type Persist = (rule: Rule) => Promise<void>
function Field({
  title,
  children,
  wide = false,
}: {
  title: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <label className={'field' + (wide ? ' full' : '')}>
      <span>{title}</span>
      {children}
    </label>
  )
}
const dataText = (f: FormData, k: string) => String(f.get(k) || '').trim()
function Source({ url, label }: { url: string; label: string }) {
  return (
    <a className="rule-source" href={url} target="_blank" rel="noreferrer">
      {label}
      <ExternalLink size={12} />
    </a>
  )
}
function RuleEdit({
  rule,
  product,
  item,
  wallet,
  persist,
  template = false,
}: {
  template?: boolean
  rule?: Rule
  product?: GuideCard
  item?: GuideItem
  wallet: Wallet
  persist: Persist
}) {
  const [unit, setUnit] = useState(
    rule?.currency || item?.currency || product?.units[0] || wallet.homeCurrency,
  )
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const starts = rule?.start || item?.start || ''
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const updated: Rule = {
      id: rule?.id || uid(),
      name: dataText(f, 'name'),
      category: dataText(f, 'category'),
      currency: unit,
      cardIds: f.getAll('cards').map(String),
      cycle: dataText(f, 'cycle') as RuleCycle,
      start: dataText(f, 'start'),
      end: dataText(f, 'end'),
      count: Number(f.get('count')),
      lifetimeCount: Number(f.get('lifetimeCount')),
      lifetimeAmount: Math.round(Number(f.get('lifetimeAmount')) * scale(unit)),
      amount: Math.round(Number(f.get('amount')) * scale(unit)),
      unit: dataText(f, 'unit'),
      logic: dataText(f, 'logic') as Rule['logic'],
      terms: dataText(f, 'terms'),
      source: dataText(f, 'source'),
      logs: rule?.logs || [],
    }
    if (!updated.name || !updated.unit || (updated.end && updated.end < updated.start)) {
      setError('请检查名称、单位和起止日期')
      return
    }
    if (updated.source && !/^https?:\/\/[^\s]+$/i.test(updated.source)) {
      setError('来源须为 http 或 https 网页')
      return
    }
    if (updated.logs.some((l) => l.date < updated.start || (updated.end && l.date > updated.end))) {
      setError('日期范围须覆盖已有记录')
      return
    }
    setBusy(true)
    try {
      await persist(updated)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field wide title="规则名称">
          <input
            name="name"
            required
            maxLength={110}
            defaultValue={
              rule?.name || (item ? (template ? '' : product?.bank + ' · ') + item.name : '')
            }
          />
        </Field>
        <Field title="类型">
          <select name="category" defaultValue={rule?.category || item?.category}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field title="统计周期">
          <select name="cycle" defaultValue={rule?.cycle || item?.cycle || 'once'}>
            <option value="once">一次或活动期</option>
            <option value="month">每月</option>
            <option value="year">每年</option>
          </select>
        </Field>
        <Field title="首期起算日">
          <input type="date" name="start" required={!template} defaultValue={starts} />
        </Field>
        <Field title="活动截止（可选）">
          <input type="date" name="end" defaultValue={rule?.end || item?.end || ''} />
        </Field>
        <p className="hint full">
          自然月从 1 日起算，用卡年度填银行实际起算日。活动截止不等同于年费扣款日。
        </p>
        <Field title="次数或积分目标">
          <input
            type="number"
            name="count"
            min="0"
            max="99999999999"
            defaultValue={rule?.count ?? item?.count ?? 0}
          />
        </Field>
        <Field title="计数单位">
          <input name="unit" maxLength={12} required defaultValue={rule?.unit || item?.unit || '次'} />
        </Field>
        <Field title="金额门槛或额度">
          <input
            type="number"
            name="amount"
            min="0"
            max={99999999999 / scale(unit)}
            step={1 / scale(unit)}
            defaultValue={
              rule
                ? rule.amount / scale(rule.currency)
                : (item?.amount || 0) / scale(item?.currency || unit)
            }
          />
        </Field>
        <Field title="规则币种">
          {rule?.logs.length ? (
            <input value={unit} readOnly />
          ) : (
            <UnitSelect value={unit} onChange={setUnit} />
          )}
        </Field>
        <Field title="全活动累计计数上限">
          <input
            type="number"
            name="lifetimeCount"
            min="0"
            max="99999999999"
            defaultValue={rule?.lifetimeCount || item?.lifetimeCount || 0}
          />
        </Field>
        <Field title="全活动累计金额上限">
          <input
            type="number"
            name="lifetimeAmount"
            min="0"
            max={99999999999 / scale(unit)}
            step={1 / scale(unit)}
            defaultValue={(rule?.lifetimeAmount ?? item?.lifetimeAmount ?? 0) / scale(unit)}
          />
        </Field>
        <Field wide title="多个门槛的关系">
          <select name="logic" defaultValue={rule?.logic || item?.logic || 'any'}>
            <option value="any">任一达到（或）</option>
            <option value="all">全部达到（且）</option>
          </select>
        </Field>
        {!template && wallet.cards.length > 0 && (
          <fieldset className="rule-cards full">
            <legend>适用卡片（可多选共享同一计数）</legend>
            {wallet.cards.map((c) => (
              <label key={c.id} className="check-label">
                <input
                  name="cards"
                  value={c.id}
                  type="checkbox"
                  defaultChecked={
                    rule
                      ? rule.cardIds.includes(c.id)
                      : !!product &&
                        c.product === product.key &&
                        wallet.cards.filter((x) => x.product === product.key).length === 1
                  }
                />
                {c.bank} · {c.name} · {c.last4}
              </label>
            ))}
          </fieldset>
        )}
        <Field wide title="资格、排除项、领取或理赔步骤">
          <textarea name="terms" rows={4} maxLength={2800} defaultValue={rule?.terms || item?.terms} />
        </Field>
        <Field wide title="来源网址（可选）">
          <input
            name="source"
            type="url"
            maxLength={1000}
            defaultValue={rule?.source || item?.source || ''}
          />
        </Field>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button disabled={busy} className="primary">
          保存规则
        </button>
      </div>
    </form>
  )
}
function RuleLogForm({ rule, wallet, persist }: { rule: Rule; wallet: Wallet; persist: Persist }) {
  const [date, setDate] = useState(offset(0)),
    [count, setCount] = useState(''),
    [amount, setAmount] = useState(''),
    [expense, setExpense] = useState('')
  const [mode, setMode] = useState('record'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const available = wallet.expenses.filter(
    (e) =>
      rule.cardIds.includes(e.cardId) &&
      rulePeriod(rule, e.date) &&
      !rule.logs.some((l) => l.expenseId === e.id),
  )
  function choose(id: string) {
    setExpense(id)
    const e = available.find((e) => e.id === id)
    if (!e) {
      setCount('')
      setAmount('')
      return
    }
    setDate(e.date)
    setCount('1')
    const qualifyingSpend = ['年费减免', '新户任务'].includes(rule.category)
    const minor = qualifyingSpend
      ? e.to === rule.currency
        ? e.settled
        : e.from === rule.currency
          ? e.original
          : undefined
      : undefined
    setAmount(minor === undefined ? '' : String(minor / scale(rule.currency)))
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    if (!rulePeriod(rule, date) || date > offset(0)) {
      setError('日期须在有效期内，且不能晚于今天')
      return
    }
    const f = new FormData(e.currentTarget),
      confirmed = mode === 'confirm'
    const log: RuleLog = {
      id: uid(),
      date,
      count: confirmed ? 0 : Number(count),
      amount: confirmed ? 0 : Math.round(Number(amount) * scale(rule.currency)),
      expenseId: confirmed ? '' : expense,
      confirmed,
      note: dataText(f, 'note'),
    }
    if (!confirmed && !log.count && !log.amount && !log.note) {
      setError('请录入数量、金额或进度备注')
      return
    }
    setBusy(true)
    try {
      await persist({ ...rule, logs: [...rule.logs, log] })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <p className="hint full">{rule.name}</p>
        <Field title="记录类型">
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="record">进度／使用记录</option>
            <option value="confirm">确认本期已处理</option>
          </select>
        </Field>
        <Field title="计入日期">
          <input
            required
            type="date"
            min={rule.start}
            max={rule.end && rule.end < offset(0) ? rule.end : offset(0)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        {mode === 'record' && (
          <>
            <Field wide title="选入合资格消费（可选）">
              <select value={expense} onChange={(e) => choose(e.target.value)}>
                <option value="">手动登记</option>
                {available.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.date} · {e.name} · {money(e.original, e.from)}
                  </option>
                ))}
              </select>
            </Field>
            <Field title={'本次计数（' + rule.unit + '）'}>
              <input
                type="number"
                min="0"
                max="99999999999"
                step="1"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </Field>
            <Field title={'本次计入金额（' + rule.currency + '）'}>
              <input
                type="number"
                min="0"
                max={99999999999 / scale(rule.currency)}
                step={1 / scale(rule.currency)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <p className="hint full">
              按银行口径选择消费并核对金额。返利规则填实际返利，刷免规则填合资格消费额。
            </p>
          </>
        )}
        <Field wide title="备注／凭证编号">
          <input name="note" maxLength={280} placeholder="例如，已领券、已提交理赔、账单已免年费" />
        </Field>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-footer">
        <button className="primary" disabled={busy}>
          保存记录
        </button>
      </div>
    </form>
  )
}
export function RulePanel({
  wallet,
  version,
  save,
  initial = 'guide',
  initialId,
  productKey,
  onDismiss,
}: {
  wallet: Wallet
  version: string
  save: Store
  initial?: 'guide' | 'track'
  productKey?: string
  initialId?: string
  onDismiss?: () => void
}) {
  const [tab, setTab] = useState<'guide' | 'mine' | 'track'>(initial),
    [screen, setScreen] = useState<Screen | null>(() => {
      if (initialId) return { kind: 'detail', id: initialId, version }
      const product = productKey && [...guide, ...wallet.templates].find((p) => p.key === productKey)
      return product ? { kind: 'guide', product, version } : null
    }),
    [query, setQuery] = useState(''),
    [error, setError] = useState(''),
    [remove, setRemove] = useState('')
  function open(kind: Screen['kind'], opts: Partial<Screen> = {}) {
    setError('')
    setRemove('')
    setScreen({ kind, version, ...opts })
  }
  const rule = wallet.rules.find((r) => r.id === screen?.id),
    p = screen?.product
  async function write(data: Wallet) {
    if (!screen) return
    await save(data, screen.version)
    setScreen(null)
  }
  async function persist(rule: Rule) {
    await write({
      ...wallet,
      rules: wallet.rules.some((r) => r.id === rule.id)
        ? wallet.rules.map((r) => (r.id === rule.id ? rule : r))
        : [...wallet.rules, rule],
    })
    setTab('track')
  }
  async function del(id: string) {
    if (!rule) return
    if (remove !== id) {
      setRemove(id)
      return
    }
    try {
      if (id === rule.id) await write({ ...wallet, rules: wallet.rules.filter((r) => r.id !== id) })
      else await persist({ ...rule, logs: rule.logs.filter((l) => l.id !== id) })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const progress = rule ? ruleProgress(rule, offset(0)) : null
  const library = tab === 'mine' ? wallet.templates : guide
  const owned = !!p && wallet.templates.some((t) => t.key === p.key)
  const [importNotice, setImportNotice] = useState('')
  async function importFile(file: File) {
    setImportNotice('')
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('请选择 4 MB 以内的模板文件')
      const list: unknown = JSON.parse(await file.text())
      if (!Array.isArray(list) || !list.length || list.length > 300)
        throw new Error('请选择有效的产品模板列表')
      const ids = new Set(wallet.templates.map((t) => t.key)),
        added: GuideCard[] = [],
        aliases = new Map<string, string>()
      for (const product of list) {
        if (typeof product?.key !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(product.key))
          throw new Error('无效的模板编号')
        const key = product.key.startsWith('user-') ? product.key : 'user-' + product.key
        aliases.set(product.key, key)
        if (ids.has(key)) continue
        ids.add(key)
        added.push({ ...product, key })
      }
      const relink = wallet.cards.some(
        (c) => c.product && aliases.has(c.product) && aliases.get(c.product) !== c.product,
      )
      if (added.length || relink)
        await save(
          {
            ...wallet,
            templates: [...wallet.templates, ...added],
            cards: wallet.cards.map((c) =>
              c.product && aliases.has(c.product) ? { ...c, product: aliases.get(c.product) } : c,
            ),
          },
          version,
        )
      setImportNotice(added.length ? '已导入 ' + added.length + ' 份个人模板' : '模板已存在')
    } catch (e) {
      setImportNotice(e instanceof SyntaxError ? '文件不是有效的 JSON' : (e as Error).message)
    }
  }
  async function storeProduct(t: GuideCard) {
    const templates = wallet.templates.some((x) => x.key === t.key)
      ? wallet.templates.map((x) => (x.key === t.key ? t : x))
      : [...wallet.templates, t]
    await write({ ...wallet, templates })
    setTab('mine')
  }
  async function deleteProduct() {
    if (!p) return
    if (remove !== p.key) {
      setRemove(p.key)
      return
    }
    try {
      await write({
        ...wallet,
        templates: wallet.templates.filter((t) => t.key !== p.key),
        cards: wallet.cards.map((c) => (c.product === p.key ? { ...c, product: undefined } : c)),
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const missing = library.filter(
    (p) => !wallet.cards.some((c) => c.product === p.key || (c.name === p.name && c.bank === p.bank)),
  )
  return (
    <section className="panel rule-panel">
      <div className="panel-head">
        <div className="section-title">
          <BookOpen size={18} />
          <h2>持卡权益手册</h2>
        </div>
        <button className="text-link" onClick={() => open('edit')}>
          <Plus size={14} />
          自定义规则
        </button>
      </div>
      <div className="rule-tabs tabs">
        <button className={tab === 'guide' ? 'on' : ''} onClick={() => setTab('guide')}>
          系统预设 · {guide.length}
        </button>
        <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>
          我的模板 · {wallet.templates.length}
        </button>
        <button className={tab === 'track' ? 'on' : ''} onClick={() => setTab('track')}>
          规则追踪 · {wallet.rules.length}
        </button>
      </div>
      {tab !== 'track' ? (
        <>
          <input
            className="guide-search"
            aria-label="搜索权益资料"
            placeholder="搜索银行、卡名或俗称"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="guide-import">
            {tab === 'guide' ? (
              <span>通用示例，可复制后修改</span>
            ) : (
              <div className="rule-links">
                <button className="text-link" onClick={() => open('product')}>
                  新建个人模板
                </button>
                <label className="upload-art">
                  导入模板
                  <input
                    type="file"
                    accept=".json,application/json"
                    aria-label="导入模板"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void importFile(f)
                    }}
                  />
                </label>
              </div>
            )}
            <button className="text-link" disabled={!missing.length} onClick={() => open('import')}>
              {missing.length ? '批量建卡' : '已全部建卡'}
            </button>
          </div>
          {tab === 'mine' && importNotice && (
            <p className="hint import-notice" role="status">
              {importNotice}
            </p>
          )}
          <div className="guide-grid">
            {library
              .filter((g) =>
                (g.bank + g.name + g.alias).toLowerCase().includes(query.trim().toLowerCase()),
              )
              .map((g) => (
                <button key={g.key} onClick={() => open('guide', { product: g })}>
                  <small>{g.bank}</small>
                  <strong>{g.name}</strong>
                  <span>{g.alias}</span>
                  <ChevronRight size={15} />
                </button>
              ))}
          </div>
        </>
      ) : wallet.rules.length ? (
        wallet.rules.map((r) => {
          const prog = ruleProgress(r, offset(0))
          return (
            <button key={r.id} className="list-row" onClick={() => open('detail', { id: r.id })}>
              <span className="grow">
                <strong>{r.name}</strong>
                <small>
                  {r.category} · {prog.targets || r.terms.slice(0, 55) || '查看记录'}
                </small>
              </span>
              <span className="pill neutral">{prog.status}</span>
              <ChevronRight size={15} />
            </button>
          )
        })
      ) : (
        <p className="empty">从一张卡的资料中选择规则，或添加自定义规则。</p>
      )}
      {screen && (
        <Dialog
          title={
            screen.kind === 'product'
              ? '编辑个人产品模板'
              : screen.kind === 'spec'
                ? '编辑模板规则'
                : screen.kind === 'import'
                  ? '批量建立卡片档案'
                  : screen.kind === 'guide'
                    ? p!.name
                    : screen.kind === 'edit'
                      ? '设置跟踪规则'
                      : screen.kind === 'card'
                        ? '从资料建卡'
                        : screen.kind === 'log'
                          ? '登记规则进度'
                          : '规则进度'
          }
          close={() => {
            setScreen(null)
            onDismiss?.()
          }}
        >
          {screen.kind === 'product' && (
            <ProductForm wallet={wallet} initial={p} copy={screen.copy} save={storeProduct} />
          )}
          {screen.kind === 'spec' && p && (
            <RuleEdit
              template
              product={p}
              item={screen.item}
              wallet={wallet}
              persist={async (r) => {
                const item = { ...definitionOf(r), evidence: '个人维护' }
                const items =
                  screen.index === undefined
                    ? [...p.items, item]
                    : p.items.map((v, i) => (i === screen.index ? item : v))
                await storeProduct({ ...p, items })
              }}
            />
          )}
          {screen.kind === 'import' && (
            <div className="guide-detail">
              <p>
                将以下 {missing.length}{' '}
                张卡加入当前卡包。尾号、实际账期、年费日期和个人活动资格留待补充。
              </p>
              <ul>
                {missing.map((p) => (
                  <li key={p.key}>
                    {p.bank} · {p.name}
                  </li>
                ))}
              </ul>
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await write({ ...wallet, cards: [...wallet.cards, ...missing.map(guideCard)] })
                  } catch (e) {
                    setError((e as Error).message)
                  }
                }}
              >
                确认加入卡包
              </button>
            </div>
          )}
          {screen.kind === 'guide' && p && (
            <div className="guide-detail">
              <small>
                {p.bank} · {owned ? '个人模板' : p.checked ? '核对日期 ' + p.checked : '通用示例'}
              </small>
              <p>{p.feeNote}</p>
              <button className="secondary" onClick={() => open('card', { product: p })}>
                用这份资料建卡
              </button>
              <div className="rule-links">
                <button
                  className="text-link"
                  onClick={() => open('product', { product: p, copy: !owned })}
                >
                  {owned ? '修改产品资料' : '复制为个人模板'}
                </button>
                {owned && (
                  <button className="text-link" onClick={() => open('spec', { product: p })}>
                    新增模板规则
                  </button>
                )}
              </div>
              {p.items.map((item, index) => (
                <article key={index}>
                  <h3>{item.name}</h3>
                  <small>{item.evidence}</small>
                  <p>{item.terms}</p>
                  <div className="rule-links">
                    <span>
                      {item.source && (
                        <Source
                          url={item.source}
                          label={p.sources.find(([, url]) => url === item.source)?.[0] || '条款来源'}
                        />
                      )}
                    </span>
                    <button className="text-link" onClick={() => open('edit', { product: p, item })}>
                      跟踪此项
                    </button>
                  </div>
                  {owned && (
                    <div className="rule-links">
                      <button
                        className="text-link"
                        onClick={() => open('spec', { product: p, item, index })}
                      >
                        修改定义
                      </button>
                      <button
                        className="subtle danger"
                        onClick={async () => {
                          const key = 'spec-' + index
                          if (remove !== key) {
                            setRemove(key)
                            return
                          }
                          try {
                            await storeProduct({ ...p, items: p.items.filter((_, i) => i !== index) })
                          } catch (e) {
                            setError((e as Error).message)
                          }
                        }}
                      >
                        {remove === 'spec-' + index ? '确认移除' : '移除定义'}
                      </button>
                    </div>
                  )}
                </article>
              ))}
              <div className="guide-sources">
                {p.sources.map(([label, url]) => (
                  <Source key={url} url={url} label={label} />
                ))}
              </div>
              {owned && (
                <button className="subtle danger" onClick={deleteProduct}>
                  {remove === p.key ? '确认删除个人模板' : '删除个人模板'}
                </button>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
          {screen.kind === 'card' && p && <CardForm wallet={wallet} preset={p} save={write} />}
          {screen.kind === 'edit' && (
            <RuleEdit rule={rule} product={p} item={screen.item} wallet={wallet} persist={persist} />
          )}
          {screen.kind === 'log' && rule && (
            <RuleLogForm rule={rule} wallet={wallet} persist={persist} />
          )}
          {screen.kind === 'detail' && rule && progress && (
            <div className="guide-detail">
              <small>
                {rule.category} · {progress.status}
              </small>
              <h3>{rule.name}</h3>
              <p>
                {progress.period
                  ? '本期 ' + progress.period.start + ' 至 ' + (progress.period.end || '长期有效')
                  : '规则有效期 ' + rule.start + ' 至 ' + (rule.end || '长期有效')}
              </p>
              <b>{progress.targets}</b>
              {progress.lifetime && <p>{progress.lifetime}</p>}
              <p>{rule.terms}</p>
              {rule.source && <Source label="查看原始条款" url={rule.source} />}
              <div className="rule-links">
                <button className="primary" onClick={() => open('log', { id: rule.id })}>
                  登记进度
                </button>
                <button className="secondary" onClick={() => open('edit', { id: rule.id })}>
                  编辑规则
                </button>
              </div>
              <h3>历史记录</h3>
              {[...rule.logs]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((l) => (
                  <div key={l.id} className="log-row">
                    <small>{l.date}</small>
                    <span>
                      {l.confirmed
                        ? '已确认'
                        : [
                            [l.count, l.count + ' ' + rule.unit],
                            [l.amount, money(l.amount, rule.currency)],
                          ]
                            .filter(([n]) => n)
                            .map(([, v]) => v)
                            .join(' · ')}{' '}
                      {l.note}
                    </span>
                    <button onClick={() => del(l.id)}>{remove === l.id ? '确认移除' : '移除'}</button>
                  </div>
                ))}
              {!rule.logs.length && <p className="hint">暂无记录。</p>}
              {error && <p className="form-error">{error}</p>}
              <button className="subtle danger" onClick={() => del(rule.id)}>
                {remove === rule.id ? '确认删除规则及全部记录' : '删除规则'}
              </button>
            </div>
          )}
        </Dialog>
      )}
    </section>
  )
}

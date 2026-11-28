import { writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run = promisify(execFile)

const directory = new URL('../web/src/data/', import.meta.url)
const usSource = 'https://raw.githubusercontent.com/andenacitelli/credit-card-bonuses-api/master/'
const bocSource = 'https://www.bankofchina.com/bcservice/bc1/'
const cmbSource = 'https://market.cmbchina.com/MPage/online/220607120009184/vippc/vip/jingdian/'
async function read(url) {
  const { stdout } = await run(
    'curl',
    ['--fail', '--silent', '--show-error', '--location', '--max-time', '30', url],
    { maxBuffer: 8 * 1024 * 1024 },
  )
  return stdout
}
const [us, boc, license] = await Promise.all([
  read(usSource + 'exports/data.json'),
  read(bocSource),
  read(usSource + 'LICENSE'),
])
const banks = {
  AMERICAN_EXPRESS: 'American Express',
  US_BANK: 'U.S. Bank',
  PNC: 'PNC',
  TD: 'TD',
  FNBO: 'FNBO',
  PENFED: 'PenFed',
  WEB_BANK: 'WebBank',
}
const networks = { VISA: 'Visa', MASTERCARD: 'Mastercard', AMERICAN_EXPRESS: 'Amex', DISCOVER: 'Other' }
const catalog = JSON.parse(us)
  .filter((c) => c.imageUrl?.startsWith('/images/') && !c.discontinued)
  .map((c) => ({
    id: 'us-' + c.cardId,
    name: c.name,
    bank:
      banks[c.issuer] ||
      c.issuer
        .toLowerCase()
        .split('_')
        .map((s) => s[0].toUpperCase() + s.slice(1))
        .join(' '),
    region: 'US',
    network: networks[c.network] || 'Other',
    image: new URL(c.imageUrl, 'https://www.offeroptimist.com').href,
    source: 'https://www.offeroptimist.com/',
  }))
const domestic = boc.split('<!--全部信用卡开始-->')[1]?.split('<!--全部信用卡结束-->')[0]
if (!domestic) throw new Error('Bank of China catalog layout changed')
const seen = new Set()
for (const [, page, image, name] of domestic.matchAll(
  /<a\s+href="(\.\/[^"]+\.html)">\s*<img[^>]+src="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/gi,
)) {
  if (seen.has(page)) continue
  seen.add(page)
  catalog.push({
    id: 'boc-' + page.match(/t\d+_(\d+)/)[1],
    name: name.trim(),
    bank: '中国银行',
    region: 'CN',
    network: /visa/i.test(name)
      ? 'Visa'
      : /运通/.test(name)
        ? 'Amex'
        : /万事达/.test(name)
          ? 'Mastercard'
          : /银联/.test(name)
            ? 'UnionPay'
            : 'Other',
    image: new URL(image, bocSource).href,
    source: new URL(page, bocSource).href,
  })
}
if (seen.size === 0 || !catalog.some((c) => c.region === 'US'))
  throw new Error('Catalog source returned no products')
catalog.unshift({
  id: 'cmb-classic-platinum',
  name: '经典版白金信用卡',
  bank: '招商银行',
  region: 'CN',
  network: 'Visa',
  image: cmbSource + 'images/jd_03.jpg',
  source: cmbSource + 'index.html',
})
await writeFile(new URL('catalog.json', directory), JSON.stringify(catalog, null, 2) + '\n')
await writeFile(new URL('../../public/OFFER-OPTIMIST-LICENSE.txt', directory), license)
console.log('Updated ' + catalog.length + ' card designs.')

import designs from './data/catalog.json'
import type { Card } from './model'
export type Design = {
  id: string
  name: string
  bank: string
  region: string
  network: string
  image: string
  source: string
}
export const lookup = new Map<string, Design>(designs.map((d) => [d.id, d]))
export const designFor = (card: Card) => lookup.get(card.art || '')

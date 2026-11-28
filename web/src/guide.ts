import products from './data/benefit-guide.json'
import type { ProductTemplate } from './templates'
export type GuideCard = ProductTemplate
export type GuideItem = ProductTemplate['items'][number]
export const guide = products as ProductTemplate[]
export { instantiateCard as guideCard } from './templates'

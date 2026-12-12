export const dateRanges = [
  { days: 1, label: 'Today' },
  { days: 7, label: 'Last 7 days' },
  { days: 14, label: 'Last 14 days' },
  { days: 30, label: 'Last 30 days' },
] as const

export const snapshot = '2026-12-12'

export const seedBatches = [
  { id: 'FLK-2401', house: 'House A', species: 'Chicken', reorderPoint: 1000, breed: 'Lohmann Brown', birds: 4860, age: 34, target: 4300, output: 4425, feed: 2790, status: 'On target' },
  { id: 'FLK-2402', house: 'House B', species: 'Chicken', reorderPoint: 1000, breed: 'ISA Brown', birds: 4230, age: 31, target: 3700, output: 3810, feed: 2150, status: 'On target' },
  { id: 'FLK-2403', house: 'House C', species: 'Chicken', reorderPoint: 1000, breed: 'Hy-Line Brown', birds: 3560, age: 29, target: 3100, output: 2925, feed: 620, status: 'Watch' },
  { id: 'FLK-2404', house: 'House D', species: 'Chicken', reorderPoint: 1000, breed: 'Lohmann Brown', birds: 2190, age: 25, target: 1800, output: 1680, feed: 1680, status: 'On target' },
  { id: 'FLK-2405', house: 'House E', species: 'Turkey', reorderPoint: 400, breed: 'Broad Breasted Bronze', birds: 520, age: 32, target: 170, output: 157, feed: 910, status: 'On target' },
  { id: 'FLK-2406', house: 'House F', species: 'Quail', reorderPoint: 160, breed: 'Japanese Coturnix', birds: 960, age: 18, target: 740, output: 762, feed: 330, status: 'On target' },
]

export const exceptions = [
  { id: 'EXC-1042', title: 'Feed below reorder point', house: 'House C', detail: '620 kg remaining · 1,000 kg reorder point', time: '08:46', severity: 'Critical', action: 'Confirm the physical quantity and review the feed supplier’s next delivery date.' },
  { id: 'EXC-1041', title: 'Egg stock discrepancy', house: 'House B', detail: '24 eggs unaccounted for at close', time: '08:12', severity: 'Review', action: 'Check the dispatch register, breakage log and closing stock count before reconciling.' },
  { id: 'EXC-1040', title: 'Mortality above threshold', house: 'House C', detail: '4 birds recorded in the last 24 hours', time: '07:52', severity: 'Watch', action: 'Review the mortality entry and the flock’s recent health records.' },
]

export type Batch = Omit<typeof seedBatches[number], 'status'> & {
  name: string; houseId: string; speciesId: string; breedId: string; archived?: boolean; status: 'Watch' | 'On target'
}
export type Exception = typeof exceptions[number]
export type Collection = { id: string; house: string; date: string; count: number; time: string; staff?: string; flockId?: string }
export type Activity = { id: string; title: string; house: string; staff: string; time: string; type: 'egg' | 'sale' | 'feed' | 'health' }

export const activity: Activity[] = [
  { id: 'EGG-3062', title: 'Morning collection recorded', house: 'House A', staff: 'Amina Bello', time: '09:14', type: 'egg' },
  { id: 'SAL-0781', title: 'Egg dispatch recorded', house: 'House B', staff: 'Tunde Adeyemi', time: '09:02', type: 'sale' },
  { id: 'INV-0249', title: 'Feed balance updated', house: 'House C', staff: 'Grace Okoro', time: '08:46', type: 'feed' },
  { id: 'HLT-0196', title: 'Mortality report submitted', house: 'House C', staff: 'Amina Bello', time: '07:52', type: 'health' },
]

export const number = (value: number) => new Intl.NumberFormat('en-NG').format(value)
export const money = (value: number) => '₦' + number(value)
export const dayLabel = (value: string) => new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(value))

const dailyFactors = [0.87, 0.96, 0.92, 1.02, 0.95, 1.015, 1]
const revenueFactors = [0.81, 0.93, 0.83, 1.03, 0.91, 0.97, 1]
const dailyMortality = [3, 1, 4, 3, 2, 3, 8]

export function collectionFlock(entry: Collection) {
  return entry.flockId ?? seedBatches.find(batch => batch.house === entry.house)?.id
}

export function eggsForBatch(batch: Batch, collections: Collection[]) {
  return batch.output + collections.filter(entry => entry.date === snapshot && collectionFlock(entry) === batch.id)
    .reduce((sum, entry) => sum + entry.count, 0)
}

export function dailyRecords(batches: Batch[], house: string, days: number, collections: Collection[], offset = 0, species = 'All species') {
  const scoped = batches.filter(batch => species === 'All species' || batch.speciesId === species)
  const scopedIds = new Set(scoped.map(batch => batch.id))
  const selected = scoped.filter(batch => !batch.archived && (house === 'All houses' || batch.houseId === house))
  return Array.from({ length: days }, (_, index) => {
    const daysAgo = days - 1 - index + offset
    const date = new Date(snapshot + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() - daysAgo)
    const key = date.toISOString().slice(0, 10)
    const factorIndex = 6 - daysAgo % 7
    const additions = collections.filter(entry => entry.date === key &&
      (house === 'All houses' || entry.house === house) &&
      (species === 'All species' || scopedIds.has(collectionFlock(entry) ?? '')))
    const history = Math.max(0.77, 1 - Math.floor(daysAgo / 7) * 0.032)
    return {
      date: key,
      actual: selected.reduce((sum, batch) => sum + Math.round(batch.output * dailyFactors[factorIndex] * history), 0) + additions.reduce((sum, entry) => sum + entry.count, 0),
      target: selected.reduce((sum, batch) => sum + batch.target, 0),
      revenue: selected.reduce((sum, batch) => sum + Math.round(batch.birds * 124 * revenueFactors[factorIndex] * history), 0),
      expenses: selected.reduce((sum, batch) => sum + Math.round(batch.birds * (69 + factorIndex % 3 * 4) * history), 0),
      mortality: selected.reduce((sum, batch) => {
        const seedIndex = seedBatches.findIndex(item => item.id === batch.id)
        if (seedIndex < 0) return sum
        if (factorIndex === 6 && batch.id === 'FLK-2403') return sum + 4
        return sum + (dailyMortality[factorIndex] > seedIndex * 2 ? factorIndex === 6 && seedIndex === 0 ? 2 : 1 : 0)
      }, 0),
    }
  })
}

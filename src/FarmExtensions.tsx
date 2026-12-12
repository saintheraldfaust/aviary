import { useState, type FormEvent } from 'react'
import { PlusIcon } from '@phosphor-icons/react/ssr'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { dayLabel, money, number, snapshot } from './farm'
import { defaultIncubator, labelOf, type Workspace } from './workspace'
import './FarmExtensions.css'

type Hatch = { id: string; species: string; breed: string; eggs: number; set: string; due: string; status: 'Incubating' | 'Hatching' | 'Complete'; incubatorId?: string; hatched?: number }
const seedHatches: Hatch[] = [
  { id: 'HAT-018', species: 'Chicken', breed: 'Lohmann Brown', eggs: 480, set: '2026-12-01', due: '2026-12-22', status: 'Incubating' },
  { id: 'HAT-019', species: 'Turkey', breed: 'Broad Breasted Bronze', eggs: 216, set: '2026-11-26', due: '2026-12-24', status: 'Incubating' },
  { id: 'HAT-016', species: 'Quail', breed: 'Japanese Coturnix', eggs: 360, set: '2026-11-25', due: '2026-12-12', status: 'Hatching' },
  { id: 'HAT-014', species: 'Chicken', breed: 'ISA Brown', eggs: 360, set: '2026-11-17', due: '2026-12-08', status: 'Complete', hatched: 314 },
]
const hatchKey = 'aviary-demo-hatches'
const productKey = 'aviary-demo-products'

type Product = { sku: string; name: string; category: string; species: string; unit: string; price: number; archived?: boolean }
const seedProducts: Product[] = [
  { sku: 'EGG-CH-30', name: 'Chicken table eggs', category: 'Table eggs', species: 'Chicken', unit: 'crate of 30', price: 5400 },
  { sku: 'EGG-QA-12', name: 'Quail table eggs', category: 'Table eggs', species: 'Quail', unit: 'tray of 12', price: 2600 },
  { sku: 'HAT-TU-01', name: 'Turkey hatching egg', category: 'Hatching eggs', species: 'Turkey', unit: 'egg', price: 1900 },
  { sku: 'HAT-CH-01', name: 'Chicken hatching egg', category: 'Hatching eggs', species: 'Chicken', unit: 'egg', price: 550 },
  { sku: 'LIVE-TU-01', name: 'Broad Breasted Bronze turkey', category: 'Live birds', species: 'Turkey', unit: 'bird', price: 32000 },
  { sku: 'LIVE-QA-01', name: 'Japanese Coturnix quail', category: 'Live birds', species: 'Quail', unit: 'bird', price: 4800 },
  { sku: 'LIVE-CH-01', name: 'Lohmann Brown chicken', category: 'Live birds', species: 'Chicken', unit: 'bird', price: 9500 },
]

function readList<T>(key: string, initial: T[]): T[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    return Array.isArray(saved) ? saved : initial
  } catch { return initial }
}

function field(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim()
}

export function Hatchery({ highlighted, workspace }: { highlighted?: string; workspace: Workspace }) {
  const [rows, setRows] = useState(() => readList(hatchKey, seedHatches))
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Hatch | null>(null)
  const [error, setError] = useState('')
  const [machineId, setMachineId] = useState(() => workspace.incubators.find(item => !item.archived)?.id ?? '')
  const machine = workspace.incubators.find(item => item.id === machineId)
  const visibleRows = machine ? rows.filter(row => (row.incubatorId ?? defaultIncubator) === machine.id) : rows
  const active = visibleRows.filter(row => row.status !== 'Complete')
  const occupied = active.reduce((sum, row) => sum + row.eggs, 0)
  const capacity = machine?.archived ? 0 : Math.max(0, (machine?.capacity ?? 0) - occupied)
  const birdOptions = workspace.species.filter(item => !item.archived)
  const upcoming = active.map(row => row.due).sort()[0]

  function persist(updated: Hatch[]) {
    try { localStorage.setItem(hatchKey, JSON.stringify(updated)) } catch {
      setError('This device could not save the hatchery record.')
      return false
    }
    setRows(updated)
    setError('')
    return true
  }

  function addBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const enteredSpecies = field(data, 'species')
    const species = birdOptions.find(item => item.name.toLowerCase() === enteredSpecies.toLowerCase())?.id ?? enteredSpecies
    const enteredBreed = field(data, 'breed')
    const breed = workspace.breeds.find(item => !item.archived && item.speciesId === species && item.name.toLowerCase() === enteredBreed.toLowerCase())?.id ?? enteredBreed
    const eggs = Number(data.get('eggs'))
    const set = field(data, 'set')
    const due = field(data, 'due')
    if (!machine || !species || !set || !due || due <= set || !Number.isInteger(eggs) || eggs < 1 || eggs > capacity) {
      setError('Enter a species, an egg count within the free capacity, and a hatch date after the set date.')
      return
    }
    const id = 'HAT-' + String(Math.max(...rows.map(row => Number(row.id.slice(4))), 0) + 1).padStart(3, '0')
    if (persist([{ id, species, breed, incubatorId: machine.id, eggs, set, due, status: 'Incubating' }, ...rows])) setOpen(false)
  }

  function finishBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    const hatched = Number(new FormData(event.currentTarget).get('hatched'))
    if (!Number.isInteger(hatched) || hatched < 0 || hatched > selected.eggs) return
    if (persist(rows.map(row => row.id === selected.id ? { ...row, hatched, status: 'Complete' } : row))) setSelected(null)
  }

  return <>
    <div className="page-heading"><div><h1>Hatchery</h1><p className="farm-heading-note">Incubator occupancy, egg batches and hatch outcomes</p></div>
      <Dialog open={open} onOpenChange={value => { setOpen(value); setError('') }}>
        <DialogTrigger asChild><Button className="new-button" disabled={capacity === 0}><PlusIcon /> Set egg batch</Button></DialogTrigger>
        <DialogContent className="farm-dialog"><DialogHeader><DialogTitle>Set egg batch</DialogTitle><DialogDescription>{machine?.name} has {number(capacity)} free positions. Enter the hatch date you use for this batch.</DialogDescription></DialogHeader>
          <form onSubmit={addBatch}>
            <label htmlFor="hatch-species">Species</label><Input id="hatch-species" name="species" list="hatch-species-options" maxLength={60} required placeholder="Enter any bird species" />
            <datalist id="hatch-species-options">{birdOptions.map(item => <option key={item.id} value={item.name} />)}</datalist>
            <label htmlFor="hatch-breed">Breed or strain</label><Input id="hatch-breed" name="breed" maxLength={60} />
            <label htmlFor="hatch-eggs">Eggs set</label><Input id="hatch-eggs" name="eggs" type="number" min={1} max={capacity} required />
            <label htmlFor="hatch-set">Set date</label><Input id="hatch-set" name="set" type="date" defaultValue={snapshot} required />
            <label htmlFor="hatch-due">Expected hatch date</label><Input id="hatch-due" name="due" type="date" required />
            {error && <p className="entry-error" role="alert">{error}</p>}<Button type="submit" className="new-button">Save batch</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
    <div className="farm-summary">
      <div><span>Machine</span>{workspace.incubators.length ? <Select value={machineId || undefined} onValueChange={setMachineId}>
        <SelectTrigger aria-label="Incubator" className="filter"><SelectValue placeholder="Choose incubator" /></SelectTrigger>
        <SelectContent>{workspace.incubators.map(item => <SelectItem key={item.id} value={item.id}>{item.name}{item.archived ? ' (archived)' : ''}</SelectItem>)}</SelectContent>
      </Select> : <strong>No incubators</strong>}</div>
      <div><span>Capacity in use</span><strong>{number(occupied)} / {number(machine?.capacity ?? 0)}</strong></div>
      <div><span>Active batches</span><strong>{active.length}</strong></div>
      <div><span>Next expected hatch</span><strong>{upcoming ? dayLabel(upcoming) : 'None scheduled'}</strong></div>
    </div>
    <Card className="panel">
      <div className="panel-title"><h2>Incubation register</h2><span className="panel-date">Demo records</span></div>
      <Table><TableHeader><TableRow><TableHead>Batch</TableHead><TableHead>Species / breed</TableHead><TableHead className="num">Eggs set</TableHead><TableHead>Set date</TableHead><TableHead>Expected hatch</TableHead><TableHead>Status</TableHead><TableHead className="num">Hatched</TableHead></TableRow></TableHeader>
        <TableBody>{visibleRows.map(row => <TableRow key={row.id} data-inspected={row.id === highlighted || undefined}>
          <TableCell>{row.status === 'Complete' ? row.id : <button className="table-link" onClick={() => { setSelected(row); setError('') }}>{row.id}</button>}</TableCell>
          <TableCell><strong>{labelOf(workspace.species, row.species)}</strong>{row.breed && <span className="table-secondary">{labelOf(workspace.breeds, row.breed)}</span>}</TableCell>
          <TableCell className="num">{number(row.eggs)}</TableCell><TableCell>{dayLabel(row.set)}</TableCell><TableCell>{dayLabel(row.due)}</TableCell>
          <TableCell><Badge className={'status ' + (row.status === 'Hatching' ? 'amber' : 'green')}><span className="status-dot" />{row.status}</Badge></TableCell>
          <TableCell className="num">{row.hatched === undefined ? '—' : number(row.hatched)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </Card>
    <Dialog open={selected !== null} onOpenChange={value => { if (!value) setSelected(null) }}>
      {selected && <DialogContent className="farm-dialog"><DialogHeader><DialogTitle>Record hatch outcome</DialogTitle><DialogDescription>{selected.id} / {labelOf(workspace.species, selected.species)} / {number(selected.eggs)} eggs set</DialogDescription></DialogHeader>
        <form onSubmit={finishBatch}><label htmlFor="hatch-result">Birds hatched</label><Input id="hatch-result" name="hatched" type="number" min={0} max={selected.eggs} required />
          {error && <p className="entry-error" role="alert">{error}</p>}<Button type="submit" className="new-button">Complete batch</Button>
        </form></DialogContent>}
    </Dialog>
  </>
}

export function ProductCatalog({ workspace }: { workspace: Workspace }) {
  const [products, setProducts] = useState(() => readList(productKey, seedProducts))
  const [category, setCategory] = useState('All categories')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Product | null>(null)
  const categories = [...new Set(products.map(product => product.category))]
  const visible = products.filter(product => category === 'All categories' || product.category === category)

  function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const sku = field(data, 'sku').toUpperCase()
    const enteredSpecies = field(data, 'species')
    const species = workspace.species.find(item => item.name.toLowerCase() === enteredSpecies.toLowerCase())?.id ?? enteredSpecies
    const product = { sku, archived: editing?.archived, name: field(data, 'name'), category: field(data, 'category'), species, unit: field(data, 'unit'), price: Number(data.get('price')) }
    if (products.some(item => item.sku === sku && item.sku !== editing?.sku)) { setError('That SKU is already in use.'); return }
    if (!product.sku || !product.name || !product.category || product.category === 'All categories' || !product.unit || !Number.isFinite(product.price) || product.price < 0) {
      setError('Enter a unique SKU, product name, category, unit and price.')
      return
    }
    const updated = editing ? products.map(item => item.sku === editing.sku ? product : item) : [...products, product]
    try { localStorage.setItem(productKey, JSON.stringify(updated)) } catch {
      setError('This device could not save the product.')
      return
    }
    setProducts(updated)
    setCategory(product.category)
    setOpen(false)
  }

  function toggleProductArchive() {
    if (!editing) return
    const updated = products.map(item => item.sku === editing.sku ? { ...item, archived: !item.archived } : item)
    try { localStorage.setItem(productKey, JSON.stringify(updated)) } catch {
      setError('This device could not save the product.')
      return
    }
    setProducts(updated)
    setOpen(false)
    setEditing(null)
  }

  return <Card className="panel product-catalog">
    <div className="panel-title"><h2>Product catalog</h2><div className="catalog-controls">
      <Select value={category} onValueChange={setCategory}><SelectTrigger aria-label="Product category" className="filter"><SelectValue /></SelectTrigger><SelectContent>
        <SelectItem value="All categories">All categories</SelectItem>{categories.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}
      </SelectContent></Select>
      <Dialog open={open} onOpenChange={value => { setOpen(value); setError(''); if (!value) setEditing(null) }}>
        <DialogTrigger asChild><Button variant="outline" className="view-button" onClick={() => setEditing(null)}><PlusIcon /> Add product</Button></DialogTrigger>
        <DialogContent className="farm-dialog"><DialogHeader><DialogTitle>{editing ? 'Edit product' : 'Add product'}</DialogTitle><DialogDescription>Use an existing category or define one for a new product line.</DialogDescription></DialogHeader>
          <form onSubmit={addProduct}>
            <label htmlFor="product-sku">SKU</label><Input id="product-sku" name="sku" defaultValue={editing?.sku} maxLength={24} required />
            <label htmlFor="product-name">Product name</label><Input id="product-name" name="name" defaultValue={editing?.name} maxLength={80} required />
            <label htmlFor="product-category">Category</label><Input id="product-category" name="category" defaultValue={editing?.category} list="product-categories" maxLength={40} required /><datalist id="product-categories">{categories.map(item => <option key={item} value={item} />)}</datalist>
            <label htmlFor="product-species">Species (optional)</label><Input id="product-species" name="species" list="product-species-options" defaultValue={editing ? labelOf(workspace.species, editing.species) : ''} maxLength={60} />
            <datalist id="product-species-options">{workspace.species.filter(item => !item.archived).map(item => <option key={item.id} value={item.name} />)}</datalist>
            <label htmlFor="product-unit">Sales unit</label><Input id="product-unit" name="unit" defaultValue={editing?.unit} maxLength={30} required />
            <label htmlFor="product-price">Unit price (₦)</label><Input id="product-price" name="price" defaultValue={editing?.price} type="number" min={0} step=".01" required />
            {error && <p className="entry-error" role="alert">{error}</p>}
            <div className="settings-form-actions">{editing && <Button variant="outline" type="button" onClick={toggleProductArchive}>{editing.archived ? 'Restore' : 'Archive'}</Button>}<Button type="submit" className="new-button">Save product</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div></div>
    <Table><TableHeader><TableRow><TableHead>SKU</TableHead><TableHead>Product</TableHead><TableHead>Category</TableHead><TableHead>Species</TableHead><TableHead>Sales unit</TableHead><TableHead className="num">Price</TableHead><TableHead><span className="sr-only">Edit</span></TableHead></TableRow></TableHeader>
      <TableBody>{visible.map(item => <TableRow key={item.sku}><TableCell>{item.sku}</TableCell><TableCell className="strong">{item.name}{item.archived && <span className="table-secondary">Archived</span>}</TableCell><TableCell>{item.category}</TableCell><TableCell>{labelOf(workspace.species, item.species) || '—'}</TableCell><TableCell>{item.unit}</TableCell><TableCell className="num">{money(item.price)}</TableCell><TableCell className="num"><Button variant="ghost" size="sm" aria-label={'Edit ' + item.name} onClick={() => { setEditing(item); setOpen(true); setError('') }}>Edit</Button></TableCell></TableRow>)}</TableBody>
    </Table>
  </Card>
}

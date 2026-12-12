import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDownRightIcon as ArrowDownRight, ArrowRightIcon as ArrowRight, ArrowUpRightIcon as ArrowUpRight,
  BellIcon as Bell, CalendarBlankIcon as CalendarDays, CheckCircleIcon as CircleCheck,
  MagnifyingGlassIcon, MoonIcon as Moon, PlusIcon as Plus, ShoppingCartIcon as ShoppingCart,
  SunIcon as Sun, TrendUpIcon as TrendingUp, WarehouseIcon as Warehouse,
} from '@phosphor-icons/react/ssr'
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { activity, dailyRecords, dateRanges, dayLabel, eggsForBatch, exceptions, money, number, snapshot, type Activity, type Collection } from './farm'
import { Sidebar } from './Sidebar'
import { QuickSearch, type SearchItem } from './QuickSearch'
import { RecordInspector, type RecordSelection } from './RecordInspector'
import { SavedViews, type View } from './SavedViews'
import { CctvWorkspace } from './CctvWorkspace'
import { Hatchery, ProductCatalog } from './FarmExtensions'
import { WorkspaceSettings } from './WorkspaceSettings'
import { SensorWorkspace } from './SensorWorkspace'
import { labelOf, projectBatches, readWorkspace, workspaceKey, type Workspace } from './workspace'
import './App.css'

const currentUser = 'Saint Herald'

const chartConfig = {
  actual: { label: 'Eggs collected', color: 'var(--chart-1)' },
  target: { label: 'Production target', color: 'var(--chart-2)' },
  revenue: { label: 'Revenue', color: 'var(--chart-1)' },
  expenses: { label: 'Expenses', color: 'var(--chart-2)' },
} satisfies ChartConfig

type Density = 'compact' | 'comfortable'
const densityKey = 'aviary-ledger-density'
const searchShortcut = /Mac/i.test(navigator.platform) ? '⌘K' : 'Ctrl K'

function initialDensity(): Density {
  try { return localStorage.getItem(densityKey) === 'comfortable' ? 'comfortable' : 'compact' } catch { return 'compact' }
}
const storageKey = 'aviary-demo-collections-v1'

function readCollections(): Collection[] {
  try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Collection[] } catch { return [] }
}

function Status({ children, tone = 'neutral' }: { children: ReactNode; tone?: string }) {
  return <Badge className={'status ' + tone}><span className="status-dot" />{children}</Badge>
}

function PanelTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="panel-title"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
}

function App() {
  const [workspace, setWorkspace] = useState(readWorkspace)
  const [settingsSection, setSettingsSection] = useState<keyof Workspace>()
  const [darkMode, setDarkMode] = useState(() => document.documentElement.classList.contains('dark'))
  const [page, setPage] = useState('Overview')
  const [house, setHouse] = useState('All houses')
  const [species, setSpecies] = useState('All species')
  const [highlightedHatch, setHighlightedHatch] = useState<string>()
  const [days, setDays] = useState(7)
  const [chart, setChart] = useState<'production' | 'financial'>('production')
  const [entryOpen, setEntryOpen] = useState(false)
  const [record, setRecord] = useState<RecordSelection | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [density, setDensity] = useState(initialDensity)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const recordTrigger = useRef<HTMLElement | null>(null)
  const [collections, setCollections] = useState(readCollections)
  const [entryFlock, setEntryFlock] = useState('')
  const [notice, setNotice] = useState('')
  const [entryError, setEntryError] = useState('')
  const batches = projectBatches(workspace)
  const houseName = (id: string) => labelOf(workspace.houses, id)
  const speciesName = (id: string) => labelOf(workspace.species, id)
  const selectedSpecies = workspace.species.some(item => item.id === species && !item.archived) ? species : 'All species'
  const speciesBatches = batches.filter(batch => !batch.archived && (selectedSpecies === 'All species' || batch.speciesId === selectedSpecies))
  const houseOptions = workspace.houses.filter(item => !item.archived &&
    (selectedSpecies === 'All species' || speciesBatches.some(batch => batch.houseId === item.id)))
  const selectedHouse = houseOptions.some(item => item.id === house) ? house : 'All houses'
  const visibleBatches = speciesBatches.filter(batch => selectedHouse === 'All houses' || batch.houseId === selectedHouse)
  const inView = (id: string) => (selectedHouse === 'All houses' || id === selectedHouse) &&
    (selectedSpecies === 'All species' || speciesBatches.some(batch => batch.houseId === id))
  const visibleExceptions = exceptions.filter(item => inView(item.house)).map(item => ({ ...item, house: houseName(item.house) }))
  const lowStock = visibleBatches.filter(batch => batch.feed < batch.reorderPoint).length
  const records = dailyRecords(batches, selectedHouse, days, collections, 0, selectedSpecies)
  const previous = dailyRecords(batches, selectedHouse, days, collections, days, selectedSpecies)
  const latest = records[records.length - 1]
  const dateRange = days === 1 ? dayLabel(latest.date) : dayLabel(records[0].date) + ' – ' + dayLabel(latest.date)
  const total = (key: 'actual' | 'revenue' | 'mortality' | 'expenses') => records.reduce((sum, row) => sum + row[key], 0)
  const change = (key: 'actual' | 'revenue') => {
    const prior = previous.reduce((sum, row) => sum + row[key], 0)
    return prior > 0 ? ((total(key) / prior - 1) * 100).toFixed(1) + '%' : ''
  }
  const allEntries: Activity[] = [...collections.map(entry => ({
    id: entry.id, house: entry.house, time: entry.time, type: 'egg' as const,
    title: number(entry.count) + ' eggs recorded', staff: entry.staff ?? 'Amina Bello',
  })), ...activity]
  const entries = allEntries.filter(item => inView(item.house)).map(item => ({ ...item, house: houseName(item.house) }))

  useEffect(() => {
    function handleAppShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      const hasOverlay = document.querySelector('[role="dialog"][data-state="open"], [role="listbox"][data-state="open"]')
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k' && !hasOverlay) {
        event.preventDefault()
        setSearchOpen(true)
      }
      if (event.key === 'Escape' && record && !hasOverlay) {
        event.preventDefault()
        setRecord(null)
        requestAnimationFrame(() => recordTrigger.current?.focus({ preventScroll: true }))
      }
    }
    document.addEventListener('keydown', handleAppShortcut)
    return () => document.removeEventListener('keydown', handleAppShortcut)
  }, [record])

  function showRecord(selection: RecordSelection, trigger = document.activeElement) {
    recordTrigger.current = trigger instanceof HTMLElement ? trigger : null
    setRecord(selection)
  }

  function closeRecord() {
    setRecord(null)
    requestAnimationFrame(() => recordTrigger.current?.focus({ preventScroll: true }))
  }

  function closeSearch() {
    setSearchOpen(false)
    requestAnimationFrame(() => searchTrigger.current?.focus({ preventScroll: true }))
  }

  function openSearchRecord(selection: RecordSelection) {
    setSearchOpen(false)
    showRecord(selection, searchTrigger.current)
  }

  function setLedgerDensity(value: string) {
    const next: Density = value === 'comfortable' ? 'comfortable' : 'compact'
    setDensity(next)
    try { localStorage.setItem(densityKey, next) } catch { /* Density still applies for the session. */ }
  }

  function changeSpecies(next: string) {
    setSpecies(next)
    if (next !== 'All species' && !batches.some(batch => !batch.archived && batch.houseId === house && batch.speciesId === next)) setHouse('All houses')
  }

  function applyView(view: View) {
    setSpecies(view.species ?? 'All species')
    setHouse(view.house)
    setDays(view.days)
    setChart(view.chart)
    goTo(view.page)
  }

  const searchItems: SearchItem[] = [
    ...workspace.houses.filter(item => !item.archived).map(item => ({
      id: item.id, title: item.name, detail: 'Workspace house', category: 'House',
      open: () => { setSpecies('All species'); setHouse(item.id); closeSearch(); goTo('Flock & houses') },
    })),
    ...batches.map(item => ({
      id: item.id, title: item.name, detail: item.house + ' / ' + item.species + ' / ' + item.breed, category: 'Batch',
      open: () => openSearchRecord({ kind: 'batch', item }),
    })),
    ...exceptions.map(item => ({
      id: item.id, title: item.title, detail: item.id + ' / ' + houseName(item.house), category: 'Exception',
      open: () => openSearchRecord({ kind: 'exception', item: { ...item, house: houseName(item.house) } }),
    })),
    ...allEntries.map(item => ({
      id: item.id, title: item.title, detail: item.id + ' / ' + houseName(item.house) + ' / ' + item.staff, category: 'Transaction',
      open: () => openSearchRecord({ kind: 'activity', item: { ...item, house: houseName(item.house) } }),
    })),
  ]

  function toggleTheme() {
    const isDark = !darkMode
    setDarkMode(isDark)
    document.documentElement.classList.toggle('dark', isDark)
    try { localStorage.setItem('aviary-theme', isDark ? 'dark' : 'light') } catch { /* Theme still applies for the session. */ }
  }

  function openEntry() {
    setEntryError('')
    setEntryFlock(visibleBatches[0]?.id ?? '')
    setEntryOpen(true)
  }

  function saveCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const count = Number(new FormData(event.currentTarget).get('count'))
    const flock = speciesBatches.find(item => item.id === entryFlock)
    if (!flock || !Number.isInteger(count) || count < 1 || count > 10000) return
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' }).format(new Date())
    const id = 'EGG-' + (3063 + collections.length)
    const updated = [{ id, house: flock.houseId, flockId: flock.id, date: snapshot, count, time, staff: currentUser }, ...collections]
    try { localStorage.setItem(storageKey, JSON.stringify(updated)) } catch {
      setEntryError('This device could not save the entry. Check available storage and try again.')
      return
    }
    setCollections(updated)
    setEntryOpen(false)
    setNotice(id + ' · ' + number(count) + ' eggs recorded in ' + flock.house)
  }

  function saveWorkspace(data: Workspace) {
    localStorage.setItem(workspaceKey, JSON.stringify(data))
    setWorkspace(data)
    setRecord(null)
  }

  function openSettings(section: keyof Workspace) {
    goTo('Workspace settings')
    setSettingsSection(section)
  }

  function goTo(destination: string) {
    setSettingsSection(undefined)
    setPage(destination)
    setHighlightedHatch(undefined)
    window.scrollTo({ top: 0 })
  }

  function openCctvRecord(reference: string) {
    if (reference.startsWith('HAT-')) {
      setRecord(null)
      goTo('Hatchery')
      setHighlightedHatch(reference)
      return
    }
    const entry = allEntries.find(item => item.id === reference)
    if (entry) showRecord({ kind: 'activity', item: { ...entry, house: houseName(entry.house) } })
  }

  function batchTable() {
    return <Card className="panel batch-panel">
      <PanelTitle title="Active flock batches" action={page === 'Overview' ?
        <Button variant="ghost" className="link-button" onClick={() => goTo('Flock & houses')}>View flock <ArrowRight /></Button> :
        page === 'Flock & houses' && <Button variant="ghost" className="link-button" onClick={() => openSettings('flocks')}>Manage flocks <ArrowRight /></Button>} />
      <Table>
        <TableHeader><TableRow><TableHead>Batch / species and breed</TableHead><TableHead>House</TableHead><TableHead className="num">Live birds</TableHead><TableHead className="num">Age</TableHead><TableHead className="num">Eggs today</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>{visibleBatches.map(batch => <TableRow key={batch.id} data-inspected={record?.item.id === batch.id || undefined}>
          <TableCell><button className="table-link" onClick={() => showRecord({ kind: 'batch', item: batch })}>{batch.name}</button><span className="table-secondary">{batch.species} / {batch.breed}</span></TableCell>
          <TableCell>{batch.house}</TableCell><TableCell className="num strong">{number(batch.birds)}</TableCell>
          <TableCell className="num">{batch.age} wk</TableCell><TableCell className="num strong">{number(eggsForBatch(batch, collections))}</TableCell>
          <TableCell><Status tone={batch.status === 'Watch' ? 'amber' : 'green'}>{batch.status}</Status></TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </Card>
  }

  function exceptionPanel() {
    return <Card className="panel exceptions-panel">
      <PanelTitle title="Operations watchlist" action={<span className="count-chip">{visibleExceptions.length} open</span>} />
      <div className="exception-list">{visibleExceptions.length ? visibleExceptions.map(item => <button key={item.id} className="exception" data-inspected={record?.item.id === item.id || undefined} onClick={() => showRecord({ kind: 'exception', item })}>
        <span className="exception-copy"><strong>{item.title}</strong><span>{item.house} / {item.detail}</span></span>
        <span className={'severity ' + (item.severity === 'Critical' ? 'red' : 'amber')}>{item.severity}</span>
      </button>) : <p className="empty"><CircleCheck /> No open exceptions for the current filters.</p>}</div>
      {page !== 'Reconciliation' && <button className="watch-footer" onClick={() => goTo('Reconciliation')}>Open reconciliation <ArrowRight /></button>}
    </Card>
  }

  function activityPanel(full = false) {
    return <Card className="panel activity-panel">
      <PanelTitle title="Recent activity" action={page === 'Overview' && <Button variant="ghost" className="link-button" onClick={() => goTo('Staff activity')}>View log <ArrowRight /></Button>} />
      <div className="activity-list">{entries.length ? (full ? entries : entries.slice(0, 4)).map(item => {
        return <button key={item.id} className="activity-row" data-inspected={record?.item.id === item.id || undefined} onClick={() => showRecord({ kind: 'activity', item })}>
          <time>{item.time}</time>
          <span className="activity-copy"><strong>{item.title}</strong><span>{item.staff} · {item.house}</span></span>
          <span className="activity-reference">{item.id}</span>
        </button>
      }) : <p className="empty">No activity for the current filters.</p>}</div>
    </Card>
  }

  function trends(financial = chart === 'financial') {
    const trend = change(financial ? 'revenue' : 'actual')
    const falling = trend.startsWith('-')
    const difference = records.reduce((sum, row) => sum + row.actual - row.target, 0)
    const shortfalls = financial ? [] : [...records].filter(row => row.actual < row.target)
      .sort((a, b) => (b.target - b.actual) - (a.target - a.actual)).slice(0, 2)
    const targetSummary = difference === 0 ? 'At target for period' : number(Math.abs(difference)) + ' eggs ' + (difference < 0 ? 'below' : 'above') + ' target for period'
    return <Card className="panel chart-panel">
      <PanelTitle title={financial ? 'Daily revenue and expenses' : 'Daily egg collection'}
        action={page === 'Overview' && <div className="segmented" aria-label="Chart view">
          <button aria-pressed={!financial} onClick={() => setChart('production')}>Production</button>
          <button aria-pressed={financial} onClick={() => setChart('financial')}>Financial</button>
        </div>} />
      <div className="chart-summary">
        {page !== 'Overview' ? <>
          <div><strong>{financial ? money(total('revenue')) : number(total('actual'))}</strong><span>{financial ? ' revenue' : ' eggs collected'}</span></div>
          <span className={falling ? "chart-change negative" : "chart-change"}>{falling ? <ArrowDownRight /> : <TrendingUp />} {trend}</span>
        </> : <span>{financial ? 'Amount in naira' : targetSummary}</span>}
        <div className={financial ? "chart-legend financial" : "chart-legend"}><span><i />{financial ? 'Revenue' : 'Collected'}</span><span><i />{financial ? 'Expenses' : 'Target'}</span></div>
      </div>
      <ChartContainer config={chartConfig} className="trend-chart">
        <ComposedChart accessibilityLayer data={records} margin={{ top: 16, right: 14, left: 2, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fill: 'var(--chart-label)', fontSize: 12 }} tickLine={false} axisLine={false} tickMargin={10} minTickGap={22} />
          <YAxis width={48} tick={{ fill: 'var(--chart-label)', fontSize: 12 }} tickLine={false} axisLine={false} tickCount={5} tickFormatter={v => financial ? (v ? '₦' + (v / 1000000).toFixed(1) + 'm' : '₦0') : v ? (v / 1000) + 'k' : '0'} />
          <ChartTooltip cursor={{ stroke: 'var(--chart-cursor)', strokeDasharray: '4 4' }} content={<ChartTooltipContent labelFormatter={value => dayLabel(String(value))} formatter={(value, name) => (
            <div className="tooltip-metric"><span>{chartConfig[name as keyof typeof chartConfig]?.label ?? name}</span><strong>{financial ? money(Number(value)) : number(Number(value))}</strong></div>
          )} />} />
          {financial ? <>
            <Bar isAnimationActive={false} dataKey="revenue" fill="var(--color-revenue)" maxBarSize={28} />
            <Bar isAnimationActive={false} dataKey="expenses" fill="var(--color-expenses)" maxBarSize={28} />
          </> : <>
            <Area isAnimationActive={false} type="linear" dataKey="actual" stroke="var(--color-actual)" strokeWidth={2.5} fill="var(--color-actual)" fillOpacity={0.08} dot={days <= 7 ? { r: 3, strokeWidth: 2, fill: 'var(--paper)' } : false} activeDot={{ r: 5 }} />
            <Line isAnimationActive={false} type="linear" dataKey="target" stroke="var(--color-target)" strokeWidth={1.5} strokeDasharray="5 5" dot={days === 1} />
            <ReferenceLine y={latest.target} stroke="none" label={{ value: 'Target ' + number(latest.target), position: 'insideTopRight', fill: 'var(--green-accent)', fontSize: 12, offset: 5 }} />
            {shortfalls.map(row => <ReferenceDot key={row.date} x={row.date} y={row.actual} r={5} fill="var(--paper)" stroke="var(--warning)" strokeWidth={2} />)}
          </>}
        </ComposedChart>
      </ChartContainer>
      {shortfalls.length > 0 && <div className="chart-annotations"><strong>Largest shortfalls</strong>{shortfalls.map(row =>
        <span key={row.date}><i aria-hidden="true" />{dayLabel(row.date)} <b>−{number(row.target - row.actual)} eggs</b></span>
      )}</div>}
    </Card>
  }

  function houseOutput() {
    const outputs = houseOptions.filter(item => selectedHouse === 'All houses' || item.id === selectedHouse).map(item => {
      const { actual, target } = dailyRecords(batches, item.id, 1, collections, 0, selectedSpecies)[0]
      return { item, actual, target, attainment: target > 0 ? actual / target : 0 }
    })
    const scale = Math.max(1.15, ...outputs.map(row => row.attainment))
    return <Card className="panel house-panel">
      <PanelTitle title="House output" action={<span className="panel-date">{dayLabel(snapshot)}</span>} />
      <div className="house-columns"><span>House / eggs collected</span><span>Of target</span></div>
      <div className="house-list">{outputs.map(({ item, actual, target, attainment }) => (
        <button className="house-row" key={item.id} onClick={() => { setHouse(item.id); goTo('Flock & houses') }}>
          <span className="house-label"><strong>{item.name}</strong><span>{target ? number(actual) + ' of ' + number(target) : number(actual) + ' / no target'}</span></span>
          <span className="bar-track" aria-hidden="true">
            <span className={attainment >= 1 ? 'met' : ''} style={{ width: attainment / scale * 100 + '%' }} />
            <i style={{ left: 100 / scale + '%' }} />
          </span>
          <span className={attainment >= 1 ? 'house-ratio positive' : 'house-ratio'}>{target ? Math.round(attainment * 100) + '%' : '—'}</span>
        </button>
      ))}</div>
    </Card>
  }

  const kpis = [
    { title: 'Eggs collected', value: number(total('actual')), unit: '', detail: 'vs prior period', trend: change('actual') },
    { title: 'Active birds', value: number(visibleBatches.reduce((sum, batch) => sum + batch.birds, 0)), unit: '', detail: visibleBatches.length + (visibleBatches.length === 1 ? ' active flock' : ' active flocks'), trend: '' },
    { title: 'Mortality', value: number(total('mortality')), unit: 'birds', detail: number(latest.mortality) + ' today', trend: '' },
    { title: 'Feed on hand', value: number(visibleBatches.reduce((sum, batch) => sum + batch.feed, 0)), unit: 'kg', detail: lowStock ? lowStock + (lowStock === 1 ? ' house below reorder' : ' houses below reorder') : 'Above reorder point', trend: '' },
    { title: 'Sales revenue', value: money(total('revenue')), unit: '', detail: 'vs prior period', trend: change('revenue') },
  ]

  return <div className={record ? "app-shell has-inspector" : "app-shell"} data-density={density}>
    <Sidebar page={page} exceptions={visibleExceptions.length} userName={currentUser} onNavigate={goTo} />

    <div className="main-shell">
      <header className="topbar">
        <div className="workspace"><strong>{currentUser}</strong></div>
        <div className="top-actions">
          <span className="demo-label">Demo data</span>
          <Button ref={searchTrigger} variant="ghost" className="quick-search-trigger" aria-label="Quick search" aria-keyshortcuts="Meta+k Control+k" onClick={() => setSearchOpen(true)}>
            <MagnifyingGlassIcon /><span>Search</span><kbd>{searchShortcut}</kbd>
          </Button>
          <Button variant="ghost" className="theme-toggle" aria-label={darkMode ? 'Light theme' : 'Dark theme'} onClick={toggleTheme}>
            {darkMode ? <Sun /> : <Moon />}<span>{darkMode ? 'Light theme' : 'Dark theme'}</span>
          </Button>
          <Button variant="ghost" className="bell" aria-label="Open operations watchlist" onClick={() => goTo('Reconciliation')}><Bell /><span>{visibleExceptions.length}</span></Button>
        </div>
      </header>
      <main>
        {page === 'Workspace settings' ? <WorkspaceSettings data={workspace} onSave={saveWorkspace} initialSection={settingsSection} /> :
          page === 'Sensor telemetry' ? <SensorWorkspace data={workspace} onSettings={() => openSettings('sensors')} /> :
          page === 'CCTV intelligence' ? <CctvWorkspace workspace={workspace} onOpenRecord={openCctvRecord} onSettings={() => openSettings('channels')} /> :
          page === 'Hatchery' ? <Hatchery workspace={workspace} highlighted={highlightedHatch} /> : <>
        <div className="page-heading"><h1>{page === 'Overview' ? 'Operations overview' : page}</h1><Button className="new-button" disabled={!visibleBatches.length} onClick={openEntry}><Plus /> Record collection</Button></div>
        <div className="filters">
          <Select value={String(days)} onValueChange={value => setDays(Number(value))}><SelectTrigger aria-label="Date range" className="filter"><CalendarDays /><SelectValue /></SelectTrigger><SelectContent>{dateRanges.map(range => <SelectItem key={range.days} value={String(range.days)}>{range.label}</SelectItem>)}</SelectContent></Select>
          <Select value={selectedHouse} onValueChange={setHouse}><SelectTrigger aria-label="Poultry house" className="filter"><Warehouse /><SelectValue /></SelectTrigger><SelectContent><SelectItem value="All houses">All houses</SelectItem>{houseOptions.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
          <Select value={selectedSpecies} onValueChange={changeSpecies}><SelectTrigger aria-label="Bird species" className="filter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="All species">All species</SelectItem>{workspace.species.filter(item => !item.archived).map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
          <span className="date-caption">{dateRange} 2026</span>
          <div className="filter-tools">
            <SavedViews current={{ page, house: selectedHouse, days, chart, species: selectedSpecies }} onApply={applyView} houseName={houseName} speciesName={speciesName} />
            <Select value={density} onValueChange={setLedgerDensity}>
              <SelectTrigger aria-label="Ledger density" className="filter density-control"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="compact">Compact</SelectItem><SelectItem value="comfortable">Comfortable</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        {notice && <div className="notice" role="status"><CircleCheck />{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
        {page === 'Overview' && <>
          <div className="kpi-grid" aria-label="Farm performance">{kpis.map(({ title, value, unit, detail, trend }) => <div className="kpi" key={title}>
            <div className="kpi-label">{title}</div>
            <div className="kpi-value">{value}{unit && <small>{unit}</small>}</div>
            <div className="kpi-detail">{trend && <span className={trend.startsWith('-') ? 'negative' : 'positive'}>{trend.startsWith('-') ? <ArrowDownRight /> : <ArrowUpRight />}{trend}</span>}{detail}</div>
          </div>)}</div>
          <div className="dashboard-grid overview-grid">{trends()}{houseOutput()}{batchTable()}{exceptionPanel()}{activityPanel()}</div>
        </>}
        {page === 'Flock & houses' && <div className="dashboard-grid">{batchTable()}{houseOutput()}</div>}
        {page === 'Egg production' && <div className="dashboard-grid">{trends(false)}{houseOutput()}{batchTable()}</div>}
        {page === 'Feed & inventory' && <div className="dashboard-grid">
          <Card className="panel"><PanelTitle title="Feed stock by flock" subtitle="Recorded balances and reorder thresholds" />
            <Table><TableHeader><TableRow><TableHead>House / flock</TableHead><TableHead>Feed on hand</TableHead><TableHead>Reorder point</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>{visibleBatches.map(batch => <TableRow key={batch.id}><TableCell>{batch.house}<span className="table-secondary">{batch.name}</span></TableCell><TableCell>{number(batch.feed)} kg</TableCell><TableCell>{number(batch.reorderPoint)} kg</TableCell><TableCell><Status tone={batch.feed < batch.reorderPoint ? 'amber' : 'green'}>{batch.feed < batch.reorderPoint ? 'Low stock' : 'In stock'}</Status></TableCell></TableRow>)}</TableBody>
            </Table></Card>{exceptionPanel()}</div>}
        {page === 'Flock health' && <div className="dashboard-grid"><Card className="panel"><PanelTitle title="Mortality by house" subtitle="Recorded deaths during selected period" />
          <Table><TableHeader><TableRow><TableHead>House</TableHead><TableHead>Batch</TableHead><TableHead>Period mortality</TableHead><TableHead>Today</TableHead></TableRow></TableHeader>
            <TableBody>{visibleBatches.map(batch => { const rows = dailyRecords([batch], batch.houseId, days, collections); return <TableRow key={batch.id}><TableCell>{batch.house}</TableCell><TableCell><button className="table-link" onClick={() => showRecord({ kind: 'batch', item: batch })}>{batch.name}</button></TableCell><TableCell>{rows.reduce((sum, row) => sum + row.mortality, 0)} birds</TableCell><TableCell>{rows[rows.length - 1].mortality} birds</TableCell></TableRow> })}</TableBody>
          </Table></Card>{exceptionPanel()}</div>}
        {page === 'Finance' && <div className="dashboard-grid">{trends(true)}<Card className="panel"><PanelTitle title="Operating summary" subtitle="Selected period" /><dl className="summary-list"><div><dt>Sales revenue</dt><dd>{money(total('revenue'))}</dd></div><div><dt>Operating expenses</dt><dd>{money(total('expenses'))}</dd></div><div><dt>Operating balance</dt><dd>{money(total('revenue') - total('expenses'))}</dd></div></dl></Card></div>}
        {page === 'Reconciliation' && <div className="single-panel">{exceptionPanel()}</div>}
        {page === 'Staff activity' && <div className="single-panel">{activityPanel(true)}</div>}
        {page === 'Sales & dispatch' && <div className="dashboard-grid">{trends(true)}<Card className="panel"><PanelTitle title="Dispatch log" subtitle={'Recorded activity · ' + dayLabel(snapshot)} /><div className="activity-list">{entries.some(item => item.type === 'sale') ? entries.filter(item => item.type === 'sale').map(item => <button key={item.id} className="activity-row" data-inspected={record?.item.id === item.id || undefined} onClick={() => showRecord({ kind: 'activity', item })}><span className="activity-icon sale"><ShoppingCart /></span><span className="activity-copy"><strong>{item.title}</strong><span>{item.id} · {item.house}</span></span><time>{item.time}</time></button>) : <p className="empty">No dispatch records for the current filters.</p>}</div></Card><ProductCatalog workspace={workspace} /></div>}
        </>}
        <footer className="main-footer">All times West Africa Time (WAT)</footer>
      </main>
    </div>
    {record && <RecordInspector record={record} collections={collections} onClose={closeRecord} />}
    {searchOpen && <QuickSearch items={searchItems} onClose={closeSearch} />}
    <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
      <DialogContent className="detail-dialog">
        <DialogHeader><DialogTitle>Record egg collection</DialogTitle><DialogDescription>Demo entry for {dayLabel(snapshot)} 2026. Saved on this device.</DialogDescription></DialogHeader>
        <form onSubmit={saveCollection}>
          <label htmlFor="entry-flock">Flock</label><Select value={entryFlock} onValueChange={setEntryFlock}><SelectTrigger id="entry-flock"><SelectValue /></SelectTrigger><SelectContent>{speciesBatches.map(batch => <SelectItem key={batch.id} value={batch.id}>{batch.name} / {batch.house}</SelectItem>)}</SelectContent></Select>
          <label htmlFor="egg-count">Eggs collected</label><Input id="egg-count" name="count" type="number" min="1" max="10000" required placeholder="Enter quantity" />
          {entryError && <p className="entry-error" role="alert">{entryError}</p>}<Button className="new-button" type="submit"><Plus /> Save collection</Button>
        </form>
      </DialogContent>
    </Dialog>
  </div>
}

export default App

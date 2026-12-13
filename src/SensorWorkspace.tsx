import { useState, type FormEvent } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { labelOf, type SensorInput, type Workspace } from './workspace'
import { sampleEnd, sampleReadings, sampleSensors, type Reading } from './sensorSamples'

const storageKey = 'aviary-sensor-readings'
const dateTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' })
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' })

function readHistory(): Reading[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch { return [] }
}

function sensorSeries(input: SensorInput, history: Reading[]) {
  return history.filter(reading =>
    reading.sensorId === input.id && reading.unit === input.unit && reading.measurement === input.measurement)
}

function SensorPlot({ series, sensor, color }: { series: Reading[]; sensor: SensorInput; color: string }) {
  const points = series.toReversed().map(reading => ({ time: Date.parse(reading.time), value: reading.value }))
  if (points.length < 2) return <p className="sensor-plot-empty">{points.length ? 'One reading in this window' : 'No readings in this window'}</p>
  return <div className="sensor-plot" aria-label={sensor.name + ' trend'}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 260, height: 106 }}>
      <LineChart data={points} margin={{ top: 10, right: 13, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="2 3" />
        <XAxis dataKey="time" type="number" domain={['dataMin', 'dataMax']} tickFormatter={time => clock.format(time)} tickCount={4}
          tick={{ fontSize: 10, fill: 'var(--chart-label)' }} axisLine={false} tickLine={false} minTickGap={14} />
        <YAxis width={37} type="number" domain={['auto', 'auto']} tick={{ fontSize: 10, fill: 'var(--chart-label)' }}
          tickCount={4} axisLine={false} tickLine={false} />
        <Tooltip labelFormatter={time => dateTime.format(Number(time))}
          contentStyle={{ border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', fontSize: 12 }}
          formatter={value => [value + ' ' + sensor.unit, sensor.measurement]} />
        <Line name={sensor.measurement} dataKey="value" type="linear" stroke={color} strokeWidth={1.7} dot={false}
          activeDot={{ r: 3, fill: color }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>
}

export function SensorSummary({ data, sample, houseId, onOpen }: { data: Workspace; sample: boolean; houseId: string; onOpen: () => void }) {
  const [local] = useState(readHistory)
  const inputs = sample ? sampleSensors : data.sensors.filter(input => !input.archived && (!houseId || input.houseId === houseId))
  const history = sample ? sampleReadings : local
  const latestRows = inputs.map(sensor => ({ sensor, latest: sensorSeries(sensor, history)[0] }))
  return <section aria-label="Latest sensor readings" className="sensor-rail">
    <div className="panel-title"><h2>Sensor telemetry</h2><span className="panel-date">{sample ? 'Sample readings' : 'Recorded readings'}</span></div>
    {latestRows.length ? <dl tabIndex={latestRows.length > 4 ? 0 : undefined}>{latestRows.map(({ sensor, latest }) => <div key={sensor.id}>
      <dt>{sensor.measurement}<small>{labelOf(data.houses, sensor.houseId) || 'Unassigned'}</small></dt>
      <dd>{latest ? <><strong>{latest.value}</strong> {latest.unit}<small>{clock.format(new Date(latest.time))} WAT</small></> : '—'}</dd>
    </div>)}</dl> : <p className="empty">{houseId ? 'No registered sensors in ' + labelOf(data.houses, houseId) + '.' : 'Register sensors to monitor their readings here.'}</p>}
    <Button variant="ghost" className="link-button" onClick={onOpen}>Open sensors <ArrowRightIcon /></Button>
  </section>
}

export function SensorWorkspace({ data, sample, onSourceChange, onSettings }: {
  data: Workspace; sample: boolean; onSourceChange: (sample: boolean) => void; onSettings: () => void
}) {
  const [history, setHistory] = useState(readHistory)
  const [editing, setEditing] = useState<SensorInput | null>(null)
  const [error, setError] = useState('')
  const [hours, setHours] = useState(sample ? 6 : 0)
  const [windowEnd, setWindowEnd] = useState(() => Date.now())
  const [selected, setSelected] = useState('')
  const inputs = sample ? sampleSensors : data.sensors.filter(input => !input.archived)
  const readings = sample ? sampleReadings : history
  const end = sample ? sampleEnd : windowEnd
  const start = hours ? end - hours * 3_600_000 : -Infinity
  const inWindow = readings.filter(reading => {
    const time = Date.parse(reading.time)
    return time >= start && time <= end
  })
  const visibleReadings = selected ? inWindow.filter(reading => reading.sensorId === selected) : inWindow
  const charts = (selected ? inputs.filter(sensor => sensor.id === selected) : inputs).map(sensor => ({
    sensor, series: sensorSeries(sensor, inWindow), latest: sensorSeries(sensor, readings)[0],
  }))

  function switchSource(next: boolean) {
    onSourceChange(next)
    setSelected('')
    setHours(next ? 6 : 0)
    setWindowEnd(Date.now())
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    const raw = String(new FormData(event.currentTarget).get('reading') ?? '').trim()
    const value = Number(raw)
    if (!raw || !Number.isFinite(value)) return
    const reading = { id: crypto.randomUUID(), sensorId: editing.id, locationId: editing.houseId, measurement: editing.measurement, unit: editing.unit, value, time: new Date().toISOString() }
    const next = [reading, ...history]
    try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch {
      setError('The reading could not be saved on this device.')
      return
    }
    setHistory(next)
    setWindowEnd(Date.parse(reading.time))
    setEditing(null)
  }

  return <div className="sensor-layout monitor-sensors">
    <div className="monitor-toolbar">
      <div><h2>Sensor telemetry</h2><p>{sample ? 'Sample readings · 12 Dec 2026 · WAT' : 'Locally recorded readings · WAT'}</p></div>
      <Button variant="outline" onClick={onSettings}>Manage sensors</Button>
    </div>
    <div className="sensor-controls">
      <div className="segmented" role="group" aria-label="Sensor data source">
        <button type="button" aria-pressed={!sample} onClick={() => switchSource(false)}>Recorded readings</button>
        <button type="button" aria-pressed={sample} onClick={() => switchSource(true)}>Sample readings</button>
      </div>
      <div className="sensor-filters">
        <label htmlFor="sensor-input-filter">Input</label>
        <select id="sensor-input-filter" value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">All inputs</option>{inputs.map(sensor => <option value={sensor.id} key={sensor.id}>{sensor.name}</option>)}
        </select>
        <label htmlFor="sensor-window">Window</label>
        <select id="sensor-window" value={hours} onChange={event => { setHours(Number(event.target.value)); setWindowEnd(Date.now()) }}>
          {[1, 6, 24].map(duration => <option key={duration} value={duration}>{duration}h</option>)}
          <option value={0}>All time</option>
        </select>
      </div>
    </div>
    {!!charts.length && <div className={charts.length === 1 ? 'sensor-plots single-sensor' : 'sensor-plots'}>
      {charts.map(({ sensor, series, latest }, i) => {
        const values = series.map(item => item.value)
        return <section className="sensor-chart" key={sensor.id} aria-label={sensor.name}>
          <div className="sensor-chart-heading"><h3>{sensor.measurement}</h3><span>{sample ? sensor.houseId : labelOf(data.houses, sensor.houseId) || 'Unassigned'}</span></div>
          <p className="sensor-current"><strong>{latest?.value ?? '—'}</strong> {sensor.unit}</p>
          <SensorPlot series={series} sensor={sensor} color={i % 2 ? 'var(--green-accent)' : 'var(--blue-accent)'} />
          <div className="sensor-range"><span>{series.length} readings</span>{series.length > 0 && <span>{Math.min(...values)}–{Math.max(...values)} {sensor.unit}</span>}</div>
        </section>
      })}
    </div>}
    <div className="sensor-tables">
      <Card className="panel"><div className="panel-title"><h2>Inputs</h2><span className="panel-date">{inputs.length} {sample ? 'sample' : 'active'}</span></div>
        {inputs.length ? <Table><TableHeader><TableRow><TableHead>Sensor</TableHead><TableHead>House</TableHead><TableHead>Latest</TableHead>{!sample && <TableHead><span className="sr-only">Action</span></TableHead>}</TableRow></TableHeader>
          <TableBody>{inputs.map(sensor => {
            const latest = sensorSeries(sensor, readings)[0]
            return <TableRow key={sensor.id}><TableCell className="strong">{sensor.name}<small className="table-secondary">{sensor.measurement} · {sensor.unit}</small></TableCell>
              <TableCell>{sample ? sensor.houseId : labelOf(data.houses, sensor.houseId) || '—'}</TableCell>
              <TableCell>{latest ? latest.value + ' ' + latest.unit : '—'}{latest && <small className="table-secondary">{clock.format(new Date(latest.time))} WAT</small>}</TableCell>
              {!sample && <TableCell className="num"><Button size="sm" variant="ghost" aria-label={'Record reading for ' + sensor.name} onClick={() => { setError(''); setEditing(sensor) }}>Record reading</Button></TableCell>}
            </TableRow>
          })}</TableBody></Table> : <p className="empty">Register a sensor in workspace settings to start a reading log.</p>}
      </Card>
      <Card className="panel"><div className="panel-title"><h2>Reading history</h2><span className="panel-date">{visibleReadings.length} in window</span></div>
        {visibleReadings.length ? <div className="sensor-logs" tabIndex={0} aria-label="Timestamped sensor readings"><Table><TableHeader><TableRow><TableHead>Recorded at</TableHead><TableHead>Sensor</TableHead><TableHead>House</TableHead><TableHead className="num">Value</TableHead></TableRow></TableHeader>
          <TableBody>{visibleReadings.map(item => <TableRow key={item.id}><TableCell><time dateTime={item.time}>{dateTime.format(new Date(item.time))}</time></TableCell><TableCell>{labelOf(sample ? sampleSensors : data.sensors, item.sensorId)}</TableCell><TableCell>{sample ? item.locationId : labelOf(data.houses, item.locationId) || '—'}</TableCell>
            <TableCell className="num">{item.value} {item.unit}</TableCell></TableRow>)}</TableBody></Table></div> : <p className="empty">No readings in this window.</p>}
      </Card>
    </div>
    <Dialog open={editing !== null} onOpenChange={open => { if (!open) setEditing(null) }}>
      {editing && <DialogContent className="farm-dialog"><DialogHeader><DialogTitle>Record sensor reading</DialogTitle><DialogDescription>{editing.name} / {editing.measurement}</DialogDescription></DialogHeader>
        <form onSubmit={save}><label htmlFor="sensor-reading">Value ({editing.unit})</label><Input id="sensor-reading" name="reading" type="number" step="any" required />
          {error && <p className="entry-error" role="alert">{error}</p>}<Button className="new-button" type="submit">Save reading</Button>
        </form>
      </DialogContent>}
    </Dialog>
  </div>
}

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { labelOf, type SensorInput, type Workspace } from './workspace'

type Reading = { id: string; sensorId: string; locationId: string; measurement: string; unit: string; value: number; time: string }
const storageKey = 'aviary-sensor-readings'
const dateTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' })

function readHistory(): Reading[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch { return [] }
}

export function SensorWorkspace({ data, onSettings }: { data: Workspace; onSettings: () => void }) {
  const [history, setHistory] = useState(readHistory)
  const [editing, setEditing] = useState<SensorInput | null>(null)
  const [error, setError] = useState('')
  const active = data.sensors.filter(input => !input.archived)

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
    setEditing(null)
  }

  return <div className="sensor-layout">
    <div className="page-heading"><div><h1>Sensor telemetry</h1><p className="farm-heading-note">Registered inputs and timestamped manual readings</p></div>
      <Button variant="outline" onClick={onSettings}>Manage sensors</Button>
    </div>
    <Card className="panel"><div className="panel-title"><h2>Inputs</h2><span className="panel-date">{active.length} active</span></div>
      {active.length ? <Table><TableHeader><TableRow><TableHead>Sensor</TableHead><TableHead>House</TableHead><TableHead>Measurement</TableHead><TableHead>Latest reading</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader>
        <TableBody>{active.map(sensor => {
          const latest = history.find(reading => reading.sensorId === sensor.id)
          return <TableRow key={sensor.id}><TableCell className="strong">{sensor.name}</TableCell>
            <TableCell>{labelOf(data.houses, sensor.houseId) || '—'}</TableCell><TableCell>{sensor.measurement} ({sensor.unit})</TableCell>
            <TableCell>{latest ? latest.value + ' ' + latest.unit : 'No readings'}</TableCell>
            <TableCell className="num"><Button size="sm" variant="ghost" aria-label={'Record reading for ' + sensor.name} onClick={() => { setError(''); setEditing(sensor) }}>Record reading</Button></TableCell>
          </TableRow>
        })}</TableBody></Table> : <p className="empty">Register a sensor in workspace settings to start a reading log.</p>}
    </Card>
    <Card className="panel"><div className="panel-title"><h2>Reading history</h2><span className="panel-date">West Africa Time</span></div>
      {history.length ? <Table><TableHeader><TableRow><TableHead>Recorded at</TableHead><TableHead>Sensor</TableHead><TableHead>House</TableHead><TableHead>Measurement</TableHead><TableHead className="num">Value</TableHead></TableRow></TableHeader>
        <TableBody>{history.map(item => <TableRow key={item.id}><TableCell>{dateTime.format(new Date(item.time))}</TableCell><TableCell>{labelOf(data.sensors, item.sensorId)}</TableCell><TableCell>{labelOf(data.houses, item.locationId) || '—'}</TableCell>
          <TableCell>{item.measurement}</TableCell><TableCell className="num">{item.value} {item.unit}</TableCell></TableRow>)}</TableBody></Table> : <p className="empty">Readings appear here when recorded.</p>}
    </Card>
    <Dialog open={editing !== null} onOpenChange={open => { if (!open) setEditing(null) }}>
      {editing && <DialogContent className="farm-dialog"><DialogHeader><DialogTitle>Record sensor reading</DialogTitle><DialogDescription>{editing.name} / {editing.measurement}</DialogDescription></DialogHeader>
        <form onSubmit={save}><label htmlFor="sensor-reading">Value ({editing.unit})</label><Input id="sensor-reading" name="reading" type="number" step="any" required />
          {error && <p className="entry-error" role="alert">{error}</p>}<Button className="new-button" type="submit">Save reading</Button>
        </form>
      </DialogContent>}
    </Dialog>
  </div>
}

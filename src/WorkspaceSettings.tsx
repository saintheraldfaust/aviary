import { useState, type FormEvent } from 'react'
import { PlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { labelOf, removeRecording, saveRecording, type CameraChannel, type Workspace } from './workspace'
import './WorkspaceSettings.css'

type Section = keyof Workspace
type Item = Workspace[Section][number]
type Draft = Record<string, string>
type Choice = { value: string; label: string }
type Field = { key: string; label: string; choices?: Choice[]; kind?: 'number' | 'url'; optional?: boolean; min?: number }

const sections: { key: Section; label: string; item: string }[] = [
  { key: 'channels', label: 'Camera channels', item: 'camera channel' },
  { key: 'sensors', label: 'Sensors', item: 'sensor' },
  { key: 'houses', label: 'Houses', item: 'house' },
  { key: 'species', label: 'Bird types', item: 'bird type' },
  { key: 'breeds', label: 'Breeds', item: 'breed' },
  { key: 'flocks', label: 'Flocks', item: 'flock' },
  { key: 'incubators', label: 'Incubators', item: 'incubator' },
]

const sources: Choice[] = [
  { value: 'none', label: 'Unassigned' },
  { value: 'reference', label: 'Bundled real footage' },
  { value: 'url', label: 'Direct video URL' },
  { value: 'recording', label: 'Saved recording' },
  { value: 'device', label: 'Local camera' },
]

function choices(items: { id: string; name: string; archived?: boolean }[], selected: string): Choice[] {
  return items.filter(item => !item.archived || item.id === selected).map(item => ({ value: item.id, label: item.name }))
}

function fieldsFor(section: Section, data: Workspace, draft: Draft): Field[] {
  const name = { key: 'name', label: section === 'flocks' ? 'Flock reference' : 'Name' }
  const house = { key: 'houseId', label: 'House', choices: choices(data.houses, draft.houseId) }
  const species = { key: 'speciesId', label: 'Bird type', choices: choices(data.species, draft.speciesId) }
  switch (section) {
    case 'breeds': return [name, species]
    case 'channels': return [name, { ...house, optional: true }, { key: 'source', label: 'Video source', choices: sources }, ...(draft.source === 'url' ? [{ key: 'url', label: 'Direct video URL', kind: 'url' as const }] : [])]
    case 'sensors': return [name, { ...house, optional: true }, { key: 'measurement', label: 'Measurement' }, { key: 'unit', label: 'Unit' }]
    case 'incubators': return [name, { key: 'capacity', label: 'Capacity (eggs)', kind: 'number', min: 1 }]
    case 'flocks': return [
      name, house, species, { key: 'breedId', label: 'Breed', optional: true, choices: choices(data.breeds.filter(breed => breed.speciesId === draft.speciesId), draft.breedId) },
      ...[
        ['birds', 'Live birds'], ['age', 'Age (weeks)'], ['target', 'Daily egg target'],
        ['output', 'Opening daily egg count'], ['feed', 'Feed on hand (kg)'], ['reorderPoint', 'Feed reorder point (kg)'],
      ].map(([key, label]): Field => ({ key, label, kind: 'number' })),
    ]
    default: return [name]
  }
}

function describe(item: Item, data: Workspace) {
  if ('source' in item) return [sources.find(source => source.value === item.source)?.label, item.houseId && labelOf(data.houses, item.houseId)].filter(Boolean).join(' / ')
  if ('measurement' in item) return [item.measurement + ' (' + item.unit + ')', item.houseId && labelOf(data.houses, item.houseId)].filter(Boolean).join(' / ')
  if ('birds' in item) return [labelOf(data.houses, item.houseId), labelOf(data.species, item.speciesId), item.breedId && labelOf(data.breeds, item.breedId)].filter(Boolean).join(' / ')
  if ('speciesId' in item) return labelOf(data.species, item.speciesId)
  if ('capacity' in item) return item.capacity.toLocaleString() + ' eggs'
  return ''
}

export function WorkspaceSettings({ data, onSave, initialSection }: {
  data: Workspace; onSave: (data: Workspace) => void; initialSection?: Section
}) {
  const [section, setSection] = useState<Section>(initialSection ?? 'channels')
  const [editor, setEditor] = useState<{ item?: Item; draft: Draft } | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const current = sections.find(item => item.key === section)!

  function openEditor(item?: Item) {
    setFile(null)
    setError('')
    const draft = item ? Object.fromEntries(Object.entries(item).map(([key, value]) => [key, String(value)])) : { source: 'none' }
    setEditor({ item, draft })
  }

  function change(key: string, value: string) {
    if (!editor) return
    const draft = { ...editor.draft, [key]: value }
    if (key === 'speciesId' && section === 'flocks') draft.breedId = ''
    setEditor({ ...editor, draft })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || saving) return
    const { draft, item } = editor
    const inputs = fieldsFor(section, data, draft)
    const name = (draft.name ?? '').trim()
    const speciesId = draft.speciesId || ''
    const houseId = draft.houseId || ''
    for (const field of inputs) {
      const value = (draft[field.key] ?? '').trim()
      if ((!field.optional && !value) || (value && field.choices && !field.choices.some(option => option.value === value)) ||
        (field.kind === 'number' && (!Number.isSafeInteger(Number(value)) || Number(value) < (field.min ?? 0)))) {
        setError('Enter a valid value for ' + field.label.toLowerCase() + '.')
        return
      }
    }
    const sameName = data[section].some(row => row.id !== item?.id && row.name.toLowerCase() === name.toLowerCase() &&
      (section !== 'breeds' || ('speciesId' in row && row.speciesId === speciesId)))
    if (sameName) { setError('That name is already in use.'); return }
    if (section === 'breeds' && item && 'speciesId' in item && item.speciesId !== speciesId && data.flocks.some(row => row.breedId === item.id)) {
      setError('This breed is assigned to a flock. Add a breed under the other bird type instead.')
      return
    }

    const id = item?.id ?? crypto.randomUUID()
    const base = { id, name, archived: item?.archived }
    const existing = item && 'source' in item ? item : undefined
    let uploadedId = ''
    let next: Item = base
    setSaving(true)
    try {
      if (section === 'breeds') next = { ...base, speciesId }
      if (section === 'sensors') next = { ...base, houseId, measurement: draft.measurement.trim(), unit: draft.unit.trim() }
      if (section === 'incubators') next = { ...base, capacity: Number(draft.capacity) }
      if (section === 'flocks') next = {
        ...base, houseId, speciesId, breedId: draft.breedId || '', birds: Number(draft.birds),
        age: Number(draft.age), target: Number(draft.target), output: Number(draft.output),
        feed: Number(draft.feed), reorderPoint: Number(draft.reorderPoint),
      }
      if (section === 'channels') {
        const source = draft.source as CameraChannel['source']
        const url = source === 'url' ? draft.url.trim() : ''
        if (url) {
          const parsed = new URL(url)
          if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
            throw new Error('Use an HTTP or HTTPS video URL without embedded credentials.')
          }
        }
        let recordingId = ''
        let recordingName = ''
        if (source === 'recording') {
          recordingId = existing?.recordingId ?? ''
          recordingName = existing?.recordingName ?? ''
          if (file) {
            uploadedId = crypto.randomUUID()
            await saveRecording(uploadedId, file)
            recordingId = uploadedId
            recordingName = file.name
          }
          if (!recordingId) throw new Error('Choose a video file for this channel.')
        }
        next = { ...base, houseId, source, url, recordingId, recordingName }
      }
      onSave({ ...data, [section]: item ? data[section].map(row => row.id === id ? next : row) : [...data[section], next] })
      if (existing?.recordingId && 'recordingId' in next && existing.recordingId !== next.recordingId) {
        void removeRecording(existing.recordingId).catch(() => {})
      }
      setEditor(null)
    } catch (failure) {
      if (uploadedId) void removeRecording(uploadedId).catch(() => {})
      setError(failure instanceof Error ? failure.message : 'The workspace could not be saved.')
    } finally { setSaving(false) }
  }

  function toggleArchive(item: Item) {
    const inUse = section === 'houses' ? [...data.flocks, ...data.channels, ...data.sensors].some(row => !row.archived && row.houseId === item.id) :
      section === 'species' ? [...data.flocks, ...data.breeds].some(row => !row.archived && row.speciesId === item.id) :
      section === 'breeds' && data.flocks.some(row => !row.archived && row.breedId === item.id)
    if (!item.archived && inUse) {
      setError('This entry is in use. Reassign or archive its active entries first.')
      return
    }
    try {
      onSave({ ...data, [section]: data[section].map(row => row.id === item.id ? { ...row, archived: !row.archived } : row) })
      setEditor(null)
    } catch { setError('The workspace could not be saved.') }
  }

  return <div className="workspace-settings">
    <div className="page-heading"><div><h1>Workspace settings</h1><p className="farm-heading-note">Manage the reference data and sources used in this workspace.</p></div>
      <Button className="new-button" onClick={() => openEditor()}><PlusIcon /> Add {current.item}</Button>
    </div>
    <div className="segmented settings-tabs" aria-label="Settings sections">{sections.map(item =>
      <button key={item.key} aria-pressed={section === item.key} onClick={() => setSection(item.key)}>{item.label}</button>
    )}</div>
    <Card className="panel">
      <div className="panel-title"><h2>{current.label}</h2><span className="panel-date">{data[section].filter(item => !item.archived).length} active</span></div>
      {data[section].length ? <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Configuration</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Edit</span></TableHead></TableRow></TableHeader>
        <TableBody>{data[section].map(item => <TableRow key={item.id}>
          <TableCell className="strong">{item.name}</TableCell><TableCell>{describe(item, data) || '—'}</TableCell>
          <TableCell>{item.archived ? 'Archived' : 'Active'}</TableCell>
          <TableCell className="num"><Button variant="ghost" size="sm" aria-label={'Edit ' + item.name} onClick={() => openEditor(item)}>Edit</Button></TableCell>
        </TableRow>)}</TableBody></Table> : <p className="empty">Add a {current.item} to get started.</p>}
    </Card>
    <Dialog open={editor !== null} onOpenChange={open => { if (!open && !saving) setEditor(null) }}>
      {editor && <DialogContent className="farm-dialog">
        <DialogHeader><DialogTitle>{editor.item ? 'Edit ' : 'Add '}{current.item}</DialogTitle><DialogDescription>Settings are saved on this device.</DialogDescription></DialogHeader>
        <form onSubmit={save}>
          {fieldsFor(section, data, editor.draft).map(field => <div className="settings-field" key={field.key}>
            <label htmlFor={'setting-' + field.key}>{field.label}{field.optional ? ' (optional)' : ''}</label>
            {field.choices ? <select id={'setting-' + field.key} value={editor.draft[field.key] ?? ''} required={!field.optional} onChange={event => change(field.key, event.target.value)}>
              <option value="">{field.optional ? 'Unassigned' : 'Choose ' + field.label.toLowerCase()}</option>
              {field.choices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select> : <Input id={'setting-' + field.key} value={editor.draft[field.key] ?? ''} type={field.kind ?? 'text'}
              min={field.kind === 'number' ? field.min ?? 0 : undefined} maxLength={field.kind === 'url' ? 2048 : 100}
              required={!field.optional} onChange={event => change(field.key, event.target.value)} />}
          </div>)}
          {section === 'channels' && editor.draft.source === 'recording' && <div className="settings-field">
            <label htmlFor="channel-file">Recording file</label><Input id="channel-file" type="file" accept="video/*,.mkv" onChange={event => setFile(event.target.files?.[0] ?? null)} />
            {editor.draft.recordingName && <small>{editor.draft.recordingName}</small>}
          </div>}
          {section === 'channels' && editor.draft.source === 'url' && <p className="form-help">Use a browser-playable video URL that allows cross-origin access for screening.</p>}
          {error && <p className="entry-error" role="alert">{error}</p>}
          <div className="settings-form-actions">
            {editor.item && <Button type="button" variant="outline" disabled={saving} onClick={() => { if (editor.item) toggleArchive(editor.item) }}>{editor.item.archived ? 'Restore' : 'Archive'}</Button>}
            <Button type="submit" disabled={saving} className="new-button">{saving ? 'Saving…' : 'Save'}</Button>
          </div>
        </form>
      </DialogContent>}
    </Dialog>
  </div>
}

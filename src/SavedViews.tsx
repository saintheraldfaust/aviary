import { useState, type FormEvent } from 'react'
import { BookmarkSimpleIcon, TrashIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { dateRanges } from './farm'

const rangeLabel = (days: number) => dateRanges.find(range => range.days === days)?.label ?? 'Last 7 days'
export type View = { page: string; house: string; days: number; species?: string; chart: 'production' | 'financial' }
type SavedView = View & { name: string }
const storageKey = 'aviary-saved-views'

function readViews(): SavedView[] {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(stored) ? stored as SavedView[] : []
  } catch { return [] }
}

export function SavedViews({ current, onApply, houseName, speciesName }: { current: View; onApply: (view: View) => void; houseName: (id: string) => string; speciesName: (id: string) => string }) {
  const [open, setOpen] = useState(false)
  const [views, setViews] = useState(readViews)
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  function persist(next: SavedView[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setViews(next)
      setError('')
      return true
    } catch {
      setError('The app could not save your views on this device.')
      return false
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const label = name.trim()
    if (!label) {
      setError('Enter a name for this view.')
      return
    }
    if (views.some(view => view.name.toLowerCase() === label.toLowerCase())) {
      setError('A view already uses that name. Enter a different name.')
      return
    }
    if (persist([...views, { ...current, name: label }])) setName('')
  }

  return <Dialog open={open} onOpenChange={next => { setOpen(next); setError('') }}>
    <DialogTrigger asChild><Button variant="outline" className="view-button"><BookmarkSimpleIcon /> Saved views</Button></DialogTrigger>
    <DialogContent className="saved-views">
      <DialogTitle>Saved views</DialogTitle>
      <DialogDescription>Save the current page and filters for quick access.</DialogDescription>
      <form className="view-form" onSubmit={save}>
        <label htmlFor="view-name">View name</label>
        <div className="view-form-controls"><Input id="view-name" autoComplete="off" value={name} maxLength={48} onChange={event => setName(event.target.value)} placeholder={houseName(current.house) + ', ' + rangeLabel(current.days).toLowerCase()} /><Button type="submit" className="new-button">Save view</Button></div>
        <p>{current.page} / {houseName(current.house)} / {rangeLabel(current.days)}{current.species && current.species !== 'All species' ? ' / ' + speciesName(current.species) : ''}</p>
      </form>
      {error && <p className="entry-error" role="alert">{error}</p>}
      <div className="saved-view-list">
        {views.length === 0 && <p className="search-empty">Your saved views will appear here.</p>}
        {views.map(view => <div className="saved-view-row" key={view.name}>
          <button className="saved-view-link" onClick={() => { onApply(view); setOpen(false) }}><strong>{view.name}</strong><span>{view.page} / {houseName(view.house)} / {rangeLabel(view.days)}{view.species && view.species !== 'All species' ? ' / ' + speciesName(view.species) : ''}</span></button>
          <Button variant="ghost" size="icon-sm" aria-label={'Delete ' + view.name} onClick={() => persist(views.filter(item => item.name !== view.name))}><TrashIcon /></Button>
        </div>)}
      </div>
    </DialogContent>
  </Dialog>
}

import { useId, useState, type KeyboardEvent } from 'react'
import { ArrowElbowDownLeftIcon, MagnifyingGlassIcon } from '@phosphor-icons/react/ssr'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export type SearchItem = { id: string; title: string; detail: string; category: string; open: () => void }

export function QuickSearch({ items, onClose }: { items: SearchItem[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const listId = useId()
  const normalized = query.toLowerCase().trim()
  const terms = normalized.split(/\s+/).filter(Boolean)
  const matchPriority = ({ id, title }: SearchItem) => {
    if (!normalized) return 0
    if (id.toLowerCase() === normalized) return 2
    return title.toLowerCase().startsWith(normalized) ? 1 : 0
  }
  const results = items.filter(({ id, title, detail, category }) => {
    const searchable = [id, title, detail, category].join(' ').toLowerCase()
    return terms.every(term => searchable.includes(term))
  }).sort((a, b) => matchPriority(b) - matchPriority(a))
  const selected = results[selectedIndex]

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (!results.length) return
    if (event.key === 'Enter' && selected && !event.nativeEvent.isComposing) {
      event.preventDefault()
      selected.open()
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (selectedIndex + step + results.length) % results.length
      setSelectedIndex(next)
      document.getElementById(listId + '-' + next)?.scrollIntoView({ block: 'nearest' })
    }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="quick-search">
      <DialogTitle>Quick search</DialogTitle>
      <DialogDescription className="sr-only">Find a house, batch, exception, or transaction. Use arrow keys to move and Enter to open.</DialogDescription>
      <div className="search-field">
        <MagnifyingGlassIcon aria-hidden="true" />
        <Input value={query} aria-label="Search farm records" placeholder="House, batch or transaction reference"
          role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls={listId}
          aria-activedescendant={selected ? listId + '-' + selectedIndex : undefined}
          onChange={event => { setQuery(event.target.value); setSelectedIndex(0) }} onKeyDown={handleKey} />
      </div>
      <div id={listId} className="search-results" role="listbox" aria-label="Search results">
        {results.map((item, index) => <div key={item.id} id={listId + '-' + index} className="search-result" role="option" aria-selected={index === selectedIndex}
          onPointerMove={() => setSelectedIndex(index)} onMouseDown={event => event.preventDefault()} onClick={item.open}>
          <span><strong>{item.title}</strong><small>{item.detail}</small></span><span className="result-category">{item.category}</span>
        </div>)}
      </div>
      {!results.length && <p className="search-empty" role="status">No records match “{query.trim()}”.</p>}
      {results.length > 0 && <div className="search-hint"><ArrowElbowDownLeftIcon /> Open selected result</div>}
    </DialogContent>
  </Dialog>
}

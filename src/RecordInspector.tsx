import { useEffect, useRef } from 'react'
import { XIcon } from '@phosphor-icons/react/ssr'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { dailyRecords, number, type Activity, type Batch, type Collection, type Exception } from './farm'

export type RecordSelection = { kind: 'batch'; item: Batch } | { kind: 'exception'; item: Exception } | { kind: 'activity'; item: Activity }

export function RecordInspector({ record, collections, onClose }: {
  record: RecordSelection; collections: Collection[]; onClose: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { kind, item } = record
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [kind, item.id])

  return <aside className="record-inspector" aria-labelledby="inspector-title">
    <div className="inspector-top">
      <span>{kind === 'batch' ? 'Flock batch' : kind === 'exception' ? 'Exception' : 'Activity record'}</span>
      <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close record inspector"><XIcon /></Button>
    </div>
    <h2 id="inspector-title" ref={heading} tabIndex={-1}>{record.kind === 'batch' ? item.id : record.item.title}</h2>
    <p className="inspector-meta">{record.kind === 'batch' ? item.house + ' / ' + record.item.species + ' / ' + record.item.breed : item.id + ' / ' + item.house}</p>
    {record.kind === 'batch' && <dl className="summary-list">
      <div><dt>Age</dt><dd>{record.item.age} weeks</dd></div>
      <div><dt>Live birds</dt><dd>{number(record.item.birds)}</dd></div>
      <div><dt>Eggs today</dt><dd>{number(dailyRecords(item.house, 1, collections)[0].actual)}</dd></div>
      <div><dt>Daily target</dt><dd>{number(record.item.target)} eggs</dd></div>
      <div><dt>Feed on hand</dt><dd>{number(record.item.feed)} kg</dd></div>
    </dl>}
    {record.kind === 'exception' && <div className="inspector-exception">
      <div className="inspector-status"><Badge className={'status ' + (record.item.severity === 'Critical' ? 'red' : 'amber')}><span className="status-dot" />{record.item.severity}</Badge><time>{record.item.time} WAT</time></div>
      <p>{record.item.detail}</p>
      <h3>What to check</h3><p>{record.item.action}</p>
    </div>}
    {record.kind === 'activity' && <dl className="summary-list">
      <div><dt>Recorded by</dt><dd>{record.item.staff}</dd></div>
      <div><dt>Time</dt><dd>{record.item.time} WAT</dd></div>
    </dl>}
  </aside>
}

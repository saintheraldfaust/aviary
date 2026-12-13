import { useState } from 'react'
import { PulseIcon, SquaresFourIcon, VideoCameraIcon } from '@phosphor-icons/react/ssr'
import { CctvWorkspace } from './CctvWorkspace'
import { SensorSummary, SensorWorkspace } from './SensorWorkspace'
import type { Workspace } from './workspace'
import './MonitoringWorkspace.css'

const views = [
  { id: 'combined', label: 'Combined', icon: SquaresFourIcon },
  { id: 'cameras', label: 'Cameras', icon: VideoCameraIcon },
  { id: 'sensors', label: 'Sensors', icon: PulseIcon },
] as const

type MonitoringView = typeof views[number]['id']

export function MonitoringWorkspace({ workspace, onOpenRecord, onSettings }: {
  workspace: Workspace
  onOpenRecord: (reference: string) => void
  onSettings: (section: keyof Workspace) => void
}) {
  const [view, setView] = useState<MonitoringView>('combined')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [sampleSensors, setSampleSensors] = useState(() => !workspace.sensors.some(sensor => !sensor.archived))

  function selectView(next: MonitoringView) {
    if (next !== view) setArchiveOpen(false)
    setView(next)
  }

  function openSample(open: boolean) {
    if (open) setView('cameras')
    setArchiveOpen(open)
  }

  return <div className="monitor-workspace">
    <div className="page-heading monitor-heading"><h1>Monitoring</h1></div>
    <div className="monitor-views" role="group" aria-label="Monitoring view">
      {views.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={view === id}
        onClick={() => selectView(id)}><Icon aria-hidden="true" />{label}</button>)}
    </div>
    {view === 'sensors'
      ? <SensorWorkspace data={workspace} sample={sampleSensors} onSourceChange={setSampleSensors} onSettings={() => onSettings('sensors')} />
      : <CctvWorkspace workspace={workspace} onOpenRecord={onOpenRecord} onSettings={() => onSettings('channels')}
          archiveOpen={archiveOpen} onArchiveChange={openSample}
          sensorRail={view === 'combined' ? houseId => <SensorSummary data={workspace} sample={sampleSensors} houseId={houseId}
            onOpen={() => selectView('sensors')} /> : undefined} />}
  </div>
}

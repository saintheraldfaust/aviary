import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import {
  EggIcon as Egg, HeartbeatIcon as HeartPulse, SquaresFourIcon as LayoutDashboard, ListChecksIcon as ListChecks,
  EggCrackIcon, GearSixIcon, PulseIcon, SidebarSimpleIcon, VideoCameraIcon, ShieldCheckIcon as ShieldCheck, ShoppingCartIcon as ShoppingCart,
  WalletIcon as Wallet, WarehouseIcon as Warehouse, GrainsIcon as Wheat,
} from '@phosphor-icons/react/ssr'

const navigation = [
  { group: 'Farm operations', items: [
    { name: 'Overview', icon: LayoutDashboard }, { name: 'Flock & houses', icon: Warehouse },
    { name: 'Egg production', icon: Egg }, { name: 'Hatchery', icon: EggCrackIcon }, { name: 'Feed & inventory', icon: Wheat }, { name: 'Flock health', icon: HeartPulse },
  ] },
  { group: 'Business', items: [
    { name: 'Sales & dispatch', icon: ShoppingCart }, { name: 'Finance', icon: Wallet },
    { name: 'Reconciliation', icon: ListChecks }, { name: 'CCTV intelligence', icon: VideoCameraIcon }, { name: 'Sensor telemetry', icon: PulseIcon }, { name: 'Staff activity', icon: ShieldCheck }, { name: 'Workspace settings', icon: GearSixIcon },
  ] },
]

const widthKey = 'aviary-sidebar-width'
const collapsedKey = 'aviary-sidebar-collapsed'
const defaultWidth = 196
const minWidth = 168
const maxWidth = 320

function readPreference(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* Preferences remain available for the session. */ }
}

function clampWidth(width: number) {
  return Math.min(maxWidth, Math.max(minWidth, Math.round(width)))
}

type SidebarProps = { page: string; exceptions: number; userName: string; onNavigate: (page: string) => void }

export function Sidebar({ page, exceptions, userName, onNavigate }: SidebarProps) {
  const [width, setWidth] = useState(() => {
    const saved = Number(readPreference(widthKey))
    return saved >= minWidth && saved <= maxWidth ? saved : defaultWidth
  })
  const [collapsed, setCollapsed] = useState(() => {
    const saved = readPreference(collapsedKey)
    return saved === null ? window.matchMedia('(max-width: 620px)').matches : saved === 'true'
  })
  const drag = useRef<{ pointerId: number; x: number; initialWidth: number } | null>(null)
  const [resizing, setResizing] = useState(false)

  function toggleSidebar() {
    setCollapsed(!collapsed)
    savePreference(collapsedKey, String(!collapsed))
  }

  function saveWidth(nextWidth: number) {
    const bounded = clampWidth(nextWidth)
    setWidth(bounded)
    savePreference(widthKey, String(bounded))
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return
    drag.current = { pointerId: event.pointerId, x: event.clientX, initialWidth: width }
    event.currentTarget.setPointerCapture(event.pointerId)
    setResizing(true)
  }

  function dragWidth(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (start?.pointerId === event.pointerId) return start.initialWidth + event.clientX - start.x
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const nextWidth = dragWidth(event)
    if (nextWidth !== undefined) setWidth(clampWidth(nextWidth))
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const nextWidth = dragWidth(event)
    if (nextWidth === undefined) return
    drag.current = null
    setResizing(false)
    saveWidth(nextWidth)
  }

  function cancelDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (start?.pointerId !== event.pointerId) return
    drag.current = null
    setResizing(false)
    setWidth(start.initialWidth)
  }

  function resizeWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const sizes: Record<string, number> = { ArrowLeft: width - 12, ArrowRight: width + 12, Home: minWidth, End: maxWidth }
    const nextWidth = sizes[event.key]
    if (nextWidth === undefined) return
    event.preventDefault()
    saveWidth(nextWidth)
  }

  return <aside id="aviary-sidebar" className={collapsed ? 'sidebar is-collapsed' : 'sidebar'} data-resizing={resizing || undefined} style={{ '--sidebar-width': width + 'px' } as CSSProperties}>
    <div className="brand">
      <span className="wordmark">Aviary</span>
      <button className="sidebar-toggle" type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="aviary-sidebar-nav" onClick={toggleSidebar}><SidebarSimpleIcon weight={collapsed ? 'regular' : 'fill'} /></button>
    </div>
    <nav id="aviary-sidebar-nav" aria-label="Main navigation">
      {navigation.map(group => <div className="nav-group" key={group.group}>
        <p>{group.group}</p>
        {group.items.map(({ name, icon: Icon }) => <button key={name} className={page === name ? 'nav-item active' : 'nav-item'} onClick={() => onNavigate(name)} aria-label={name} title={collapsed ? name : undefined} aria-current={page === name ? 'page' : undefined}>
          <Icon aria-hidden="true" /><span>{name}</span>{name === 'Reconciliation' && <small>{exceptions}</small>}
        </button>)}
      </div>)}
    </nav>
    <div className="sidebar-bottom">
      <div className="sync"><i /><div><strong>Local demo</strong><small>Simulated sync, 09:15 WAT</small></div></div>
      <div className="profile"><strong>{userName}</strong><small>Farm manager</small></div>
    </div>
    {!collapsed && <div className="sidebar-resize" role="separator" tabIndex={0} aria-label="Resize sidebar" aria-orientation="vertical" aria-controls="aviary-sidebar" aria-valuemin={minWidth} aria-valuemax={maxWidth} aria-valuenow={width} aria-valuetext={width + ' pixels'}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishDrag} onLostPointerCapture={cancelDrag}
      onKeyDown={resizeWithKeyboard} onDoubleClick={() => saveWidth(defaultWidth)} title="Drag to resize sidebar" />}
  </aside>
}

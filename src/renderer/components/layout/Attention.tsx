import { Bell, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Account } from '../../../shared/schemas'
import { api } from '../../api/nakoda'
import { agentLabel } from '../../lib/agent-models'
import { notificationFor } from '../../lib/notify'
import { isWarningStale } from '../../lib/usage'
import { useAppEvents } from '../../store/events'
import { useRouter } from '../../store/router'
import { useWorkspaces } from '../../store/workspaces'
import { NavRow } from './Sidebar'

/** Browser notifications for workspaces that need you while the tab is hidden (AC-N2). */
export function WorkspaceNotifier() {
  const navigate = useRouter((s) => s.navigate)
  useAppEvents((e) => {
    if (e.type !== 'workspace.status' || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const ws = useWorkspaces.getState().workspaces.find((w) => w.id === e.workspaceId)
    const body = notificationFor(e.status, document.hidden, ws?.agent ? agentLabel(ws.agent.agent) : undefined)
    if (!body) return
    const n = new Notification(`Nakoda · ${ws?.name ?? 'workspace'}`, { body, tag: e.workspaceId })
    n.addEventListener('click', () => {
      window.focus()
      navigate({ name: 'workspace', id: e.workspaceId })
    })
  })
  return null
}

export function EnableNotifications() {
  const [permission, setPermission] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission)
  if (permission !== 'default') return null
  return (
    <NavRow icon={<Bell />} label="Enable notifications" onClick={() => void Notification.requestPermission().then(setPermission)} />
  )
}

/** "2 working · 1 needs you" above the workspace list. */
export function WorkingCount() {
  const workspaces = useWorkspaces((s) => s.workspaces)
  const working = workspaces.filter((w) => w.status === 'working').length
  const waiting = workspaces.filter((w) => w.status === 'needs_approval').length
  if (!working && !waiting) return null
  return (
    <div className="text-xs text-muted-foreground">
      {working > 0 && <span className="text-info">{working} working</span>}
      {working > 0 && waiting > 0 && ' · '}
      {waiting > 0 && <span className="text-warning">{waiting} need you</span>}
    </div>
  )
}

/** Accounts that hit a usage limit (or have a login problem) (AC-N3). */
export function AccountWarnings() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const navigate = useRouter((s) => s.navigate)
  const load = () => api.listAccounts().then(setAccounts, () => setAccounts([]))
  useEffect(() => {
    void load()
  }, [])
  useAppEvents((e) => {
    if (e.type === 'account.warning') void load()
  })
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const warned = accounts.filter((a) => a.warning && !isWarningStale(a, now))
  if (warned.length === 0) return null
  return (
    <div className="space-y-1 px-2 pb-2">
      {warned.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => navigate({ name: 'settings', section: 'accounts' })}
          className="flex w-full items-start gap-1.5 rounded-md bg-warning/10 px-2 py-1.5 text-left text-xs text-warning"
        >
          <TriangleAlert size={12} className="mt-0.5 shrink-0" />
          <span>
            {agentLabel(a.agent)} · {a.label}: {a.warning}
          </span>
        </button>
      ))}
    </div>
  )
}

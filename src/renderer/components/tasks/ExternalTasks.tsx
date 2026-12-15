import { ChevronRight, RefreshCw } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { type Connector, type ExternalPage, type ExternalTicket, HELIX_STATUSES, HELIX_SUBTASK_STATUSES, type Iteration, statusCategory } from '../../../shared/connectors'
import type { TaskDefaults } from '../../../shared/schemas'
import { type BoardColumn, COLUMN_LABELS } from '../../../shared/tasks'
import { api } from '../../api/nakoda'
import { cn } from '../../lib/cn'
import { errorText } from '../../lib/errors'
import { resolveIteration } from '../../lib/task-defaults'
import { statusLabel } from '../../lib/tasks-tabs'
import { useAppEvents } from '../../store/events'
import { useRouter } from '../../store/router'
import { toast } from '../../store/toast'
import { useWorkspaces } from '../../store/workspaces'
import { Button } from '@/components/ui/button'
import { Notice } from '../ui/Field'
import { Select } from '../ui/SelectInput'
import { WorkspaceLink } from '../workspace/WorkspaceLink'
import { TicketMenu } from './TicketMenu'

const ALL = 'all'

/** Types that can have child tickets in Helix (subtasks, defects). */
const PARENT_TYPES = new Set(['story', 'task', 'epic', 'tech_improvement'])

/** A ticket already copied to our board: its card, and the workspace working on it (if any). */
type OnBoard = { taskId: string; workspaceId: string | null; column: BoardColumn }

type RowActions = {
  onBoard: Map<string, OnBoard>
  copying: string | null
  onTransfer: (key: string) => void
  onShowBoard: (taskId: string) => void
}

function Row({ t, child, actions, toggle, connectorId, onChanged }: { t: ExternalTicket; child?: boolean; actions: RowActions; toggle?: ReactNode; connectorId: string; onChanged?: () => void }) {
  const boardTask = actions.onBoard.get(t.key)
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 pr-3', child ? 'pl-10' : 'pl-3')}>
      <span className="flex w-24 shrink-0 items-center gap-1 font-mono text-xs text-muted-foreground">
        {toggle}
        {t.key}
      </span>
      <span className="min-w-[12rem] flex-1 basis-48">
        <span className="block truncate text-sm text-foreground">{t.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{[t.parent ? `in ${t.parent.key} · ${t.parent.title}` : null, child ? t.type : null, t.board, t.iteration, t.assignee].filter(Boolean).join(' · ')}</span>
      </span>
      <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium', t.kind === 'defect' ? 'bg-destructive/15 text-red-200' : 'bg-secondary text-foreground/70')}>{t.kind === 'defect' ? 'Defect' : 'Task'}</span>
      <span className="w-28 shrink-0 truncate text-xs text-foreground/70" title="Helix status">{statusLabel(t.status)}</span>
      <span className="w-16 shrink-0 truncate text-xs text-muted-foreground">{t.priority ?? ''}</span>
      {boardTask ? (
        <span className="w-24 shrink-0 space-y-0.5">
          <button type="button" onClick={() => actions.onShowBoard(boardTask.taskId)} className="block text-left text-xs text-success hover:underline" title="Show on the board">
            On board
          </button>
          <span className="block text-xs text-foreground/70" title="Nakoda board status">{COLUMN_LABELS[boardTask.column]}</span>
          <WorkspaceLink workspaceId={boardTask.workspaceId} />
        </span>
      ) : (
        <Button variant="secondary" className="w-24" disabled={actions.copying === t.key} onClick={() => actions.onTransfer(t.key)}>
          {actions.copying === t.key ? 'Copying…' : 'Transfer'}
        </Button>
      )}
      <TicketMenu ticket={{ source: 'helix', key: t.key, url: t.url, kind: t.kind, type: t.type }} connectorId={connectorId} onDone={onChanged} />
    </div>
  )
}

/**
 * One ticket, and for a story / task its subtasks on demand. Helix search never returns subtasks,
 * so they are read from the parent when you open it. Subtasks have their own workflow
 * (open / in progress / done), so they get their own filter, matched on Helix's status category.
 */
function TicketItem({ ticket, connectorId, status, ...actions }: { ticket: ExternalTicket; connectorId: string; status: string | null } & RowActions) {
  const [open, setOpen] = useState(false)
  const [children, setChildren] = useState<ExternalTicket[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canHaveChildren = PARENT_TYPES.has(ticket.type)
  const toggle = () => {
    setOpen((o) => !o)
    if (children === null) api.ticketChildren(connectorId, ticket.key).then(setChildren, (e: unknown) => setError(errorText(e)))
  }
  // After subtasks were added (or a ticket changed) the list that was read is out of date.
  const changed = () => {
    if (children !== null) api.ticketChildren(connectorId, ticket.key).then(setChildren, (e: unknown) => setError(errorText(e)))
  }
  const group = HELIX_SUBTASK_STATUSES.find((s) => s.status === status)
  const shown = children?.filter((c) => !group || statusCategory(c) === group.category) ?? []
  return (
    <li data-testid="external-item">
      <Row
        t={ticket}
        actions={actions}
        connectorId={connectorId}
        onChanged={changed}
        toggle={
          canHaveChildren ? (
            <button type="button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} subtasks of ${ticket.key}`} onClick={toggle} className="rounded p-0.5 hover:bg-secondary hover:text-foreground">
              <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
            </button>
          ) : (
            <span className="w-[18px]" />
          )
        }
      />
      {open && (
        <div className="border-t border-border/60 bg-secondary/20" data-testid="subtasks">
          {error && <p className="py-2 pl-10 text-xs text-red-300">{error}</p>}
          {!error && children === null && <p className="py-2 pl-10 text-xs text-muted-foreground">Loading subtasks…</p>}
          {children && shown.length === 0 && (
            <p className="py-2 pl-10 text-xs text-muted-foreground">{children.length === 0 ? 'No subtasks.' : `No ${group?.label.toLowerCase() ?? ''} subtasks (${children.length} in total).`}</p>
          )}
          {shown.map((c) => (
            <Row key={c.key} t={c} child actions={actions} connectorId={connectorId} onChanged={changed} />
          ))}
        </div>
      )}
    </li>
  )
}

/** Read-only list of the tickets in an outside system (Helix). Transfer copies one to our board; nothing is written back. */
export function ExternalTasks() {
  const navigate = useRouter((s) => s.navigate)
  const [connectors, setConnectors] = useState<Connector[] | null>(null)
  const [connectorId, setConnectorId] = useState('')
  const [boards, setBoards] = useState<{ id: number; name: string }[]>([])
  const [iterations, setIterations] = useState<Iteration[]>([])
  const [boardId, setBoardId] = useState(ALL)
  const [iterationId, setIterationId] = useState(ALL)
  const [status, setStatus] = useState(ALL)
  // Subtasks often differ from their story, so they filter on their own (in the browser; Helix cannot).
  const [subStatus, setSubStatus] = useState(ALL)
  const [scope, setScope] = useState<'mine' | 'everyone'>('mine')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ExternalPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [nonce, setNonce] = useState(0)
  // Settings → Tasks: start from the saved filters. The page waits for them so it does not load twice.
  const [ready, setReady] = useState(false)
  const wantIteration = useRef<TaskDefaults['iteration'] | undefined>(undefined)
  // Tickets already copied to our board (matched by key), and the one being copied now.
  const [onBoard, setOnBoard] = useState<Map<string, OnBoard>>(new Map())
  const [copying, setCopying] = useState<string | null>(null)
  // Subtasks assigned to you: Helix search cannot find them, so they are read through every parent in
  // the chosen iteration (whoever the parent belongs to). Only with an iteration, to keep it bounded.
  const [mySubtasks, setMySubtasks] = useState<ExternalTicket[] | null>(null)
  const [subError, setSubError] = useState<string | null>(null)

  useEffect(() => {
    api.listConnectors().then(
      (list) => {
        setConnectors(list)
        setConnectorId((cur) => cur || list[0]?.id || '')
      },
      (e: unknown) => setError(errorText(e)),
    )
  }, [])

  useEffect(() => {
    api.getSettings().then(
      ({ taskDefaults: d }) => {
        setScope(d.scope)
        setStatus(d.status ?? ALL)
        setSubStatus(d.subStatus ?? ALL)
        if (d.boardId !== null) {
          setBoardId(String(d.boardId))
          // The iteration can only be resolved once the board's iterations are read.
          if (d.iteration !== null) {
            wantIteration.current = d.iteration
            return
          }
        }
        setReady(true)
      },
      () => setReady(true),
    )
  }, [])

  const loadOnBoard = useCallback(() => {
    api.listTasks().then((tasks) => setOnBoard(new Map(tasks.filter((t) => t.externalId).map((t) => [
      t.externalId as string,
      { taskId: t.id, workspaceId: t.workspaceId, column: t.column },
    ] as const))), () => {})
  }, [])
  const loadWorkspaces = useWorkspaces((st) => st.load)
  useEffect(() => {
    loadOnBoard()
    void loadWorkspaces()
  }, [loadOnBoard, loadWorkspaces])
  // A ticket was assigned, moved or unassigned (here or in another tab): the workspace link follows.
  useAppEvents((e) => {
    if (e.type === 'tasks.changed') loadOnBoard()
  })

  const transfer = async (key: string) => {
    setCopying(key)
    try {
      const task = await api.transferTicket(connectorId, key)
      setOnBoard((cur) => new Map(cur).set(key, { taskId: task.id, workspaceId: task.workspaceId, column: task.column }))
      toast.success(`${key} is on your board`)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setCopying(null)
    }
  }

  useEffect(() => {
    if (!connectorId) return
    api.connectorBoards(connectorId).then(
      (list) => {
        setBoards(list)
        // A saved default board that no longer exists falls back to all boards.
        setBoardId((cur) => (cur === ALL || list.some((b) => String(b.id) === cur) ? cur : ALL))
      },
      () => setBoards([]),
    )
  }, [connectorId])

  // Iterations belong to a board, so they only appear once a board is chosen.
  useEffect(() => {
    setIterationId(ALL)
    setIterations([])
    if (!connectorId || boardId === ALL) return
    api
      .connectorIterations(connectorId, Number(boardId))
      .then(
        (list) => {
          setIterations(list)
          const want = wantIteration.current
          if (want === undefined) return
          const id = resolveIteration(list, want)
          if (id !== null) setIterationId(String(id))
        },
        () => setIterations([]),
      )
      .finally(() => {
        if (wantIteration.current !== undefined) {
          wantIteration.current = undefined
          setReady(true)
        }
      })
  }, [connectorId, boardId])

  useEffect(() => {
    if (!connectorId || !ready) return
    let current = true
    setLoading(true)
    api
      .externalTickets(
        connectorId,
        { page, boardId: boardId === ALL ? undefined : Number(boardId), iterationId: iterationId === ALL ? undefined : Number(iterationId), mine: scope === 'mine', statuses: status === ALL ? undefined : [status] },
        nonce > 0,
      )
      .then(
        (d) => {
          if (!current) return
          setData(d)
          setError(null)
        },
        (e: unknown) => {
          if (!current) return
          setData(null)
          setError(errorText(e))
        },
      )
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
  }, [connectorId, page, boardId, iterationId, scope, status, nonce, ready])

  useEffect(() => {
    setMySubtasks(null)
    setSubError(null)
    if (!connectorId || !ready || scope !== 'mine' || iterationId === ALL) return
    let current = true
    api.mySubtasks(connectorId, { boardId: boardId === ALL ? undefined : Number(boardId), iterationId: Number(iterationId) }, nonce > 0).then(
      (items) => current && setMySubtasks(items),
      (e: unknown) => current && setSubError(errorText(e)),
    )
    return () => {
      current = false
    }
  }, [connectorId, scope, boardId, iterationId, nonce, ready])

  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }

  if (connectors && connectors.length === 0) {
    return (
      <div className="space-y-3 rounded-md border border-dashed border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">No task source is connected yet.</p>
        <Button variant="secondary" onClick={() => navigate({ name: 'settings', section: 'connectors' })}>Connect Helix</Button>
      </div>
    )
  }

  const subGroup = HELIX_SUBTASK_STATUSES.find((s) => s.status === subStatus)
  const myShown = mySubtasks?.filter((c) => !subGroup || statusCategory(c) === subGroup.category) ?? []
  const actions: RowActions = { onBoard, copying, onTransfer: (key) => void transfer(key), onShowBoard: (task) => navigate({ name: 'tasks', tab: 'board', task }) }
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {connectors && connectors.length > 1 && (
          <Select aria-label="Connection" className="w-44" value={connectorId} onValueChange={filter(setConnectorId)} options={connectors.map((c) => ({ value: c.id, label: c.label }))} />
        )}
        <Select aria-label="Whose tickets" className="w-40" value={scope} onValueChange={filter((v: string) => setScope(v === 'everyone' ? 'everyone' : 'mine'))} options={[{ value: 'mine', label: 'Assigned to me' }, { value: 'everyone', label: 'Everyone' }]} />
        <Select aria-label="Board" className="w-44" value={boardId} onValueChange={filter(setBoardId)} options={[{ value: ALL, label: 'All boards' }, ...boards.map((b) => ({ value: String(b.id), label: b.name }))]} />
        {boardId !== ALL && (
          <Select aria-label="Iteration" className="w-44" value={iterationId} onValueChange={filter(setIterationId)} options={[{ value: ALL, label: 'All iterations' }, ...iterations.map((i) => ({ value: String(i.id), label: i.name }))]} />
        )}
        <Select aria-label="Status" className="w-44" value={status} onValueChange={filter(setStatus)} options={[{ value: ALL, label: 'All statuses' }, ...HELIX_STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))]} />
        <Select aria-label="Subtask status" className="w-48" value={subStatus} onValueChange={setSubStatus} options={[{ value: ALL, label: 'All subtask statuses' }, ...HELIX_SUBTASK_STATUSES.map((s) => ({ value: s.status, label: `Subtasks: ${s.label}` }))]} />
        <Button variant="ghost" aria-label="Refresh" title="Refresh" disabled={loading} onClick={() => setNonce((n) => n + 1)}>
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">{data ? `${data.total} ticket${data.total === 1 ? '' : 's'}` : ''}</span>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {data && data.items.length === 0 && <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No tickets match.</div>}
      {data && data.items.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border" data-testid="external-list">
          {data.items.map((t) => (
            <TicketItem
              key={t.key}
              ticket={t}
              connectorId={connectorId}
              status={subStatus === ALL ? null : subStatus}
              {...actions}
            />
          ))}
        </ul>
      )}
      {data && lastPage > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <Button variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            Page {data.page} of {lastPage}
          </span>
          <Button variant="secondary" disabled={page >= lastPage || loading} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      {scope === 'mine' && iterationId === ALL && <p className="text-xs text-muted-foreground">Pick a board and an iteration to also see the subtasks assigned to you (Helix only finds them through their story).</p>}
      {scope === 'mine' && iterationId !== ALL && (
        <section className="space-y-2" data-testid="my-subtasks">
          <h3 className="text-xs font-medium text-muted-foreground">
            Subtasks assigned to you{mySubtasks ? ` · ${subGroup ? `${myShown.length} of ` : ''}${mySubtasks.length}` : ''}
          </h3>
          {subError && <Notice tone="error">{subError}</Notice>}
          {!subError && mySubtasks === null && <p className="text-xs text-muted-foreground">Looking through the stories in this iteration…</p>}
          {mySubtasks && myShown.length === 0 && (
            <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              {mySubtasks.length === 0 ? 'No subtasks assigned to you in this iteration.' : `No ${subGroup?.label.toLowerCase() ?? ''} subtasks assigned to you.`}
            </div>
          )}
          {myShown.length > 0 && (
            <ul className="divide-y divide-border rounded-md border border-border">
              {myShown.map((t) => (
                <li key={t.key} data-testid="my-subtask">
                  <Row t={t} actions={actions} connectorId={connectorId} toggle={<span className="w-[18px]" />} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

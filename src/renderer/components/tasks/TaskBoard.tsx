import { Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Workflow } from '../../../shared/schemas'
import { checkReady } from '../../../shared/readiness'
import { BOARD_COLUMNS, COLUMN_LABELS, type BoardColumn, type Task } from '../../../shared/tasks'
import { api } from '../../api/nakoda'
import { cn } from '../../lib/cn'
import { errorText } from '../../lib/errors'
import { groupByColumn } from '../../lib/tasks-board'
import { useAppEvents } from '../../store/events'
import { useWorkspaces } from '../../store/workspaces'
import { Button } from '@/components/ui/button'
import { Notice } from '../ui/Field'
import { WorkspaceLink } from '../workspace/WorkspaceLink'
import { AssignModal } from './AssignModal'
import { TicketMenu } from './TicketMenu'
import { TaskModal } from './TaskModal'

type Dialog = { kind: 'edit'; task?: Task } | { kind: 'assign'; task: Task } | null

function Card({ task, workflows, flash, onOpen }: { task: Task; workflows: Workflow[]; flash: boolean; onOpen: () => void }) {
  const missing = checkReady(task, workflows.find((w) => w.id === task.workflowId)?.fields)
  // Ready / Missing only matters while the ticket still waits for a workspace.
  const showReadiness = task.column === 'backlog' && !task.workspaceId
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      id={`task-${task.id}`}
      data-testid="task-card"
      onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className={cn('cursor-pointer space-y-1.5 rounded-md border border-border bg-card p-3 text-left transition-shadow hover:border-ring/60', flash && 'border-ring ring-2 ring-ring')}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-sm text-foreground">{task.title}</div>
        <TicketMenu ticket={{ source: task.source, key: task.externalId, url: task.externalUrl, kind: task.kind }} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {task.kind === 'defect' && <span className="rounded bg-destructive/15 px-1.5 py-0.5 font-medium text-red-200">Defect</span>}
        {task.priority && <span className="rounded bg-secondary px-1.5 py-0.5 text-foreground/70">{task.priority}</span>}
        {task.source !== 'manual' && <span className="rounded bg-secondary px-1.5 py-0.5 text-foreground/70">{task.externalId ?? task.source}</span>}
        {showReadiness &&
          (missing.length === 0 ? (
            <span className="rounded bg-success/15 px-1.5 py-0.5 font-medium text-success">Ready</span>
          ) : (
            <span className="rounded bg-warning/15 px-1.5 py-0.5 font-medium text-warning">Missing: {missing.join(', ')}</span>
          ))}
      </div>
      <WorkspaceLink workspaceId={task.workspaceId} />
    </div>
  )
}

/** Our own kanban: four columns, drag a card to change its column. Status is ours; nothing is written back to a source. */
export function TaskBoard({ focusTask }: { focusTask?: string }) {
  const load = useWorkspaces((s) => s.load)
  const [tasks, setTasks] = useState<Task[]>([])
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [over, setOver] = useState<BoardColumn | null>(null)

  const refresh = useCallback(() => api.listTasks().then(setTasks, (e: unknown) => setError(errorText(e))), [])
  useEffect(() => {
    void load()
    void refresh()
    api.listWorkflows().then(setWorkflows, () => setWorkflows([]))
  }, [load, refresh])

  const drop = async (column: BoardColumn, id: string) => {
    setOver(null)
    const task = tasks.find((t) => t.id === id)
    if (!task || task.column === column) return
    setTasks((cur) => cur.map((t) => (t.id === id ? { ...t, column } : t)))
    try {
      await api.moveTask(id, column)
      setError(null)
      // A workspace follows its ticket's column, so the sidebar needs the new state.
      void load()
    } catch (e) {
      setError(errorText(e))
    }
    void refresh()
  }

  // The workspace panel can move a ticket too; so can another tab.
  useAppEvents((e) => {
    if (e.type === 'tasks.changed') void refresh()
  })

  // Coming from a workspace ("Show on board"): scroll to the card and flash it, once per visit.
  const [flash, setFlash] = useState<string | null>(null)
  const focused = useRef<string | null>(null)
  useEffect(() => {
    if (!focusTask || focused.current === focusTask || !tasks.some((t) => t.id === focusTask)) return
    focused.current = focusTask
    document.getElementById(`task-${focusTask}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setFlash(focusTask)
    const timer = setTimeout(() => setFlash(null), 2500)
    return () => clearTimeout(timer)
  }, [focusTask, tasks])

  const groups = groupByColumn(tasks)
  const current = dialog && dialog.kind === 'edit' && dialog.task ? (tasks.find((t) => t.id === dialog.task?.id) ?? dialog.task) : undefined
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="default" onClick={() => setDialog({ kind: 'edit' })}>
          <Plus className="size-4" /> New ticket
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid grid-cols-4 gap-3">
        {BOARD_COLUMNS.map((column) => (
          <section
            key={column}
            aria-label={COLUMN_LABELS[column]}
            data-testid={`column-${column}`}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(column)
            }}
            onDragLeave={() => setOver((c) => (c === column ? null : c))}
            onDrop={(e) => {
              e.preventDefault()
              void drop(column, e.dataTransfer.getData('text/plain'))
            }}
            className={cn('min-h-48 space-y-2 rounded-lg border border-border bg-secondary/30 p-2', over === column && 'border-ring bg-secondary/60')}
          >
            <header className="flex items-center justify-between px-1 text-xs font-semibold text-muted-foreground">
              <span>{COLUMN_LABELS[column]}</span>
              <span>{groups[column].length}</span>
            </header>
            {groups[column].map((t) => (
              <Card key={t.id} task={t} workflows={workflows} flash={flash === t.id} onOpen={() => setDialog({ kind: 'edit', task: t })} />
            ))}
          </section>
        ))}
      </div>
      {dialog?.kind === 'edit' && (
        <TaskModal
          key={current?.id ?? 'new'}
          task={current}
          workflows={workflows}
          onClose={() => setDialog(null)}
          onChanged={() => void refresh()}
          onAssign={(t) => setDialog({ kind: 'assign', task: t })}
        />
      )}
      {dialog?.kind === 'assign' && (
        <AssignModal
          task={tasks.find((t) => t.id === dialog.task.id) ?? dialog.task}
          tasks={tasks}
          workflows={workflows}
          onClose={() => setDialog(null)}
          onChanged={() => {
            void refresh()
            void load()
          }}
        />
      )}
    </div>
  )
}

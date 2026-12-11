import { Check, ChevronRight, Copy, ExternalLink, FileText, ListChecks, PanelRight, Pencil } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { resolveDocPath } from '../../shared/doc-paths'
import { type GitProvider, GIT_PROVIDERS, providerForOrigin } from '../../shared/git-providers'
import type { MergeRequestStatus } from '../../shared/merge-request'
import { type DocNodeT, LIFECYCLES, LIFECYCLE_LABEL, type Lifecycle, type Settings, type Workflow, type Workspace, isFinished } from '../../shared/schemas'
import type { Task } from '../../shared/tasks'
import { useRouter } from '../store/router'
import { useWorkspaces } from '../store/workspaces'
import { api } from '../api/nakoda'
import { ArchiveButton } from '../components/workspace/ArchiveButton'
import { EditWorkspaceModal } from '../components/workspace/EditWorkspaceModal'
import { LifecycleBadge } from '../components/workspace/LifecycleBadge'
import { STATUS_LABEL, StatusDot } from '../components/workspace/StatusDot'
import { TicketMenu } from '../components/tasks/TicketMenu'
import { CollapsiblePanel } from '../components/ui/CollapsiblePanel'
import { Notice } from '../components/ui/Field'
import { Select } from '../components/ui/SelectInput'
import { cn } from '../lib/cn'
import { errorText } from '../lib/errors'
import { docFiles } from '../lib/docs-folders'
import { hasPref, readPref, writePref } from '../lib/local-pref'
import { routePath } from '../lib/route'
import { useAppEvents } from '../store/events'

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      title={copied ? 'Copied' : 'Copy'}
      onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true))}
      className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
    >
      {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
    </button>
  )
}

/**
 * One topic per row: the name on top, the full value below (wrapped, never cut off) and a copy button,
 * so a long PRD / Figma link or doc path can be read and copied whole.
 */
function DetailRow({ label, value, copy, open, note, created }: { label: string; value: string; copy?: string; open?: ReactNode; note?: ReactNode; created?: boolean }) {
  const isUrl = /^https?:\/\//.test(value)
  return (
    <div className="rounded-md border border-border/60 bg-background/40 px-2.5 py-1.5">
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{label}</span>
        {created === true && <span className="rounded bg-success/10 px-1.5 py-0.5 text-[11px] text-success">created</span>}
        {created === false && <span className="text-[11px] text-muted-foreground/60">not created yet</span>}
        {open}
        {value && <CopyButton value={copy ?? value} label={label} />}
      </div>
      {!value ? (
        <div className="text-[13px] text-muted-foreground/50">—</div>
      ) : isUrl ? (
        <a
          href={value}
          target="_blank"
          rel="noreferrer"
          className="block font-mono text-xs break-all text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"
        >
          {value}
        </a>
      ) : (
        <div className="font-mono text-xs break-all text-foreground/90">{value}</div>
      )}
      {note && <div className="mt-0.5 text-xs text-warning">{note}</div>}
    </div>
  )
}

function useWorkflow(workflowId: string | null) {
  const [workflow, setWorkflow] = useState<Workflow | null>(null)
  useEffect(() => {
    if (!workflowId) return setWorkflow(null)
    api.listWorkflows().then((list) => setWorkflow(list.find((w) => w.id === workflowId) ?? null), () => setWorkflow(null))
  }, [workflowId])
  return workflow
}

function WorkflowChip({ workflowId }: { workflowId: string }) {
  const workflow = useWorkflow(workflowId)
  return <span className="rounded bg-info/10 px-1.5 py-0.5 text-xs font-medium text-info">{workflow?.name ?? 'Workflow'}</span>
}

/** The workflow values Claude receives in every chat of this workspace (workspace context). */
/** The ticket this workspace is for, with its link to the source (Helix). With several over time, the one still in progress, else the latest. */
function useWorkspaceTask(workspaceId: string): Task | null {
  const [task, setTask] = useState<Task | null>(null)
  useEffect(() => {
    api.listTasks().then(
      (all) => {
        const mine = all.filter((t) => t.workspaceId === workspaceId)
        const open = mine.filter((t) => t.column !== 'review' && t.column !== 'done')
        const pick = (open.length ? open : mine).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
        setTask(pick ?? null)
      },
      () => setTask(null),
    )
  }, [workspaceId])
  return task
}

function SourceLink({ task }: { task: Task }) {
  if (!task.externalUrl) return null
  return (
    <a
      href={task.externalUrl}
      target="_blank"
      rel="noreferrer"
      title={task.title}
      className="flex items-center gap-1.5 rounded-md border border-border/60 bg-background/40 px-2.5 py-1.5 text-xs text-foreground hover:bg-secondary"
    >
      <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{task.externalId ?? 'Source'}</span>
        <span className="text-muted-foreground"> · Open in Helix</span>
      </span>
    </a>
  )
}

/** The link to the ticket in Helix, with a copy button and its actions (Break down, Update Helix) in a "⋯" menu. */
function SourceRow({ task }: { task: Task }) {
  if (!task.externalUrl) return null
  return (
    <div className="flex items-center gap-1" data-testid="ticket-link">
      <div className="min-w-0 flex-1">
        <SourceLink task={task} />
      </div>
      <CopyButton value={task.externalUrl} label="ticket link" />
      <TicketMenu ticket={{ source: task.source, key: task.externalId, url: task.externalUrl, kind: task.kind }} showOpen={false} />
    </div>
  )
}

/** Jumps to the ticket's card on the Tasks board (scrolled into view and highlighted). A real link, so it also opens in a new tab. */
function BoardLink({ task }: { task: Task }) {
  const navigate = useRouter((s) => s.navigate)
  const route = { name: 'tasks', tab: 'board', task: task.id } as const
  return (
    <a
      href={routePath(route)}
      data-testid="show-on-board"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        navigate(route)
      }}
      className="flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
    >
      <ListChecks className="size-3.5" /> Show on board
    </a>
  )
}

/** What this workspace is (free chat or a workflow) and the ticket it is for. */
function TicketDetails({ workspace }: { workspace: Workspace }) {
  const workflow = useWorkflow(workspace.workflowId)
  const task = useWorkspaceTask(workspace.id)
  return (
    <div className="space-y-1.5">
      {workspace.workflowId ? (
        <div className="text-sm font-medium text-info">{workflow?.name ?? 'Workflow'}</div>
      ) : (
        <div className="text-sm text-foreground/80">Free chat</div>
      )}
      {task ? <SourceRow task={task} /> : <div className="text-xs text-muted-foreground">No Helix ticket on this workspace.</div>}
      {task && <BoardLink task={task} />}
    </div>
  )
}

/** Your doc paths (Settings → General) filled for this workspace: the same list Claude is told. */
function DocLocations({ workspace, onEdit }: { workspace: Workspace; onEdit: () => void }) {
  const workflow = useWorkflow(workspace.workflowId)
  const navigate = useRouter((s) => s.navigate)
  const [settings, setSettings] = useState<Settings | null>(null)
  // Which of the doc paths already exist as notes (the ones Claude or you created), kept fresh as the docs change.
  const [files, setFiles] = useState<Set<string> | null>(null)
  const loadFiles = useCallback(() => {
    api.docsTree(true).then((t: DocNodeT[]) => setFiles(docFiles(t)), () => setFiles(null))
  }, [])
  useEffect(() => {
    api.getSettings().then(setSettings, () => setSettings(null))
    loadFiles()
  }, [loadFiles])
  useAppEvents((e) => {
    if (e.type === 'docs.changed') loadFiles()
  })
  if (!settings) return null
  if (!settings.docsRoot) return <div className="text-xs text-muted-foreground">Set a docs root in Settings → General to see doc paths.</div>
  if (settings.docPaths.length === 0) return <div className="text-xs text-muted-foreground">No doc paths yet. Add them in Settings → General.</div>
  const root = settings.docsRoot.replace(/\/+$/, '')
  const entries = settings.docPaths.map((p) => {
    const r = resolveDocPath(p, workspace, workflow)
    const canOpen = r.missing.length === 0 && r.path.endsWith('.md')
    return { p, r, canOpen, created: canOpen && files?.has(r.path) }
  })
  // Only the docs that exist are listed (so you can open them); the rest is one line. While the tree loads, show all.
  const shown = entries.filter((e) => (files ? e.created : true))
  const hidden = files ? entries.filter((e) => !e.created) : []
  const unresolved = hidden.some((e) => e.r.missing.length > 0)
  return (
    <div className="space-y-1.5">
      {shown.map(({ p, r, created }) => {
        const href = routePath({ name: 'docs', path: r.path })
        return (
          <DetailRow
            key={p.label}
            label={p.label}
            value={r.path}
            copy={`${root}/${r.path}`}
            open={
              created ? (
                <>
                  <button
                    type="button"
                    aria-label={`Open ${p.label} in Docs`}
                    title="Open in Docs"
                    onClick={() => navigate({ name: 'docs', path: r.path })}
                    className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <FileText className="size-3.5" />
                  </button>
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${p.label} in a new tab`}
                    title="Open in a new tab"
                    className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <ExternalLink className="size-3.5" />
                  </a>
                </>
              ) : undefined
            }
          />
        )
      })}
      {hidden.length > 0 && (
        <div className="text-xs text-muted-foreground" data-testid="docs-not-created">
          Not created yet: {hidden.map((e) => e.p.label).join(', ')}
          {unresolved && (
            <>
              {' '}·{' '}
              <button type="button" onClick={onEdit} className="underline underline-offset-2 hover:text-foreground">
                Fill in the workspace values
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function SetupLog({ workspace }: { workspace: Workspace }) {
  const [log, setLog] = useState('')
  const ref = useRef<HTMLPreElement>(null)
  useEffect(() => {
    api.setupLog(workspace.id).then((r) => setLog(r.log), () => setLog(''))
  }, [workspace.id])
  useAppEvents((e) => {
    if (e.type === 'workspace.setup' && e.workspaceId === workspace.id) setLog((l) => `${l}${e.line}\n`)
  })
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight })
  }, [log])
  if (workspace.setupStatus === 'skipped') return null
  return (
    <CollapsiblePanel defaultOpen={workspace.setupStatus !== 'done'} title={workspace.setupStatus} className="bg-background/40">
      <pre ref={ref} className="max-h-56 overflow-y-auto p-2.5 text-xs whitespace-pre-wrap text-muted-foreground">
        {log || 'Waiting for output…'}
      </pre>
    </CollapsiblePanel>
  )
}

const MR_STATUS_LABEL = {
  open: 'Open',
  merged: 'Merged',
  closed: 'Closed',
  unavailable: 'Status unavailable',
}

const MR_STATUS_STYLE = {
  open: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  merged: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  closed: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  unavailable: 'bg-secondary text-muted-foreground',
}

function MergeRequestSection({ workspace, onChange }: { workspace: Workspace; onChange: (ws: Workspace) => void }) {
  const { id, mrUrl } = workspace
  const provider = mrUrl && URL.canParse(mrUrl) ? providerForOrigin(new URL(mrUrl).origin) : undefined
  const navigate = useRouter((state) => state.navigate)
  const [status, setStatus] = useState<MergeRequestStatus | null>(null)

  useEffect(() => {
    if (!mrUrl) return
    let stopped = false
    let nextCheck: ReturnType<typeof setTimeout>
    async function check() {
      try {
        const result = await api.getWorkspaceMr(id)
        if (!stopped && result.url === mrUrl) setStatus(result.status)
      } catch {
        if (!stopped) setStatus('unavailable')
      } finally {
        if (!stopped) nextCheck = setTimeout(check, 60_000)
      }
    }
    void check()
    return () => {
      stopped = true
      clearTimeout(nextCheck)
    }
  }, [id, mrUrl])

  return (
    <DetailsSection
      id="mr"
      title="Merge request"
      summary={mrUrl ? [provider && GIT_PROVIDERS[provider].label, mrShort(mrUrl)].filter(Boolean).join(' · ') : undefined}
      action={mrUrl && (
        <span
          role="status"
          title={status === 'unavailable' ? 'Check access to the merge request provider.' : undefined}
          className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', MR_STATUS_STYLE[status ?? 'unavailable'])}
        >
          {status ? MR_STATUS_LABEL[status] : 'Checking…'}
        </span>
      )}
    >
      <MergeRequestDetails workspace={workspace} onChange={onChange} />
      {status === 'unavailable' && provider && (
        <button
          type="button"
          onClick={() => navigate({ name: 'settings', section: 'git-providers' })}
          className="text-xs text-primary hover:underline"
        >
          {GIT_PROVIDERS[provider].label} settings
        </button>
      )}
    </DetailsSection>
  )
}

/** The merge/pull request of this branch: filled in when an agent creates one, or paste it yourself. */
function MergeRequestDetails({ workspace, onChange }: { workspace: Workspace; onChange: (ws: Workspace) => void }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(workspace.mrUrl ?? '')
  const [error, setError] = useState<string | null>(null)
  const save = (url: string | null) =>
    api.setWorkspaceMr(workspace.id, url).then(
      (ws) => {
        onChange(ws)
        setEditing(false)
        setError(null)
      },
      (e: unknown) => setError(errorText(e)),
    )
  if (editing || !workspace.mrUrl) {
    return (
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) void save(value.trim())
        }}
      >
        <input
          aria-label="Merge request link"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste the merge request link"
          className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
        />
        {error && <div className="text-xs text-destructive">{error}</div>}
        <div className="flex gap-2 text-xs">
          <button type="submit" className="rounded px-1.5 py-0.5 text-foreground hover:bg-secondary">Save</button>
          {editing && <button type="button" onClick={() => setEditing(false)} className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-secondary">Cancel</button>}
        </div>
        {!workspace.mrUrl && <div className="text-xs text-muted-foreground">Filled in automatically when an agent creates one.</div>}
      </form>
    )
  }
  return (
    <div className="space-y-1.5">
      <a href={workspace.mrUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 break-all text-xs text-primary hover:underline">
        <ExternalLink className="size-3.5 shrink-0" /> {mrLabel(workspace.mrUrl)}
      </a>
      <div className="flex gap-2 text-xs text-muted-foreground">
        <button type="button" onClick={() => { setValue(workspace.mrUrl ?? ''); setEditing(true) }} className="rounded px-1.5 py-0.5 hover:bg-secondary">Change</button>
        <button type="button" onClick={() => void save(null)} className="rounded px-1.5 py-0.5 hover:bg-secondary">Remove</button>
      </div>
    </div>
  )
}

/** `!12` for GitLab, `#12` for GitHub. */
function mrShort(url: string): string {
  const m = /\/merge_requests\/(\d+)/.exec(url)
  if (m) return `!${m[1]}`
  const pr = /\/(?:pull|pull-requests)\/(\d+)/.exec(url)
  return pr ? `#${pr[1]}` : url
}

function mrLabel(url: string): string {
  const provider = URL.canParse(url) ? providerForOrigin(new URL(url).origin) : undefined
  const request = `${url.includes('/merge_requests/') ? 'Merge' : 'Pull'} request ${mrShort(url)}`
  return provider ? `${GIT_PROVIDERS[provider].label} · ${request}` : request
}

/** With an ID, the section remembers whether it was open and shows its summary when folded. */
function DetailsSection({
  title,
  action,
  children,
  id,
  defaultOpen = true,
  summary,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  id?: string
  defaultOpen?: boolean
  summary?: ReactNode
}) {
  // Until you fold or unfold it, the default decides (and may change, e.g. a free chat becoming a task).
  const [chosen, setChosen] = useState<boolean | null>(() => (id && hasPref(`details-${id}`) ? readPref(`details-${id}`, defaultOpen) : null))
  const open = id ? (chosen ?? defaultOpen) : true
  const toggle = () => {
    setChosen(!open)
    if (id) writePref(`details-${id}`, !open)
  }
  return (
    <section data-testid={id ? `details-${id}` : undefined} className="space-y-2 border-b border-border px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        {id ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={toggle}
            className="flex min-w-0 flex-1 items-center gap-1 text-left text-xs font-semibold text-muted-foreground/80 hover:text-foreground"
          >
            <ChevronRight className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} />
            <span className="shrink-0">{title}</span>
            {!open && summary && <span className="min-w-0 flex-1 truncate pl-1 font-mono text-xs font-normal text-muted-foreground/60">{summary}</span>}
          </button>
        ) : (
          <h3 className="text-xs font-semibold text-muted-foreground/80">{title}</h3>
        )}
        {action}
      </div>
      {open && children}
    </section>
  )
}

function CopyLine({ value }: { value: string }) {
  return (
    <button
      type="button"
      title="Copy"
      onClick={() => void navigator.clipboard.writeText(value)}
      className="block w-full rounded bg-secondary/60 px-2 py-1 text-left font-mono text-xs break-all text-foreground/80 hover:bg-secondary"
    >
      {value}
    </button>
  )
}

/**
 * Where the work stands. With a ticket it is the ticket's board column: changing it here moves the
 * ticket on the board too. Without a ticket it is just a mark you set.
 */
function LifecycleControl({ workspace, onChange }: { workspace: Workspace; onChange: (ws: Workspace) => void }) {
  const reload = useWorkspaces((s) => s.load)
  const [error, setError] = useState<string | null>(null)
  const hasTicket = workspace.lifecycleSource === 'task'
  // A ticket has no "dropped" column; archive the workspace instead.
  const options = LIFECYCLES.filter((l) => !(hasTicket && l === 'dropped')).map((l) => ({ value: l, label: LIFECYCLE_LABEL[l] }))
  const choose = (value: string) => {
    setError(null)
    api.setWorkspaceLifecycle(workspace.id, value as Lifecycle).then(
      (ws) => (onChange(ws), void reload()),
      (e: unknown) => setError(errorText(e)),
    )
  }
  return (
    <div className="space-y-1.5">
      <Select aria-label="Workspace state" value={workspace.lifecycle ?? ''} onValueChange={choose} options={options} placeholder="Not set" disabled={Boolean(workspace.archivedAt)} />
      {hasTicket && <div className="text-xs text-muted-foreground">Same as the ticket's column on the board; changing it moves the ticket.</div>}
      {workspace.lifecycleSource === null && <div className="text-xs text-muted-foreground">No ticket on this workspace. Pick a state to mark it.</div>}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}

/**
 * Right panel, kept to what you use: the state, the Helix ticket (copyable), the docs of this work
 * (openable), git, and archive. Setup only shows while it runs or after it failed.
 * Archive is last, or right under the state once the work is finished.
 */
function DetailsPanel({ workspace, onEdit, onChange }: { workspace: Workspace; onEdit: () => void; onChange: (ws: Workspace) => void }) {
  const finished = isFinished(workspace.lifecycle) && !workspace.archivedAt
  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-border bg-sidebar">
      <DetailsSection title="State">
        <LifecycleControl workspace={workspace} onChange={onChange} />
        {finished && (
          <div className="space-y-1.5" data-testid="archive-hint">
            <div className="text-xs text-muted-foreground">This work is finished. Archiving removes the worktree folder.</div>
            <ArchiveButton workspace={workspace} />
          </div>
        )}
      </DetailsSection>
      <DetailsSection
        title="Ticket"
        action={
          !workspace.archivedAt && (
            <button
              type="button"
              aria-label="Edit workspace"
              title="Edit type and values"
              onClick={onEdit}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Pencil className="size-3" /> Edit
            </button>
          )
        }
      >
        <TicketDetails workspace={workspace} />
      </DetailsSection>
      <MergeRequestSection key={JSON.stringify([workspace.id, workspace.mrUrl])} workspace={workspace} onChange={onChange} />
      <DetailsSection id="docs" title="Docs">
        <DocLocations workspace={workspace} onEdit={onEdit} />
      </DetailsSection>
      <GitDetails key={JSON.stringify([workspace.id, workspace.base, workspace.archivedAt])} workspace={workspace} />
      {workspace.setupStatus !== 'skipped' && workspace.setupStatus !== 'done' && (
        <DetailsSection id="setup" title="Setup" summary={workspace.setupStatus}>
          <SetupLog workspace={workspace} />
        </DetailsSection>
      )}
      {!finished && !workspace.archivedAt && (
        <DetailsSection title="Workspace">
          <ArchiveButton workspace={workspace} />
        </DetailsSection>
      )}
    </aside>
  )
}

function GitDetails({ workspace }: { workspace: Workspace }) {
  const [remote, setRemote] = useState<{ provider: GitProvider; remote: string } | null>(null)
  const { id } = workspace
  useEffect(() => {
    let active = true
    api.getWorkspaceGitProvider(id).then(
      (result) => { if (active) setRemote(result) },
      () => { if (active) setRemote(null) },
    )
    return () => { active = false }
  }, [id])

  return (
    <DetailsSection
      id="git"
      title="Git"
      summary={workspace.branch}
      action={remote && (
        <span title={`Git remote: ${remote.remote}`} className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
          {GIT_PROVIDERS[remote.provider].label}
        </span>
      )}
    >
      <div className="space-y-1">
        <div className="text-xs text-muted-foreground">Branch · from {workspace.base}</div>
        <CopyLine value={workspace.branch} />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-muted-foreground">Folder</div>
        <CopyLine value={workspace.worktreePath} />
      </div>
    </DetailsSection>
  )
}

export function WorkspacePage({ id, chats }: { id: string; chats?: (ws: Workspace) => ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [details, setDetails] = useState(() => readPref('details-open', true))
  const [editing, setEditing] = useState(false)
  const load = useCallback(() => {
    api.getWorkspace(id).then(setWorkspace, (e: unknown) => setError(errorText(e)))
  }, [id])
  useEffect(load, [load])
  useAppEvents((e) => {
    if (e.type === 'workspace.setup' && e.workspaceId === id && e.done) load()
    if (e.type === 'workspace.status' && e.workspaceId === id) setWorkspace((w) => (w ? { ...w, status: e.status } : w))
    if (e.type === 'tasks.changed') load()
  })
  const toggleDetails = () => {
    setDetails(!details)
    writePref('details-open', !details)
  }

  if (error) return <div className="p-6"><Notice tone="error">{error}</Notice></div>
  if (!workspace) return null
  return (
    <div className="flex h-full flex-col">
      {editing && <EditWorkspaceModal workspace={workspace} onClose={() => setEditing(false)} onSaved={setWorkspace} />}
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4">
        <StatusDot status={workspace.status} />
        <h1 className="truncate text-sm font-semibold text-foreground">{workspace.name}</h1>
        <span className="truncate font-mono text-xs text-muted-foreground/70">{workspace.branch}</span>
        {workspace.workflowId && <WorkflowChip workflowId={workspace.workflowId} />}
        {workspace.lifecycle && <LifecycleBadge lifecycle={workspace.lifecycle} />}
        {workspace.mrUrl && (
          <a href={workspace.mrUrl} target="_blank" rel="noreferrer" title={workspace.mrUrl} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-primary hover:bg-secondary">
            <ExternalLink className="size-3" /> MR {mrShort(workspace.mrUrl)}
          </a>
        )}
        <span className="text-xs text-muted-foreground">{STATUS_LABEL[workspace.status]}</span>
        <button
          type="button"
          aria-label={details ? 'Hide details' : 'Show details'}
          title={details ? 'Hide details' : 'Show details'}
          onClick={toggleDetails}
          className={cn('ml-auto flex size-7 items-center justify-center rounded-md hover:bg-secondary', details ? 'text-foreground' : 'text-muted-foreground')}
        >
          <PanelRight className="size-4" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">{chats?.(workspace)}</div>
        {details && <DetailsPanel workspace={workspace} onEdit={() => setEditing(true)} onChange={setWorkspace} />}
      </div>
    </div>
  )
}

import { ChevronLeft, ChevronRight, RefreshCw, Sparkles, UserCog } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Account, UsageWindow } from '../../../shared/schemas'
import { api } from '../../api/nakoda'
import { cn } from '../../lib/cn'
import { formatReset, liveWindows, percent, timeAgo, usageTone, windowLabel } from '../../lib/usage'
import { useAppEvents } from '../../store/events'
import { toast } from '../../store/toast'
import { useRouter } from '../../store/router'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'

const TONE = { ok: 'bg-foreground/70', warn: 'bg-warning', high: 'bg-destructive' }

function Bar({ w, className }: { w: UsageWindow; className?: string }) {
  return (
    <span className={cn('relative block overflow-hidden rounded-full bg-foreground/10', className)}>
      <span className={cn('absolute inset-y-0 left-0 rounded-full', TONE[usageTone(w)])} style={{ width: `${Math.min(100, percent(w))}%` }} />
    </span>
  )
}

const AGENT_NAME: Record<string, string> = { claude: 'Claude', codex: 'Codex' }

/** One line per account in the list: name and its tightest window. No extra fetching. */
function AccountRow({ account, now, onOpen }: { account: Account; now: number; onOpen: () => void }) {
  const top = liveWindows(account.usage?.windows ?? [], now).toSorted((a, b) => b.utilization - a.utilization)[0]
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`usage-account-${account.id}`}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-secondary"
    >
      <Sparkles className="size-3.5 shrink-0 text-[#d97757]" />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
        {account.label}
        {account.isDefault && <span className="ml-1 text-xs text-muted-foreground">★</span>}
      </span>
      {top ? (
        <>
          <Bar w={top} className="h-1.5 w-12" />
          <span className="w-9 text-right text-xs text-muted-foreground">{percent(top)}%</span>
        </>
      ) : (
        <span className="text-xs text-muted-foreground">no usage yet</span>
      )}
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  )
}

/** Full limits of one account; the only place that asks Claude for fresh numbers. */
function AccountDetail({
  account,
  now,
  refreshing,
  onBack,
  onRefresh,
}: {
  account: Account
  now: number
  refreshing: boolean
  onBack: () => void
  onRefresh: () => void
}) {
  const windows = liveWindows(account.usage?.windows ?? [], now)
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={onBack} aria-label="Back to accounts" className="flex items-center gap-1 text-sm font-semibold text-foreground hover:text-foreground/80">
          <ChevronLeft className="size-4" /> {account.label}
        </button>
        <button type="button" aria-label="Refresh usage" title="Refresh" disabled={refreshing} onClick={onRefresh} className="text-muted-foreground hover:text-foreground disabled:opacity-50">
          <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
        </button>
      </div>
      <div className="mb-2 text-xs text-muted-foreground">
        {AGENT_NAME[account.agent] ?? account.agent}
        {account.usage && ` · updated ${timeAgo(account.usage.updatedAt, now)}`}
      </div>
      {windows.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          No usage yet. Refresh to ask {AGENT_NAME[account.agent] ?? account.agent} for the current limits.
        </p>
      ) : (
        <div className="space-y-3">
          {windows.map((w) => (
            <div key={w.key} data-testid={`usage-${w.key}`}>
              <div className="mb-1 text-[13px] font-medium text-foreground">{windowLabel(w.key).long}</div>
              <Bar w={w} className="h-1.5" />
              <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>{percent(w)}% used</span>
                {w.resetsAt && <span>Resets in {formatReset(w.resetsAt, now)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Bottom status bar with Claude quota, like Orca's / the Claude statusline. Numbers come from
 * what each chat turn reports; Nakoda never reads the login token.
 */
export function StatusBar() {
  const navigate = useRouter((s) => s.navigate)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [open, setOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [now, setNow] = useState(Date.now())
  const load = useCallback(() => api.listAccounts().then(setAccounts, () => setAccounts([])), [])
  useEffect(() => {
    void load()
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [load])
  useAppEvents((e) => {
    if (e.type === 'account.usage' || e.type === 'account.warning') void load()
  })
  // Asks Claude for this one account's real limits, then reloads. The list never fetches.
  const refresh = async (id: string) => {
    setRefreshing(true)
    try {
      await api.refreshAccountUsage(id)
      const name = AGENT_NAME[accounts.find((a) => a.id === id)?.agent ?? ''] ?? 'The agent'
      toast.success('Usage refreshed', `Showing the limits ${name} reports right now.`)
    } catch {
      toast.error('Could not refresh usage', 'Showing the last limits reported with a message.')
    }
    setAccounts(await api.listAccounts().catch(() => accounts))
    setNow(Date.now())
    setRefreshing(false)
  }
  const selected = accounts.find((a) => a.id === selectedId) ?? null
  // The bar shows one account: a default with numbers first (Claude before Codex), then any with numbers.
  const ranked = [...accounts].sort((a, b) => Number(b.agent === 'claude') - Number(a.agent === 'claude'))
  const main = ranked.find((a) => a.isDefault && a.usage) ?? ranked.find((a) => a.usage) ?? ranked.find((a) => a.isDefault) ?? ranked[0]
  const windows = liveWindows(main?.usage?.windows ?? [], now).slice(0, 2)

  return (
    <footer className="relative flex h-7 shrink-0 items-center gap-3 border-t border-border bg-sidebar px-3 text-xs text-muted-foreground">
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setSelectedId(null)
        }}
      >
      <PopoverTrigger aria-label="Usage" className="flex items-center gap-2 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground">
        <span>Used</span>
        <Sparkles className="size-3.5 text-[#d97757]" />
        {windows.length === 0 ? (
          <span>{accounts.length === 0 ? 'no account' : 'after your first message'}</span>
        ) : (
          windows.map((w) => (
            <span key={w.key} className="flex items-center gap-1.5">
              <Bar w={w} className="h-1.5 w-10" />
              <span className={cn(usageTone(w) !== 'ok' && (usageTone(w) === 'high' ? 'text-destructive' : 'text-warning'))}>
                {percent(w)}%
              </span>
              <span className="text-muted-foreground/70">{w.resetsAt ? formatReset(w.resetsAt, now) : windowLabel(w.key).short}</span>
            </span>
          ))
        )}
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={8} className="w-[22rem] gap-0 p-3">
        {selected ? (
          <AccountDetail account={selected} now={now} refreshing={refreshing} onBack={() => setSelectedId(null)} onRefresh={() => void refresh(selected.id)} />
        ) : (
          <>
            <div className="mb-1 text-sm font-semibold text-foreground">Usage</div>
            <div className="space-y-0.5">
              {accounts.map((a) => (
                <AccountRow key={a.id} account={a} now={now} onOpen={() => setSelectedId(a.id)} />
              ))}
              {accounts.length === 0 && <p className="text-[13px] text-muted-foreground">Attach an account to see its usage.</p>}
            </div>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            navigate({ name: 'settings', section: 'accounts' })
          }}
          className="mt-2 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground/80 hover:bg-secondary"
        >
          <UserCog className="size-4" /> Manage accounts…
        </button>
      </PopoverContent>
      </Popover>
    </footer>
  )
}

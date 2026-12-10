import { Loader2, RefreshCw, Star } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Account, AgentId, Effort, ModelCatalog, ModelOption, PermissionMode, Settings } from '../../../shared/schemas'
import { api } from '../../api/nakoda'
import { accountName } from '../../lib/accounts'
import { agentLabel } from '../../lib/agent-models'
import { cn } from '../../lib/cn'
import { errorText } from '../../lib/errors'
import { EFFORTS, PERMISSIONS } from '../../lib/models'
import { timeAgo } from '../../lib/usage'
import { toast } from '../../store/toast'
import { Button } from '@/components/ui/button'
import { Card, Notice } from '../ui/Field'
import { Select } from '../ui/SelectInput'
import { Switch } from '@/components/ui/switch'

/** One row: switch on / off, ★ default, name + description from the account. */
function ModelRow({
  model,
  on,
  isDefault,
  onToggle,
  onDefault,
}: {
  model: Pick<ModelOption, 'value' | 'displayName' | 'description'> & { missing?: boolean }
  on: boolean
  isDefault: boolean
  onToggle: (on: boolean) => void
  onDefault: () => void
}) {
  return (
    <li className={cn('flex items-center gap-3 rounded-md border border-border/60 px-3 py-2', on ? 'bg-card' : 'bg-transparent')}>
      <Switch aria-label={`Show ${model.displayName}`} checked={on} onCheckedChange={onToggle} className="data-checked:bg-success *:data-[slot=switch-thumb]:bg-foreground!" />
      <div className="min-w-0 flex-1">
        <div className={cn('text-sm', on ? 'text-foreground' : 'text-foreground/60')}>
          {model.displayName} <span className="font-mono text-xs text-muted-foreground">{model.value}</span>
        </div>
        <div className={cn('truncate text-xs', model.missing ? 'text-warning' : 'text-muted-foreground')}>
          {model.missing ? 'Not offered by this account any more' : model.description}
        </div>
      </div>
      <button
        type="button"
        aria-label={`Make ${model.displayName} the default`}
        title={isDefault ? 'Default for new chats' : on ? 'Make default' : 'Turn it on first'}
        disabled={!on}
        onClick={onDefault}
        className={cn('rounded p-1 disabled:opacity-30', isDefault ? 'text-warning' : 'text-muted-foreground/60 hover:text-foreground/80')}
      >
        <Star size={14} fill={isDefault ? 'currentColor' : 'none'} />
      </button>
    </li>
  )
}

/**
 * Settings → Models: the models an account may use come from the agent itself (Claude Code, Codex); you
 * only switch them on or off, per agent. Switched-on models are what the chat's model picker offers; ★ = default.
 */
export function ModelSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [allAccounts, setAllAccounts] = useState<Account[]>([])
  const [agent, setAgent] = useState<AgentId>('claude')
  const [accountId, setAccountId] = useState('')
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.getSettings(), api.listAccounts()]).then(([s, a]) => {
      setSettings(s)
      setAllAccounts(a)
      const first = a.some((x) => x.agent === 'claude') ? 'claude' : (a[0]?.agent ?? 'claude')
      setAgent(first)
    }, (e: unknown) => setMessage(errorText(e)))
  }, [])
  const accounts = allAccounts.filter((a) => a.agent === agent)
  // Each agent starts on its default account; switching agent drops the list shown for the other one.
  useEffect(() => {
    setCatalog(null)
    setAccountId((accounts.find((x) => x.isDefault) ?? accounts[0])?.id ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent, allAccounts])

  const loadModels = useCallback((id: string, refresh = false) => {
    if (!id) return
    setLoading(true)
    setMessage(null)
    api.accountModels(id, refresh).then(
      (c) => {
        setCatalog(c)
        if (refresh) toast.success('Models refreshed', `${c.models.length} models from this account.`)
      },
      (e: unknown) => setMessage(errorText(e)),
    ).finally(() => setLoading(false))
  }, [])
  useEffect(() => loadModels(accountId), [accountId, loadModels])

  if (!settings) return message ? <Notice tone="error">{message}</Notice> : null

  const name = agentLabel(agent)
  // Codex has no saved list until you switch something: then everything its login offers is on.
  const claude = settings.models[agent] ?? { list: (catalog?.models ?? []).map((m) => m.value), default: catalog?.models[0]?.value ?? '' }
  const setModels = (list: string[], def: string) => setSettings({ ...settings, models: { ...settings.models, [agent]: { list, default: def } } })
  const toggle = (value: string, on: boolean) => {
    if (on) return setModels([...claude.list.filter((m) => m !== value), value], claude.default)
    const list = claude.list.filter((m) => m !== value)
    if (list.length === 0) return setMessage('Keep at least one model on.')
    setModels(list, claude.default === value ? (list[0] ?? value) : claude.default)
  }
  const save = async () => {
    try {
      setSettings(await api.saveSettings(settings))
      setMessage(null)
      toast.success('Models saved', 'The chat model picker shows the models that are on.')
    } catch (e) {
      setMessage(errorText(e))
    }
  }

  const setDefaults = (patch: Partial<Settings['chatDefaults']>) =>
    setSettings({ ...settings, chatDefaults: { ...settings.chatDefaults, ...patch } })
  const offered = catalog?.models ?? []
  // Models switched on earlier that this account no longer lists: shown so you can turn them off.
  const missing = claude.list.filter((m) => !offered.some((o) => o.value === m))
  const account = accounts.find((a) => a.id === accountId)

  return (
    <Card
      title={`Models · ${name}`}
      actions={
        <Button variant="default" onClick={save}>
          Save
        </Button>
      }
    >
      {message && <Notice tone="error">{message}</Notice>}
      <p className="text-xs text-muted-foreground">
        The list comes from your {name} account. Switch on the models you want in the chat's model picker; ★ is the default for new
        chats.
      </p>
      <Select
        aria-label="Agent"
        className="w-40"
        value={agent}
        onValueChange={(v) => setAgent(v as AgentId)}
        options={(['claude', 'codex'] as const).map((id) => ({ value: id, label: agentLabel(id) }))}
      />
      {accounts.length === 0 ? (
        <Notice tone="info">Attach a {name} account in Settings → Accounts to see its models.</Notice>
      ) : (
        <div className="flex items-center gap-2">
          {accounts.length > 1 && (
            <Select
              aria-label="Account"
              className="w-64"
              value={accountId}
              onValueChange={setAccountId}
              options={accounts.map((a) => ({ value: a.id, label: `${accountName(a.label, a.configDir)}${a.isDefault ? ' ★' : ''}` }))}
            />
          )}
          {accounts.length === 1 && account && <span className="text-sm text-foreground/80">{accountName(account.label, account.configDir)}</span>}
          <span className="ml-auto text-xs text-muted-foreground">{catalog && !loading && `Updated ${timeAgo(catalog.fetchedAt, Date.now())}`}</span>
          <Button variant="ghost" disabled={loading || !accountId} onClick={() => loadModels(accountId, true)} title={`Ask ${name} again`}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh
          </Button>
        </div>
      )}
      {loading && !catalog && <p className="text-sm text-muted-foreground">Asking {name} which models this account can use…</p>}
      <ul className="space-y-1.5">
        {offered.map((m) => (
          <ModelRow
            key={m.value}
            model={m}
            on={claude.list.includes(m.value)}
            isDefault={claude.default === m.value}
            onToggle={(on) => toggle(m.value, on)}
            onDefault={() => setModels(claude.list, m.value)}
          />
        ))}
        {catalog &&
          missing.map((value) => (
            <ModelRow
              key={value}
              model={{ value, displayName: value, description: '', missing: true }}
              on
              isDefault={claude.default === value}
              onToggle={(on) => toggle(value, on)}
              onDefault={() => setModels(claude.list, value)}
            />
          ))}
      </ul>
      <div className="space-y-2 border-t border-border pt-3">
        <h3 className="text-sm font-semibold text-foreground">New chat defaults</h3>
        <p className="text-xs text-muted-foreground">
          Every new chat starts with these, so you don't have to set them each time. The chat's own pickers still change them per chat.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-foreground/80">
            Effort
            <Select
              aria-label="Default effort"
              className="w-40"
              value={settings.chatDefaults.effort ?? 'default'}
              onValueChange={(v) => setDefaults({ effort: v === 'default' ? null : (v as Effort) })}
              options={[{ value: 'default', label: "The agent's default" }, ...EFFORTS.map((e) => ({ value: e.id, label: e.label }))]}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground/80">
            Permission
            <Select
              aria-label="Default permission"
              className="w-56"
              value={settings.chatDefaults.permissionMode}
              onValueChange={(v) => setDefaults({ permissionMode: v as PermissionMode })}
              options={PERMISSIONS.map((p) => ({ value: p.id, label: p.label }))}
            />
          </label>
        </div>
      </div>
    </Card>
  )
}

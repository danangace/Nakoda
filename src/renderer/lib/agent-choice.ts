import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Account, AgentId, ModelOption, Settings } from '../../shared/schemas'
import { api } from '../api/nakoda'
import { errorText } from './errors'
import { useAccountModels } from './account-models'
import { defaultModel, modelChoices } from './agent-models'

const LAST_AGENT = 'nakoda:last-agent'
const rememberedAgent = (): AgentId | null => {
  try {
    const v = window.localStorage.getItem(LAST_AGENT)
    return v === 'claude' || v === 'codex' ? v : null
  } catch {
    return null
  }
}
const remember = (agent: AgentId) => {
  try {
    window.localStorage.setItem(LAST_AGENT, agent)
  } catch {
    /* storage blocked: the choice just is not remembered */
  }
}

/** The account an agent starts with: its ★ default, else the first one. */
const accountFor = (accounts: Account[], agent: AgentId): Account | undefined => {
  const mine = accounts.filter((a) => a.agent === agent)
  return mine.find((a) => a.isDefault) ?? mine[0]
}

export type AgentChoice = {
  ready: boolean
  error: string | null
  settings: Settings | null
  /** Agents that have at least one account. */
  agents: AgentId[]
  /** The chosen agent; null = no agent (only when allowed). */
  agent: AgentId | null
  setAgent: (agent: AgentId | null) => void
  /** Accounts of the chosen agent. */
  accounts: Account[]
  account: Account | undefined
  setAccountId: (id: string) => void
  offered: ModelOption[]
  models: string[]
  model: string
  setModel: (model: string) => void
}

/**
 * Agent → account → model, in that order, for a new chat. Switching agent moves to that agent's default
 * account and model; the last agent you picked is remembered. With `allowNone` the first chat may be skipped.
 */
export function useAgentChoice({ allowNone = false }: { allowNone?: boolean } = {}): AgentChoice {
  const [all, setAll] = useState<Account[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [agent, setAgentState] = useState<AgentId | null>(null)
  const [accountId, setAccountId] = useState('')
  const [model, setModel] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    Promise.all([api.listAccounts(), api.getSettings()]).then(
      ([accounts, s]) => {
        setAll(accounts)
        setSettings(s)
        const have = (['claude', 'codex'] as const).filter((id) => accounts.some((a) => a.agent === id))
        const last = rememberedAgent()
        const start = last && have.includes(last) ? last : have.includes('claude') ? 'claude' : (have[0] ?? null)
        setAgentState(start)
        setAccountId(start ? (accountFor(accounts, start)?.id ?? '') : '')
        setReady(true)
      },
      (e: unknown) => {
        setError(errorText(e))
        setReady(true)
      },
    )
  }, [])

  const agents = useMemo(() => (['claude', 'codex'] as const).filter((id) => all.some((a) => a.agent === id)), [all])
  const accounts = useMemo(() => all.filter((a) => a.agent === agent), [all, agent])
  const account = accounts.find((a) => a.id === accountId)
  const offered = useAccountModels(account?.id ?? null)
  const models = agent ? modelChoices(agent, settings, offered) : []

  // Each account starts on its agent's default model.
  useEffect(() => {
    if (agent && !models.includes(model)) setModel(defaultModel(agent, settings, offered))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent, account?.id, settings, offered])

  const setAgent = useCallback(
    (next: AgentId | null) => {
      if (next === null && !allowNone) return
      setAgentState(next)
      setAccountId(next ? (accountFor(all, next)?.id ?? '') : '')
      setModel('')
      if (next) remember(next)
    },
    [all, allowNone],
  )

  return { ready, error, settings, agents, agent, setAgent, accounts, account, setAccountId, offered, models, model, setModel }
}

import type { AgentId, ModelOption, Settings } from '../../shared/schemas'
import { modelInfo } from './models'

/** The model ids a chat on this agent may pick: the ones switched on in Settings → Models; before anything is saved for Codex, all its login offers. */
export function modelChoices(agent: AgentId, settings: Settings | null, offered: ModelOption[]): string[] {
  return settings?.models[agent]?.list ?? offered.map((m) => m.value)
}

/** The model a new chat starts on: the ★ in Settings → Models, else the login's first model. */
export function defaultModel(agent: AgentId, settings: Settings | null, offered: ModelOption[]): string {
  return settings?.models[agent]?.default ?? offered[0]?.value ?? ''
}

export const agentLabel = (agent: AgentId): string => (agent === 'codex' ? 'Codex' : 'Claude')

/** The dot colour that marks an agent in lists (sidebar, status bar). */
export const agentColor = (agent: AgentId): string => (agent === 'codex' ? '#10a37f' : '#d97757')

/** A model's short name for lists: Claude's friendly names, a Codex model as its own id. */
export const shortModelName = (agent: AgentId, model: string): string => (agent === 'claude' ? modelInfo(model).name : model)

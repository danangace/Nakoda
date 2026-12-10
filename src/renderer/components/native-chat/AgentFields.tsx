import { describeModel } from '../../lib/account-models'
import type { AgentChoice } from '../../lib/agent-choice'
import { agentLabel } from '../../lib/agent-models'
import { Field } from '../ui/Field'
import { Select } from '../ui/SelectInput'

const NONE = '__none'

/**
 * Agent → Account → Model for a new chat. `form` shows labelled fields (New workspace); `compact` is
 * three stacked selects (the "+" popover). With `allowNone` the agent list ends with "No agent".
 */
export function AgentFields({ choice, variant, allowNone = false }: { choice: AgentChoice; variant: 'form' | 'compact'; allowNone?: boolean }) {
  const none = choice.agent === null
  const agentSelect = (
    <Select
      aria-label="Agent"
      value={choice.agent ?? NONE}
      onValueChange={(v) => choice.setAgent(v === NONE ? null : (v as 'claude' | 'codex'))}
      options={[...choice.agents.map((a) => ({ value: a, label: agentLabel(a) })), ...(allowNone ? [{ value: NONE, label: 'No agent' }] : [])]}
    />
  )
  const accountSelect = (
    <Select
      aria-label="Account"
      value={choice.account?.id ?? ''}
      disabled={none}
      onValueChange={choice.setAccountId}
      options={choice.accounts.map((a) => ({ value: a.id, label: `${a.label}${a.isDefault ? ' ★' : ''}` }))}
    />
  )
  const modelSelect = (
    <Select
      aria-label="Model"
      value={choice.model}
      disabled={none}
      onValueChange={choice.setModel}
      options={choice.models.map((m) => ({ value: m, label: describeModel(choice.offered, m).name }))}
    />
  )
  if (variant === 'compact') {
    return (
      <div className="space-y-2">
        {agentSelect}
        {accountSelect}
        {modelSelect}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Agent">{agentSelect}</Field>
      <Field label="Account">{accountSelect}</Field>
      <div className="col-span-2">
        <Field label="Model">{modelSelect}</Field>
      </div>
    </div>
  )
}

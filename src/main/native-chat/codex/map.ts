import { isAbsolute, relative, resolve } from 'node:path'
import { findMergeRequestUrl } from '../../../shared/merge-request'
import type { Effort, ModelOption } from '../../../shared/schemas'
import { windowsFromCodexLimits, type CodexRateLimits } from '../../accounts/codex/usage'
import type { AdapterEvent, ToolRequest } from '../types'

type Obj = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const short = (text: string, max = 300) => (text.length > max ? `${text.slice(0, max)}…` : text)

type Change = { path: string; kind?: unknown }
const changesOf = (item: Obj): Change[] => (Array.isArray(item.changes) ? (item.changes as Change[]) : [])

/** The command as the user would read it: Codex wraps it in `/bin/zsh -lc '…'`; its own action list has the bare text. */
export function commandText(item: Obj): string {
  const actions = Array.isArray(item.commandActions) ? (item.commandActions as Obj[]) : []
  const bare = actions.map((a) => str(a.command)).filter(Boolean)
  return bare.length === 1 ? (bare[0] ?? '') : str(item.command)
}

/** What a Codex approval asks, in Nakoda's tool vocabulary (so the same approval rules apply). */
export function toolRequestFor(method: string, params: Obj, changes: Change[], worktree: string): ToolRequest | null {
  if (method === 'item/commandExecution/requestApproval') return { tool: 'Bash', input: { command: commandText(params) } }
  if (method === 'item/fileChange/requestApproval') {
    const paths = changes.map((c) => c.path).filter(Boolean)
    const outside = paths.find((p) => {
      const rel = relative(worktree, resolve(worktree, p))
      return rel.startsWith('..') || isAbsolute(rel)
    })
    return { tool: 'Edit', input: { file_path: outside ?? paths[0] ?? str(params.grantRoot) } }
  }
  return null
}

/** Translate one Codex notification into Nakoda chat events. `changes` remembers the files of a file-change item. */
export function mapCodexNotification(method: string, params: Obj, changes: Map<string, Change[]>): AdapterEvent[] {
  const item = (params.item ?? {}) as Obj
  switch (method) {
    case 'item/started':
      if (item.type === 'commandExecution') return [{ type: 'tool.started', toolUseId: str(item.id), name: 'Bash', summary: commandText(item) }]
      if (item.type === 'fileChange') {
        changes.set(str(item.id), changesOf(item))
        return [{ type: 'tool.started', toolUseId: str(item.id), name: 'Edit', summary: changesOf(item).map((c) => c.path).join(', ') }]
      }
      return []
    case 'item/completed':
      if (item.type === 'agentMessage') return str(item.text).trim() ? [{ type: 'message.text', text: str(item.text) }] : []
      if (item.type === 'commandExecution') {
        const output = str(item.aggregatedOutput)
        const code = typeof item.exitCode === 'number' ? item.exitCode : null
        const isError = item.status === 'failed' || item.status === 'declined' || (code !== null && code !== 0)
        const mrUrl = isError ? null : findMergeRequestUrl(output)
        const summary = short(output || (code === null ? str(item.status) : `exit ${code}`))
        return [{ type: 'tool.result', toolUseId: str(item.id), isError, summary, ...(mrUrl ? { mrUrl } : {}) }]
      }
      if (item.type === 'fileChange') {
        changes.delete(str(item.id))
        const isError = item.status === 'failed' || item.status === 'declined'
        return [{ type: 'tool.result', toolUseId: str(item.id), isError, summary: isError ? str(item.status) : 'applied' }]
      }
      return []
    case 'account/rateLimits/updated': {
      const windows = windowsFromCodexLimits((params.rateLimits ?? {}) as CodexRateLimits)
      return windows.length > 0 ? [{ type: 'usage', windows }] : []
    }
    case 'error': {
      if (params.willRetry === true) return []
      const message = str((params.error as Obj | undefined)?.message) || 'Codex reported an error'
      return [{ type: 'error', kind: classifyError(message), message }]
    }
    default:
      return []
  }
}

export function classifyError(text: string): 'rate_limit' | 'auth' | 'other' {
  if (/rate limit|usage limit|limit reached|too many requests|\b429\b/i.test(text)) return 'rate_limit'
  if (/not logged in|log in|login|sign in|unauthorized|authentication|\b401\b/i.test(text)) return 'auth'
  return 'other'
}

const EFFORTS = new Set<string>(['low', 'medium', 'high', 'xhigh', 'max'])

/** `model/list` → Nakoda's model options (only the effort levels Nakoda has a picker for). */
export function modelsFromList(result: unknown): ModelOption[] {
  const data = (result as { data?: Obj[] } | undefined)?.data ?? []
  return data
    .filter((m) => m.hidden !== true)
    .map((m) => ({
      value: str(m.model) || str(m.id),
      displayName: str(m.displayName) || str(m.model),
      description: str(m.description),
      resolvedModel: null,
      efforts: ((m.supportedReasoningEfforts as Obj[] | undefined) ?? []).map((e) => str(e.reasoningEffort)).filter((e): e is Effort => EFFORTS.has(e)),
    }))
    .filter((m) => m.value)
}

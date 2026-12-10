import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { AdapterEvent } from '../types'

type Obj = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const short = (text: string, max = 300) => (text.length > max ? `${text.slice(0, max)}…` : text)

/** `<CODEX_HOME>/sessions/YYYY/MM/DD/rollout-<time>-<threadId>.jsonl`; found by walking the date folders. */
export function findRollout(configDir: string, threadId: string): string | null {
  const root = join(configDir, 'sessions')
  if (!existsSync(root)) return null
  const walk = (dir: string, depth: number): string | null => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isFile() && entry.name.endsWith(`-${threadId}.jsonl`)) return path
      if (entry.isDirectory() && depth < 4) {
        const found = walk(path, depth + 1)
        if (found) return found
      }
    }
    return null
  }
  return walk(root, 0)
}

const textOf = (content: unknown): string =>
  Array.isArray(content) ? (content as Obj[]).map((c) => str(c.text)).join('') : ''

/** The command as the user read it: Codex's own parsed form when it is a single command, else the shell line. */
function commandOf(item: Obj): string {
  const parsed = Array.isArray(item.parsed_cmd) ? (item.parsed_cmd as Obj[]) : []
  const bare = parsed.map((p) => str(p.cmd)).filter(Boolean)
  if (bare.length === 1) return bare[0] ?? ''
  const command = Array.isArray(item.command) ? (item.command as unknown[]) : []
  return str(command.at(-1)) || command.map(String).join(' ')
}

/**
 * Rebuild a Codex chat from its own rollout file after a Nakoda restart. Only the clean
 * `item_completed` records are used (your messages, Codex's messages, commands, file changes).
 */
export function readCodexHistory(configDir: string, threadId: string): AdapterEvent[] {
  const file = findRollout(configDir, threadId)
  if (!file) return []
  const events: AdapterEvent[] = []
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    if (!raw.trim()) continue
    let line: { type?: string; timestamp?: string; payload?: Obj }
    try {
      line = JSON.parse(raw) as typeof line
    } catch {
      continue
    }
    const payload = line.payload
    if (line.type !== 'event_msg' || !payload) continue
    if (payload.type === 'task_complete') {
      events.push({ type: 'turn.done', ok: true, numTurns: 1 })
      continue
    }
    if (payload.type !== 'item_completed') continue
    const item = (payload.item ?? {}) as Obj
    const id = str(item.id)
    if (item.type === 'UserMessage') {
      const text = textOf(item.content)
      if (text.trim()) events.push({ type: 'user.message', text, at: line.timestamp ?? '' })
    } else if (item.type === 'AgentMessage') {
      const text = textOf(item.content)
      if (text.trim()) events.push({ type: 'message.text', text })
    } else if (item.type === 'CommandExecution') {
      const code = typeof item.exit_code === 'number' ? item.exit_code : null
      events.push({ type: 'tool.started', toolUseId: id, name: 'Bash', summary: commandOf(item) })
      events.push({ type: 'tool.result', toolUseId: id, isError: item.status === 'failed' || (code !== null && code !== 0), summary: short(str(item.aggregated_output) || (code === null ? str(item.status) : `exit ${code}`)) })
    } else if (item.type === 'FileChange') {
      const changes = item.changes && typeof item.changes === 'object' ? Object.keys(item.changes as Obj) : []
      events.push({ type: 'tool.started', toolUseId: id, name: 'Edit', summary: changes.join(', ') })
      events.push({ type: 'tool.result', toolUseId: id, isError: item.status === 'failed', summary: str(item.status) || 'applied' })
    }
  }
  return events
}

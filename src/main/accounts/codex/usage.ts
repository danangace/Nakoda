import { spawn } from 'node:child_process'
import type { UsageWindow } from '../../../shared/schemas'
import { codexEnv } from '../env'

type Window = { usedPercent?: number; windowDurationMins?: number | null; resetsAt?: number | null } | null | undefined
export type CodexRateLimits = { primary?: Window; secondary?: Window }

/** Codex window length → the key the UI already labels ("Session", "Weekly"). */
const keyFor = (mins: number | null | undefined, fallback: string): string =>
  mins === 300 ? 'five_hour' : mins === 10_080 ? 'seven_day' : mins ? `${mins}_min` : fallback

/** Codex reports 0–100 and unix seconds; Nakoda stores 0–1 and unix seconds. */
export function windowsFromCodexLimits(limits: CodexRateLimits): UsageWindow[] {
  const windows: UsageWindow[] = []
  for (const [row, fallback] of [[limits.primary, 'five_hour'], [limits.secondary, 'seven_day']] as const) {
    if (!row || typeof row.usedPercent !== 'number') continue
    const utilization = row.usedPercent / 100
    windows.push({ key: keyFor(row.windowDurationMins, fallback), utilization, resetsAt: row.resetsAt ?? null, status: utilization >= 1 ? 'rejected' : 'allowed' })
  }
  return windows
}

/**
 * The plan's limits right now, asked of the Codex app server (`account/rateLimits/read`). Nakoda
 * never reads the login token; Codex does the request itself. Null when Codex gives no limits.
 */
export function fetchCodexUsage(configDir: string, timeoutMs = 15_000): Promise<UsageWindow[] | null> {
  return new Promise((resolve, reject) => {
    const child = spawn('codex', ['app-server'], { env: codexEnv(configDir), stdio: ['pipe', 'pipe', 'ignore'] })
    const done = (fn: () => void) => {
      clearTimeout(timer)
      child.kill()
      fn()
    }
    const timer = setTimeout(() => done(() => reject(new Error('Codex did not answer in time'))), timeoutMs)
    let buffer = ''
    child.on('error', (e) => done(() => reject(e)))
    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        let msg: { id?: number; result?: { rateLimits?: CodexRateLimits }; error?: { message?: string } }
        try {
          msg = JSON.parse(line)
        } catch {
          continue
        }
        if (msg.id === 1) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'initialized' })}\n${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'account/rateLimits/read' })}\n`)
        if (msg.id === 2) {
          const err = msg.error?.message
          if (err) return done(() => reject(new Error(err)))
          const windows = msg.result?.rateLimits ? windowsFromCodexLimits(msg.result.rateLimits) : []
          done(() => resolve(windows.length > 0 ? windows : null))
        }
      }
    })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'nakoda', version: '0' }, capabilities: {} } })}\n`)
  })
}

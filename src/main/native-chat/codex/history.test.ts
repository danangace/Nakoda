import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findRollout, readCodexHistory } from './history'

const line = (timestamp: string, payload: object, type = 'event_msg') => JSON.stringify({ timestamp, type, payload })

describe('codex history', () => {
  it('rebuilds the conversation from the rollout file', () => {
    const home = mkdtempSync(join(tmpdir(), 'codex-home-'))
    const dir = join(home, 'sessions', '2026', '12', '10')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, 'rollout-2026-12-10T14-31-37-thread-1.jsonl'),
      [
        line('t0', { type: 'task_started' }),
        line('t1', { type: 'item_completed', item: { type: 'UserMessage', id: 'u1', content: [{ type: 'text', text: 'make a file' }] } }),
        line('t2', { type: 'item_completed', item: { type: 'AgentMessage', id: 'a1', content: [{ type: 'Text', text: 'On it.' }] } }),
        line('t3', { type: 'item_completed', item: { type: 'CommandExecution', id: 'c1', command: ['/bin/zsh', '-lc', "echo hi > a"], parsed_cmd: [{ type: 'unknown', cmd: 'echo hi > a' }], status: 'completed', aggregated_output: '', exit_code: 0 } }),
        line('t4', { type: 'item_completed', item: { type: 'CommandExecution', id: 'c2', command: ['sh', '-c', 'false'], parsed_cmd: [], status: 'completed', aggregated_output: 'no', exit_code: 1 } }),
        line('t5', { type: 'task_complete' }),
        'not json',
        line('t6', {}, 'session_meta'),
      ].join('\n'),
    )
    expect(findRollout(home, 'thread-1')).toContain('rollout-2026-12-10T14-31-37-thread-1.jsonl')
    expect(findRollout(home, 'missing')).toBeNull()
    expect(readCodexHistory(home, 'thread-1')).toEqual([
      { type: 'user.message', text: 'make a file', at: 't1' },
      { type: 'message.text', text: 'On it.' },
      { type: 'tool.started', toolUseId: 'c1', name: 'Bash', summary: 'echo hi > a' },
      { type: 'tool.result', toolUseId: 'c1', isError: false, summary: 'exit 0' },
      { type: 'tool.started', toolUseId: 'c2', name: 'Bash', summary: 'false' },
      { type: 'tool.result', toolUseId: 'c2', isError: true, summary: 'no' },
      { type: 'turn.done', ok: true, numTurns: 1 },
    ])
  })
})

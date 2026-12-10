import { describe, expect, it } from 'vitest'
import { commandText, mapCodexNotification, modelsFromList, toolRequestFor } from './map'

const seen = () => new Map<string, { path: string }[]>()

describe('codex mapping', () => {
  it('shows the bare command, not the shell wrapper', () => {
    expect(commandText({ command: "/bin/zsh -lc 'echo hi > out.txt'", commandActions: [{ type: 'unknown', command: 'echo hi > out.txt' }] })).toBe('echo hi > out.txt')
    expect(commandText({ command: 'a && b', commandActions: [{ command: 'a' }, { command: 'b' }] })).toBe('a && b')
  })

  it('turns a command into a tool call with its result, and keeps a merge request link', () => {
    const started = mapCodexNotification('item/started', { item: { type: 'commandExecution', id: 'c1', command: 'x', commandActions: [{ command: 'glab mr create --fill' }] } }, seen())
    expect(started).toEqual([{ type: 'tool.started', toolUseId: 'c1', name: 'Bash', summary: 'glab mr create --fill' }])
    const done = mapCodexNotification('item/completed', { item: { type: 'commandExecution', id: 'c1', status: 'completed', exitCode: 0, aggregatedOutput: 'https://gitlab.com/g/p/-/merge_requests/7\n' } }, seen())
    expect(done[0]).toMatchObject({ type: 'tool.result', toolUseId: 'c1', isError: false, mrUrl: 'https://gitlab.com/g/p/-/merge_requests/7' })
    const failed = mapCodexNotification('item/completed', { item: { type: 'commandExecution', id: 'c2', status: 'completed', exitCode: 2, aggregatedOutput: 'boom' } }, seen())
    expect(failed[0]).toMatchObject({ isError: true, summary: 'boom' })
  })

  it('emits the agent message once it is complete, and the plan limits', () => {
    expect(mapCodexNotification('item/completed', { item: { type: 'agentMessage', text: 'Done.' } }, seen())).toEqual([{ type: 'message.text', text: 'Done.' }])
    expect(mapCodexNotification('item/completed', { item: { type: 'agentMessage', text: '  ' } }, seen())).toEqual([])
    const usage = mapCodexNotification('account/rateLimits/updated', { rateLimits: { primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 10 } } }, seen())
    expect(usage).toEqual([{ type: 'usage', windows: [{ key: 'five_hour', utilization: 0.25, resetsAt: 10, status: 'allowed' }] }])
  })

  it('reports errors that will not be retried', () => {
    expect(mapCodexNotification('error', { willRetry: true, error: { message: 'x' } }, seen())).toEqual([])
    expect(mapCodexNotification('error', { willRetry: false, error: { message: 'Usage limit reached' } }, seen())).toEqual([{ type: 'error', kind: 'rate_limit', message: 'Usage limit reached' }])
  })

  it('asks Nakoda about commands and edits in its own vocabulary, preferring a path outside the workspace', () => {
    expect(toolRequestFor('item/commandExecution/requestApproval', { command: 'sh -c x', commandActions: [{ command: 'git push' }] }, [], '/w')).toEqual({ tool: 'Bash', input: { command: 'git push' } })
    expect(toolRequestFor('item/fileChange/requestApproval', {}, [{ path: 'a.ts' }, { path: '/etc/hosts' }], '/w')).toEqual({ tool: 'Edit', input: { file_path: '/etc/hosts' } })
    expect(toolRequestFor('item/fileChange/requestApproval', {}, [{ path: 'src/a.ts' }], '/w')).toEqual({ tool: 'Edit', input: { file_path: 'src/a.ts' } })
    expect(toolRequestFor('item/permissions/requestApproval', {}, [], '/w')).toBeNull()
  })

  it('lists models with the effort levels Nakoda has, skipping hidden ones', () => {
    const models = modelsFromList({
      data: [
        { model: 'gpt-x', displayName: 'GPT X', description: 'fast', hidden: false, supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'ultra' }, { reasoningEffort: 'max' }] },
        { model: 'old', hidden: true },
      ],
    })
    expect(models).toEqual([{ value: 'gpt-x', displayName: 'GPT X', description: 'fast', resolvedModel: null, efforts: ['low', 'max'] }])
  })
})

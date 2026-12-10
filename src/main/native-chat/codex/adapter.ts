import { codexEnv } from '../../accounts/env'
import type { AdapterEvent, AgentAdapter, Turn, TurnOptions } from '../types'
import { tmpdir } from 'node:os'
import type { CompleteOptions } from '../types'
import { readCodexHistory } from './history'
import { classifyError, mapCodexNotification, modelsFromList, toolRequestFor } from './map'
import { CodexRpc } from './rpc'

type Obj = Record<string, unknown>

/**
 * Codex through `codex app-server` (JSON-RPC over stdio). One process per turn: start or resume the
 * thread, send the message, translate notifications into Nakoda events, and answer every approval
 * through `onToolRequest`, so Nakoda's own approval rules and cards decide (Codex runs with the
 * `untrusted` policy: it asks for anything not known to be read-only). The thread id is the chat's session id.
 */
export const codexAdapter: AgentAdapter = {
  agent: 'codex',
  readHistory: readCodexHistory,
  complete: completeCodex,
  startTurn(options: TurnOptions): Turn {
    let stopped = false
    let threadId = ''
    let turnId = ''
    let finished = false
    const changes = new Map<string, { path: string }[]>()
    let resolveDone: () => void = () => {}
    const done = new Promise<void>((r) => (resolveDone = r))

    const finish = (ok: boolean, rpc?: CodexRpc) => {
      if (finished) return
      finished = true
      options.onEvent({ type: 'turn.done', ok, numTurns: 1 })
      rpc?.close()
      resolveDone()
    }

    const emit = (events: AdapterEvent[]) => {
      for (const e of events) options.onEvent(e)
    }

    const rpc: CodexRpc = new CodexRpc(
      codexEnv(options.configDir),
      options.cwd,
      (method, params) => {
        if (method === 'turn/completed') {
          const turn = (params.turn ?? {}) as Obj
          const failed = turn.status === 'failed'
          if (failed && turn.error) {
            const message = String((turn.error as Obj).message ?? 'The turn failed')
            options.onEvent({ type: 'error', kind: classifyError(message), message })
          }
          finish(turn.status === 'completed', rpc)
          return
        }
        emit(mapCodexNotification(method, params, changes))
      },
      (id, method, params) => {
        const request = toolRequestFor(method, params, changes.get(String(params.itemId)) ?? [], options.cwd)
        if (!request) return rpc.respondError(id, `Nakoda does not handle ${method}`)
        options
          .onToolRequest(request)
          .then((answer) => rpc.respond(id, { decision: answer === 'allow' ? 'accept' : 'decline' }))
          .catch(() => rpc.respond(id, { decision: 'decline' }))
      },
      (reason) => {
        if (finished) return
        if (!stopped) options.onEvent({ type: 'error', kind: classifyError(reason), message: reason.includes('ENOENT') ? 'The Codex CLI was not found. Is `codex` installed and on your PATH?' : reason })
        finish(false)
      },
    )

    const run = async () => {
      await rpc.initialize()
      const common = {
        cwd: options.cwd,
        model: options.model || null,
        approvalPolicy: 'untrusted',
        sandbox: 'danger-full-access',
        developerInstructions: options.context || null,
      }
      const started = options.sessionId
        ? await rpc.request<{ model?: string }>('thread/resume', { threadId: options.sessionId, ...common })
        : await rpc.request<{ thread: { id: string }; model?: string }>('thread/start', common)
      threadId = options.sessionId ?? (started as { thread: { id: string } }).thread.id
      if (!options.sessionId) options.onEvent({ type: 'session.started', sessionId: threadId, model: started.model ?? options.model })
      if (stopped) return finish(false, rpc)
      const turn = await rpc.request<{ turn: { id: string } }>('turn/start', {
        threadId,
        input: [{ type: 'text', text: options.prompt, text_elements: [] }],
        model: options.model || null,
        effort: options.effort,
      })
      turnId = turn.turn.id
      if (stopped) void rpc.request('turn/interrupt', { threadId, turnId }).catch(() => undefined)
    }
    run().catch((error: Error) => {
      if (finished) return
      if (!stopped) options.onEvent({ type: 'error', kind: classifyError(error.message), message: error.message })
      finish(false, rpc)
    })

    return {
      stop: () => {
        stopped = true
        if (threadId && turnId) void rpc.request('turn/interrupt', { threadId, turnId }).catch(() => undefined)
        // If Codex does not confirm the interrupt, end the turn ourselves.
        setTimeout(() => finish(false, rpc), 3000).unref()
      },
      done,
    }
  },

  async listModels(configDir) {
    const rpc = new CodexRpc(codexEnv(configDir), undefined, () => {}, (id) => rpc.respondError(id, 'unsupported'), () => {})
    const timer = setTimeout(() => rpc.close(), 15_000)
    try {
      await rpc.initialize()
      return modelsFromList(await rpc.request('model/list', {}))
    } finally {
      clearTimeout(timer)
      rpc.close()
    }
  },
}

/**
 * One answer to one prompt, for a login: a throw-away thread from an empty temp folder, read-only, never
 * asking (`never` + `read-only` means it cannot run anything that needs a click), not saved.
 */
export async function completeCodex(options: CompleteOptions): Promise<string> {
  let answer = ''
  let resolveDone: () => void = () => {}
  let rejectDone: (e: Error) => void = () => {}
  const finished = new Promise<void>((resolve, reject) => {
    resolveDone = resolve
    rejectDone = reject
  })
  const rpc: CodexRpc = new CodexRpc(
    codexEnv(options.configDir),
    tmpdir(),
    (method, params) => {
      if (method === 'item/completed') {
        const item = (params.item ?? {}) as Obj
        if (item.type === 'agentMessage' && typeof item.text === 'string' && item.text.trim()) answer = item.text
      }
      if (method === 'turn/completed') {
        const turn = (params.turn ?? {}) as Obj
        if (turn.status === 'completed') resolveDone()
        else rejectDone(new Error(String((turn.error as Obj | undefined)?.message ?? `Codex did not finish the answer (${String(turn.status)}).`)))
      }
    },
    (id) => rpc.respondError(id, 'A draft uses no tools.'),
    (reason) => rejectDone(new Error(reason)),
  )
  const abort = () => rpc.close()
  options.signal?.addEventListener('abort', abort, { once: true })
  try {
    await rpc.initialize()
    const thread = await rpc.request<{ thread: { id: string } }>('thread/start', {
      cwd: tmpdir(),
      model: options.model || null,
      approvalPolicy: 'never',
      sandbox: 'read-only',
      ephemeral: true,
      baseInstructions: options.system,
    })
    await rpc.request('turn/start', {
      threadId: thread.thread.id,
      input: [{ type: 'text', text: options.prompt, text_elements: [] }],
      model: options.model || null,
      effort: options.effort,
    })
    await finished
    if (!answer) throw new Error('Codex ended without an answer.')
    return answer
  } finally {
    options.signal?.removeEventListener('abort', abort)
    rpc.close()
  }
}

import { type ChildProcess, spawn } from 'node:child_process'

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void }
export type RpcMessage = { id?: number | string; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message?: string } }

/**
 * A minimal JSON-RPC client over the stdio of `codex app-server` (one JSON message per line).
 * Server notifications and server requests (approvals) are handed to the callbacks.
 */
export class CodexRpc {
  private child: ChildProcess
  private next = 0
  private pending = new Map<number, Pending>()
  private buffer = ''
  private closed = false

  constructor(
    env: NodeJS.ProcessEnv,
    cwd: string | undefined,
    private onNotification: (method: string, params: Record<string, unknown>) => void,
    private onServerRequest: (id: number | string, method: string, params: Record<string, unknown>) => void,
    onExit: (reason: string) => void,
  ) {
    this.child = spawn('codex', ['app-server'], { env, cwd, stdio: ['pipe', 'pipe', 'ignore'] })
    this.child.on('error', (e) => {
      this.fail(e.message)
      onExit(e.message)
    })
    this.child.on('exit', (code) => {
      this.fail(`Codex stopped (exit ${code ?? 'signal'})`)
      onExit(`Codex stopped (exit ${code ?? 'signal'})`)
    })
    this.child.stdout?.on('data', (chunk: Buffer) => this.read(chunk.toString()))
  }

  private fail(reason: string): void {
    this.closed = true
    for (const p of this.pending.values()) p.reject(new Error(reason))
    this.pending.clear()
  }

  private read(text: string): void {
    this.buffer += text
    const lines = this.buffer.split('\n')
    this.buffer = lines.pop() ?? ''
    for (const line of lines) {
      let msg: RpcMessage
      try {
        msg = JSON.parse(line) as RpcMessage
      } catch {
        continue
      }
      if (msg.method && msg.id !== undefined) this.onServerRequest(msg.id, msg.method, msg.params ?? {})
      else if (msg.method) this.onNotification(msg.method, msg.params ?? {})
      else if (typeof msg.id === 'number') {
        const p = this.pending.get(msg.id)
        if (!p) continue
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(msg.error.message ?? 'Codex returned an error'))
        else p.resolve(msg.result)
      }
    }
  }

  private write(message: object): void {
    if (!this.closed) this.child.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
  }

  request<T = Record<string, unknown>>(method: string, params: object = {}): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Codex is not running'))
    const id = ++this.next
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      this.write({ id, method, params })
    })
  }

  notify(method: string): void {
    this.write({ method })
  }

  respond(id: number | string, result: object): void {
    this.write({ id, result })
  }

  respondError(id: number | string, message: string): void {
    this.write({ id, error: { code: -32601, message } })
  }

  async initialize(): Promise<void> {
    await this.request('initialize', { clientInfo: { name: 'nakoda', version: '0' }, capabilities: {} })
    this.notify('initialized')
  }

  close(): void {
    this.closed = true
    this.child.kill()
  }
}

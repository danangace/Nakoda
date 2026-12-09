import { execFileAsync } from '../../paths'
import { codexEnv } from '../env'
import type { Runner, StatusResult } from '../claude/status'

/** Turn the text `codex login status` prints (e.g. "Logged in using ChatGPT") into a status. */
export function parseCodexStatus(text: string, exitedOk: boolean): StatusResult {
  const line = text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '').trim()
  const none = { email: null, loginExpiresAt: null }
  if (!exitedOk || /not logged in/i.test(line)) return { loginStatus: 'logged_out', ...none, warning: null }
  if (/chatgpt/i.test(line)) return { loginStatus: 'logged_in', ...none, warning: null }
  if (/logged in/i.test(line)) {
    return { loginStatus: 'logged_in', ...none, warning: 'Logged in with an API key, not a ChatGPT subscription; usage may be billed.' }
  }
  return { loginStatus: 'error', ...none, warning: 'Unexpected output from `codex login status`' }
}

/** `codex login status` for one CODEX_HOME folder. Reads no tokens; only the CLI's own answer. */
export async function codexStatus(configDir: string, run: Runner = execFileAsync): Promise<StatusResult> {
  try {
    // Codex prints its answer to stderr (checked 2026-12-09), so read both streams.
    const { stdout, stderr } = await run('codex', ['login', 'status'], { env: codexEnv(configDir), timeout: 15_000 })
    return parseCodexStatus(`${stdout}${stderr ?? ''}`, true)
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; code?: unknown }
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`
    if (e.code === 'ENOENT' || !out.trim()) {
      return { loginStatus: 'error', email: null, loginExpiresAt: null, warning: 'Could not run `codex login status`. Is Codex installed?' }
    }
    return parseCodexStatus(out, false)
  }
}

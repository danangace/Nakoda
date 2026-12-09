import { describe, expect, it } from 'vitest'
import { codexEnv } from '../env'
import { codexStatus, parseCodexStatus } from './status'

describe('parseCodexStatus', () => {
  it('reads a ChatGPT login', () => {
    expect(parseCodexStatus('Logged in using ChatGPT\n', true)).toMatchObject({ loginStatus: 'logged_in', warning: null })
  })
  it('warns about an API-key login', () => {
    expect(parseCodexStatus('Logged in using an API key', true).warning).toMatch(/billed/)
  })
  it('reads logged out', () => {
    expect(parseCodexStatus('Not logged in', false).loginStatus).toBe('logged_out')
  })
})

describe('codexStatus', () => {
  it('reads the answer from stderr', async () => {
    const out = await codexStatus('/tmp/x', () => Promise.resolve({ stdout: '', stderr: 'Logged in using ChatGPT\n' }))
    expect(out.loginStatus).toBe('logged_in')
  })
  it('treats a non-zero exit with text as logged out, and a missing CLI as an error', async () => {
    const out = await codexStatus('/tmp/x', () => Promise.reject(Object.assign(new Error('x'), { stdout: '', stderr: 'Not logged in' })))
    expect(out.loginStatus).toBe('logged_out')
    const missing = await codexStatus('/tmp/x', () => Promise.reject(Object.assign(new Error('x'), { code: 'ENOENT' })))
    expect(missing.loginStatus).toBe('error')
  })
})

describe('codexEnv', () => {
  it('sets CODEX_HOME, strips API keys, and leaves the default folder alone', () => {
    const base = { PATH: '/bin', OPENAI_API_KEY: 'k', CODEX_HOME: '/old' }
    expect(codexEnv('/a/b', base, '/h')).toEqual({ PATH: '/bin', CODEX_HOME: '/a/b' })
    expect(codexEnv('/h/.codex', base, '/h')).toEqual({ PATH: '/bin' })
  })
})

import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { API } from '../../shared/api'
import type { AppEvent } from '../../shared/events'
import { EventBus } from '../events/bus'
import { openDb } from '../sqlite/db'
import { createApp as create } from './app'
import { TOKEN_HEADER, localHosts } from './security'

const token = 'a'.repeat(64)
const security = { token, allowedHosts: localHosts(4317) }
const host = { host: '127.0.0.1:4317' }
const createApp = (o: { security: typeof security; webRoot?: string }) => create({ ...o, db: openDb(':memory:') })

describe('createApp', () => {
  it('answers the health check without a token', async () => {
    const res = await createApp({ security }).request('/api/health', { headers: host })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, name: 'Nakoda' })
  })

  it('rejects api calls without or with a wrong token (AC-F2)', async () => {
    const app = createApp({ security })
    expect((await app.request('/api/anything', { headers: host })).status).toBe(401)
    expect((await app.request('/api/anything', { headers: { ...host, [TOKEN_HEADER]: 'b'.repeat(64) } })).status).toBe(401)
  })

  it('rejects a foreign origin and a foreign host (AC-F2)', async () => {
    const app = createApp({ security })
    const auth = { [TOKEN_HEADER]: token }
    expect((await app.request('/api/health', { headers: { ...host, origin: 'https://evil.example' } })).status).toBe(403)
    expect((await app.request('/api/health', { headers: { host: 'evil.example:4317', ...auth } })).status).toBe(403)
  })

  it('uses the PAT saved in Settings for MR lookups and keeps it out of the API response', async () => {
    const secretsDir = mkdtempSync(join(tmpdir(), 'nakoda-gitlab-'))
    const db = openDb(':memory:')
    try {
      vi.stubEnv('GITLAB_TOKEN', undefined)
      vi.stubEnv('GITLAB_PERSONAL_ACCESS_TOKEN', undefined)
      const request = vi.fn()
        .mockResolvedValueOnce(Response.json({ id: 1 }))
        .mockResolvedValueOnce(new Response(null, { status: 401 }))
        .mockResolvedValueOnce(Response.json({ state: 'merged' }))
      vi.stubGlobal('fetch', request)
      db.exec(`
        INSERT INTO repos (id, name, path, feature_base, created_at) VALUES ('r1', 'Repo', '/repo', 'main', 'now');
        INSERT INTO workspaces (id, repo_id, kind, name, branch, base, worktree_path, created_at, mr_url)
        VALUES ('w1', 'r1', 'feature', 'Work', 'work', 'main', '/work', 'now', 'https://gitlab.com/group/project/-/merge_requests/12');
      `)
      const app = create({ security, db, connectors: { secretsDir } })
      const headers = { ...host, [TOKEN_HEADER]: token, 'content-type': 'application/json' }
      const gitlab = `${API.gitProviderSettings}/gitlab`
      const bitbucket = `${API.gitProviderSettings}/bitbucket`
      expect((await app.request(gitlab, { headers: host })).status).toBe(401)
      expect(await (await app.request(gitlab, { headers })).json()).toEqual({ source: null })

      const save = (value: string) => app.request(gitlab, { method: 'PUT', headers, body: JSON.stringify({ token: value }) })
      expect(await (await save('saved-pat')).json()).toEqual({ source: 'saved' })
      expect((await save('rejected-pat')).status).toBe(400)
      expect(statSync(join(secretsDir, 'secrets.json')).mode & 0o777).toBe(0o600)

      const restarted = create({ security, db, connectors: { secretsDir } })
      expect(await (await restarted.request(gitlab, { headers })).json()).toEqual({ source: 'saved' })
      const status = await restarted.request(`${API.workspaces}/w1/mr`, { headers })
      expect(await status.json()).toEqual({ url: 'https://gitlab.com/group/project/-/merge_requests/12', status: 'merged' })
      expect(request).toHaveBeenLastCalledWith(
        'https://gitlab.com/api/v4/projects/group%2Fproject/merge_requests/12',
        expect.objectContaining({ headers: expect.objectContaining({ 'PRIVATE-TOKEN': 'saved-pat' }) }),
      )
      const savedBitbucket = await restarted.request(bitbucket, {
        method: 'PUT', headers, body: JSON.stringify({ token: 'bb-token', email: 'owner@example.com' }),
      })
      expect(await savedBitbucket.json()).toEqual({ source: 'saved' })
      expect(await (await restarted.request(gitlab, { method: 'DELETE', headers })).json()).toEqual({ source: null })
      expect(await (await restarted.request(bitbucket, { headers })).json()).toEqual({ source: 'saved' })
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      db.close()
      rmSync(secretsDir, { recursive: true, force: true })
    }
  })

  it('exchanges the token for an httponly cookie that authenticates later calls', async () => {
    const app = createApp({ security })
    const res = await app.request('/api/session', { method: 'POST', headers: { ...host, [TOKEN_HEADER]: token } })
    expect(res.status).toBe(200)
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Max-Age=2592000')
    const later = await app.request('/api/nope', { headers: { ...host, cookie: cookie.split(';')[0] ?? '' } })
    expect(later.status).toBe(404) // authenticated, route just doesn't exist
  })

  it('serves the built ui with spa fallback', async () => {
    const webRoot = mkdtempSync(join(tmpdir(), 'nakoda-web-'))
    writeFileSync(join(webRoot, 'index.html'), '<div id="root"></div>')
    const app = createApp({ security, webRoot })
    expect(await (await app.request('/', { headers: host })).text()).toContain('root')
    expect(await (await app.request('/workspaces/abc', { headers: host })).text()).toContain('root')
  })

  it('tells every open tab when a ticket changes, but not on a plain read', async () => {
    const bus = new EventBus()
    const seen: AppEvent[] = []
    bus.subscribe((e) => seen.push(e))
    const app = create({ security, db: openDb(':memory:'), bus })
    const auth = { ...host, [TOKEN_HEADER]: token, 'content-type': 'application/json' }
    await app.request('/api/tasks', { headers: auth })
    expect(seen).toEqual([])
    const res = await app.request('/api/tasks', { method: 'POST', headers: auth, body: JSON.stringify({ title: 'A' }) })
    expect(res.status).toBe(201)
    expect(seen).toEqual([{ type: 'tasks.changed' }])
  })
})

import type { Hono } from 'hono'
import { existsSync } from 'node:fs'
import { API } from '../../shared/api'
import type { GitProvider } from '../../shared/git-providers'
import type { Db } from '../sqlite/db'
import { archiveWorkspace } from './archive'
import { UserError } from '../errors'
import type { GitCredential } from '../git-providers'
import { getRepo } from '../settings/store'
import { parseMergeRequestUrl } from '../../shared/merge-request'
import { getMergeRequestStatus } from './merge-request'
import { detectRemoteProvider } from './git'
import { type StatusLookup, createWorkspace, getWorkspace, listWorkspaces, setLifecycle, setMergeRequestUrl, updateWorkspace } from './service'
import type { SetupRunner } from './setup-runner'

export type WorkspaceHooks = { status?: StatusLookup; setup?: SetupRunner; gitCredential?: (provider: GitProvider) => GitCredential | undefined }

export function registerWorkspaceRoutes(app: Hono, db: Db, hooks: WorkspaceHooks = {}): void {
  app.get(API.workspaces, (c) => c.json(listWorkspaces(db, hooks.status)))
  app.get(`${API.workspaces}/:id`, (c) => c.json(getWorkspace(db, c.req.param('id'), hooks.status)))
  app.get(`${API.workspaces}/:id/git-provider`, async (c) => {
    const workspace = getWorkspace(db, c.req.param('id'))
    const path = existsSync(workspace.worktreePath) ? workspace.worktreePath : getRepo(db, workspace.repoId).path
    c.header('Cache-Control', 'no-store')
    return c.json(await detectRemoteProvider(path, workspace.base))
  })
  app.get(`${API.workspaces}/:id/setup-log`, (c) => {
    getWorkspace(db, c.req.param('id'))
    return c.json({ log: hooks.setup?.log(c.req.param('id')) ?? '' })
  })
  app.patch(`${API.workspaces}/:id`, async (c) => c.json(updateWorkspace(db, c.req.param('id'), await c.req.json(), hooks.status)))
  app.put(`${API.workspaces}/:id/lifecycle`, async (c) => c.json(setLifecycle(db, c.req.param('id'), await c.req.json(), hooks.status)))
  app.get(`${API.workspaces}/:id/mr`, async (c) => {
    const { mrUrl } = getWorkspace(db, c.req.param('id'))
    c.header('Cache-Control', 'no-store')
    return c.json({ url: mrUrl, status: await getMergeRequestStatus(mrUrl, hooks.gitCredential) })
  })
  app.put(`${API.workspaces}/:id/mr`, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { url?: string | null }
    const raw = body.url?.trim()
    const url = raw ? parseMergeRequestUrl(raw) : null
    if (raw && !url) throw new UserError('invalid_mr_url', 'Paste a GitLab merge request, GitHub pull request, or Bitbucket pull request link.')
    setMergeRequestUrl(db, c.req.param('id'), url)
    return c.json(getWorkspace(db, c.req.param('id'), hooks.status))
  })
  app.post(`${API.workspaces}/:id/archive`, async (c) => {
    await archiveWorkspace(db, c.req.param('id'), await c.req.json().catch(() => ({})))
    return c.json({ ok: true })
  })
  app.post(API.workspaces, async (c) => {
    const ws = await createWorkspace(db, await c.req.json())
    // Setup runs in the background; its output streams over SSE (workspace.setup).
    void hooks.setup?.run(ws.id)
    return c.json(ws, 201)
  })
}

import type { Hono } from 'hono'
import { API } from '../../shared/api'
import { GitProvider, type GitProviderSettings, GIT_PROVIDERS } from '../../shared/git-providers'
import type { SecretStore } from '../connectors/secrets'
import { UserError } from '../errors'
import { gitLabEnvironmentToken, gitProviderRequest } from '../git-providers'
import type { Db } from '../sqlite/db'
import { listChromeProfiles } from '../system/browsers'
import { addRepo, getSettings, listRepos, removeRepo, saveSettings, updateRepo } from './store'

function parseProvider(id: string | undefined): GitProvider {
  const provider = GitProvider.safeParse(id)
  if (!provider.success) throw new UserError('git_provider_not_found', 'Unknown Git provider.', 404)
  return provider.data
}

export function registerSettingsRoutes(app: Hono, db: Db, secrets: SecretStore): void {
  app.get(API.settings, (c) => c.json(getSettings(db)))
  app.put(API.settings, async (c) => c.json(saveSettings(db, await c.req.json())))
  const providerSettings = (provider: GitProvider): GitProviderSettings => ({
    source: secrets.getGitCredential(provider) ? 'saved' : provider === 'gitlab' && gitLabEnvironmentToken() ? 'environment' : null,
  })
  const providerRoute = `${API.gitProviderSettings}/:provider`
  app.use(providerRoute, async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })
  app.get(providerRoute, (c) => c.json(providerSettings(parseProvider(c.req.param('provider')))))
  app.put(providerRoute, async (c) => {
    const provider = parseProvider(c.req.param('provider'))
    const body = await c.req.json<{ token?: unknown; email?: unknown } | null>()
    const token = typeof body?.token === 'string' ? body.token.trim() : ''
    if (!/^[!-~]+$/.test(token)) throw new UserError('invalid_git_token', 'Enter an access token.')
    const email = typeof body?.email === 'string' ? body.email.trim() : ''
    if (provider === 'bitbucket' && !/^[^\s:@]+@[^\s:@]+$/.test(email)) {
      throw new UserError('invalid_bitbucket_email', 'Enter your Atlassian account email.')
    }
    const credential = provider === 'bitbucket' ? { token, email } : { token }
    // Bitbucket's user endpoint needs a separate scope. PR lookups use the pull request scope.
    if (provider !== 'bitbucket') {
      const response = await gitProviderRequest(provider, 'user', credential).catch(() => null)
      const label = GIT_PROVIDERS[provider].label
      if (response?.status === 401 || response?.status === 403) {
        throw new UserError('git_token_rejected', `${label} rejected the token. Check that it is active and has read access.`)
      }
      if (!response?.ok) throw new UserError('git_provider_unreachable', `Could not verify the token with ${label}. Try again.`)
    }
    secrets.setGitCredential(provider, credential)
    return c.json(providerSettings(provider))
  })
  app.delete(providerRoute, (c) => {
    const provider = parseProvider(c.req.param('provider'))
    secrets.setGitCredential(provider, undefined)
    return c.json(providerSettings(provider))
  })
  app.get('/api/system/chrome-profiles', (c) => c.json(listChromeProfiles()))
  app.get(API.repos, (c) => c.json(listRepos(db)))
  app.post(API.repos, async (c) => c.json(await addRepo(db, await c.req.json()), 201))
  app.patch(`${API.repos}/:id`, async (c) => c.json(updateRepo(db, c.req.param('id'), await c.req.json())))
  app.delete(`${API.repos}/:id`, (c) => {
    removeRepo(db, c.req.param('id'))
    return c.json({ ok: true })
  })
}

import { parseMergeRequestUrl, type MergeRequestStatus } from '../../shared/merge-request'
import { type GitProvider, providerForOrigin } from '../../shared/git-providers'
import { execFileAsync } from '../paths'
import { type GitCredential, gitLabEnvironmentToken, gitProviderRequest } from '../git-providers'

function normalizeState(state: unknown): MergeRequestStatus {
  if (typeof state !== 'string') return 'unavailable'
  const value = state.toLowerCase()
  if (value === 'open' || value === 'opened') return 'open'
  if (value === 'merged') return 'merged'
  if (value === 'closed' || value === 'declined' || value === 'superseded') return 'closed'
  return 'unavailable'
}

async function requestStatus(provider: GitProvider, path: string, credential: GitCredential): Promise<MergeRequestStatus> {
  const response = await gitProviderRequest(provider, path, credential)
  if (!response.ok) return 'unavailable'
  const body = await response.json()
  return provider === 'github' && body?.merged === true ? 'merged' : normalizeState(body?.state)
}

export async function getMergeRequestStatus(
  link: string | null,
  savedCredential?: (provider: GitProvider) => GitCredential | undefined,
): Promise<MergeRequestStatus> {
  if (!link || !parseMergeRequestUrl(link)) return 'unavailable'

  try {
    const url = new URL(link)
    if (url.protocol !== 'https:' || url.username || url.password) return 'unavailable'

    const provider = providerForOrigin(url.origin)
    if (provider === 'bitbucket') {
      const [, repo, number] = /^\/([^/]+\/[^/]+)\/pull-requests\/(\d+)$/.exec(url.pathname) ?? []
      const credential = savedCredential?.(provider)
      if (!repo || !number || !credential?.email) return 'unavailable'
      return await requestStatus(provider, `repositories/${repo}/pullrequests/${number}`, credential)
    }

    const [, project, iid] = /^\/(.+?)(?:\/-)?\/merge_requests\/(\d+)$/.exec(url.pathname) ?? []
    const isGitLab = Boolean(project && iid)
    const [, repo, number] = /^\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(url.pathname) ?? []
    if (!isGitLab && (!repo || !number)) return 'unavailable'

    if (provider === 'gitlab' && project && iid) {
      const credential = savedCredential?.(provider)
      const token = credential?.token ?? gitLabEnvironmentToken()
      if (token) {
        const projectId = encodeURIComponent(decodeURIComponent(project))
        return await requestStatus(provider, `projects/${projectId}/merge_requests/${iid}`, { token })
      }
    }
    if (provider === 'github' && repo && number) {
      const credential = savedCredential?.(provider)
      if (credential) return await requestStatus(provider, `repos/${repo}/pulls/${number}`, credential)
    }

    const env: NodeJS.ProcessEnv = { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' }
    // Use host-specific CLI credentials for self-managed instances.
    const tokens = isGitLab
      ? ['GITLAB_TOKEN', 'GITLAB_PERSONAL_ACCESS_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN', 'CI_JOB_TOKEN']
      : ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN']
    if (url.host !== (isGitLab ? 'gitlab.com' : 'github.com')) {
      for (const key of tokens) delete env[key]
    }
    const options = { env, timeout: 10_000, maxBuffer: 1024 * 1024 }
    const { stdout } = project && iid
      ? await execFileAsync('glab', ['mr', 'view', iid, '--repo', `${url.origin}/${project}`, '--output', 'json'], options)
      : await execFileAsync('gh', ['pr', 'view', url.href, '--json', 'state'], options)
    return normalizeState(JSON.parse(stdout)?.state)
  } catch {
    // Missing CLI, credentials, or provider response leaves the status unknown.
  }
  return 'unavailable'
}

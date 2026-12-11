import { parseMergeRequestUrl, type MergeRequestStatus } from '../../shared/merge-request'
import { execFileAsync } from '../paths'

function normalizeState(state: unknown): MergeRequestStatus {
  if (typeof state !== 'string') return 'unavailable'
  const value = state.toLowerCase()
  if (value === 'open' || value === 'opened') return 'open'
  if (value === 'merged' || value === 'closed') return value
  return 'unavailable'
}

async function gitLabStatus(project: string, iid: string, token: string): Promise<MergeRequestStatus> {
  const projectId = encodeURIComponent(decodeURIComponent(project))
  const response = await fetch(`https://gitlab.com/api/v4/projects/${projectId}/merge_requests/${iid}`, {
    headers: { 'PRIVATE-TOKEN': token, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) return 'unavailable'
  return normalizeState((await response.json())?.state)
}

export async function getMergeRequestStatus(link: string | null): Promise<MergeRequestStatus> {
  if (!link || !parseMergeRequestUrl(link)) return 'unavailable'

  try {
    const url = new URL(link)
    if (url.protocol !== 'https:' || url.username || url.password) return 'unavailable'

    const [, project, iid] = /^\/(.+?)(?:\/-)?\/merge_requests\/(\d+)$/.exec(url.pathname) ?? []
    const isGitLab = Boolean(project && iid)
    if (!isGitLab && !/^\/[^/]+\/[^/]+\/pull\/\d+$/.test(url.pathname)) return 'unavailable'

    const token = process.env.GITLAB_TOKEN?.trim() || process.env.GITLAB_PERSONAL_ACCESS_TOKEN?.trim()
    if (project && iid && token && url.origin === 'https://gitlab.com') {
      return await gitLabStatus(project, iid, token)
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

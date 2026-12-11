import { parseMergeRequestUrl, type MergeRequestStatus } from '../../shared/merge-request'
import { execFileAsync } from '../paths'

export async function getMergeRequestStatus(link: string | null): Promise<MergeRequestStatus> {
  if (!link || !parseMergeRequestUrl(link)) return 'unavailable'

  try {
    const url = new URL(link)
    if (url.protocol !== 'https:' || url.username || url.password) return 'unavailable'

    const [, project, iid] = /^\/(.+?)(?:\/-)?\/merge_requests\/(\d+)$/.exec(url.pathname) ?? []
    const isGitLab = Boolean(project && iid)
    if (!isGitLab && !/^\/[^/]+\/[^/]+\/pull\/\d+$/.test(url.pathname)) return 'unavailable'

    const env: NodeJS.ProcessEnv = { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' }
    // Use host-specific CLI credentials for self-managed instances.
    const tokens = isGitLab
      ? ['GITLAB_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN', 'CI_JOB_TOKEN']
      : ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN']
    if (url.host !== (isGitLab ? 'gitlab.com' : 'github.com')) {
      for (const key of tokens) delete env[key]
    }
    const options = { env, timeout: 10_000, maxBuffer: 1024 * 1024 }
    const { stdout } = project && iid
      ? await execFileAsync('glab', ['mr', 'view', iid, '--repo', `${url.origin}/${project}`, '--output', 'json'], options)
      : await execFileAsync('gh', ['pr', 'view', url.href, '--json', 'state'], options)
    const state = JSON.parse(stdout)?.state?.toLowerCase()
    if (state === 'opened' || state === 'open') return 'open'
    if (state === 'merged' || state === 'closed') return state
  } catch {
    // Missing CLI, credentials, or provider response leaves the status unknown.
  }
  return 'unavailable'
}

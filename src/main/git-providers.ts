import type { GitProvider } from '../shared/git-providers'

export type GitCredential = { token: string; email?: string }

const API_ROOT = {
  gitlab: 'https://gitlab.com/api/v4/',
  github: 'https://api.github.com/',
  bitbucket: 'https://api.bitbucket.org/2.0/',
}

export function gitLabEnvironmentToken(): string | undefined {
  return process.env.GITLAB_TOKEN?.trim() || process.env.GITLAB_PERSONAL_ACCESS_TOKEN?.trim()
}

export function gitProviderRequest(provider: GitProvider, path: string, credential: GitCredential): Promise<Response> {
  const { token, email } = credential
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (provider === 'gitlab') headers['PRIVATE-TOKEN'] = token
  if (provider === 'github') headers.Authorization = `Bearer ${token}`
  if (provider === 'bitbucket') headers.Authorization = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`

  return fetch(`${API_ROOT[provider]}${path}`, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
}

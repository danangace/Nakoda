import { z } from 'zod/v4'

export const GitProvider = z.enum(['gitlab', 'github', 'bitbucket'])
export type GitProvider = z.infer<typeof GitProvider>

export const GitProviderSettings = z.object({ source: z.enum(['saved', 'environment']).nullable() })
export type GitProviderSettings = z.infer<typeof GitProviderSettings>

export const GIT_PROVIDERS = {
  gitlab: { label: 'GitLab', origin: 'https://gitlab.com' },
  github: { label: 'GitHub', origin: 'https://github.com' },
  bitbucket: { label: 'Bitbucket', origin: 'https://bitbucket.org' },
} as const

export function providerForOrigin(origin: string): GitProvider | undefined {
  return GitProvider.options.find((provider) => GIT_PROVIDERS[provider].origin === origin)
}

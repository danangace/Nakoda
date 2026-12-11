import { describe, expect, it, vi } from 'vitest'
import { detectRemoteProvider } from './git'

describe('detectRemoteProvider', () => {
  it.each([
    ['git@github.com:team/repo.git', 'github'],
    ['https://gitlab.com/team/repo.git', 'gitlab'],
    ['ssh://git@bitbucket.org/team/repo.git', 'bitbucket'],
  ])('detects the provider from %s', async (url, provider) => {
    const run = vi.fn()
      .mockResolvedValueOnce({ stdout: 'origin\n', stderr: '' })
      .mockResolvedValueOnce({ stdout: `${url}\n`, stderr: '' })
    expect(await detectRemoteProvider('/repo', 'main', run)).toEqual({ provider, remote: 'origin' })
  })

  it('uses the remote named by the base ahead of origin', async () => {
    const run = vi.fn()
      .mockResolvedValueOnce({ stdout: 'origin\nupstream\n', stderr: '' })
      .mockResolvedValueOnce({ stdout: 'git@github.com:team/repo.git\n', stderr: '' })
    expect(await detectRemoteProvider('/repo', 'upstream/main', run)).toEqual({ provider: 'github', remote: 'upstream' })
    expect(run).toHaveBeenLastCalledWith('/repo', ['remote', 'get-url', '--', 'upstream'])
  })

  it('leaves the provider unset when multiple remotes have no clear default', async () => {
    const run = vi.fn().mockResolvedValue({ stdout: 'fork\nupstream\n', stderr: '' })
    expect(await detectRemoteProvider('/repo', 'main', run)).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
  })
})

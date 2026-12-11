import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { execFileAsync } from '../paths'
import { getMergeRequestStatus } from './merge-request'

vi.mock('../paths', () => ({ execFileAsync: vi.fn() }))
const run = vi.mocked(execFileAsync)

describe('merge request status', () => {
  beforeEach(() => {
    run.mockReset()
    vi.stubEnv('GITLAB_TOKEN', undefined)
    vi.stubEnv('GITLAB_PERSONAL_ACCESS_TOKEN', undefined)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('reads a GitLab.com merge request directly with the configured PAT', async () => {
    vi.stubEnv('GITLAB_PERSONAL_ACCESS_TOKEN', 'test-pat')
    const request = vi.fn().mockResolvedValue(Response.json({ state: 'merged' }))
    vi.stubGlobal('fetch', request)

    expect(await getMergeRequestStatus('https://gitlab.com/group/subgroup/project/-/merge_requests/12')).toBe('merged')
    expect(request).toHaveBeenCalledWith(
      'https://gitlab.com/api/v4/projects/group%2Fsubgroup%2Fproject/merge_requests/12',
      expect.objectContaining({ headers: expect.objectContaining({ 'PRIVATE-TOKEN': 'test-pat' }), redirect: 'error' }),
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps the GitLab.com PAT away from other hosts', async () => {
    vi.stubEnv('GITLAB_TOKEN', 'test-pat')
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    run.mockResolvedValue({ stdout: '{"state":"opened"}', stderr: '' })

    expect(await getMergeRequestStatus('https://gitlab.example.com/group/project/-/merge_requests/12')).toBe('open')
    expect(request).not.toHaveBeenCalled()
    expect(run.mock.calls[0]?.[2]).toEqual(expect.objectContaining({
      env: expect.not.objectContaining({ GITLAB_TOKEN: 'test-pat' }),
    }))
  })

  it.each([
    ['opened', 'open'],
    ['merged', 'merged'],
    ['closed', 'closed'],
  ])('maps GitLab state %s to %s', async (state, status) => {
    run.mockResolvedValue({ stdout: JSON.stringify({ state }), stderr: '' })
    expect(await getMergeRequestStatus('https://gitlab.example.com/group/subgroup/project/-/merge_requests/12')).toBe(status)
    expect(run).toHaveBeenCalledWith('glab', [
      'mr', 'view', '12', '--repo', 'https://gitlab.example.com/group/subgroup/project', '--output', 'json',
    ], expect.objectContaining({ timeout: 10_000 }))
  })

  it('reads GitHub status using the saved pull request URL', async () => {
    const url = 'https://github.com/owner/repo/pull/42'
    run.mockResolvedValue({ stdout: '{"state":"MERGED"}', stderr: '' })
    expect(await getMergeRequestStatus(url)).toBe('merged')
    expect(run).toHaveBeenCalledWith('gh', ['pr', 'view', url, '--json', 'state'], expect.any(Object))
  })

  it('recognizes a merged GitHub PR even though the API reports it as closed', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ state: 'closed', merged: true }))
    vi.stubGlobal('fetch', request)
    const credential = vi.fn().mockReturnValue({ token: 'github-pat' })
    expect(await getMergeRequestStatus('https://github.com/owner/repo/pull/42', credential)).toBe('merged')
    expect(credential).toHaveBeenCalledWith('github')
    expect(request).toHaveBeenCalledWith(
      'https://api.github.com/repos/owner/repo/pulls/42',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer github-pat' }), redirect: 'error' }),
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('reads a declined Bitbucket Cloud PR using the Atlassian email and token', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ state: 'DECLINED' }))
    vi.stubGlobal('fetch', request)
    const credential = vi.fn().mockReturnValue({ email: 'user@example.com', token: 'bb-token' })
    expect(await getMergeRequestStatus('https://bitbucket.org/team/repo/pull-requests/8', credential)).toBe('closed')
    expect(credential).toHaveBeenCalledWith('bitbucket')
    expect(request).toHaveBeenCalledWith(
      'https://api.bitbucket.org/2.0/repositories/team/repo/pullrequests/8',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Basic ${Buffer.from('user@example.com:bb-token').toString('base64')}` }),
        redirect: 'error',
      }),
    )
    expect(run).not.toHaveBeenCalled()
  })

  it('reports unavailable when the provider cannot be reached', async () => {
    run.mockRejectedValue(new Error('Authentication required'))
    expect(await getMergeRequestStatus('https://gitlab.com/group/project/-/merge_requests/4')).toBe('unavailable')
  })

  it('skips CLI lookups for missing and insecure links', async () => {
    expect(await getMergeRequestStatus(null)).toBe('unavailable')
    expect(await getMergeRequestStatus('http://gitlab.example.com/group/project/-/merge_requests/4')).toBe('unavailable')
    expect(run).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { execFileAsync } from '../paths'
import { getMergeRequestStatus } from './merge-request'

vi.mock('../paths', () => ({ execFileAsync: vi.fn() }))
const run = vi.mocked(execFileAsync)

describe('merge request status', () => {
  beforeEach(() => {
    run.mockReset()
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

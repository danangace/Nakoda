import { describe, expect, it } from 'vitest'
import { createsMergeRequest, findMergeRequestUrl, parseMergeRequestUrl } from './merge-request'

describe('merge request urls', () => {
  it('finds a GitLab MR and a GitHub PR, keeping the last one', () => {
    expect(findMergeRequestUrl('Creating merge request\nhttps://gitlab.com/g/p/-/merge_requests/12\n')).toBe('https://gitlab.com/g/p/-/merge_requests/12')
    expect(findMergeRequestUrl('https://github.com/o/r/pull/3')).toBe('https://github.com/o/r/pull/3')
    expect(findMergeRequestUrl('see https://gitlab.com/g/p/-/merge_requests/1 and https://gitlab.com/g/p/-/merge_requests/2.')).toBe('https://gitlab.com/g/p/-/merge_requests/2')
    expect(findMergeRequestUrl('no link, issue https://gitlab.com/g/p/-/issues/5')).toBeNull()
  })
  it('knows which tool calls create one', () => {
    expect(createsMergeRequest('Bash', 'glab mr create --fill')).toBe(true)
    expect(createsMergeRequest('Bash', 'gh pr create --title x')).toBe(true)
    expect(createsMergeRequest('mcp__gitlab__create_merge_request', '')).toBe(true)
    expect(createsMergeRequest('Bash', 'glab mr view 12')).toBe(false)
    expect(createsMergeRequest('mcp__gitlab__get_merge_request', '')).toBe(false)
  })
  it('accepts only a bare link when typed by hand', () => {
    expect(parseMergeRequestUrl(' https://gitlab.com/g/p/-/merge_requests/9 ')).toBe('https://gitlab.com/g/p/-/merge_requests/9')
    expect(parseMergeRequestUrl('mr is https://gitlab.com/g/p/-/merge_requests/9')).toBeNull()
    expect(parseMergeRequestUrl('https://example.com')).toBeNull()
  })
})

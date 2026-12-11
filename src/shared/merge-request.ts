import { z } from 'zod/v4'

export const MergeRequestStatus = z.enum(['open', 'merged', 'closed', 'unavailable'])
export type MergeRequestStatus = z.infer<typeof MergeRequestStatus>

/** Matches GitLab merge requests and GitHub or Bitbucket pull requests in tool output. */
const MR_URL = /https?:\/\/[^\s<>"')\]]+?(?:\/-\/merge_requests\/\d+|\/merge_requests\/\d+|\/pull\/\d+)|https:\/\/bitbucket\.org\/[^\s/<>"')\]]+\/[^\s/<>"')\]]+\/pull-requests\/\d+/g

/** The last merge/pull request URL in a piece of text (what a create command prints at the end), or null. */
export function findMergeRequestUrl(text: string): string | null {
  const all = text.match(MR_URL)
  return all ? (all.at(-1) ?? null) : null
}

/** Is this a tool call that creates a merge/pull request (`glab mr create`, `gh pr create`, a create-MR tool)? */
export function createsMergeRequest(name: string, summary: string): boolean {
  return /create[_-]?(merge[_-]?request|pull[_-]?request)/i.test(name) || /\b(?:glab\s+mr|gh\s+pr)\s+create\b/i.test(summary)
}

/** Accept only an http(s) merge/pull request link typed by hand. */
export function parseMergeRequestUrl(input: string): string | null {
  const url = findMergeRequestUrl(input.trim())
  return url && url === input.trim() ? url : null
}

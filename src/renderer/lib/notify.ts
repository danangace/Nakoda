import type { WorkspaceStatus } from '../../shared/schemas'

/** Which status changes deserve a browser notification (only while the tab is hidden, AC-N2). */
export function notificationFor(status: WorkspaceStatus, hidden: boolean, agent = 'The agent'): string | null {
  if (!hidden) return null
  if (status === 'needs_approval') return `${agent} needs your approval`
  if (status === 'done') return `${agent} is done`
  if (status === 'error') return `${agent} stopped with an error`
  return null
}

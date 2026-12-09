import type { ReactNode } from 'react'
import { routePath } from '../../lib/route'
import { useRouter } from '../../store/router'
import { useWorkspaces } from '../../store/workspaces'
import { StatusDot } from './StatusDot'

/**
 * A real link to a workspace (`/workspaces/<id>`): a plain click opens it inside the app, while
 * ⌘/Ctrl-click, middle-click or "copy link" use the URL. Renders nothing when the workspace is
 * not in the list (e.g. archived).
 */
export function WorkspaceLink({ workspaceId, className, children }: { workspaceId: string | null; className?: string; children?: (name: string) => ReactNode }) {
  const navigate = useRouter((s) => s.navigate)
  const workspace = useWorkspaces((s) => s.workspaces.find((w) => w.id === workspaceId))
  if (!workspace) return null
  return (
    <a
      href={routePath({ name: 'workspace', id: workspace.id })}
      title="Open workspace"
      onClick={(e) => {
        e.stopPropagation()
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        navigate({ name: 'workspace', id: workspace.id })
      }}
      className={className ?? 'flex min-w-0 items-center gap-1.5 text-xs text-foreground/70 hover:text-foreground'}
    >
      {children ? (
        children(workspace.name)
      ) : (
        <>
          <StatusDot status={workspace.status} />
          <span className="truncate">{workspace.name}</span>
        </>
      )}
    </a>
  )
}

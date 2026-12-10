import { z } from 'zod/v4'

/** Agents Nakoda can drive. V1 ships Claude only; 'codex' is reserved (Design §7.3). */
export const AgentId = z.enum(['claude', 'codex'])
export type AgentId = z.infer<typeof AgentId>

const isoDate = z.string()
const nullableText = z.string().nullable()

export const AgentModels = z.object({
  list: z.array(z.string().min(1)).min(1),
  default: z.string().min(1),
})
export type AgentModels = z.infer<typeof AgentModels>

/** Where `nakoda start` / `nakoda open` open the UI. */
export const OpenIn = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('default') }),
  z.object({ kind: z.literal('chrome'), profile: z.string().min(1) }),
])
export type OpenIn = z.infer<typeof OpenIn>

/** A named place in the docs root, e.g. "Plan" → `plans/{yyyy-mm}/{iteration}/{feature}/{feature}.md`. */
export const DocPath = z.object({
  label: z.string().trim().min(1, 'Each doc path needs a name'),
  /** Relative to the docs root; `{placeholders}` are filled per workspace (see shared/doc-paths). */
  template: z.string().trim().min(1, 'Each doc path needs a path'),
})
export type DocPath = z.infer<typeof DocPath>

export const PermissionMode = z.enum(['ask', 'accept-edits', 'full'])
export type PermissionMode = z.infer<typeof PermissionMode>

export const Effort = z.enum(['low', 'medium', 'high', 'xhigh', 'max'])
export type Effort = z.infer<typeof Effort>

/** What a new chat starts with (Settings → Models); the composer pickers change it per chat. */
export const ChatDefaults = z.object({
  /** null = Claude's own default. */
  effort: Effort.nullable().default('medium'),
  permissionMode: PermissionMode.default('full'),
})
export type ChatDefaults = z.infer<typeof ChatDefaults>

/** What the Tasks page starts with (Settings → Tasks), so the filters need not be set at every visit. */
export const TaskDefaults = z.object({
  scope: z.enum(['mine', 'everyone']).default('mine'),
  boardId: z.number().int().nullable().default(null),
  /** 'active' = whichever iteration of the board is active now; a number = that one iteration. */
  iteration: z.union([z.literal('active'), z.number().int()]).nullable().default(null),
  /** A Helix status for tickets, null = all. */
  status: z.string().nullable().default(null),
  /** A subtask status (open / in_progress / done), null = all. */
  subStatus: z.string().nullable().default(null),
})
export type TaskDefaults = z.infer<typeof TaskDefaults>

export const Settings = z.object({
  /** Markdown folder browsed read-only (e.g. the Obsidian vault). */
  docsRoot: nullableText,
  /** Folders (relative to the docs root) that stay out of the Docs sidebar and folder suggestions. Hiding one hides everything inside it. */
  docsHidden: z.array(z.string()).default([]),
  /** Your own list of doc locations; every chat is told where they are for its workspace. */
  docPaths: z.array(DocPath).max(30, 'At most 30 doc paths'),
  workspacesDir: z.string().min(1),
  models: z.object({ claude: AgentModels }).catchall(AgentModels),
  openIn: OpenIn.default({ kind: 'default' }),
  chatDefaults: ChatDefaults.default({ effort: 'medium', permissionMode: 'full' }),
  taskDefaults: TaskDefaults.default({ scope: 'mine', boardId: null, iteration: null, status: null, subStatus: null }),
})
export type Settings = z.infer<typeof Settings>

export const RepoInput = z.object({
  path: z.string().min(1),
  setupScript: z.string().default(''),
  archiveScript: z.string().default(''),
  /** Default base for new workspaces, e.g. `origin/dev/tribe-2`. */
  featureBase: z.string().min(1),
  /** Branch name = prefix + workspace name, e.g. `feat/tribe-2/` + `rapikan-tabel`. */
  branchPrefix: z.string().default(''),
  sharedDirs: z.array(z.string()).default([]),
})
export type RepoInput = z.input<typeof RepoInput>

export const Repo = RepoInput.extend({ id: z.string(), name: z.string(), createdAt: isoDate })
export type Repo = z.infer<typeof Repo>

export const LoginStatus = z.enum(['logged_in', 'logged_out', 'unknown', 'error'])
export type LoginStatus = z.infer<typeof LoginStatus>

/** One usage limit window (e.g. 5-hour session, weekly), as the agent reports it. */
export const UsageWindow = z.object({
  key: z.string(),
  /** 0–1 */
  utilization: z.number(),
  /** Unix seconds */
  resetsAt: z.number().nullable(),
  status: z.string(),
})
export type UsageWindow = z.infer<typeof UsageWindow>

export const AccountUsage = z.object({ windows: z.array(UsageWindow), updatedAt: z.string() })
export type AccountUsage = z.infer<typeof AccountUsage>

/** An account is a folder holding an agent CLI login. Nakoda never stores tokens. */
export const Account = z.object({
  id: z.string(),
  agent: AgentId,
  label: z.string(),
  kind: z.enum(['attached', 'managed']),
  configDir: z.string(),
  email: nullableText,
  loginExpiresAt: nullableText,
  loginStatus: LoginStatus,
  warning: nullableText,
  isDefault: z.boolean(),
  lastCheckedAt: nullableText,
  /** Latest limits seen in a chat; null until the account has been used in Nakoda. */
  usage: AccountUsage.nullable(),
})
export type Account = z.infer<typeof Account>

export const DetectedLogin = z.object({ agent: AgentId, configDir: z.string(), attached: z.boolean() })
export type DetectedLogin = z.infer<typeof DetectedLogin>

export const WorkspaceStatus = z.enum(['idle', 'working', 'needs_approval', 'waiting', 'done', 'error'])
export type WorkspaceStatus = z.infer<typeof WorkspaceStatus>

/**
 * Where the work stands, as opposed to what the agent is doing right now (WorkspaceStatus).
 * Is the assigned ticket's board column; set by hand only on a workspace without a ticket.
 */
export const LIFECYCLES = ['planning', 'in_progress', 'in_review', 'done', 'dropped'] as const
export const Lifecycle = z.enum(LIFECYCLES)
export type Lifecycle = z.infer<typeof Lifecycle>

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = {
  planning: 'Planning',
  in_progress: 'In progress',
  in_review: 'In review',
  done: 'Done',
  dropped: 'Dropped',
}

/** Nothing left to do here: the worktree can go. */
export const isFinished = (l: Lifecycle | null): boolean => l === 'done' || l === 'dropped'

/** With a ticket this moves it to the matching board column; without one it is kept on the workspace. */
export const LifecycleInput = z.object({ lifecycle: Lifecycle })
export type LifecycleInput = z.infer<typeof LifecycleInput>

/** Field types a workflow can ask for (D-16). */
export const FieldType = z.enum(['text', 'link', 'docsFolder', 'branch', 'choice', 'longtext', 'links'])
export type FieldType = z.infer<typeof FieldType>

export const WorkflowField = z.object({
  /** Stable id used to store values. */
  key: z.string().regex(/^[a-z0-9_]+$/, 'key: lowercase letters, numbers, _'),
  /** Shown in the modal and usable in instructions as {Label}. */
  label: z.string().min(1),
  type: FieldType,
  required: z.boolean().default(false),
  default: z.string().optional(),
  help: z.string().optional(),
  /** Choices for type `choice`. */
  options: z.array(z.string().min(1)).optional(),
})
export type WorkflowField = z.infer<typeof WorkflowField>

export const WorkflowInput = z.object({
  name: z.string().trim().min(1),
  description: z.string().default(''),
  fields: z.array(WorkflowField),
  instructions: z.string().default(''),
})
export type WorkflowInput = z.input<typeof WorkflowInput>

export const Workflow = WorkflowInput.extend({ id: z.string(), createdAt: isoDate, updatedAt: isoDate })
export type Workflow = z.infer<typeof Workflow>

const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'use lowercase letters, numbers and dashes')

export const WorkspaceInput = z.object({
  repoId: z.string().min(1),
  /** Optional; Nakoda generates one when empty. */
  name: slug.optional(),
  /** null / missing = Free chat. */
  workflowId: z.string().nullable().optional(),
  values: z.record(z.string(), z.string()).default({}),
  /** Advanced: override the base branch. */
  base: z.string().optional(),
})
export type WorkspaceInput = z.input<typeof WorkspaceInput>

/** Editing a workspace after it exists: its type (Free chat or a workflow) and the field values. */
export const WorkspaceUpdate = z.object({
  workflowId: z.string().nullable(),
  values: z.record(z.string(), z.string()).default({}),
})
export type WorkspaceUpdate = z.input<typeof WorkspaceUpdate>

export const Workspace = z.object({
  id: z.string(),
  repoId: z.string(),
  name: z.string(),
  workflowId: nullableText,
  values: z.record(z.string(), z.string()),
  branch: z.string(),
  base: z.string(),
  worktreePath: z.string(),
  stage: z.string(),
  setupStatus: z.enum(['pending', 'running', 'done', 'failed', 'skipped']),
  status: WorkspaceStatus,
  /** Null when nothing says (no ticket, never set). */
  lifecycle: Lifecycle.nullable().default(null),
  /** `task` = follows the assigned ticket, `manual` = chosen by you. */
  lifecycleSource: z.enum(['task', 'manual']).nullable().default(null),
  /** The most recently used chat's agent + model (sidebar shows "Claude Sonnet"). */
  agent: z
    .object({
      agent: AgentId,
      model: z.string(),
      /** Login folder of that chat's account, e.g. `/Users/x/.claude-sid`; null when it has none. */
      configDir: z.string().nullable().default(null),
      /** That account's name (Settings → Accounts), e.g. "Sekolahmu". */
      accountLabel: z.string().nullable().default(null),
    })
    .nullable(),
  /** The merge/pull request for this branch, when there is one. */
  mrUrl: nullableText.default(null),
  createdAt: isoDate,
  archivedAt: nullableText,
})
export type Workspace = z.infer<typeof Workspace>

export const ChatStatus = WorkspaceStatus
export type ChatStatus = WorkspaceStatus

/** How much a chat may do without asking (composer permission picker). */
/** One model an account may use, as Claude Code reports it (Settings → Models toggles these). */
export const ModelOption = z.object({
  /** What Nakoda passes as `model`, e.g. `opus` or `claude-fable-5-1`. */
  value: z.string(),
  displayName: z.string(),
  description: z.string().default(''),
  /** The full model id an alias points to, e.g. `opus` → `claude-opus-5-5`. */
  resolvedModel: z.string().nullable().default(null),
  efforts: z.array(Effort).default([]),
})
export type ModelOption = z.infer<typeof ModelOption>

export const ModelCatalog = z.object({
  accountId: z.string(),
  models: z.array(ModelOption),
  fetchedAt: z.string(),
})
export type ModelCatalog = z.infer<typeof ModelCatalog>

export const ChatSettingsInput = z.object({
  model: z.string().min(1).optional(),
  effort: Effort.nullable().optional(),
  permissionMode: PermissionMode.optional(),
})
export type ChatSettingsInput = z.infer<typeof ChatSettingsInput>

export const ChatInput = z.object({
  workspaceId: z.string(),
  agent: AgentId,
  accountId: z.string(),
  model: z.string().min(1),
  title: z.string().optional(),
})
export type ChatInput = z.infer<typeof ChatInput>

export const Chat = z.object({
  id: z.string(),
  workspaceId: z.string(),
  agent: AgentId,
  accountId: nullableText,
  model: z.string(),
  sessionId: nullableText,
  permissionMode: PermissionMode.catch('accept-edits'),
  effort: Effort.nullable(),
  status: ChatStatus,
  title: z.string(),
  createdAt: isoDate,
  lastActiveAt: nullableText,
})
export type Chat = z.infer<typeof Chat>

export const DocNode: z.ZodType<DocNodeT> = z.lazy(() =>
  z.object({ name: z.string(), path: z.string(), dir: z.boolean(), children: z.array(DocNode).optional() }),
)
export type DocNodeT = { name: string; path: string; dir: boolean; children?: DocNodeT[] }

import { z } from 'zod/v4'
import { API } from '../../shared/api'
import { GitProvider, GitProviderSettings } from '../../shared/git-providers'
import { MergeRequestStatus } from '../../shared/merge-request'
import {
  Account,
  ModelCatalog,
  type AgentId,
  Chat,
  type ChatInput,
  type ChatSettingsInput,
  DetectedLogin,
  DocNode,
  Repo,
  type RepoInput,
  Settings,
  Workflow,
  type WorkflowInput,
  type Lifecycle,
  Workspace,
  type WorkspaceInput,
  type WorkspaceUpdate,
} from '../../shared/schemas'
import { ChatEvent } from '../../shared/events'
import { type BoardColumn, Task, type TaskInput, type TaskUpdate } from '../../shared/tasks'
import {
  AllowedTransitions,
  Connector,
  type ConnectorInput,
  ExternalPage,
  ExternalTicket,
  type ExternalQuery,
  type HelixWrite,
  Iteration,
  TestResult,
  WriteLogEntry,
  WriteOutcome,
  WritePreview,
} from '../../shared/connectors'
import { request } from './http-client'

const Ok = z.object({ ok: z.literal(true) })

export const SpecCheck = z.object({
  questionsPath: z.string().nullable(),
  total: z.number(),
  open: z.array(z.object({ id: z.string(), topic: z.string(), blocksCoding: z.boolean() })),
})
export type SpecCheck = z.infer<typeof SpecCheck>

export const BreakdownDraft = z.object({
  text: z.string(),
  notes: z.array(z.string()),
  count: z.number(),
  truncated: z.boolean(),
  model: z.string(),
  account: z.string(),
  rules: z.enum(['vault', 'built-in']),
})
export type BreakdownDraft = z.infer<typeof BreakdownDraft>

export const BreakdownSource = z.object({ docPath: z.string(), created: z.number(), updatedAt: z.string() })
export type BreakdownSource = z.infer<typeof BreakdownSource>

export const DirListing = z.object({
  path: z.string(),
  parent: z.string().nullable(),
  home: z.string(),
  dirs: z.array(z.object({ name: z.string(), path: z.string(), isGitRepo: z.boolean() })),
})
export type DirListing = z.infer<typeof DirListing>

export const Inspection = z.object({
  path: z.string(),
  name: z.string(),
  isGitRepo: z.boolean(),
  defaultBase: z.string().nullable(),
})
export type Inspection = z.infer<typeof Inspection>

export const DocFile = z.object({
  path: z.string(),
  fullPath: z.string(),
  frontmatter: z.record(z.string(), z.unknown()),
  body: z.string(),
  links: z.record(z.string(), z.string().nullable()),
})
export type DocFile = z.infer<typeof DocFile>

/** Typed calls to the runtime. Grows per topic. */
export const api = {
  getSettings: () => request('GET', API.settings, Settings),
  saveSettings: (settings: Settings) => request('PUT', API.settings, Settings, settings),
  chromeProfiles: () => request('GET', '/api/system/chrome-profiles', z.array(z.object({ dir: z.string(), name: z.string() }))),
  listDirs: (path?: string, hidden = false) =>
    request('GET', `/api/fs/dirs?${new URLSearchParams({ ...(path ? { path } : {}), ...(hidden ? { hidden: '1' } : {}) })}`, DirListing),
  inspectFolder: (path: string) => request('POST', '/api/projects/inspect', Inspection, { path }),
  cloneProject: (url: string, parentDir: string, name?: string) =>
    request('POST', '/api/projects/clone', Repo, { url, parentDir, name }),
  createProject: (parentDir: string, name: string) => request('POST', '/api/projects/create', Repo, { parentDir, name }),
  listRepos: () => request('GET', API.repos, z.array(Repo)),
  addRepo: (input: RepoInput) => request('POST', API.repos, Repo, input),
  updateRepo: (id: string, input: Partial<RepoInput>) => request('PATCH', `${API.repos}/${id}`, Repo, input),
  removeRepo: (id: string) => request('DELETE', `${API.repos}/${id}`, Ok),
  listAccounts: () => request('GET', API.accounts, z.array(Account)),
  detectLogins: () => request('GET', API.accountsDetect, z.array(DetectedLogin)),
  attachAccount: (agent: AgentId, configDir: string, label?: string) =>
    request('POST', API.accounts, Account, { agent, configDir, label }),
  checkAccount: (id: string) => request('POST', `${API.accounts}/${id}/check`, Account),
  refreshAccountUsage: (id: string) => request('POST', `${API.accounts}/${id}/usage`, Account),
  setDefaultAccount: (id: string) => request('POST', `${API.accounts}/${id}/default`, Account),
  accountModels: (id: string, refresh = false) => request('GET', `${API.accounts}/${id}/models${refresh ? '?refresh=1' : ''}`, ModelCatalog),
  renameAccount: (id: string, label: string) => request('PATCH', `${API.accounts}/${id}`, Account, { label }),
  removeAccount: (id: string) => request('DELETE', `${API.accounts}/${id}`, Ok),
  docsRoot: () => request('GET', API.docsRoot, z.object({ root: z.string() })),
  docsTree: (all = false) => request('GET', all ? `${API.docsTree}?all=1` : API.docsTree, z.array(DocNode)),
  docsFile: (path: string) => request('GET', `${API.docsFile}?path=${encodeURIComponent(path)}`, DocFile),
  openDocsFolder: (path: string) => request('POST', `${API.docsOpenFolder}?path=${encodeURIComponent(path)}`, Ok),
  listWorkflows: () => request('GET', '/api/workflows', z.array(Workflow)),
  createWorkflow: (input: WorkflowInput) => request('POST', '/api/workflows', Workflow, input),
  updateWorkflow: (id: string, input: WorkflowInput) => request('PUT', `/api/workflows/${id}`, Workflow, input),
  deleteWorkflow: (id: string) => request('DELETE', `/api/workflows/${id}`, Ok),
  listWorkspaces: () => request('GET', API.workspaces, z.array(Workspace)),
  getWorkspace: (id: string) => request('GET', `${API.workspaces}/${id}`, Workspace),
  getWorkspaceGitProvider: (id: string) =>
    request('GET', `${API.workspaces}/${id}/git-provider`, z.object({ provider: GitProvider, remote: z.string() }).nullable()),
  createWorkspace: (input: WorkspaceInput) => request('POST', API.workspaces, Workspace, input),
  updateWorkspace: (id: string, input: WorkspaceUpdate) => request('PATCH', `${API.workspaces}/${id}`, Workspace, input),
  setWorkspaceLifecycle: (id: string, lifecycle: Lifecycle) =>
    request('PUT', `${API.workspaces}/${id}/lifecycle`, Workspace, { lifecycle }),
  setWorkspaceMr: (id: string, url: string | null) => request('PUT', `${API.workspaces}/${id}/mr`, Workspace, { url }),
  getGitProviderSettings: (provider: GitProvider) =>
    request('GET', `${API.gitProviderSettings}/${provider}`, GitProviderSettings),
  saveGitProviderToken: (provider: GitProvider, token: string, email?: string) =>
    request('PUT', `${API.gitProviderSettings}/${provider}`, GitProviderSettings, { token, email }),
  removeGitProviderToken: (provider: GitProvider) =>
    request('DELETE', `${API.gitProviderSettings}/${provider}`, GitProviderSettings),
  getWorkspaceMr: (id: string) =>
    request('GET', `${API.workspaces}/${id}/mr`, z.object({ url: z.string().nullable(), status: MergeRequestStatus })),
  archiveWorkspace: (id: string, options: { deleteBranch: boolean; force: boolean }) =>
    request('POST', `${API.workspaces}/${id}/archive`, Ok, options),
  setupLog: (id: string) => request('GET', `${API.workspaces}/${id}/setup-log`, z.object({ log: z.string() })),
  listChats: (workspaceId: string) => request('GET', `${API.chats}?workspaceId=${encodeURIComponent(workspaceId)}`, z.array(Chat)),
  createChat: (input: ChatInput) => request('POST', API.chats, Chat, input),
  updateChat: (id: string, input: ChatSettingsInput) => request('PATCH', `${API.chats}/${id}`, Chat, input),
  deleteChat: (id: string) => request('DELETE', `${API.chats}/${id}`, Ok),
  chatEvents: (id: string) => request('GET', `${API.chats}/${id}/events`, z.array(ChatEvent)),
  sendMessage: (id: string, text: string) => request('POST', `${API.chats}/${id}/messages`, Ok, { text }),
  stopChat: (id: string) => request('POST', `${API.chats}/${id}/stop`, Ok),
  answerApproval: (approvalId: string, decision: 'allow' | 'deny') =>
    request('POST', `/api/approvals/${approvalId}`, Ok, { decision }),
  listTasks: () => request('GET', '/api/tasks', z.array(Task)),
  getTask: (id: string) => request('GET', `/api/tasks/${id}`, Task),
  createTask: (input: TaskInput) => request('POST', '/api/tasks', Task, input),
  updateTask: (id: string, input: TaskUpdate) => request('PATCH', `/api/tasks/${id}`, Task, input),
  moveTask: (id: string, column: BoardColumn) => request('POST', `/api/tasks/${id}/move`, Task, { column }),
  deleteTask: (id: string) => request('DELETE', `/api/tasks/${id}`, Ok),
  assignTask: (id: string, workspaceId: string) => request('POST', `/api/tasks/${id}/assign`, Task, { workspaceId }),
  unassignTask: (id: string) => request('POST', `/api/tasks/${id}/unassign`, Task),
  listConnectors: () => request('GET', '/api/connectors', z.array(Connector)),
  connectorEnvVars: (forWrite = false) => request('GET', `/api/connectors/env-vars${forWrite ? '?for=write' : ''}`, z.array(z.string())),
  createConnector: (input: ConnectorInput) => request('POST', '/api/connectors', Connector, input),
  updateConnector: (id: string, input: ConnectorInput) => request('PATCH', `/api/connectors/${id}`, Connector, input),
  removeConnector: (id: string) => request('DELETE', `/api/connectors/${id}`, Ok),
  testConnector: (id: string) => request('POST', `/api/connectors/${id}/test`, TestResult),
  testConnectorWrite: (id: string) => request('POST', `/api/connectors/${id}/test-write`, TestResult),
  previewHelixWrite: (id: string, action: HelixWrite) => request('POST', `/api/connectors/${id}/writes/preview`, WritePreview, action),
  /** Only after the person has seen the preview and said yes. */
  applyHelixWrite: (id: string, action: HelixWrite) => request('POST', `/api/connectors/${id}/writes`, WriteOutcome, { ...action, confirmed: true }),
  helixWrites: (id: string) => request('GET', `/api/connectors/${id}/writes`, z.array(WriteLogEntry)),
  ticketChildren: (id: string, key: string) => request('GET', `/api/connectors/${id}/tickets/${encodeURIComponent(key)}/children`, z.array(ExternalTicket)),
  mySubtasks: (id: string, q: { boardId?: number; iterationId: number }, refresh = false) => {
    const params = new URLSearchParams({ iterationId: String(q.iterationId) })
    if (q.boardId) params.set('boardId', String(q.boardId))
    if (refresh) params.set('refresh', '1')
    return request('GET', `/api/connectors/${id}/my-subtasks?${params}`, z.array(ExternalTicket))
  },
  transferTicket: (id: string, key: string) => request('POST', `/api/connectors/${id}/transfer`, Task, { key }),
  /** The few fields of a Helix ticket the change dialog needs. */
  connectorTicket: (id: string, key: string) =>
    request('GET', `/api/connectors/${id}/tickets/${encodeURIComponent(key)}`, z.object({ key: z.string(), title: z.string(), type: z.string(), status: z.string(), board: z.string().nullable(), boardId: z.number().nullable().default(null), url: z.string() })),
  breakdownSpecCheck: (path: string) => request('GET', `/api/breakdown/spec-check?path=${encodeURIComponent(path)}`, SpecCheck),
  breakdownDraft: (input: { connectorId: string; key: string; docPath: string; hint?: string; agent?: AgentId }) => request('POST', '/api/breakdown/draft', BreakdownDraft, input),
  breakdownSource: (connectorId: string, key: string) => request('GET', `/api/breakdown/source?connectorId=${encodeURIComponent(connectorId)}&key=${encodeURIComponent(key)}`, BreakdownSource.nullable()),
  saveBreakdownSource: (input: { connectorId: string; key: string; docPath: string; created: number }) => request('PUT', '/api/breakdown/source', BreakdownSource, input),
  connectorOwner: (id: string) => request('GET', `/api/connectors/${id}/me`, z.object({ id: z.number(), name: z.string(), username: z.string() })),
  helixTransitions: (id: string, boardId: number) => request('GET', `/api/connectors/${id}/boards/${boardId}/transitions`, AllowedTransitions),
  connectorBoards: (id: string) => request('GET', `/api/connectors/${id}/boards`, z.array(z.object({ id: z.number(), name: z.string() }))),
  connectorIterations: (id: string, boardId: number) => request('GET', `/api/connectors/${id}/iterations?boardId=${boardId}`, z.array(Iteration)),
  externalTickets: (id: string, q: ExternalQuery, refresh = false) => {
    const params = new URLSearchParams()
    if (q.page) params.set('page', String(q.page))
    if (q.boardId) params.set('boardId', String(q.boardId))
    if (q.iterationId) params.set('iterationId', String(q.iterationId))
    if (q.mine === false) params.set('mine', '0')
    for (const status of q.statuses ?? []) params.append('status', status)
    if (refresh) params.set('refresh', '1')
    return request('GET', `/api/connectors/${id}/tickets?${params}`, ExternalPage)
  },
}

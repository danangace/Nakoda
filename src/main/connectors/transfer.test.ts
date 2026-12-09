import { describe, expect, it } from 'vitest'
import { DEFECT, STORY, SUBTASK } from './fixtures/helix'
import { HelixClient } from './helix'
import { DEFAULT_MAPPINGS, appFromUrl, environmentFrom, pageUrlFrom, slug, toTaskInput, withParent } from './transfer'

const ids = { planning: 'planning', defect: 'defect' }
const ticket = async (body: unknown) =>
  new HelixClient({ baseUrl: 'https://helix.test', token: 'sidpjm_x', fetch: (async () => new Response(JSON.stringify(body))) as typeof fetch }).ticket('T2-1')

describe('toTaskInput', () => {
  it('turns a story into a Planning ticket: PRD, Figma and iteration filled, module left for a person, extra links kept in the text', async () => {
    const input = toTaskInput(await ticket(STORY), DEFAULT_MAPPINGS, ids, 'repo1')
    expect(input).toMatchObject({ kind: 'task', workflowId: 'planning', repoId: 'repo1', priority: 'high', title: 'Invoice Management - Phase 1' })
    expect(input.values).toEqual({ prd: 'https://docs.example.test/prd-1', figma: 'https://www.figma.com/design/abc/invoices', iteration: 'i-14b', module: '' })
    expect(input.description).toContain('## Objective')
    expect(input.description).toContain('## Other references\n\n- https://docs.example.test/prd-2')
    expect(input.description).toContain('## Subtasks (3)')
  })

  it('turns a defect into a Defect ticket with its steps, expected, actual and mapped severity and environment', async () => {
    const input = toTaskInput(await ticket(DEFECT), DEFAULT_MAPPINGS, ids, null)
    expect(input).toMatchObject({ kind: 'defect', workflowId: 'defect', repoId: null })
    expect(input.values).toMatchObject({
      defect: 'fe-link-redirect-after-login',
      environment: 'staging',
      severity: 'minor',
      iteration: 'i-15',
      steps: '1. Open the emailed link while logged out',
      expected: 'Land on the page after login',
      actual: 'Land on the dashboard',
      references: '',
    })
  })

  it('takes the page URL from the ticket text and the app from its host; no link means both stay empty', async () => {
    const withText = (steps: string) => ({ data: { ...DEFECT.data, steps_to_reproduce: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: steps }] }] } } })
    const input = toTaskInput(
      await ticket(withText('1. Design https://www.figma.com/design/abc 2. Open https://core.example.test/payments/42?tab=2, then click Pay. Screenshot https://x.test/a.png')),
      DEFAULT_MAPPINGS,
      ids,
      null,
    )
    expect(input.values).toMatchObject({ url_page: 'https://core.example.test/payments/42?tab=2', app: 'core' })
    expect(toTaskInput(await ticket(DEFECT), DEFAULT_MAPPINGS, ids, null).values).toMatchObject({ url_page: '', app: '' })
  })

  it('uses the edited mappings, and leaves a value empty when nothing maps', async () => {
    const raw = { data: { ...DEFECT.data, severity: 'high', type: 'defect_production' } }
    const custom = { severity: { high: 'critical' }, environment: { defect_production: 'production' } }
    expect(toTaskInput(await ticket(raw), custom, ids, null).values).toMatchObject({ severity: 'critical', environment: 'production' })
    expect(toTaskInput(await ticket(raw), { severity: {}, environment: {} }, ids, null).values).toMatchObject({ severity: '', environment: '' })
  })

  it('keeps every link on a defect, and has no workflow when the workflow is missing', async () => {
    const raw = { data: { ...DEFECT.data, fields: STORY.data.fields } }
    const input = toTaskInput(await ticket(raw), DEFAULT_MAPPINGS, { planning: null, defect: null }, null)
    expect(input.workflowId).toBeNull()
    expect(input.values.references?.split('\n')).toHaveLength(3)
  })
})

describe('withParent', () => {
  it('gives a subtask its story\'s text, PRD, Figma and (when missing) iteration, keeping its own iteration', async () => {
    const sub = await ticket(SUBTASK)
    expect(sub.parentKey).toBe('T2-3252')
    expect(sub.description).toBe('')
    const merged = withParent(sub, await ticket(STORY))
    const input = toTaskInput(merged, DEFAULT_MAPPINGS, ids, null)
    expect(input).toMatchObject({ kind: 'task', workflowId: 'planning', title: '[FE] Invoice list' })
    expect(input.values).toEqual({ prd: 'https://docs.example.test/prd-1', figma: 'https://www.figma.com/design/abc/invoices', iteration: 'i-13', module: '' })
    expect(input.description).toContain('## Parent story: [T2-3252](https://helix.test/tickets/T2-1) — Invoice Management - Phase 1')
    expect(input.description).toContain('### Objective\n\nLet finance manage invoices')
    // The story's own subtask list is not repeated inside the subtask.
    expect(input.description).not.toContain('Subtasks (')
  })
})

describe('slug', () => {
  it('makes a folder-safe name', () => expect(slug('[FE] Link  redirect!!')).toBe('fe-link-redirect'))
})

describe('appFromUrl', () => {
  it('finds a known app in the host and nothing otherwise', () => {
    expect(appFromUrl('https://expert.sekolah.test/x')).toBe('expert')
    expect(appFromUrl('https://staging-core.sekolah.test/x')).toBe('')
    expect(appFromUrl('not a url')).toBe('')
  })
})

describe('pageUrlFrom', () => {
  it('skips Helix and reference links', async () => {
    const t = { url: 'https://helix.test/tickets/T2-1', prdLinks: ['https://prd.test/p'], figmaLinks: [], sections: {}, description: 'See https://helix.test/tickets/T2-9 and https://prd.test/p and https://docs.google.com/d/1 and https://app.sekolah.test/home.' }
    expect(pageUrlFrom(t as never)).toBe('https://app.sekolah.test/home')
  })
})

describe('pageUrlFrom: the page, not the way to it', () => {
  const base = { url: 'https://helix.test/tickets/T2-1', prdLinks: [], figmaLinks: [], description: '', environment: null }
  const page = (steps: string, extra: Record<string, unknown> = {}) => pageUrlFrom({ ...base, sections: { steps_to_reproduce: steps }, ...extra } as never)

  it('prefers the page over the bare site address that opens the steps (T2-4012)', () => {
    expect(page('1. Masuk ke Core staging https://core.staging.sid.id dengan akun Admin.\n2. Buka https://core.staging.sid.id/manage-subscription/create.')).toBe('https://core.staging.sid.id/manage-subscription/create')
  })

  it('skips login pages and API links', () => {
    expect(page('1. Buka https://core.staging.sid.id/login 2. Buka https://core.staging.sid.id/payments/42 3. Lihat https://api.staging.sid.id/user/orders?platform_id=1')).toBe('https://core.staging.sid.id/payments/42')
    expect(page('Lihat https://api.staging.sid.id/user/orders')).toBe('')
  })

  it('reads the Environment line first, and falls back to the bare site address when that is all there is', () => {
    expect(page('1. Buka https://core.staging.sid.id', { environment: 'staging — Core https://core.staging.sid.id/manage-subscription/create' })).toBe('https://core.staging.sid.id/manage-subscription/create')
    expect(page('1. Buka https://core.staging.sid.id')).toBe('https://core.staging.sid.id')
  })
})

const t = (environment: string | null, type = 'defect') => ({ environment, type }) as never
const rawWith = (environment: string) => ({ data: { ...DEFECT.data, type: 'defect', environment } })

const valuesFor = async (environment: string) => toTaskInput(await ticket(rawWith(environment)), DEFAULT_MAPPINGS, ids, null).values

describe('environmentFrom and handling', () => {
  it('reads the first word of the Environment line, then the ticket type', () => {
    expect(environmentFrom(t('staging — Core https://x.test'), DEFAULT_MAPPINGS)).toBe('staging')
    expect(environmentFrom(t('Development'), DEFAULT_MAPPINGS)).toBe('dev')
    expect(environmentFrom(t('production'), DEFAULT_MAPPINGS)).toBe('production')
    expect(environmentFrom(t('', 'defect_staging'), DEFAULT_MAPPINGS)).toBe('staging')
    expect(environmentFrom(t(null), DEFAULT_MAPPINGS)).toBe('')
    expect(environmentFrom(t('somewhere else'), DEFAULT_MAPPINGS)).toBe('')
  })

  it('a defect gets its handling expectation from the environment', async () => {
    expect(await valuesFor('dev')).toMatchObject({ environment: 'dev', handling: 'defect development' })
    expect(await valuesFor('staging — Core')).toMatchObject({ environment: 'staging', handling: 'defect staging' })
    expect(await valuesFor('production')).toMatchObject({ environment: 'production', handling: 'hotfix' })
    expect(await valuesFor('')).toMatchObject({ environment: '', handling: '' })
  })
})

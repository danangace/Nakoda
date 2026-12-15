import { useEffect, useState } from 'react'
import type { Connector, HelixWrite, WriteOutcome, WritePreview } from '../../../shared/connectors'
import { api } from '../../api/nakoda'
import { errorText } from '../../lib/errors'
import { statusLabel } from '../../lib/tasks-tabs'
import { toast } from '../../store/toast'
import { Button } from '@/components/ui/button'
import { Field, Notice } from '../ui/Field'
import { Textarea } from '@/components/ui/textarea'
import { Modal } from '../ui/Modal'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select } from '../ui/SelectInput'

type Mode = 'status' | 'comment'
type Info = { title: string; status: string; next?: string[] | null }

/**
 * Change one Helix ticket: move its status (with a note in the same step) or comment. Nothing is sent
 * until the exact request has been shown and "Send to Helix" is pressed.
 */
export function HelixChangeDialog({ connector, ticketKey, onClose, onDone }: { connector: Connector; ticketKey: string; onClose: () => void; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>('status')
  const [info, setInfo] = useState<Info | null>(null)
  const [status, setStatus] = useState('')
  const [text, setText] = useState('')
  const [stage, setStage] = useState<'compose' | 'preview' | 'sent'>('compose')
  const [preview, setPreview] = useState<WritePreview | null>(null)
  const [outcome, setOutcome] = useState<WriteOutcome | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setInfo(null)
    setReadError(null)
    setStatus('')
    void (async () => {
      let ticket: Awaited<ReturnType<typeof api.connectorTicket>>
      try {
        ticket = await api.connectorTicket(connector.id, ticketKey)
      } catch (e) {
        if (alive) setReadError(errorText(e))
        return
      }
      if (!alive) return
      setInfo({ title: ticket.title, status: ticket.status })
      let next: string[] | null = null
      try {
        const boardId = ticket.boardId ?? (ticket.board
          ? (await api.connectorBoards(connector.id)).find((board) => board.name === ticket.board)?.id
          : undefined)
        if (boardId !== undefined && ticket.status) {
          const moves = await api.helixTransitions(connector.id, boardId)
          next = moves[ticket.type]?.[ticket.status]?.filter((target) => target !== ticket.status) ?? null
        }
      } catch {
        // Ticket details can still be shown when the transition lookup fails.
      }
      if (alive) setInfo({ title: ticket.title, status: ticket.status, next })
    })()
    return () => {
      alive = false
    }
  }, [connector.id, revision, ticketKey])

  const action = (): HelixWrite =>
    mode === 'status' ? { action: 'status', key: ticketKey, status, ...(text.trim() ? { comment: text.trim() } : {}) } : { action: 'comment', key: ticketKey, content: text }
  const ready = mode === 'status' ? Boolean(info?.next?.includes(status)) : text.trim() !== ''

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const showPreview = () =>
    run(async () => {
      setPreview(await api.previewHelixWrite(connector.id, action()))
      setStage('preview')
    })
  const send = () =>
    run(async () => {
      const result = await api.applyHelixWrite(connector.id, action())
      setOutcome(result)
      setStage('sent')
      if (mode === 'status') setRevision((value) => value + 1)
      if (result.ok) {
        toast.success('Helix updated', preview?.summary)
        onDone?.()
      }
    })

  return (
    <Modal title={`Update ${ticketKey} in Helix`} onClose={onClose} width="max-w-xl">
      <div className="space-y-4" data-testid="helix-change">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            {info?.title && <p className="text-sm text-foreground/80">{info.title}</p>}
            <p className="text-xs text-muted-foreground" role="status">
              Current Helix status <strong className="ml-1 text-foreground">{info?.status ? statusLabel(info.status) : info || readError ? 'Unavailable' : 'Loading…'}</strong>
            </p>
          </div>
          {stage === 'compose' && (
            <Button variant="ghost" size="sm" disabled={busy || (!info && !readError) || Boolean(info && info.next === undefined)} onClick={() => setRevision((value) => value + 1)}>
              Refresh status
            </Button>
          )}
        </div>
        {readError && <Notice tone="error">{readError}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}

        {stage === 'compose' && (
          <>
            <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
              <TabsList>
                <TabsTrigger value="status">Move status</TabsTrigger>
                <TabsTrigger value="comment">Comment</TabsTrigger>
              </TabsList>
            </Tabs>
            {mode === 'status' && (
              <Field label="Move to" hint={info?.next === null ? 'Could not read where this ticket may go.' : info?.next?.length === 0 ? 'Helix has no move from this status.' : undefined}>
                <Select aria-label="Move to" value={status} onValueChange={setStatus} options={(info?.next ?? []).map((s) => ({ value: s, label: statusLabel(s) }))} placeholder={info?.next?.length ? 'Choose a status…' : readError || info?.next !== undefined ? 'No statuses available' : 'Loading…'} disabled={!info?.next?.length} />
              </Field>
            )}
            <Field label={mode === 'status' ? 'Note (optional)' : 'Comment'} hint={mode === 'status' ? 'Saved with the move, as your comment on the ticket.' : 'Comments cannot be edited or deleted afterwards.'}>
              <Textarea aria-label={mode === 'status' ? 'Note' : 'Comment'} rows={4} className="field-sizing-fixed resize-y" value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            <div className="flex gap-2">
              <Button variant="default" disabled={!ready || busy} onClick={() => void showPreview()}>
                Review
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </>
        )}

        {stage === 'preview' && preview && (
          <>
            <p className="text-sm font-medium text-foreground">{preview.summary}</p>
            <div className="space-y-2" data-testid="helix-preview">
              {preview.requests.map((r) => (
                <div key={`${r.method}${r.path}${JSON.stringify(r.body)}`} className="rounded-md border border-border bg-background/40 p-2.5">
                  <div className="font-mono text-xs text-foreground">
                    {r.method} {r.path}
                  </div>
                  <pre className="mt-1 text-xs break-words whitespace-pre-wrap text-muted-foreground">{JSON.stringify(r.body, null, 2)}</pre>
                </div>
              ))}
            </div>
            {preview.notes.map((n) => (
              <Notice key={n} tone="info">
                {n}
              </Notice>
            ))}
            <div className="flex gap-2">
              <Button variant="default" data-testid="helix-send" disabled={busy} onClick={() => void send()}>
                {busy ? 'Sending…' : 'Send to Helix'}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setStage('compose')}>
                Back
              </Button>
            </div>
          </>
        )}

        {stage === 'sent' && outcome && (
          <>
            {outcome.ok ? <Notice tone="ok">Done. {outcome.done.map((d) => d.key).join(', ')} updated in Helix.</Notice> : <Notice tone="error">{outcome.failure?.message ?? 'Helix did not accept the change.'}</Notice>}
            {outcome.warnings.map((w) => (
              <Notice key={w} tone="info">
                {w}
              </Notice>
            ))}
            <div className="flex gap-2">
              {!outcome.ok && (
                <Button variant="secondary" onClick={() => setStage('compose')}>Edit</Button>
              )}
              <Button variant="default" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import { GitProvider, type GitProviderSettings as Settings, GIT_PROVIDERS } from '../../../shared/git-providers'
import { api } from '../../api/nakoda'
import { errorText } from '../../lib/errors'
import { Button } from '../ui/button'
import { Card, Field, Notice } from '../ui/Field'
import { Input } from '../ui/input'

const STATUS = {
  saved: 'Token saved',
  environment: 'Using a token from the runtime environment',
}

const TOKEN_HELP = {
  gitlab: 'Use a personal access token with read_api scope and access to the projects you want to track.',
  github: 'Use a personal access token with read access to pull requests in the repositories you want to track.',
  bitbucket: 'Use a Bitbucket Cloud API token with the read:pullrequest:bitbucket scope.',
}

function ProviderCard({ provider }: { provider: GitProvider }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [token, setToken] = useState('')
  const [email, setEmail] = useState('')
  const [replacing, setReplacing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    api.getGitProviderSettings(provider).then(
      (value) => { if (active) setSettings(value) },
      (cause: unknown) => { if (active) setError(errorText(cause)) },
    )
    return () => { active = false }
  }, [provider])

  const resetEditor = () => {
    setToken('')
    setEmail('')
    setReplacing(false)
    setError(null)
  }

  const update = async (action: () => Promise<Settings>) => {
    setBusy(true)
    setError(null)
    try {
      setSettings(await action())
      resetEditor()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  const isBitbucket = provider === 'bitbucket'
  const showSavedToken = settings?.source === 'saved' && !replacing
  const canSave = !busy && Boolean(token.trim()) && (!isBitbucket || Boolean(email.trim()))
  return (
    <Card title={GIT_PROVIDERS[provider].label}>
      <p role="status" className="text-sm text-muted-foreground">
        {settings ? (settings.source ? STATUS[settings.source] : 'No token configured') : error ? 'Settings unavailable' : 'Loading…'}
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      {showSavedToken && (
        <div className="space-y-4">
          <div aria-hidden="true" className="font-mono text-sm tracking-widest text-muted-foreground">••••••••</div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={() => { setError(null); setReplacing(true) }}>Replace token</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void update(() => api.removeGitProviderToken(provider))}>Remove token</Button>
          </div>
        </div>
      )}
      {settings && !showSavedToken && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSave) void update(() => api.saveGitProviderToken(provider, token, isBitbucket ? email : undefined))
          }}
        >
          {isBitbucket && (
            <Field label="Atlassian account email">
              <Input type="email" autoComplete="email" value={email} disabled={busy} onChange={(event) => setEmail(event.target.value)} />
            </Field>
          )}
          <Field label={isBitbucket ? 'API token' : 'Personal access token'} hint={TOKEN_HELP[provider]}>
            <Input type="password" autoComplete="off" value={token} disabled={busy} onChange={(event) => setToken(event.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!canSave}>Save token</Button>
            {replacing && (
              <Button type="button" variant="outline" disabled={busy} onClick={resetEditor}>Cancel</Button>
            )}
          </div>
        </form>
      )}
    </Card>
  )
}

export function GitProviderSettings() {
  return GitProvider.options.map((provider) => <ProviderCard key={provider} provider={provider} />)
}

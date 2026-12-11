import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, extname, sep } from 'node:path'
import type { Hono } from 'hono'
import { API } from '../../shared/api'
import { UserError } from '../errors'
import { execFileAsync } from '../paths'
import type { DocsService } from './service'

const pathParam = (value: string | undefined): string => {
  if (!value) throw new UserError('missing_path', 'Missing ?path=')
  return value
}

export function registerDocsRoutes(app: Hono, docs: DocsService): void {
  app.get(API.docsRoot, (c) => c.json({ root: docs.root() }))
  app.get(API.docsTree, (c) => c.json(docs.tree(c.req.query('all') === '1')))
  app.get(API.docsFile, (c) => c.json(docs.read(pathParam(c.req.query('path')))))
  app.get(API.docsDownload, (c) => {
    const { fullPath, content } = docs.source(pathParam(c.req.query('path')))
    const filename = encodeURIComponent(basename(fullPath)).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`)
    return c.body(content, 200, {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
      'Cache-Control': 'no-store',
    })
  })
  app.post(API.docsOpenFolder, async (c) => {
    const note = docs.safePath(pathParam(c.req.query('path')))
    if (extname(note) !== '.md' || !statSync(note, { throwIfNoEntry: false })?.isFile()) {
      throw new UserError('doc_not_found', 'Note not found.', 404)
    }
    const root = realpathSync(docs.root())
    const folder = realpathSync(dirname(note))
    if (folder !== root && !folder.startsWith(root.endsWith(sep) ? root : root + sep)) {
      throw new UserError('outside_docs_root', 'Path is outside the docs root.')
    }
    const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
    try {
      await execFileAsync(command, [folder], { timeout: 5000 })
    } catch (error) {
      // Explorer can exit with code 1 after handing the folder to its existing process.
      if (process.platform !== 'win32' || (error as { code?: unknown }).code !== 1) {
        throw new UserError('cannot_open_folder', 'Could not open the folder in the file manager.')
      }
    }
    return c.json({ ok: true })
  })
  app.get(API.docsAsset, (c) => {
    const { full, type } = docs.asset(pathParam(c.req.query('path')))
    try {
      return c.body(readFileSync(full), 200, { 'content-type': type, 'cache-control': 'no-cache' })
    } catch {
      throw new UserError('asset_not_found', 'Image not found', 404)
    }
  })
}

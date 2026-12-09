import { homedir } from 'node:os'
import { join } from 'node:path'
import { expandHome, isDirectory } from '../../paths'

/** Folders that may hold a Codex login: `~/.codex` plus a CODEX_HOME in use. */
export function codexLoginCandidates(home = homedir(), env: NodeJS.ProcessEnv = process.env): string[] {
  const dirs = new Set<string>()
  if (env.CODEX_HOME) dirs.add(expandHome(env.CODEX_HOME))
  dirs.add(join(home, '.codex'))
  return [...dirs].filter(isDirectory)
}

/** Also pick up sibling folders like `~/.codex-work`. */
export function codexSiblingDirs(home = homedir(), list: (dir: string) => string[]): string[] {
  return list(home)
    .filter((name) => /^\.codex-[\w-]+$/.test(name))
    .map((name) => join(home, name))
    .filter(isDirectory)
}

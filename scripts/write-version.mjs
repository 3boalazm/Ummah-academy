// Build fingerprint: writes dist/version.json so anyone can ask the LIVE site which commit it was built
// from (scripts/check-live.mjs does exactly that). Runs as the last step of `npm run build`.
//   { "commit": "7a6b5e6…", "short": "7a6b5e6", "branch": "main", "dirty": false, "builtAt": "2026-12-02T…Z" }
// `dirty: true` means files were modified and uncommitted when the site was built: the live site then
// contains something that is not in git.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
if (!existsSync(dist)) throw new Error('dist/ missing — run the build first');

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const commit = git('rev-parse', 'HEAD');
const info = {
  commit: commit || 'unknown',
  short: commit ? commit.slice(0, 7) : 'unknown',
  branch: git('rev-parse', '--abbrev-ref', 'HEAD') || 'unknown',
  // .claude/ holds local tool settings, not site content
  dirty: git('status', '--porcelain', '--', '.', ':!.claude').length > 0,
  builtAt: new Date().toISOString(),
};
writeFileSync(`${dist}/version.json`, JSON.stringify(info, null, 2) + '\n');
console.log(`[version] ${info.short} on ${info.branch}${info.dirty ? ' (uncommitted changes included)' : ''} → dist/version.json`);

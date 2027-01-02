// The audit check: fails on high or critical advisories in production dependencies that a patched release fixes.
// With AUDIT_BASE set to a commit, advisories that commit already has are printed as warnings instead, and so are
// advisories with no patched release (see src/lib/audit-gate.ts for why neither fails).
// Usage: [AUDIT_BASE=<commit>] node scripts/audit.ts
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Advisory, splitAdvisories } from '../src/lib/audit-gate.ts';

const ATTEMPTS = 3;
const DEPENDENCY_FILES = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'];

// A registry hiccup must not read as "no advisories": only a report with an `advisories` map counts as an answer.
const audit = (cwd?: string) => {
  let output = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const { stdout, stderr } = spawnSync('pnpm', ['audit', '--prod', '--json'], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
    output = `${stdout}\n${stderr}`;
    try {
      const report = JSON.parse(stdout) as { advisories?: Record<string, Advisory> };
      if (report.advisories) return Object.values(report.advisories);
    } catch {
      // Not JSON: fall through to the retry.
    }
  }
  console.error(`audit: pnpm audit gave no report after ${ATTEMPTS} attempts\n${output.trim()}`);
  process.exit(1);
};

// `pnpm audit` reads only the manifest and lockfile, so the base needs no checkout or install.
const auditCommit = (commit: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'audit-base-'));
  try {
    for (const file of DEPENDENCY_FILES) {
      const { status, stdout, stderr } = spawnSync('git', ['show', `${commit}:${file}`], {
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
      });
      if (status !== 0) throw new Error(`audit: cannot read ${file} at ${commit}\n${stderr}`);
      writeFileSync(join(dir, file), stdout);
    }
    return audit(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const describe = (a: Advisory) => `${a.module_name}: ${a.github_advisory_id} (${a.severity}) ${a.url ?? ''}`.trim();
const warn = (line: string) =>
  console.log(process.env.GITHUB_ACTIONS ? `::warning title=audit::${line}` : `warning: ${line}`);

const base = process.env.AUDIT_BASE;
const { blocking, inherited, unpatched } = splitAdvisories(audit(), base ? auditCommit(base) : []);

for (const a of unpatched) warn(`${describe(a)} has no patched release yet`);
for (const a of inherited) warn(`${describe(a)} is already in ${base}; the audit workflow tracks it`);

if (blocking.length) {
  console.error(`audit: ${blocking.length} advisory(ies) with a patched release`);
  for (const a of blocking) console.error(`  ${describe(a)} patched in ${a.patched_versions}`);
  process.exit(1);
}

console.log(`audit: ok (${inherited.length} already in the base, ${unpatched.length} without a patched release)`);

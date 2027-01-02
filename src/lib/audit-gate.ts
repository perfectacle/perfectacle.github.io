// Decides which `pnpm audit` advisories fail the audit check.
//
// An advisory blocks only when a patched release exists: that is the one case a change to this repository can fix.
// One without any patched release would fail every dependency PR until upstream ships, whatever the PR contains, so
// it is reported instead and left to the daily audit workflow, which keeps an issue open for it and opens the fix PR
// the day a patched release appears.
//
// The same holds for an advisory the base commit already has. Failing on it would block every other dependency PR,
// including a fix for a different advisory, until all of them are fixed at once. So only advisories a change brings in
// block it; the inherited ones are reported and stay with the daily audit workflow.

export interface Advisory {
  module_name: string;
  severity: string;
  github_advisory_id: string;
  // null (or the range `<0.0.0`) when no release fixes the advisory yet.
  patched_versions: string | null;
  url?: string;
  findings: { version: string }[];
}

const BLOCKING_LEVELS = new Set(['high', 'critical']);

export const hasPatchedRelease = (advisory: Pick<Advisory, 'patched_versions'>) => {
  const range = advisory.patched_versions?.trim() ?? '';
  return range !== '' && range !== '<0.0.0';
};

// Per installed major: a second copy in another major is new exposure, while a bump that stays vulnerable is not.
const keysOf = (a: Advisory) =>
  a.findings.map(f => `${a.module_name}@${f.version.split('.')[0]} ${a.github_advisory_id}`);

export const splitAdvisories = <T extends Advisory>(advisories: readonly T[], base: readonly Advisory[] = []) => {
  const severe = advisories.filter(a => BLOCKING_LEVELS.has(a.severity));
  const patched = severe.filter(hasPatchedRelease);
  const baseKeys = new Set(base.flatMap(keysOf));
  const inBase = (a: Advisory) => keysOf(a).every(key => baseKeys.has(key));
  return {
    blocking: patched.filter(a => !inBase(a)),
    inherited: patched.filter(a => inBase(a)),
    unpatched: severe.filter(a => !hasPatchedRelease(a)),
  };
};

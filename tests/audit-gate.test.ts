import { expect, test } from 'vitest';
import { hasPatchedRelease, splitAdvisories } from '../src/lib/audit-gate.ts';

const advisory = (severity: string, patched_versions: string | null) => ({
  module_name: 'pkg',
  severity,
  github_advisory_id: `GHSA-${severity}-${patched_versions ?? 'none'}`,
  patched_versions,
  findings: [{ version: '3.2.1' }],
});

test('an advisory with a patched release blocks', () => {
  const { blocking, unpatched } = splitAdvisories([advisory('high', '>=4.0.8'), advisory('critical', '>=2.3.3')]);
  expect(blocking).toHaveLength(2);
  expect(unpatched).toHaveLength(0);
});

test('an advisory nothing fixes yet is reported, not blocking', () => {
  const { blocking, unpatched } = splitAdvisories([advisory('high', null), advisory('critical', '<0.0.0')]);
  expect(blocking).toHaveLength(0);
  expect(unpatched).toHaveLength(2);
});

test('severities below high are ignored either way', () => {
  expect(splitAdvisories([advisory('moderate', '>=1.0.1'), advisory('low', null)])).toEqual({
    blocking: [],
    inherited: [],
    unpatched: [],
  });
});

test.each([null, '', '  ', '<0.0.0'])('%j means no patched release', range => {
  expect(hasPatchedRelease({ patched_versions: range })).toBe(false);
});

test('an advisory the base already has is reported, not blocking', () => {
  const old = advisory('high', '>=4.1.0');
  const added = advisory('critical', '>=2.3.3');
  expect(splitAdvisories([old, added], [old])).toEqual({ blocking: [added], inherited: [old], unpatched: [] });
});

test('the same advisory in another package is new', () => {
  const old = advisory('high', '>=4.1.0');
  const other = { ...old, module_name: 'other' };
  expect(splitAdvisories([other], [old]).blocking).toEqual([other]);
});

test('a copy in another major is new, a bump inside the major is not', () => {
  const old = advisory('high', '>=4.1.0');
  const bumped = { ...old, findings: [{ version: '3.2.2' }] };
  const second = { ...old, findings: [{ version: '3.2.1' }, { version: '2.8.0' }] };
  expect(splitAdvisories([bumped], [old]).inherited).toEqual([bumped]);
  expect(splitAdvisories([second], [old]).blocking).toEqual([second]);
});

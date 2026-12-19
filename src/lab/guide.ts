import type { CaseDef, CaseOutcome, Params } from './types.ts';
import { AXES } from './types.ts';

const LIBRARY_KEY = 'viber27.lab.guides.v1';

export interface GuideEntry {
  caseId: string;
  title: string;
  overall: number;
  date: string;
  markdown: string;
}

export function loadLibrary(): Record<string, GuideEntry> {
  try {
    return JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '{}') as Record<string, GuideEntry>;
  } catch {
    return {};
  }
}

export function saveGuide(entry: GuideEntry): void {
  try {
    const lib = loadLibrary();
    lib[entry.caseId] = entry;
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
  } catch {
    // Storage may be unavailable (private mode); the guide still exports.
  }
}

const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(2));

export function buildGuide(def: CaseDef, params: Params, outcome: CaseOutcome, date: string): string {
  const L: string[] = [];
  const status = outcome.gate ? 'Accepted (gate met)' : 'Draft (gate not met)';
  L.push(`# RFC: ${def.title}`, '');
  L.push(`- **Domain:** ${def.domain}`, `- **Level:** ${def.level}`, `- **Status:** ${status}`);
  L.push(`- **Overall score:** ${outcome.overall}/100 (gate at 60, all base metrics passing)`, `- **Generated:** ${date}`, '');

  L.push('## Context', '', def.brief, '', '### Constraints', '');
  for (const c of def.constraints) L.push(`- ${c}`);
  L.push('', '### Telemetry observed', '', '```', ...def.logs, '```', '');

  L.push('## Decisions', '', '| Dimension | Choice | Rationale |', '| --- | --- | --- |');
  for (const v of def.vars) {
    if (v.kind !== 'choice') continue;
    const opt = v.options.find(o => o.id === params[v.key]) ?? v.options[0];
    L.push(`| ${v.label} | ${opt.label} | ${opt.summary} |`);
  }
  L.push('', '## Parameters', '', '| Parameter | Value | Unit |', '| --- | --- | --- |');
  for (const v of def.vars) {
    if (v.kind !== 'num') continue;
    L.push(`| ${v.label} | ${fmt(Number(params[v.key]))} | ${v.unit || '-'} |`);
  }

  L.push('', '## Metrics', '', '| Metric | Value | Limit | Result |', '| --- | --- | --- | --- |');
  for (const m of outcome.base.metrics) {
    const cmp = m.dir === 'max' ? 'at most' : 'at least';
    L.push(`| ${m.label} | ${fmt(m.value)} ${m.unit} | ${cmp} ${fmt(m.limit)} | ${m.pass ? 'pass' : 'fail'} |`);
  }

  L.push('', '## Stress tests', '', '| Scenario | Stress | Result | Failing metrics |', '| --- | --- | --- | --- |');
  for (const s of outcome.stress) {
    L.push(`| ${s.label} | ${s.note} | ${s.pass ? 'pass' : 'fail'} | ${s.failing.join(', ') || '-'} |`);
  }

  L.push('', '## Trade-off scores', '', '| Axis | Score |', '| --- | --- |');
  for (const a of AXES) L.push(`| ${def.axisLabels[a]} | ${outcome.base.scores[a]}/100 |`);

  L.push('', '## Findings', '');
  for (const f of outcome.base.findings) L.push(`- ${f}`);

  L.push('', '## Failure modes', '');
  for (const f of def.failureModes) L.push(`- ${f}`);

  L.push('', '## Theoretical foundations', '');
  for (const r of def.references) L.push(`- ${r}`);

  L.push('', '## Next steps', '');
  for (const s of def.nextSteps) L.push(`- ${s}`);

  return L.join('\n') + '\n';
}

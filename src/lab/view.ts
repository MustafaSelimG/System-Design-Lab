import { CASES, getCase } from './cases/index.ts';
import { defaultParams, evaluateCase } from './engine.ts';
import { buildGuide, loadLibrary, saveGuide } from './guide.ts';
import { AXES, type CaseDef, type CaseOutcome, type Metric, type Params, type Series, type SimResult } from './types.ts';
import './lab.css';

type Stage = 'select' | 'brief' | 'sandbox' | 'stress' | 'guide';

const STAGES: Array<{ id: Stage; label: string }> = [
  { id: 'select', label: 'Case select' },
  { id: 'brief', label: 'Telemetry' },
  { id: 'sandbox', label: 'Sandbox' },
  { id: 'stress', label: 'Stress test' },
  { id: 'guide', label: 'Guide export' },
];

interface LabSession {
  caseId: string | null;
  stage: Stage;
  params: Record<string, Params>;
  outcome: Record<string, CaseOutcome | null>;
  markdown: Record<string, string>;
}

const session: LabSession = { caseId: null, stage: 'select', params: {}, outcome: {}, markdown: {} };
let root: HTMLElement | null = null;
let studio: HTMLElement | null = null;
let chartData: Series[] = [];

export function mountLab(): void {
  root = document.getElementById('labRoot');
  studio = document.querySelector<HTMLElement>('.studio-shell');
  if (!root) return;
  document.getElementById('labOpenBtn')?.addEventListener('click', () => openLab(true));
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  window.addEventListener('resize', () => {
    if (root && root.style.display !== 'none') drawCharts();
  });
}

function openLab(show: boolean): void {
  if (!root) return;
  root.style.display = show ? 'flex' : 'none';
  if (studio) studio.style.display = show ? 'none' : '';
  if (show) {
    render();
  } else {
    window.dispatchEvent(new Event('resize'));
  }
}

function currentCase(): CaseDef | null {
  return session.caseId ? (getCase(session.caseId) ?? null) : null;
}

function paramsFor(def: CaseDef): Params {
  if (!session.params[def.id]) session.params[def.id] = defaultParams(def);
  return session.params[def.id];
}

function invalidate(def: CaseDef): void {
  session.outcome[def.id] = null;
  session.markdown[def.id] = '';
}

function outcomeFor(def: CaseDef): CaseOutcome {
  let o = session.outcome[def.id];
  if (!o) {
    o = evaluateCase(def, paramsFor(def));
    session.outcome[def.id] = o;
  }
  return o;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtNum(v: number): string {
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-US');
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(Math.abs(v) < 1 ? 3 : 2);
}

function badge(pass: boolean): string {
  return `<span class="lab-badge ${pass ? 'ok' : 'bad'}">${pass ? 'pass' : 'fail'}</span>`;
}

function render(): void {
  if (!root) return;
  const def = currentCase();
  if (!def) session.stage = 'select';

  let body = '';
  if (session.stage === 'select' || !def) body = renderSelect();
  else if (session.stage === 'brief') body = renderBrief(def);
  else if (session.stage === 'sandbox') body = renderSandbox(def);
  else if (session.stage === 'stress') body = renderStress(def);
  else body = renderGuide(def);

  root.innerHTML = `${renderTopbar(def)}<main class="lab-main">${body}</main>`;
  if (def && session.stage === 'sandbox') refreshResults(def);
  drawCharts();
}

function renderTopbar(def: CaseDef | null): string {
  const steps = STAGES.map(s => {
    const disabled = s.id !== 'select' && !def;
    const on = session.stage === s.id;
    return `<button type="button" class="lab-step ${on ? 'on' : ''}" data-stage="${s.id}" ${disabled ? 'disabled' : ''}>${s.label}</button>`;
  }).join('');
  return `
    <header class="lab-topbar">
      <div class="lab-topbar-row">
        <button type="button" class="btn-subtle" data-act="observatory">← Observatory</button>
        <div class="lab-title"><span>Design Lab</span>${def ? esc(def.title) : 'Engineering case library'}</div>
      </div>
      <nav class="lab-steps" aria-label="Case flow">${steps}</nav>
    </header>`;
}

function renderSelect(): string {
  const lib = loadLibrary();
  const cards = CASES.map(
    c => `
      <article class="lab-card">
        <div class="lab-card-top"><span class="lab-domain">${esc(c.domain)}</span><span class="lab-level">${esc(c.level)}</span></div>
        <h2>${esc(c.title)}</h2>
        <p>${esc(c.brief.split('. ')[0])}.</p>
        <div class="lab-card-foot">
          <span>${c.vars.length} parameters · ${c.stress.length} stress tests</span>
          <button type="button" class="btn-accent" data-case="${c.id}">Open case →</button>
        </div>
      </article>`
  ).join('');
  const libRows = CASES.filter(c => lib[c.id])
    .map(
      c => `<div class="lab-lib-row"><div><strong>${esc(c.title)}</strong><small>Unlocked ${esc(lib[c.id].date)} · score ${lib[c.id].overall}/100</small></div><button type="button" class="btn-subtle" data-open-guide="${c.id}">Open guide</button></div>`
    )
    .join('');
  return `
    <section class="lab-section">
      <div class="lab-section-head"><h1>Select a case</h1><p>Each case is a production bottleneck. Tune the architecture in the sandbox, stress it, then export an RFC.</p></div>
      <div class="lab-card-grid">${cards}</div>
      <div class="lab-section-head"><h2>Guide library</h2><p>Guides unlock once a case passes its gate: all base metrics pass and the overall score is at least 60.</p></div>
      <div class="lab-lib">${libRows || '<p class="lab-muted">No guides unlocked yet. Solve a case to add its RFC here.</p>'}</div>
    </section>`;
}

function metricRows(metrics: Metric[]): string {
  return metrics
    .map(
      m => `<tr><td>${esc(m.label)}</td><td class="mono">${fmtNum(m.value)} <small>${esc(m.unit)}</small></td><td class="mono">${m.dir === 'max' ? '≤' : '≥'} ${fmtNum(m.limit)}</td><td>${badge(m.pass)}</td></tr>`
    )
    .join('');
}

function scoreBars(def: CaseDef, scores: SimResult['scores']): string {
  return AXES.map(
    a => `<div class="lab-score-row"><span>${esc(def.axisLabels[a])}</span><div class="lab-track"><i style="width:${scores[a]}%"></i></div><b class="mono">${scores[a]}</b></div>`
  ).join('');
}

function renderBrief(def: CaseDef): string {
  const baseline = def.simulate(defaultParams(def));
  chartData = baseline.series;
  return `
    <section class="lab-split">
      <div class="lab-pane">
        <div class="lab-meta"><span class="lab-domain">${esc(def.domain)}</span><span class="lab-level">${esc(def.level)}</span></div>
        <h1>${esc(def.title)}</h1>
        <p class="lab-lead">${esc(def.brief)}</p>
        <h3>Telemetry log</h3>
        <pre class="lab-log">${def.logs.map(esc).join('\n')}</pre>
        <h3>Constraints</h3>
        <ul class="lab-list">${def.constraints.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
        <div class="lab-actions"><button type="button" class="btn-accent" data-stage="sandbox">Open sandbox →</button></div>
      </div>
      <div class="lab-pane">
        <h3>Baseline telemetry <small class="lab-muted">default parameters</small></h3>
        <table class="lab-table"><thead><tr><th>Metric</th><th>Value</th><th>Limit</th><th></th></tr></thead><tbody>${metricRows(baseline.metrics)}</tbody></table>
        <div class="lab-charts">${chartBoxes(baseline.series)}</div>
      </div>
    </section>`;
}

function chartBoxes(series: Series[]): string {
  return series
    .map(
      (s, i) => `<figure class="lab-chart"><figcaption>${esc(s.label)} <small>${esc(s.unit)}</small></figcaption><canvas data-chart="${i}"></canvas></figure>`
    )
    .join('');
}

function renderSandbox(def: CaseDef): string {
  const p = paramsFor(def);
  const fields = def.vars
    .map(v => {
      if (v.kind === 'num') {
        const val = Number(p[v.key]);
        return `
          <label class="lab-field">
            <span>${esc(v.label)} <small>${esc(v.unit)}</small></span>
            <div class="lab-range"><input type="range" min="${v.min}" max="${v.max}" step="${v.step}" value="${val}" data-var="${v.key}" /><output>${fmtNum(val)}</output></div>
            <small class="lab-hint">${esc(v.hint)}</small>
          </label>`;
      }
      const opt = v.options.find(o => o.id === p[v.key]) ?? v.options[0];
      return `
        <label class="lab-field">
          <span>${esc(v.label)}</span>
          <select data-choice="${v.key}">${v.options.map(o => `<option value="${o.id}" ${o.id === opt.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
          <small class="lab-hint">${esc(opt.summary)}</small>
        </label>`;
    })
    .join('');
  return `
    <section class="lab-split lab-split-sandbox">
      <aside class="lab-pane lab-config">
        <div class="lab-section-head compact"><h1>Sandbox</h1><p>Edits recompute every metric instantly. Changes invalidate the stress results and guide draft.</p></div>
        ${fields}
        <div class="lab-actions">
          <button type="button" class="btn-subtle" data-act="reset">Reset to baseline</button>
          <button type="button" class="btn-accent" data-stage="stress">Stress test →</button>
        </div>
      </aside>
      <section class="lab-pane" id="labResults"></section>
    </section>`;
}

function refreshResults(def: CaseDef): void {
  const el = root?.querySelector<HTMLElement>('#labResults');
  if (!el) return;
  const result = def.simulate(paramsFor(def));
  chartData = result.series;
  const overall = Math.round(AXES.reduce((s, a) => s + result.scores[a], 0) / AXES.length);
  el.innerHTML = `
    <div class="lab-kpis">
      <div><small>Overall</small><b class="mono">${overall}</b></div>
      <div><small>Base gate</small><b>${result.metrics.every(m => m.pass) ? 'met' : 'open'}</b></div>
    </div>
    <h3>Trade-off scores</h3>
    <div class="lab-scores">${scoreBars(def, result.scores)}</div>
    <h3>Live metrics</h3>
    <table class="lab-table"><thead><tr><th>Metric</th><th>Value</th><th>Limit</th><th></th></tr></thead><tbody>${metricRows(result.metrics)}</tbody></table>
    <div class="lab-charts">${chartBoxes(result.series)}</div>
    <h3>Findings</h3>
    <ul class="lab-list">${result.findings.map(f => `<li>${esc(f)}</li>`).join('')}</ul>`;
}

function renderStress(def: CaseDef): string {
  const o = outcomeFor(def);
  const passCount = o.stress.filter(s => s.pass).length;
  return `
    <section class="lab-section">
      <div class="lab-section-head"><h1>Stress test</h1><p>Each profile re-runs the model with an edge-case change. Gate: base metrics pass and overall score ≥ 60.</p></div>
      <div class="lab-gate ${o.gate ? 'ok' : 'bad'}">
        <b>${o.gate ? 'Gate met: guide unlocked' : 'Gate not met: guide will be saved as a draft'}</b>
        <span class="mono">overall ${o.overall}/100 · stress ${passCount}/${o.stress.length} passing</span>
      </div>
      <div class="lab-split">
        <div class="lab-pane">
          <h3>Base configuration</h3>
          <table class="lab-table"><thead><tr><th>Metric</th><th>Value</th><th>Limit</th><th></th></tr></thead><tbody>${metricRows(o.base.metrics)}</tbody></table>
          <h3>Trade-off scores</h3>
          <div class="lab-scores">${scoreBars(def, o.base.scores)}</div>
        </div>
        <div class="lab-pane">
          <h3>Stress profiles</h3>
          <table class="lab-table"><thead><tr><th>Scenario</th><th>Result</th><th>Failing metrics</th></tr></thead>
          <tbody>${o.stress
            .map(s => `<tr><td><strong>${esc(s.label)}</strong><small class="lab-muted block">${esc(s.note)}</small></td><td>${badge(s.pass)}</td><td>${s.failing.map(esc).join(', ') || '<span class="lab-muted">none</span>'}</td></tr>`)
            .join('')}</tbody></table>
          <div class="lab-actions">
            <button type="button" class="btn-subtle" data-stage="sandbox">← Sandbox</button>
            <button type="button" class="btn-subtle" data-act="rerun">Re-run stress</button>
            <button type="button" class="btn-accent" data-stage="guide">Generate guide →</button>
          </div>
        </div>
      </div>
    </section>`;
}

function renderGuide(def: CaseDef): string {
  let md = session.markdown[def.id];
  if (!md) {
    const o = outcomeFor(def);
    md = buildGuide(def, paramsFor(def), o, new Date().toISOString().slice(0, 10));
    session.markdown[def.id] = md;
    if (o.gate) {
      saveGuide({ caseId: def.id, title: def.title, overall: o.overall, date: new Date().toISOString().slice(0, 10), markdown: md });
    }
  }
  const o = outcomeFor(def);
  return `
    <section class="lab-section">
      <div class="lab-section-head"><h1>Senior design guide</h1><p>${o.gate ? 'Accepted and saved to the guide library.' : 'Draft: the gate is not met, so this guide is not saved to the library.'}</p></div>
      <div class="lab-actions lab-guide-actions">
        <button type="button" class="btn-accent" data-act="download">Download .md</button>
        <button type="button" class="btn-subtle" data-act="print">Print / save as PDF</button>
        <button type="button" class="btn-subtle" data-act="regen">Regenerate</button>
        <button type="button" class="btn-subtle" data-stage="stress">← Stress test</button>
      </div>
      <pre class="lab-md">${esc(md)}</pre>
    </section>`;
}

function drawCharts(): void {
  if (!root) return;
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-chart]').forEach(canvas => {
    const s = chartData[Number(canvas.dataset.chart)];
    if (s) drawSeries(canvas, s);
  });
}

function drawSeries(canvas: HTMLCanvasElement, s: Series): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 300;
  const h = canvas.clientHeight || 120;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const vals = s.values;
  if (!vals.length) return;
  const hi = Math.max(...vals, s.limit ?? 0) * 1.1 || 1;
  const lo = Math.min(0, ...vals);
  const span = hi - lo || 1;
  const x = (i: number): number => (i / Math.max(1, vals.length - 1)) * w;
  const y = (v: number): number => h - 6 - ((v - lo) / span) * (h - 12);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let k = 1; k <= 3; k++) {
    const gy = (h / 4) * k;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  if (s.limit !== undefined) {
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(0, y(s.limit));
    ctx.lineTo(w, y(s.limit));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  vals.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.lineTo(x(vals.length - 1), h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.fill();
}

function onClick(e: Event): void {
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-stage],[data-case],[data-open-guide]');
  if (!target) return;
  const def = currentCase();

  if (target.dataset.act === 'observatory') return openLab(false);

  if (target.dataset.case) {
    session.caseId = target.dataset.case;
    session.stage = 'brief';
    render();
    return;
  }

  if (target.dataset.openGuide) {
    const id = target.dataset.openGuide;
    const entry = loadLibrary()[id];
    const picked = getCase(id);
    if (!entry || !picked) return;
    session.caseId = id;
    session.markdown[id] = entry.markdown;
    session.stage = 'guide';
    render();
    return;
  }

  if (target.dataset.stage) {
    session.stage = target.dataset.stage as Stage;
    render();
    return;
  }

  if (!def) return;

  switch (target.dataset.act) {
    case 'reset':
      session.params[def.id] = defaultParams(def);
      invalidate(def);
      render();
      break;
    case 'rerun':
      session.outcome[def.id] = null;
      render();
      break;
    case 'regen':
      invalidate(def);
      render();
      break;
    case 'download': {
      const md = session.markdown[def.id] || '';
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${def.id}-rfc.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      break;
    }
    case 'print':
      window.print();
      break;
    default:
      break;
  }
}

function onInput(e: Event): void {
  const t = e.target as HTMLInputElement;
  if (t.dataset.var === undefined) return;
  const def = currentCase();
  if (!def) return;
  paramsFor(def)[t.dataset.var] = Number(t.value);
  const out = t.parentElement?.querySelector('output');
  if (out) out.textContent = fmtNum(Number(t.value));
  invalidate(def);
  refreshResults(def);
  drawCharts();
}

function onChange(e: Event): void {
  const t = e.target as HTMLSelectElement;
  if (t.dataset.choice === undefined) return;
  const def = currentCase();
  if (!def) return;
  paramsFor(def)[t.dataset.choice] = t.value;
  invalidate(def);
  render();
}

import { audio } from './audio.ts';
import { LY, TY } from './constants.ts';
import { flowHealthTone } from './flow-check.ts';
import { KNOWLEDGE_GUIDE } from './knowledge.ts';
import { renderNodeSvg } from './logos.ts';
import { SCENARIO_POOL } from './scenarios.ts';
import { clamp, type Game } from './sim.ts';
import { describeNodeStatus } from './status.ts';
import type { FixSuggestion, NodeTypeId, SimEdge, SimNode, Stage } from './types.ts';

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as unknown as T;
}

export interface UIActions {
  onScenarioChanged: () => void;
  onNodeAction: (node: SimNode, action: string) => void;
  onQuickFix?: (node: SimNode, action: NonNullable<FixSuggestion['action']>) => void;
  onQuickLink?: (source: SimNode, target: SimNode) => void;
  onBoardChanged: () => void;
  onFlipEdge?: (edge: SimEdge) => void;
  onDeleteEdge?: (edge: SimEdge) => void;
  onFocusNode?: (nodeId: number) => void;
}

export class GameUI {
  private readonly rpsEl = el<HTMLElement>('rps');
  private readonly sucEl = el<HTMLElement>('suc');
  private readonly latEl = el<HTMLElement>('lat');
  private readonly cstEl = el<HTMLElement>('cst');
  private readonly bbEl = el<HTMLElement>('bb');
  private readonly hpEl = el<HTMLElement>('hp');
  private readonly godModeBtnEl = el<HTMLButtonElement>('godModeBtn');
  private readonly scenarioSelectEl = el<HTMLSelectElement>('scenarioSelect');
  private readonly briefEl = el<HTMLElement>('brief');
  private readonly critEl = document.getElementById('crit');
  private readonly ccEl = el<HTMLButtonElement>('cc');
  private readonly ttEl = el<HTMLElement>('tt');
  private readonly ppEl = el<HTMLElement>('pp');
  private readonly susWrapEl = el<HTMLElement>('susWrap');
  private readonly susBarEl = el<HTMLElement>('susBar');
  private readonly susTxtEl = el<HTMLElement>('susTxt');
  private readonly hbBtn = el<HTMLButtonElement>('hb');
  private readonly goBtn = el<HTMLButtonElement>('go');
  private readonly rstBtn = el<HTMLButtonElement>('rst');
  private readonly muBtn = el<HTMLButtonElement>('mu');
  private readonly palEl = el<HTMLElement>('pal');
  private readonly inspEl = el<HTMLElement>('insp');
  private readonly toastEl = el<HTMLElement>('toast');
  private readonly endEl = el<HTMLElement>('end');
  private readonly endCardEl = el<HTMLElement>('endc');

  private readonly flowPillEl = el<HTMLButtonElement>('flowPill');
  private readonly flowDotEl = el<HTMLElement>('flowDot');
  private readonly flowTextEl = el<HTMLElement>('flowText');
  private readonly flowPanelEl = el<HTMLElement>('flowPanel');
  private readonly flowPanelTitleEl = el<HTMLElement>('flowPanelTitle');
  private readonly flowCloseBtnEl = el<HTMLButtonElement>('flowCloseBtn');
  private readonly flowPanelBodyEl = el<HTMLElement>('flowPanelBody');

  private readonly studyBtnEl = el<HTMLButtonElement>('studyBtn');
  private readonly studyModalEl = el<HTMLElement>('studyModal');
  private readonly tabNutshellEl = el<HTMLButtonElement>('tabNutshell');
  private readonly tabPrimerEl = el<HTMLButtonElement>('tabPrimer');
  private readonly tabLldEl = el<HTMLButtonElement>('tabLld');
  private readonly studyCloseBtnEl = el<HTMLButtonElement>('studyCloseBtn');
  private readonly studyBodyEl = el<HTMLElement>('studyBody');

  private readonly wireDraftPathEl = el<SVGPathElement>('wireDraftPath');
  private readonly wireSnapCircleEl = el<SVGCircleElement>('wireSnapCircle');
  private readonly cablePillEl = el<HTMLElement>('cablePill');
  private readonly cableFlipBtnEl = el<HTMLButtonElement>('cableFlipBtn');
  private readonly cableDelBtnEl = el<HTMLButtonElement>('cableDelBtn');

  private selected: SimNode | null = null;
  private selectedEdge: SimEdge | null = null;
  private toastTimer = 0;
  private hintIndex = 0;
  private briefCollapsed = false;
  private briefHoverDismissed = false;
  private briefPointerOver = false;
  private briefFocused = false;
  private paletteCollapsed = false;
  private paletteHoverDismissed = false;
  private palettePointerOver = false;
  private paletteFocused = false;
  private flowSig = '';
  private studyTab: 'nutshell' | 'primer' | 'lld' = 'nutshell';

  constructor(
    private readonly game: Game,
    private readonly actions: UIActions
  ) {
    this.ccEl.addEventListener('click', () => {
      this.briefCollapsed = !this.briefCollapsed;
      this.briefHoverDismissed = this.briefCollapsed;
      this.updateBriefDisclosure();
    });
    this.briefEl.addEventListener('pointerenter', () => {
      this.briefPointerOver = true;
      this.briefHoverDismissed = false;
      this.updateBriefDisclosure();
    });
    this.briefEl.addEventListener('pointerleave', () => {
      this.briefPointerOver = false;
      if (!this.briefFocused) this.briefHoverDismissed = false;
      this.updateBriefDisclosure();
    });
    this.briefEl.addEventListener('focusin', () => {
      this.briefFocused = true;
      this.briefHoverDismissed = false;
      this.updateBriefDisclosure();
    });
    this.briefEl.addEventListener('focusout', () => {
      window.setTimeout(() => {
        this.briefFocused = this.briefEl.contains(document.activeElement);
        if (!this.briefFocused && !this.briefPointerOver) this.briefHoverDismissed = false;
        this.updateBriefDisclosure();
      }, 0);
    });

    this.muBtn.addEventListener('click', () => {
      audio.muted = !audio.muted;
      this.muBtn.textContent = audio.muted ? '🔇' : '🔊';
    });

    this.godModeBtnEl.addEventListener('click', () => {
      const enabled = this.game.toggleGodMode();
      this.endEl.classList.remove('on');
      this.syncGodModeUi();
      this.syncStage();
      this.syncHud();
      this.toast(
        enabled
          ? 'GODMODE on: budget is off and success is forced to 0%. No lives are lost.'
          : 'GODMODE off: budget enforcement and normal scoring are back.'
      );
    });

    this.goBtn.addEventListener('click', () => {
      if (!this.game.godMode) {
        const flowError = this.game.checkFlow().find(issue => issue.level === 'error');
        if (flowError) {
          this.openFlowPanel(true);
          this.toast(`⚠️ <b>${flowError.title}</b> ${flowError.fix}`);
          return;
        }
      }
      if (!this.game.startTraffic()) {
        this.toast('Traffic cannot start because the budget limit was exceeded.');
      }
      this.syncStage();
      this.syncFlow(true);
    });

    this.hbBtn.addEventListener('click', () => {
      const hints = this.game.S.hints ?? [];
      if (!hints.length) {
        this.toast('Compare target RPS, read/write ratio, and bottleneck measurements first.');
        return;
      }
      const hint = hints[Math.min(this.hintIndex, hints.length - 1)];
      const label =
        hint.level === 'constraint'
          ? 'Constraint'
          : hint.level === 'tradeoff'
            ? 'Trade-off'
            : 'Direction';
      this.hintIndex = Math.min(this.hintIndex + 1, hints.length);
      this.toast(`💡 <b>${label} ${Math.min(this.hintIndex, hints.length)}/${hints.length}</b> ${hint.text}`);
    });

    this.scenarioSelectEl.addEventListener('change', () => {
      this.selectScenario(this.scenarioSelectEl.value);
    });

    this.rstBtn.addEventListener('click', () => {
      this.game.stopTraffic();
      this.game.initBoard();
      this.selected = null;
      this.selectedEdge = null;
      this.syncInspector(null);
      this.syncStage();
      this.syncFlow(true);
      this.actions.onBoardChanged();
      this.toast('↺ Scene reset to its starting nodes.');
    });

    this.inspEl.addEventListener('click', e => {
      const target = e.target as HTMLElement;
      const fixBtn = target.closest<HTMLElement>('[data-fix]');
      if (fixBtn && this.selected) {
        const action = fixBtn.dataset.fix as NonNullable<FixSuggestion['action']>;
        this.actions.onQuickFix?.(this.selected, action);
        this.syncInspector(this.selected);
        this.syncFlow(true);
        return;
      }

      const linkBtn = target.closest<HTMLElement>('[data-quick-link]');
      if (linkBtn && this.selected) {
        const targetId = Number(linkBtn.dataset.quickLink);
        const dest = this.game.N.find(n => n.id === targetId);
        if (dest) this.actions.onQuickLink?.(this.selected, dest);
        this.syncInspector(this.selected);
        this.syncFlow(true);
        return;
      }

      const btn = target.closest<HTMLElement>('[data-a]');
      if (!btn || !this.selected) return;
      const action = btn.dataset.a!;
      this.actions.onNodeAction(this.selected, action);
      if (!this.game.N.includes(this.selected)) {
        this.selected = null;
      }
      this.syncInspector(this.selected);
      this.syncFlow(true);
    });

    this.flowPillEl.addEventListener('click', () => {
      const next = !this.flowPanelEl.classList.contains('on');
      this.openFlowPanel(next);
    });
    this.flowCloseBtnEl.addEventListener('click', () => this.openFlowPanel(false));
    this.flowPanelBodyEl.addEventListener('click', e => {
      const target = e.target as HTMLElement;
      const flipIdx = target.closest<HTMLElement>('[data-flow-flip]');
      if (flipIdx) {
        const issues = this.game.checkFlow();
        const issue = issues[Number(flipIdx.dataset.flowFlip)];
        if (issue?.edge) {
          this.actions.onFlipEdge?.(issue.edge);
          this.syncFlow(true);
        }
        return;
      }
      const focusEl = target.closest<HTMLElement>('[data-flow-node]');
      if (focusEl) {
        this.actions.onFocusNode?.(Number(focusEl.dataset.flowNode));
      }
    });

    this.studyBtnEl.addEventListener('click', () => {
      const open = !this.studyModalEl.classList.contains('on');
      this.setStudyOpen(open);
    });
    this.studyCloseBtnEl.addEventListener('click', () => this.setStudyOpen(false));
    this.studyModalEl.addEventListener('click', e => {
      if (e.target === this.studyModalEl) this.setStudyOpen(false);
    });
    this.tabNutshellEl.addEventListener('click', () => {
      this.studyTab = 'nutshell';
      this.renderStudyGuide();
    });
    this.tabPrimerEl.addEventListener('click', () => {
      this.studyTab = 'primer';
      this.renderStudyGuide();
    });
    this.tabLldEl.addEventListener('click', () => {
      this.studyTab = 'lld';
      this.renderStudyGuide();
    });
    this.studyBodyEl.addEventListener('click', e => {
      const scenarioBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-study-scenario]');
      if (!scenarioBtn) return;
      const id = scenarioBtn.dataset.studyScenario;
      if (!id) return;
      this.selectScenario(id);
      this.setStudyOpen(false);
    });

    this.cableFlipBtnEl.addEventListener('click', () => {
      if (!this.selectedEdge) return;
      this.actions.onFlipEdge?.(this.selectedEdge);
      this.syncFlow(true);
    });
    this.cableDelBtnEl.addEventListener('click', () => {
      if (!this.selectedEdge) return;
      this.actions.onDeleteEdge?.(this.selectedEdge);
      this.selectedEdge = null;
      this.cablePillEl.classList.remove('on');
      this.syncFlow(true);
    });

    this.palEl.addEventListener('click', e => {
      const toggle = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pal-toggle]');
      if (!toggle) return;
      this.paletteCollapsed = !this.paletteCollapsed;
      this.paletteHoverDismissed = this.paletteCollapsed;
      this.updatePaletteDisclosure();
    });
    this.palEl.addEventListener('pointerenter', () => {
      this.palettePointerOver = true;
      this.paletteHoverDismissed = false;
      this.updatePaletteDisclosure();
    });
    this.palEl.addEventListener('pointerleave', () => {
      this.palettePointerOver = false;
      if (!this.paletteFocused) this.paletteHoverDismissed = false;
      this.updatePaletteDisclosure();
    });
    this.palEl.addEventListener('focusin', () => {
      this.paletteFocused = true;
      this.paletteHoverDismissed = false;
      this.updatePaletteDisclosure();
    });
    this.palEl.addEventListener('focusout', () => {
      window.setTimeout(() => {
        this.paletteFocused = this.palEl.contains(document.activeElement);
        if (!this.paletteFocused && !this.palettePointerOver) this.paletteHoverDismissed = false;
        this.updatePaletteDisclosure();
      }, 0);
    });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (this.studyModalEl.classList.contains('on')) this.setStudyOpen(false);
        if (this.flowPanelEl.classList.contains('on')) this.openFlowPanel(false);
      }
    });

    this.renderStudyGuide();
    this.layout();
    window.addEventListener('resize', () => this.layout());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.layout(), 250));
  }

  private selectScenario(id: string): void {
    if (id === 'v1') this.game.loadV1();
    else this.game.loadScenario(id);
    this.hintIndex = 0;
    this.selected = null;
    this.selectedEdge = null;
    this.syncInspector(null);
    this.actions.onScenarioChanged();
    this.syncStage();
    this.syncFlow(true);
  }

  private syncGodModeUi(): void {
    this.godModeBtnEl.classList.toggle('on', this.game.godMode);
    this.godModeBtnEl.setAttribute('aria-pressed', String(this.game.godMode));
    this.godModeBtnEl.textContent = this.game.godMode ? 'GODMODE ON' : 'GODMODE';
  }

  private openFlowPanel(open: boolean): void {
    this.flowPanelEl.classList.toggle('on', open);
    this.flowPillEl.setAttribute('aria-expanded', String(open));
    if (open) this.syncFlow(true);
  }

  private setStudyOpen(open: boolean): void {
    this.studyModalEl.classList.toggle('on', open);
    this.studyBtnEl.setAttribute('aria-expanded', String(open));
    if (open) this.renderStudyGuide();
  }

  private renderStudyGuide(): void {
    const tab = this.studyTab;
    for (const [id, button] of [
      ['nutshell', this.tabNutshellEl],
      ['primer', this.tabPrimerEl],
      ['lld', this.tabLldEl],
    ] as const) {
      const on = tab === id;
      button.classList.toggle('on', on);
      button.setAttribute('aria-selected', String(on));
    }

    if (tab === 'nutshell') {
      const n = KNOWLEDGE_GUIDE.nutshell;
      this.studyBodyEl.innerHTML = `
        <h3>${n.title}</h3>
        <p class="study-lede">${n.lede}</p>
        <div class="study-grid">
          ${n.checklist
            .map(
              item => `<div class="study-box"><strong>${item.title}</strong><p>${item.text}</p></div>`
            )
            .join('')}
        </div>
        <h4>Traffic Signals → Architecture Pattern</h4>
        <div class="study-signals">
          ${n.signals
            .map(
              sig => `<div class="study-signal">
                <div><b>${sig.signal}</b><span>→ ${sig.answer}</span></div>
                <button type="button" data-study-scenario="${sig.scenarioId}">Try</button>
              </div>`
            )
            .join('')}
        </div>
        <h4>Core Trade-offs</h4>
        <div class="study-grid">
          ${n.tradeoffs
            .map(t => `<div class="study-box"><strong>${t.title}</strong><p>${t.text}</p></div>`)
            .join('')}
        </div>
      `;
    } else if (tab === 'primer') {
      const p = KNOWLEDGE_GUIDE.primer;
      this.studyBodyEl.innerHTML = `
        <h3>${p.title}</h3>
        <div class="study-grid">
          ${p.pillars
            .map(
              pillar => `<div class="study-box">
                <strong>${pillar.heading}</strong>
                <p>${pillar.summary}</p>
                <ul>${pillar.bullets.map(b => `<li>${b}</li>`).join('')}</ul>
              </div>`
            )
            .join('')}
        </div>
        <h4>Latency Numbers Every Engineer Should Know</h4>
        <table class="study-table">
          <tbody>
            ${p.latencyNumbers
              .map(row => `<tr><td>${row.op}</td><td><b>${row.time}</b></td><td>${row.note}</td></tr>`)
              .join('')}
          </tbody>
        </table>
        <h4>Availability Tiers</h4>
        <table class="study-table">
          <tbody>
            ${p.availabilityNines
              .map(row => `<tr><td><b>${row.tier}</b></td><td>${row.year}</td><td>${row.day}</td></tr>`)
              .join('')}
          </tbody>
        </table>
      `;
    } else {
      const lld = KNOWLEDGE_GUIDE.lld;
      this.studyBodyEl.innerHTML = `
        <h3>${lld.title}</h3>
        <p class="study-lede">${lld.lede}</p>
        <div class="study-grid">
          ${lld.pillars
            .map(
              pillar => `<div class="study-box">
                <strong>${pillar.heading}</strong>
                <p>${pillar.summary}</p>
                <ul>${pillar.bullets.map(b => `<li>${b}</li>`).join('')}</ul>
              </div>`
            )
            .join('')}
        </div>
        <h4>Classic problems</h4>
        <div class="study-signals">
          ${lld.problems
            .map(
              problem => `<div class="study-signal">
                <div><b>${problem.name}</b><span>${problem.teaches}</span></div>
                ${problem.scenarioId ? `<button type="button" data-study-scenario="${problem.scenarioId}">Try</button>` : ''}
              </div>`
            )
            .join('')}
        </div>
      `;
    }
  }

  private updateBriefDisclosure(): void {
    const expanded =
      !this.briefCollapsed ||
      (!this.briefHoverDismissed && (this.briefPointerOver || this.briefFocused));
    this.briefEl.classList.toggle('min', !expanded);
    this.ccEl.setAttribute('aria-expanded', String(expanded));
  }

  private updatePaletteDisclosure(): void {
    const expanded =
      !this.paletteCollapsed ||
      (!this.paletteHoverDismissed && (this.palettePointerOver || this.paletteFocused));
    this.palEl.classList.toggle('collapsed', !expanded);
    const toggle = this.palEl.querySelector<HTMLButtonElement>('[data-pal-toggle]');
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.textContent = expanded ? 'Hide' : 'Show';
    }
    this.layout();
  }

  layout(): void {
    const top = document.querySelector<HTMLElement>('.top');
    if (top) {
      this.briefEl.style.top = `${top.getBoundingClientRect().bottom + 10}px`;
    }
    const paletteHeight = this.palEl.getBoundingClientRect().height;
    this.inspEl.style.bottom = `calc(${paletteHeight + 20}px + env(safe-area-inset-bottom, 0px))`;
  }

  toast(html: string): void {
    this.toastEl.innerHTML = html;
    this.toastEl.classList.add('on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), 4200);
  }

  showEnd(
    html: string,
    btnLabel: string,
    onDismiss: () => void,
    secondary?: { label: string; onDismiss: () => void }
  ): void {
    const secondaryButton = secondary
      ? `<button id="secondaryEb" type="button">${secondary.label}</button>`
      : '';
    this.endCardEl.innerHTML = `${html}<br><br><button class="go" id="eb">${btnLabel}</button>${secondaryButton}`;
    this.endEl.classList.add('on');
    el<HTMLButtonElement>('eb').addEventListener('click', () => {
      this.endEl.classList.remove('on');
      onDismiss();
    });
    if (secondary) {
      el<HTMLButtonElement>('secondaryEb').addEventListener('click', () => {
        this.endEl.classList.remove('on');
        secondary.onDismiss();
      });
    }
  }

  showGameOver(onRestart: () => void): void {
    this.showEnd(
      '<div class="big">💥</div><h2>System crashed</h2><p>Three outages occurred. Review the architecture and start again.</p>',
      'Restart',
      onRestart
    );
  }

  showWinStage(
    stage: Stage,
    last: boolean,
    onNext: () => void,
    onExperiment: () => void
  ): void {
    this.showEnd(
      `<div class="big">${last ? '🏆' : '✅'}</div><h2>${stage.t}</h2><p>📖 ${stage.l}</p>`,
      last ? 'Play from the beginning' : 'Next stage ▶',
      onNext,
      {
        label: 'Experiment with this architecture',
        onDismiss: onExperiment,
      }
    );
  }

  renderPalette(): void {
    const keys = (Object.keys(TY) as NodeTypeId[]).filter(
      (k): k is Exclude<NodeTypeId, 'client'> => k !== 'client'
    );
    const buttons = keys
      .map(k => {
        const locked = !this.game.unlocked(k);
        const fresh = this.game.isFreshUnlock(k);
        const overBudget = !locked && !this.game.canAdd(k);
        const cls = [locked && 'lock', fresh && 'fresh', overBudget && 'budget-limit'].filter(Boolean).join(' ');
        const title = `${TY[k].n} · Cost ${TY[k].cost}${overBudget ? ' · Budget limit' : ''}`;
        return `<button data-t="${k}" class="${cls}" aria-disabled="${locked || overBudget}" title="${title}">${renderNodeSvg(k)}${TY[k].n}${locked ? ' 🔒' : ''}</button>`;
      })
      .join('');
    this.palEl.innerHTML = `<div class="pal-head"><strong>Services</strong><button type="button" data-pal-toggle aria-controls="pal-items">Hide</button></div><div class="pal-items" id="pal-items">${buttons}</div>`;
    this.updatePaletteDisclosure();
  }

  syncStage(): void {
    const stage = this.game.S;
    const keys = (Object.keys(TY) as NodeTypeId[]).filter(
      (k): k is Exclude<NodeTypeId, 'client'> => k !== 'client'
    );
    const freshlyUnlocked = keys.filter(k => this.game.isFreshUnlock(k));
    const openLayers = new Set([0, ...keys.filter(k => this.game.unlocked(k)).map(k => LY[k])]).size;

    this.hintIndex = 0;
    this.ccEl.textContent = `Level ${this.game.stageIndex + 1}/${this.game.stageCount} · ${openLayers}/6 layers`;
    this.syncGodModeUi();
    this.ttEl.textContent = stage.t;
    this.ppEl.textContent = stage.p;
    if (this.critEl) {
      const criteria = stage.criteria ?? [];
      this.critEl.innerHTML = criteria.map(item => `<li>${item}</li>`).join('');
      this.critEl.style.display = criteria.length ? '' : 'none';
    }
    this.goBtn.disabled = this.game.run;
    this.goBtn.textContent = this.game.run ? 'Traffic running…' : 'Start traffic ▶';
    this.scenarioSelectEl.innerHTML = `<option value="v1">Viber 27 · Campaign</option>${SCENARIO_POOL.map(
      scenario => `<option value="${scenario.id}">${scenario.title} · ${scenario.category}</option>`
    ).join('')}`;
    this.scenarioSelectEl.value = this.game.scenarioId ?? 'v1';
    this.scenarioSelectEl.title = this.game.scenarioTitle;
    this.renderPalette();

    if (freshlyUnlocked.length > 0 && !this.game.run) {
      this.toast(`🔓 New component: <b>${freshlyUnlocked.map(k => TY[k].n).join(', ')}</b>`);
      audio.play('unlock');
    }
    this.syncFlow(true);
    this.layout();
  }

  syncEdgeSelection(edge: SimEdge | null): void {
    this.selectedEdge = edge;
    if (!edge) this.cablePillEl.classList.remove('on');
  }

  syncWireOverlay(overlay: {
    draftPoints: Array<{ x: number; y: number }>;
    snapScreen: { x: number; y: number } | null;
    cableScreen: { x: number; y: number } | null;
  }): void {
    if (overlay.draftPoints.length > 1) {
      const d = overlay.draftPoints
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      this.wireDraftPathEl.setAttribute('d', d);
      this.wireDraftPathEl.classList.toggle('snapping', Boolean(overlay.snapScreen));
    } else {
      this.wireDraftPathEl.setAttribute('d', '');
      this.wireDraftPathEl.classList.remove('snapping');
    }

    if (overlay.snapScreen) {
      this.wireSnapCircleEl.setAttribute('cx', overlay.snapScreen.x.toFixed(1));
      this.wireSnapCircleEl.setAttribute('cy', overlay.snapScreen.y.toFixed(1));
      this.wireSnapCircleEl.classList.add('on');
    } else {
      this.wireSnapCircleEl.setAttribute('cx', '-100');
      this.wireSnapCircleEl.setAttribute('cy', '-100');
      this.wireSnapCircleEl.classList.remove('on');
    }

    if (overlay.cableScreen && this.selectedEdge) {
      this.cablePillEl.style.left = `${overlay.cableScreen.x.toFixed(1)}px`;
      this.cablePillEl.style.top = `${Math.max(76, overlay.cableScreen.y - 26).toFixed(1)}px`;
      this.cablePillEl.classList.add('on');
    } else {
      this.cablePillEl.classList.remove('on');
    }
  }

  syncFlow(force = false): void {
    const issues = this.game.checkFlow();
    const tone = flowHealthTone(issues);
    const sig = `${tone}|${issues.map(i => i.title).join(';')}`;
    if (!force && sig === this.flowSig) return;
    this.flowSig = sig;

    this.flowDotEl.className = `flow-dot ${tone}`;
    this.flowPillEl.className = `flow-pill ${tone}`;
    this.flowTextEl.textContent =
      tone === 'ok'
        ? 'Flow OK'
        : tone === 'error'
          ? `${issues.filter(i => i.level === 'error').length} Flow Error`
          : `${issues.length} Flow Check`;
    this.flowPanelTitleEl.textContent =
      issues.length === 0 ? 'Architecture Flow Check · Healthy' : `Flow Check (${issues.length})`;

    if (!issues.length) {
      this.flowPanelBodyEl.innerHTML =
        '<div class="flow-ok">All connected tiers form a clean path with no detected saturation or misdirection.</div>';
      return;
    }

    this.flowPanelBodyEl.innerHTML = issues
      .map(
        (issue, index) => `<div class="flow-item ${issue.level}">
          <div class="flow-item-top">
            <span class="flow-badge ${issue.level}">${issue.level.toUpperCase()}</span>
            ${issue.nodeId ? `<button type="button" class="flow-link" data-flow-node="${issue.nodeId}">${issue.title}</button>` : `<strong>${issue.title}</strong>`}
          </div>
          <p>${issue.why}</p>
          <small><b>Suggestion:</b> ${issue.fix}</small>
          ${issue.flip && issue.edge ? `<div class="flow-item-actions"><button type="button" data-flow-flip="${index}">⇄ Reverse wire</button></div>` : ''}
        </div>`
      )
      .join('');
  }

  syncInspector(selected: SimNode | null): void {
    this.selected = selected;
    if (!selected || !this.game.N.includes(selected)) {
      this.selected = null;
      this.inspEl.classList.remove('on');
      this.layout();
      return;
    }

    const def = TY[selected.t];
    const cap = this.game.capOf(selected);
    const capText = Number.isFinite(cap) ? `${Math.round(cap).toLocaleString('en-US')} RPS` : 'Unlimited';
    const status = describeNodeStatus(this.game, selected);
    this.inspEl.classList.add('on');

    const scaleButtons = def.sc
      ? ['−', '+', '+10', '⬆']
          .map(
            label =>
              `<button data-a="${label}" class="${label === '⬆' && selected.big ? 'on' : ''}">${label}</button>`
          )
          .join('')
      : '';

    const deleteButton =
      selected.t === 'client' ? '' : '<button data-a="✕" class="no">Delete</button>';
    const connectButton = '<button data-a="link" class="connect">Connect</button>';
    const fix = this.game.suggestFix(selected);
    const fixButton =
      fix?.action && (this.game.run || selected.u > 0.7 || selected.t === 'db')
        ? `<button type="button" class="fix-btn" data-fix="${fix.action}" title="${fix.why}">✨ ${fix.title}</button>`
        : '';

    const linkCandidates = this.game.N.filter(
      candidate =>
        candidate !== selected &&
        candidate.t !== 'client' &&
        !this.game.E.some(edge => edge.a === selected && edge.b === candidate)
    ).slice(0, 4);
    const quickLinks = linkCandidates.length
      ? `<div class="quick-links"><span>Quick link →</span>${linkCandidates
          .map(
            c =>
              `<button type="button" data-quick-link="${c.id}" title="Connect ${def.n} → ${TY[c.t].n}">${TY[c.t].n}</button>`
          )
          .join('')}</div>`
      : '';

    const good = def.goodWhen?.length ? `<small><b>Use when:</b> ${def.goodWhen.join(' ')}</small>` : '';
    const bad = def.badWhen?.length ? `<small><b>Costs:</b> ${def.badWhen.join(' ')}</small>` : '';
    const knowledge = `<details class="insp-details"><summary>Design notes & trade-offs</summary><div class="component-knowledge"><small>${def.what}</small><small>${def.why}</small><small>${def.analogy}</small><small>Examples: ${def.examples.join(', ')}</small>${good}${bad}${fix ? `<b>Suggestion:</b> ${fix.title} · ${fix.why}` : ''}</div></details>`;

    this.inspEl.innerHTML = `<div class="ii">${renderNodeSvg(selected.t, 'insp-ico')} <b>${def.n}</b> <span class="status-pill ${status.tone}">${status.label} · ${status.measure}</span><small>${status.figures} · cost ${this.game.costOf(selected).toLocaleString('en-US')} (cap ${capText})</small>${status.detail ? `<small>${status.detail}</small>` : ''}</div>${connectButton}${scaleButtons}${fixButton}${deleteButton}${quickLinks}${knowledge}`;
    this.layout();
  }

  syncHud(): void {
    const active = this.game.RR >= 1;
    const stage = this.game.S;
    const targetSec = stage.sec ?? 8;

    this.rpsEl.textContent = Math.round(this.game.RR).toLocaleString('en-US');
    this.sucEl.textContent = active ? `${Math.round(this.game.succ * 100)}%` : '—';
    this.latEl.textContent = active ? `${Math.round(this.game.lat * 1.8)} ms` : '—';
    if (this.game.godMode) {
      this.cstEl.textContent = 'UNLIMITED';
      this.bbEl.style.width = '100%';
      this.bbEl.style.background = 'var(--bad)';
    } else {
      this.cstEl.textContent = `${this.game.cst.toLocaleString('en-US')} / ${stage.B.toLocaleString('en-US')}`;
      this.bbEl.style.width = `${clamp((this.game.cst / stage.B) * 100, 0, 100)}%`;
      this.bbEl.style.background = this.game.cst > stage.B ? 'var(--bad)' : '';
    }
    this.hpEl.textContent = '❤'.repeat(this.game.lives) + '🖤'.repeat(3 - this.game.lives);
    this.palEl.querySelectorAll<HTMLButtonElement>('button[data-t]').forEach(button => {
      const type = button.dataset.t as Exclude<NodeTypeId, 'client'>;
      const locked = !this.game.unlocked(type);
      const overBudget = !locked && !this.game.canAdd(type);
      button.classList.toggle('budget-limit', overBudget);
      button.setAttribute('aria-disabled', String(locked || overBudget));
      button.title = `${TY[type].n} · Cost ${TY[type].cost}${overBudget ? ' · Budget limit' : ''}`;
    });

    if (this.game.run) {
      this.susWrapEl.style.display = 'block';
      const validationProgress = this.game.validating ? this.game.validation : this.game.sus;
      const phase = this.game.validating ? 'Validation' : 'Stability';
      this.susBarEl.style.width = `${clamp((validationProgress / targetSec) * 100, 0, 100)}%`;
      this.susTxtEl.textContent = `${phase}: ${validationProgress.toFixed(1)} / ${targetSec} sec`;
    } else {
      this.susWrapEl.style.display = 'none';
    }
    this.syncFlow(false);
  }
}

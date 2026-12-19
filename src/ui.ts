import {
  BADGES,
  architectRank,
  loadProfileState,
  recordCaseCompletion,
  type ProfileState,
} from './badges.ts';
import { audio } from './audio.ts';
import type { ObservatoryScene, StageViewMode } from './observatory.ts';
import {
  applyCaseStep,
  applyFullCaseSolution,
  evaluateCriteria,
  getCaseBlueprint,
  isStepApplied,
} from './case-solutions.ts';
import { LY, ST, TY } from './constants.ts';
import { flowHealthTone } from './flow-check.ts';
import { KNOWLEDGE_GUIDE, PILLAR_SCENARIOS } from './knowledge.ts';
import { GLOSSARY, filterGlossary, highlightTerms, type GlossaryTerm } from './glossary.ts';
import { ESTIMATE_DEFAULTS, estimate, type EstimateInput } from './estimator.ts';
import { exampleBrand, NODE_BRAND, renderLogoImg, renderNodeSvg } from './logos.ts';
import { LARGE_CAPACITY_X, LARGE_COST_X, copiesLabel, scalingSummary } from './scaling.ts';
import { SCENARIO_POOL, findScenario } from './scenarios.ts';
import { clamp, type Game } from './sim.ts';
import { describeNodeStatus } from './status.ts';
import type { FixSuggestion, NodeTypeId, SimEdge, SimNode, Stage } from './types.ts';

function el<T extends Element>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as unknown as T;
}

type CaseFilter = 'all' | 'campaign' | 'foundation' | 'template' | 'primer' | 'atlas';

const SOLVED_KEY = 'viber27.solvedCases.v1';
const THEME_KEY = 'viber27.theme.v1';

const PALETTE_GROUPS: Array<{ title: string; types: Array<Exclude<NodeTypeId, 'client'>> }> = [
  { title: 'Edge & Guard', types: ['cdn', 'rl'] },
  { title: 'Routing & Resilience', types: ['lb', 'ch', 'cb'] },
  { title: 'Compute', types: ['api'] },
  { title: 'Cache & Async', types: ['redis', 'kafka'] },
  { title: 'Data', types: ['db', 'rep'] },
];

export interface UIActions {
  onScenarioChanged: () => void;
  onNodeAction: (node: SimNode, action: string) => void;
  onQuickFix?: (node: SimNode, action: NonNullable<FixSuggestion['action']>) => void;
  onQuickLink?: (source: SimNode, target: SimNode) => void;
  onBoardChanged: () => void;
  onDeleteEdge?: (edge: SimEdge) => void;
  onFocusNode?: (nodeId: number) => void;
  onSpeedChanged?: (speed: 1 | 2) => void;
}

export class GameUI {
  private readonly rpsEl = el<HTMLElement>('rps');
  private readonly sucEl = el<HTMLElement>('suc');
  private readonly latEl = el<HTMLElement>('lat');
  private readonly cstEl = el<HTMLElement>('cst');
  private readonly bbEl = el<HTMLElement>('bb');
  private readonly hpEl = el<HTMLElement>('hp');
  private readonly godModeBtnEl = el<HTMLButtonElement>('godModeBtn');
  private readonly ccEl = el<HTMLElement>('cc');
  private readonly ttEl = el<HTMLElement>('tt');
  private readonly ppEl = el<HTMLElement>('pp');
  private readonly critEl = el<HTMLElement>('crit');
  private readonly criteriaCountEl = el<HTMLElement>('criteriaCount');
  private readonly trafficMixEl = el<HTMLElement>('trafficMix');
  private readonly susWrapEl = el<HTMLElement>('susWrap');
  private readonly susBarEl = el<HTMLElement>('susBar');
  private readonly susTxtEl = el<HTMLElement>('susTxt');
  private readonly hbBtn = el<HTMLButtonElement>('hb');
  private readonly goBtn = el<HTMLButtonElement>('go');
  private readonly goIconEl = el<HTMLElement>('goIcon');
  private readonly goLabelEl = el<HTMLElement>('goLabel');
  private readonly rstBtn = el<HTMLButtonElement>('rst');
  private readonly speedBtn = el<HTMLButtonElement>('speedBtn');
  private readonly tidyBtn = el<HTMLButtonElement>('tidyBtn');
  private readonly viewIsoBtn = el<HTMLButtonElement>('viewIsoBtn');
  private readonly viewFlatBtn = el<HTMLButtonElement>('viewFlatBtn');
  private readonly themeBtn = el<HTMLButtonElement>('themeBtn');
  private readonly muBtn = el<HTMLButtonElement>('mu');

  private readonly palEl = el<HTMLElement>('pal');
  private readonly inspEl = el<HTMLElement>('insp');
  private readonly casePaneEl = el<HTMLElement>('casePane');
  private readonly tabCaseBtn = el<HTMLButtonElement>('tabCaseBtn');
  private readonly tabInspBtn = el<HTMLButtonElement>('tabInspBtn');
  private readonly patternNameEl = el<HTMLElement>('patternName');
  private readonly solutionBlockEl = el<HTMLElement>('solutionBlock');
  private readonly blueprintGateEl = el<HTMLElement>('blueprintGate');
  private readonly blueprintContentEl = el<HTMLElement>('blueprintContent');
  private readonly solutionSummaryEl = el<HTMLElement>('solutionSummary');
  private readonly solutionStepsEl = el<HTMLElement>('solutionSteps');
  private readonly applySolutionBtn = el<HTMLButtonElement>('applySolutionBtn');
  private readonly hintCardEl = el<HTMLElement>('hintCard');

  private readonly freeModeBtnEl = el<HTMLButtonElement>('freeModeBtn');
  private readonly freeModeBarEl = el<HTMLElement>('freeModeBar');
  private readonly freeRpsSelectEl = el<HTMLSelectElement>('freeRpsSelect');

  private readonly profileBtnEl = el<HTMLButtonElement>('profileBtn');
  private readonly profileBadgeCountEl = el<HTMLElement>('profileBadgeCount');
  private readonly profileModalEl = el<HTMLElement>('profileModal');
  private readonly profileModalCloseBtnEl = el<HTMLButtonElement>('profileModalCloseBtn');
  private readonly profileBodyEl = el<HTMLElement>('profileBody');

  private readonly caseBadgeEl = el<HTMLElement>('caseBadge');
  private readonly caseTitleBtnEl = el<HTMLElement>('caseTitleBtn');
  private readonly casePickerBtn = el<HTMLButtonElement>('casePickerBtn');
  private readonly prevCaseBtn = el<HTMLButtonElement>('prevCaseBtn');
  private readonly nextCaseBtn = el<HTMLButtonElement>('nextCaseBtn');
  private readonly caseModalEl = el<HTMLElement>('caseModal');
  private readonly caseModalCloseBtn = el<HTMLButtonElement>('caseModalCloseBtn');
  private readonly caseFiltersEl = el<HTMLElement>('caseFilters');
  private readonly caseGridEl = el<HTMLElement>('caseGrid');

  private readonly zoomInBtn = el<HTMLButtonElement>('zoomInBtn');
  private readonly zoomOutBtn = el<HTMLButtonElement>('zoomOutBtn');
  private readonly zoomFitBtn = el<HTMLButtonElement>('zoomFitBtn');
  private readonly zoomPctEl = el<HTMLElement>('zoomPct');

  private readonly sparkRpsValEl = el<HTMLElement>('sparkRpsVal');
  private readonly sparkLatValEl = el<HTMLElement>('sparkLatVal');
  private readonly sparkRpsLineEl = el<SVGPathElement>('sparkRpsLine');
  private readonly sparkRpsAreaEl = el<SVGPathElement>('sparkRpsArea');
  private readonly sparkLatLineEl = el<SVGPathElement>('sparkLatLine');
  private readonly sparkLatAreaEl = el<SVGPathElement>('sparkLatArea');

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
  private readonly tabEstimateEl = el<HTMLButtonElement>('tabEstimate');
  private readonly tabGlossaryEl = el<HTMLButtonElement>('tabGlossary');
  private readonly studyCloseBtnEl = el<HTMLButtonElement>('studyCloseBtn');
  private readonly studyBodyEl = el<HTMLElement>('studyBody');

  private readonly cablePillEl = el<HTMLElement>('cablePill');
  private readonly cableLabelEl = el<HTMLElement>('cableLabel');
  private readonly cableDelBtnEl = el<HTMLButtonElement>('cableDelBtn');

  private selected: SimNode | null = null;
  private selectedEdge: SimEdge | null = null;
  private toastTimer = 0;
  private hintIndex = 0;
  private blueprintUnlocked = false;
  private blueprintConfirming = false;
  private flowSig = '';
  private critSig = '';
  private stepsSig = '';
  private activeRightTab: 'case' | 'inspector' = 'case';
  private studyTab: 'nutshell' | 'primer' | 'lld' | 'estimate' | 'glossary' = 'nutshell';
  private estimateInput: EstimateInput = { ...ESTIMATE_DEFAULTS };
  private caseFilter: CaseFilter = 'all';
  private simSpeed: 1 | 2 = 1;
  private rpsHistory: number[] = [];
  private latHistory: number[] = [];
  private lastSparkMs = 0;
  private solvedCases: Set<string>;
  private profile: ProfileState;

  constructor(
    private readonly game: Game,
    private readonly canvas: ObservatoryScene,
    private readonly actions: UIActions
  ) {
    this.solvedCases = this.loadSolvedCases();
    this.profile = loadProfileState([...this.solvedCases]);
    this.solvedCases = new Set(this.profile.solvedCases);
    this.initTheme();
    this.bindEvents();
    this.renderStudyGuide();
    this.syncProfileBadgeCount();
  }

  private loadSolvedCases(): Set<string> {
    try {
      const raw = localStorage.getItem(SOLVED_KEY);
      if (raw) return new Set(JSON.parse(raw) as string[]);
    } catch {
      // Ignore storage failures
    }
    return new Set();
  }

  private saveSolvedCase(key: string): void {
    this.solvedCases.add(key);
    try {
      localStorage.setItem(SOLVED_KEY, JSON.stringify([...this.solvedCases]));
    } catch {
      // Ignore storage failures
    }
  }

  markCurrentCaseSolved(): void {
    if (this.game.freeMode) return;
    const key = this.game.scenarioId ?? `campaign-${this.game.si}`;
    this.saveSolvedCase(key);
    const { next, newlyEarned } = recordCaseCompletion(this.profile, key, this.blueprintUnlocked);
    this.profile = next;
    this.syncProfileBadgeCount();
    if (newlyEarned.length > 0) {
      const names = newlyEarned.map(b => `${b.icon} <b>${b.name}</b>`).join(', ');
      this.toast(`🏅 Badge earned: ${names}`);
    }
  }

  private syncProfileBadgeCount(): void {
    this.profileBadgeCountEl.textContent = String(this.profile.badges.length);
  }

  private initTheme(): void {
    let theme: 'light' | 'dark' = 'dark';
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') theme = saved;
    } catch {
      // Default to dark observatory theme
    }
    this.setTheme(theme);
  }

  private setTheme(theme: 'light' | 'dark'): void {
    document.documentElement.dataset.theme = theme;
    this.themeBtn.textContent = theme === 'light' ? '☾' : '☀';
    this.themeBtn.title = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }

  private bindEvents(): void {
    this.themeBtn.addEventListener('click', () => {
      const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
      this.setTheme(current === 'light' ? 'dark' : 'light');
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
          ? 'GODMODE on: budget limits disabled and success forced to 0% for inspection.'
          : 'GODMODE off: normal budget and scoring restored.'
      );
    });

    this.goBtn.addEventListener('click', () => this.toggleTraffic());

    this.speedBtn.addEventListener('click', () => {
      this.simSpeed = this.simSpeed === 1 ? 2 : 1;
      this.speedBtn.textContent = `${this.simSpeed}×`;
      this.speedBtn.classList.toggle('on', this.simSpeed === 2);
      this.actions.onSpeedChanged?.(this.simSpeed);
    });

    this.tidyBtn.addEventListener('click', () => {
      this.game.tidyLayout();
      this.canvas.fitToViewport(this.game);
      audio.play('pop');
      this.toast('✦ Architecture aligned cleanly by tier.');
    });

    const setView = (mode: StageViewMode): void => {
      this.canvas.setViewMode(mode);
      this.viewIsoBtn.classList.toggle('on', mode === 'depth');
      this.viewFlatBtn.classList.toggle('on', mode === 'front');
    };
    this.viewIsoBtn.addEventListener('click', () => setView('depth'));
    this.viewFlatBtn.addEventListener('click', () => setView('front'));

    this.zoomInBtn.addEventListener('click', () => this.canvas.zoomByCenter(1.18));
    this.zoomOutBtn.addEventListener('click', () => this.canvas.zoomByCenter(1 / 1.18));
    this.zoomFitBtn.addEventListener('click', () => this.canvas.fitToViewport(this.game));

    this.rstBtn.addEventListener('click', () => this.resetBoard());

    this.hbBtn.addEventListener('click', () => {
      const hints = this.game.S.hints ?? [];
      if (!hints.length) {
        this.toast('Compare target RPS, read/write ratio, and bottleneck measurements first.');
        return;
      }
      const idx = Math.min(this.hintIndex, hints.length - 1);
      const hint = hints[idx];
      const label =
        hint.level === 'constraint'
          ? 'Constraint'
          : hint.level === 'tradeoff'
            ? 'Trade-off'
            : 'Direction';
      this.hintIndex = Math.min(this.hintIndex + 1, hints.length);
      this.hintCardEl.hidden = false;
      this.hintCardEl.innerHTML = `<strong>💡 ${label} (${Math.min(this.hintIndex, hints.length)}/${hints.length})</strong><p>${hint.text}</p>`;
      this.hbBtn.textContent = `💡 Hint (${this.hintIndex}/${hints.length})`;
      this.renderBlueprintGate();
    });

    this.blueprintGateEl.addEventListener('click', e => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-bp-request]')) {
        if (this.hintIndex === 0) {
          this.toast('💡 Use at least one Hint first before unlocking the blueprint.');
          return;
        }
        this.blueprintConfirming = true;
        this.renderBlueprintGate();
      } else if (target.closest('[data-bp-yes]')) {
        this.blueprintUnlocked = true;
        this.blueprintConfirming = false;
        this.syncCaseSolutionPanel(true);
      } else if (target.closest('[data-bp-cancel]')) {
        this.blueprintConfirming = false;
        this.renderBlueprintGate();
      }
    });

    this.freeModeBtnEl.addEventListener('click', () => {
      if (this.game.freeMode) {
        this.loadCampaignStage(this.game.si);
        this.toast('Exited Free Mode.');
      } else {
        this.enterFreeMode();
      }
    });

    this.freeRpsSelectEl.addEventListener('change', () => {
      this.game.setFreeModeRps(Number(this.freeRpsSelectEl.value));
      this.syncStage();
    });

    this.profileBtnEl.addEventListener('click', () => this.openProfileModal(true));
    this.profileModalCloseBtnEl.addEventListener('click', () => this.openProfileModal(false));
    this.profileModalEl.addEventListener('click', e => {
      if (e.target === this.profileModalEl) this.openProfileModal(false);
    });

    this.tabCaseBtn.addEventListener('click', () => this.setRightTab('case'));
    this.tabInspBtn.addEventListener('click', () => this.setRightTab('inspector'));

    this.applySolutionBtn.addEventListener('click', () => {
      if (applyFullCaseSolution(this.game)) {
        this.selected = null;
        this.selectedEdge = null;
        this.canvas.fitToViewport(this.game);
        this.actions.onBoardChanged();
        this.syncStage();
        this.syncFlow(true);
        audio.play('unlock');
        this.toast('✨ Applied case solution blueprint onto the system. Press Start Traffic to verify!');
      } else {
        this.toast('Could not apply full solution under current constraints.');
      }
    });

    this.solutionStepsEl.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-step-idx]');
      if (!btn) return;
      const idx = Number(btn.dataset.stepIdx);
      const bp = getCaseBlueprint(this.game);
      const step = bp.steps[idx];
      if (!step) return;
      if (applyCaseStep(this.game, step)) {
        this.canvas.fitToViewport(this.game);
        this.syncStage();
        this.syncFlow(true);
        audio.play('link');
        this.toast(`Applied: <b>${step.label}</b>`);
      } else {
        this.toast('Cannot apply this step within the current budget.');
      }
    });

    // Case picker & prev/next
    this.casePickerBtn.addEventListener('click', () => this.openCaseModal(true));
    this.caseModalCloseBtn.addEventListener('click', () => this.openCaseModal(false));
    this.caseModalEl.addEventListener('click', e => {
      if (e.target === this.caseModalEl) this.openCaseModal(false);
    });
    this.caseFiltersEl.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
      if (!btn) return;
      this.caseFilter = btn.dataset.filter as typeof this.caseFilter;
      this.renderCaseModal();
    });
    this.caseGridEl.addEventListener('click', e => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-case-select]');
      if (!card) return;
      const val = card.dataset.caseSelect!;
      if (val.startsWith('campaign:')) {
        const idx = Number(val.split(':')[1]);
        this.loadCampaignStage(idx);
      } else {
        this.selectScenario(val);
      }
      this.openCaseModal(false);
    });

    this.prevCaseBtn.addEventListener('click', () => this.stepCase(-1));
    this.nextCaseBtn.addEventListener('click', () => this.stepCase(1));

    // Inspector actions
    this.inspEl.addEventListener('click', e => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-back-case]')) {
        this.setRightTab('case');
        return;
      }

      const fixBtn = target.closest<HTMLElement>('[data-fix]');
      if (fixBtn && this.selected) {
        const action = fixBtn.dataset.fix as NonNullable<FixSuggestion['action']>;
        this.actions.onQuickFix?.(this.selected, action);
        this.syncInspector(this.selected);
        this.syncCaseSolutionPanel(true);
        this.syncFlow(true);
        return;
      }

      const linkBtn = target.closest<HTMLElement>('[data-quick-link]');
      if (linkBtn && this.selected) {
        const targetId = Number(linkBtn.dataset.quickLink);
        const dest = this.game.N.find(n => n.id === targetId);
        if (dest) this.actions.onQuickLink?.(this.selected, dest);
        this.syncInspector(this.selected);
        this.syncCaseSolutionPanel(true);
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
      this.syncCaseSolutionPanel(true);
      this.syncFlow(true);
    });

    // Flow panel
    this.flowPillEl.addEventListener('click', () => {
      this.openFlowPanel(!this.flowPanelEl.classList.contains('on'));
    });
    this.flowCloseBtnEl.addEventListener('click', () => this.openFlowPanel(false));
    this.flowPanelBodyEl.addEventListener('click', e => {
      const target = e.target as HTMLElement;
      const focusEl = target.closest<HTMLElement>('[data-flow-node]');
      if (focusEl) {
        this.actions.onFocusNode?.(Number(focusEl.dataset.flowNode));
      }
    });

    // Study guide modal
    this.studyBtnEl.addEventListener('click', () => {
      this.setStudyOpen(!this.studyModalEl.classList.contains('on'));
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
    this.tabEstimateEl.addEventListener('click', () => {
      this.studyTab = 'estimate';
      this.renderStudyGuide();
    });
    this.tabGlossaryEl.addEventListener('click', () => {
      this.studyTab = 'glossary';
      this.renderStudyGuide();
    });
    this.studyBodyEl.addEventListener('input', e => {
      const target = e.target as HTMLInputElement;
      if (target.dataset.est) {
        const key = target.dataset.est as keyof EstimateInput;
        this.estimateInput = { ...this.estimateInput, [key]: Number(target.value) };
        this.updateEstimateOutput();
      } else if (target.dataset.glossSearch !== undefined) {
        this.filterGlossary(target.value);
      }
    });
    this.studyBodyEl.addEventListener('click', e => {
      const scenarioBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-study-scenario]');
      if (!scenarioBtn) return;
      const id = scenarioBtn.dataset.studyScenario;
      if (!id) return;
      this.selectScenario(id);
      this.setStudyOpen(false);
    });

    // Selected edge pill
    this.cableDelBtnEl.addEventListener('click', () => {
      if (!this.selectedEdge) return;
      this.actions.onDeleteEdge?.(this.selectedEdge);
      this.selectedEdge = null;
      this.cablePillEl.classList.remove('on');
      this.syncCaseSolutionPanel(true);
      this.syncFlow(true);
    });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (this.caseModalEl.classList.contains('on')) this.openCaseModal(false);
        if (this.studyModalEl.classList.contains('on')) this.setStudyOpen(false);
        if (this.profileModalEl.classList.contains('on')) this.openProfileModal(false);
        if (this.flowPanelEl.classList.contains('on')) this.openFlowPanel(false);
      }
    });
  }

  toggleTraffic(): void {
    if (this.game.run) {
      this.game.stopTraffic();
      this.syncStage();
      this.toast('⏸ Traffic paused.');
      return;
    }

    if (!this.game.godMode) {
      const hasClientEdge = this.game.E.some(
        e => e.a.t === 'client' || e.b.t === 'client'
      );
      if (!hasClientEdge) {
        this.openFlowPanel(true);
        this.toast('⚠️ Connect <b>Users</b> to a service before starting traffic.');
        return;
      }
    }

    if (!this.game.startTraffic()) {
      this.toast('Cannot start traffic: current topology exceeds the stage budget.');
      return;
    }
    this.rpsHistory = [];
    this.latHistory = [];
    this.syncStage();
    this.syncFlow(true);
  }

  resetBoard(): void {
    this.game.stopTraffic();
    this.game.initBoard();
    this.selected = null;
    this.selectedEdge = null;
    this.rpsHistory = [];
    this.latHistory = [];
    this.syncInspector(null);
    this.syncStage();
    this.syncFlow(true);
    this.canvas.fitToViewport(this.game);
    this.actions.onBoardChanged();
    this.toast('↺ Board reset to starting state.');
  }

  private setRightTab(tab: 'case' | 'inspector'): void {
    this.activeRightTab = tab;
    this.tabCaseBtn.classList.toggle('on', tab === 'case');
    this.tabInspBtn.classList.toggle('on', tab === 'inspector');
    this.casePaneEl.hidden = tab !== 'case';
    this.inspEl.hidden = tab !== 'inspector';
    if (tab === 'inspector' && !this.selected) {
      this.renderEmptyInspector();
    }
  }

  private stepCase(delta: -1 | 1): void {
    const ordered: Array<{ kind: 'campaign'; idx: number } | { kind: 'scenario'; id: string }> = [
      ...ST.map((_, idx) => ({ kind: 'campaign' as const, idx })),
      ...SCENARIO_POOL.map(sc => ({ kind: 'scenario' as const, id: sc.id })),
    ];
    const currentIdx = this.game.scenarioId
      ? ordered.findIndex(item => item.kind === 'scenario' && item.id === this.game.scenarioId)
      : ordered.findIndex(item => item.kind === 'campaign' && item.idx === this.game.si);
    const nextIdx = (currentIdx + delta + ordered.length) % ordered.length;
    const next = ordered[nextIdx];
    if (next.kind === 'campaign') this.loadCampaignStage(next.idx);
    else this.selectScenario(next.id);
  }

  private enterFreeMode(): void {
    this.game.loadFreeMode(Number(this.freeRpsSelectEl.value) || 10000);
    this.selected = null;
    this.selectedEdge = null;
    this.rpsHistory = [];
    this.latHistory = [];
    this.endEl.classList.remove('on');
    this.setRightTab('case');
    this.syncStage();
    this.syncHud();
    this.canvas.fitToViewport(this.game);
    this.actions.onScenarioChanged();
    this.toast('∞ Free Mode active: all 11 components unlocked with unlimited budget.');
  }

  private openProfileModal(open: boolean): void {
    if (open) this.renderProfileModal();
    this.profileModalEl.classList.toggle('on', open);
    this.profileBtnEl.setAttribute('aria-expanded', String(open));
  }

  private renderProfileModal(): void {
    const earned = new Set(this.profile.badges);
    const rank = architectRank(this.profile.badges.length, this.profile.solvedCases.length);
    this.profileBodyEl.innerHTML = `
      <div class="profile-summary">
        <div class="profile-stat">
          <small>Rank</small>
          <strong>${rank}</strong>
        </div>
        <div class="profile-stat">
          <small>Cases Solved</small>
          <strong class="mono-num">${this.profile.solvedCases.length}</strong>
        </div>
        <div class="profile-stat">
          <small>No-Blueprint Wins</small>
          <strong class="mono-num">${this.profile.cleanSolves.length}</strong>
        </div>
        <div class="profile-stat">
          <small>Badges</small>
          <strong class="mono-num">${this.profile.badges.length} / ${BADGES.length}</strong>
        </div>
      </div>
      <div class="badge-grid">
        ${BADGES.map(b => {
          const ok = earned.has(b.id);
          return `
            <div class="badge-card ${ok ? `earned tier-${b.tier}` : 'locked'}">
              <div class="badge-ico" aria-hidden="true">${b.icon}</div>
              <div class="badge-info">
                <div class="badge-title-row">
                  <strong>${b.name}</strong>
                  <span class="badge-tier">${ok ? b.tier.toUpperCase() : 'LOCKED'}</span>
                </div>
                <p>${b.description}</p>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  private loadCampaignStage(stageIndex: number): void {
    this.game.loadV1();
    this.game.si = clamp(stageIndex, 0, ST.length - 1);
    this.game.S = ST[this.game.si];
    this.afterCaseSwitch();
  }

  private selectScenario(id: string): void {
    this.game.loadScenario(id);
    this.afterCaseSwitch();
  }

  private afterCaseSwitch(): void {
    this.hintIndex = 0;
    this.hintCardEl.hidden = true;
    this.selected = null;
    this.selectedEdge = null;
    this.rpsHistory = [];
    this.latHistory = [];
    this.setRightTab('case');
    this.actions.onScenarioChanged();
    this.syncStage();
    this.syncFlow(true);
    this.canvas.fitToViewport(this.game);
  }

  private openCaseModal(open: boolean): void {
    this.caseModalEl.classList.toggle('on', open);
    if (open) this.renderCaseModal();
  }

  private renderCaseModal(): void {
    const filters: Array<{ id: CaseFilter; label: string }> = [
      { id: 'all', label: `All (${ST.length + SCENARIO_POOL.length})` },
      { id: 'campaign', label: 'Campaign (8)' },
      { id: 'foundation', label: 'Foundations' },
      { id: 'template', label: 'Templates' },
      { id: 'primer', label: 'Primer' },
      { id: 'atlas', label: 'Atlas' },
    ];
    this.caseFiltersEl.innerHTML = filters
      .map(
        f =>
          `<button type="button" data-filter="${f.id}" class="${this.caseFilter === f.id ? 'on' : ''}">${f.label}</button>`
      )
      .join('');
    const solvedTotal =
      ST.filter((_, i) => this.solvedCases.has(`campaign-${i}`)).length +
      SCENARIO_POOL.filter(sc => this.solvedCases.has(sc.id)).length;
    this.caseFiltersEl.insertAdjacentHTML(
      'beforeend',
      `<span class="case-progress mono-num" title="Solved cases are saved in this browser">Solved ${solvedTotal} / ${ST.length + SCENARIO_POOL.length}</span>`
    );

    const cards: string[] = [];
    if (this.caseFilter === 'all' || this.caseFilter === 'campaign') {
      ST.forEach((st, idx) => {
        const active = !this.game.scenarioId && this.game.si === idx;
        const solved = this.solvedCases.has(`campaign-${idx}`);
        cards.push(`
          <button type="button" class="case-card ${active ? 'active' : ''}" data-case-select="campaign:${idx}">
            <div class="case-card-top">
              <span class="case-tag campaign">Stage ${idx + 1}/8</span>
              ${solved ? '<span class="case-solved">✓ Solved</span>' : ''}
            </div>
            <strong>${st.c} · ${st.t}</strong>
            <p>${st.p}</p>
            <div class="case-card-meta mono-num">
              <span>${st.r.toLocaleString('en-US')} RPS</span>
              <span class="budget-chip"><i class="budget-coin" aria-hidden="true">$</i>Budget ${st.B.toLocaleString('en-US')}</span>
            </div>
          </button>
        `);
      });
    }

    for (const sc of SCENARIO_POOL) {
      const sec = sc.section ?? 'primer';
      if (this.caseFilter !== 'all' && this.caseFilter !== sec) continue;
      const active = this.game.scenarioId === sc.id;
      const solved = this.solvedCases.has(sc.id);
      cards.push(`
        <button type="button" class="case-card ${active ? 'active' : ''}" data-case-select="${sc.id}">
          <div class="case-card-top">
            <span class="case-tag ${sec}">${sc.category}</span>
            ${solved ? '<span class="case-solved">✓ Solved</span>' : `<span class="case-diff">${'●'.repeat(sc.difficulty)}${'○'.repeat(3 - sc.difficulty)}</span>`}
          </div>
          <strong>${sc.title}</strong>
          <p>${sc.summary}</p>
          <div class="case-card-meta mono-num">
            <span>${sc.stage.r.toLocaleString('en-US')} RPS</span>
            <span class="budget-chip"><i class="budget-coin" aria-hidden="true">$</i>Budget ${sc.stage.B.toLocaleString('en-US')}</span>
          </div>
        </button>
      `);
    }

    this.caseGridEl.innerHTML = cards.join('');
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
      ['estimate', this.tabEstimateEl],
      ['glossary', this.tabGlossaryEl],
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
          ${n.checklist.map(item => `<div class="study-box"><strong>${item.title}</strong><p>${item.text}</p></div>`).join('')}
        </div>
        <h4>Traffic Signals → Architecture Pattern</h4>
        <div class="study-signals">
          ${n.signals
            .map(
              sig => `<div class="study-signal">
                <div><b>${sig.signal}</b><span>→ ${sig.answer}</span></div>
                <button type="button" data-study-scenario="${sig.scenarioId}">Try Case</button>
              </div>`
            )
            .join('')}
        </div>
        <h4>Core Trade-offs</h4>
        <div class="study-grid">
          ${n.tradeoffs.map(t => `<div class="study-box"><strong>${t.title}</strong><p>${t.text}</p></div>`).join('')}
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
                <p>${highlightTerms(pillar.summary)}</p>
                <ul>${pillar.bullets.map(b => `<li>${highlightTerms(b)}</li>`).join('')}</ul>
                ${this.scenarioChips(PILLAR_SCENARIOS[pillar.heading] ?? [])}
              </div>`
            )
            .join('')}
        </div>
        <h4>Latency Numbers Every Engineer Should Know</h4>
        <table class="study-table">
          <tbody>
            ${p.latencyNumbers.map(row => `<tr><td>${row.op}</td><td><b>${row.time}</b></td><td>${row.note}</td></tr>`).join('')}
          </tbody>
        </table>
        <h4>Availability Tiers</h4>
        <table class="study-table">
          <tbody>
            ${p.availabilityNines.map(row => `<tr><td><b>${row.tier}</b></td><td>${row.year}</td><td>${row.day}</td></tr>`).join('')}
          </tbody>
        </table>
      `;
    } else if (tab === 'lld') {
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
        <h4>Classic Problems</h4>
        <div class="study-signals">
          ${lld.problems
            .map(
              problem => `<div class="study-signal">
                <div><b>${problem.name}</b><span>${problem.teaches}</span></div>
                ${problem.scenarioId ? `<button type="button" data-study-scenario="${problem.scenarioId}">Try Case</button>` : ''}
              </div>`
            )
            .join('')}
        </div>
      `;
    } else if (tab === 'estimate') {
      this.studyBodyEl.innerHTML = `
        <h3>Capacity estimate</h3>
        <p class="study-lede">Back-of-envelope sizing from product numbers. Change an input and the output updates; no page reload. Use it before placing any box on the board.</p>
        <div class="est-layout">
          <div class="est-inputs">
            ${this.estimateField('dau', 'Daily active users', 1000, 100000000, 1000)}
            ${this.estimateField('actionsPerUser', 'Requests per user per day', 1, 500, 1)}
            ${this.estimateField('peakFactor', 'Peak ÷ average traffic', 1, 10, 0.5)}
            ${this.estimateField('readPct', 'Read share (%)', 0, 100, 1)}
            ${this.estimateField('objectKb', 'Object size (KB)', 0.1, 1024, 0.1)}
            ${this.estimateField('retentionDays', 'Retention (days)', 1, 3650, 1)}
            ${this.estimateField('rpsPerApiCopy', 'RPS one API copy serves', 100, 20000, 100)}
          </div>
          <div class="est-output" id="estOutput"></div>
        </div>
        <p class="study-lede">Rule of thumb: keep one copy below about 70% of its rated RPS, so a spike does not tip it over.</p>
      `;
      this.updateEstimateOutput();
    } else {
      this.studyBodyEl.innerHTML = `
        <h3>Glossary</h3>
        <p class="study-lede">Short definitions for terms used across cases and the primer. Hover a highlighted term in the primer to see its definition.</p>
        <input type="search" class="gloss-search" data-gloss-search placeholder="Search terms" aria-label="Search glossary" />
        <div class="gloss-list" id="glossList">${this.glossaryItems(GLOSSARY)}</div>
      `;
    }
  }

  private estimateField(key: keyof EstimateInput, label: string, min: number, max: number, step: number): string {
    const value = this.estimateInput[key];
    return `
      <label class="est-field">
        <span>${label}</span>
        <div class="est-range">
          <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-est="${key}" aria-label="${label}" />
          <output>${Number(value).toLocaleString('en-US')}</output>
        </div>
      </label>`;
  }

  private updateEstimateOutput(): void {
    const out = this.studyBodyEl.querySelector<HTMLElement>('#estOutput');
    if (!out) return;
    const r = estimate(this.estimateInput);
    const fmt = (v: number, d = 0): string => v.toLocaleString('en-US', { maximumFractionDigits: d });
    out.innerHTML = `
      <div class="est-kpis">
        <div><small>Peak RPS</small><b>${fmt(r.peakRps)}</b></div>
        <div><small>API copies needed</small><b>${r.apiCopies}</b></div>
        <div><small>Peak reads / writes</small><b>${fmt(r.readRps)} / ${fmt(r.writeRps)}</b></div>
        <div><small>Average RPS</small><b>${fmt(r.avgRps, 1)}</b></div>
        <div><small>Storage, retention window</small><b>${fmt(r.storageGb, 1)} GB</b></div>
        <div><small>Read egress at peak</small><b>${fmt(r.egressMbps, 1)} Mb/s</b></div>
      </div>
      <p class="study-lede">${r.apiCopies > 1 ? `At this peak one copy is not enough. Plan ${r.apiCopies} horizontal copies behind a load balancer, then check the database write rate (${fmt(r.writeRps)} writes/s at peak).` : 'One copy covers the peak. Still plan a second copy for failover.'}</p>`;
  }

  private glossaryItems(items: GlossaryTerm[]): string {
    if (!items.length) return '<p class="study-lede">No matching terms.</p>';
    return items
      .map(
        t => `<div class="gloss-item">
          <div><strong>${t.term}</strong>${t.aliases?.length ? `<small>${t.aliases.join(', ')}</small>` : ''}</div>
          <p>${t.def}</p>
          ${t.scenarioId ? this.scenarioChips([t.scenarioId]) : ''}
        </div>`
      )
      .join('');
  }

  private filterGlossary(query: string): void {
    const list = this.studyBodyEl.querySelector<HTMLElement>('#glossList');
    if (list) list.innerHTML = this.glossaryItems(filterGlossary(query));
  }

  private scenarioChips(ids: string[]): string {
    if (!ids.length) return '';
    const chips = ids
      .map(id => {
        const title = findScenario(id)?.title ?? id;
        return `<button type="button" class="study-chip" data-study-scenario="${id}" title="${title}">Try: ${title}</button>`;
      })
      .join('');
    return `<div class="study-chips">${chips}</div>`;
  }

  toast(html: string): void {
    this.toastEl.innerHTML = html;
    this.toastEl.classList.add('on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), 4000);
  }

  showEnd(
    html: string,
    btnLabel: string,
    onDismiss: () => void,
    secondary?: { label: string; onDismiss: () => void }
  ): void {
    const secondaryButton = secondary
      ? `<button id="secondaryEb" class="btn-subtle" type="button">${secondary.label}</button>`
      : '';
    this.endCardEl.innerHTML = `${html}<div class="end-actions"><button class="btn-primary" id="eb" type="button">${btnLabel}</button>${secondaryButton}</div>`;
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
      '<div class="end-emoji">💥</div><h2>System Outage</h2><p>Three outages occurred. Review the bottlenecks or apply a case solution and retry.</p>',
      'Restart Case',
      onRestart
    );
  }

  showWinStage(
    stage: Stage,
    last: boolean,
    onNext: () => void,
    onExperiment: () => void
  ): void {
    this.markCurrentCaseSolved();
    this.showEnd(
      `<div class="end-emoji">${last ? '🏆' : '✅'}</div><h2>${stage.t}</h2><p class="end-lesson">${stage.l}</p>`,
      last ? 'Play Next / Restart' : 'Next Stage ▶',
      onNext,
      {
        label: 'Keep Inspecting',
        onDismiss: onExperiment,
      }
    );
  }

  renderPalette(): void {
    const groupsHtml = PALETTE_GROUPS.map(group => {
      const items = group.types
        .map(k => {
          const def = TY[k];
          const locked = !this.game.unlocked(k);
          const fresh = this.game.isFreshUnlock(k);
          const overBudget = !locked && !this.game.canAdd(k);
          const cls = ['pal-item', locked && 'lock', fresh && 'fresh', overBudget && 'budget-limit']
            .filter(Boolean)
            .join(' ');
          const cap = def.cap ? `${def.cap >= 1000 ? `${Math.round(def.cap / 1000)}k` : def.cap}/s` : 'edge';
          const brand = NODE_BRAND[k];
          return `
            <button data-t="${k}" class="${cls}" type="button" aria-disabled="${locked || overBudget}" title="${def.n} · ${brand.label} — Cost ${def.cost} · ${cap}">
              <span class="pal-ico" style="--c:${brand.accent}">${renderNodeSvg(k)}</span>
              <span class="pal-meta">
                <strong>${def.n}${locked ? ' 🔒' : ''}</strong>
                <small class="mono-num"><span class="pal-cost"><i class="budget-coin budget-coin-sm" aria-hidden="true">$</i>${def.cost}</span> · ${cap}</small>
              </span>
            </button>
          `;
        })
        .join('');
      return `<div class="pal-group"><div class="pal-group-title">${group.title}</div><div class="pal-group-list">${items}</div></div>`;
    }).join('');

    this.palEl.innerHTML = `<div class="pal-header"><strong>Components</strong><span>Drag or tap</span></div><div class="pal-scroll">${groupsHtml}</div>`;
  }

  syncStage(): void {
    const stage = this.game.S;
    const keys = (Object.keys(TY) as NodeTypeId[]).filter(
      (k): k is Exclude<NodeTypeId, 'client'> => k !== 'client'
    );
    const freshlyUnlocked = keys.filter(k => this.game.isFreshUnlock(k));
    const openLayers = new Set([0, ...keys.filter(k => this.game.unlocked(k)).map(k => LY[k])]).size;

    this.hintIndex = 0;
    this.blueprintUnlocked = false;
    this.blueprintConfirming = false;
    this.hintCardEl.hidden = true;
    const totalHints = stage.hints?.length ?? 0;
    this.hbBtn.textContent = totalHints ? `💡 Hint (0/${totalHints})` : '💡 Hint';

    this.freeModeBtnEl.classList.toggle('on', this.game.freeMode);
    this.freeModeBtnEl.setAttribute('aria-pressed', String(this.game.freeMode));
    this.freeModeBarEl.hidden = !this.game.freeMode;
    this.solutionBlockEl.hidden = this.game.freeMode;
    if (this.game.freeMode) {
      this.freeRpsSelectEl.value = String(stage.r);
    }

    this.caseBadgeEl.textContent = this.game.freeMode
      ? 'Free Mode'
      : this.game.scenarioId
        ? stage.c.split('·')[0].trim()
        : `Stage ${this.game.stageIndex + 1}/${this.game.stageCount}`;
    this.caseTitleBtnEl.textContent = this.game.freeMode
      ? 'Sandbox · All Components'
      : this.game.scenarioId
        ? this.game.scenarioTitle
        : `${stage.c}`;

    this.ccEl.textContent = this.game.freeMode
      ? `Free Mode · ${openLayers}/6 layers`
      : this.game.scenarioId
        ? `${stage.c} · ${openLayers}/6 layers`
        : `Level ${this.game.stageIndex + 1}/${this.game.stageCount} · ${openLayers}/6 layers`;

    this.syncGodModeUi();
    this.ttEl.textContent = stage.t;
    this.ppEl.textContent = stage.p;

    // Traffic mix pills
    const pills: string[] = [
      `<span class="mix-pill mono-num">${stage.r.toLocaleString('en-US')} RPS</span>`,
      `<span class="mix-pill mono-num">${Math.round(stage.rd * 100)}R / ${Math.round((1 - stage.rd) * 100)}W</span>`,
      this.game.freeMode
        ? `<span class="mix-pill mix-budget mono-num"><i class="budget-coin" aria-hidden="true">$</i>Unlimited</span>`
        : `<span class="mix-pill mix-budget mono-num"><i class="budget-coin" aria-hidden="true">$</i>Budget ${stage.B.toLocaleString('en-US')}</span>`,
    ];
    if (stage.b) pills.push(`<span class="mix-pill warn mono-num">${Math.round(stage.b * 100)}% bots</span>`);
    if (stage.s) pills.push(`<span class="mix-pill info mono-num">${Math.round(stage.s * 100)}% static</span>`);
    if (stage.sp) pills.push(`<span class="mix-pill warn mono-num">${stage.sp}× spike</span>`);
    if (stage.skew) pills.push(`<span class="mix-pill warn mono-num">Hot skew</span>`);
    if (stage.deg) pills.push(`<span class="mix-pill warn mono-num">DB stalls</span>`);
    this.trafficMixEl.innerHTML = pills.join('');

    this.goBtn.classList.toggle('running', this.game.run);
    this.goIconEl.textContent = this.game.run ? '⏸' : '▶';
    this.goLabelEl.textContent = this.game.run ? 'Pause Traffic' : 'Start Traffic';

    this.renderPalette();
    this.syncCaseSolutionPanel(true);
    this.syncCriteria(true);

    if (freshlyUnlocked.length > 0 && !this.game.run) {
      this.toast(`🔓 Unlocked: <b>${freshlyUnlocked.map(k => TY[k].n).join(', ')}</b>`);
      audio.play('unlock');
    }
    this.syncFlow(true);
  }

  private syncCriteria(force = false): void {
    const statuses = evaluateCriteria(this.game);
    const sig = statuses.map(s => `${s.met ? '1' : '0'}:${s.text}`).join('|');
    if (!force && sig === this.critSig) return;
    this.critSig = sig;

    const metCount = statuses.filter(s => s.met).length;
    this.criteriaCountEl.textContent = `${metCount}/${statuses.length}`;
    this.critEl.innerHTML = statuses
      .map(
        item =>
          `<li class="${item.met ? 'met' : ''}"><span class="crit-check">${item.met ? '✓' : '○'}</span><span>${item.text}</span></li>`
      )
      .join('');
  }

  private renderBlueprintGate(): void {
    if (this.game.freeMode || this.blueprintUnlocked) {
      this.blueprintGateEl.hidden = true;
      this.blueprintContentEl.hidden = false;
      return;
    }
    this.blueprintGateEl.hidden = false;
    this.blueprintContentEl.hidden = true;
    if (this.blueprintConfirming) {
      this.blueprintGateEl.innerHTML = `
        <p class="bp-gate-msg">Are you sure you want to reveal the solution blueprint?</p>
        <div class="bp-gate-actions">
          <button type="button" class="btn-accent btn-xs" data-bp-yes="1">Yes, reveal</button>
          <button type="button" class="btn-subtle btn-xs" data-bp-cancel="1">Cancel</button>
        </div>
      `;
    } else if (this.hintIndex === 0) {
      this.blueprintGateEl.innerHTML = `
        <p class="bp-gate-msg">Use at least one <b>Hint</b> first before unlocking the solution blueprint.</p>
        <button type="button" class="btn-subtle btn-xs" data-bp-request="1" disabled>🔒 Reveal Blueprint (use a hint first)</button>
      `;
    } else {
      this.blueprintGateEl.innerHTML = `
        <p class="bp-gate-msg">Still stuck after checking hints? You can reveal the blueprint.</p>
        <button type="button" class="btn-subtle btn-xs" data-bp-request="1">🔓 Reveal Blueprint</button>
      `;
    }
  }

  private syncCaseSolutionPanel(force = false): void {
    this.renderBlueprintGate();
    const bp = getCaseBlueprint(this.game);
    const stepStates = bp.steps.map(step => isStepApplied(this.game, step));
    const sig = `${bp.patternName}|${stepStates.map(v => (v ? 1 : 0)).join('')}|${this.game.cst}`;
    if (!force && sig === this.stepsSig) return;
    this.stepsSig = sig;

    this.patternNameEl.textContent = bp.patternName;
    this.solutionSummaryEl.textContent = bp.summary;
    this.solutionStepsEl.innerHTML = bp.steps
      .map((step, idx) => {
        const applied = stepStates[idx];
        const brand = NODE_BRAND[step.nodeType];
        return `
          <div class="sol-step ${applied ? 'applied' : ''}">
            <div class="sol-step-ico" style="--c:${brand.accent}">${renderNodeSvg(step.nodeType)}</div>
            <div class="sol-step-info">
              <strong>${step.label}</strong>
              <small>${step.reason}</small>
            </div>
            <button type="button" class="sol-step-btn ${applied ? 'done' : ''}" data-step-idx="${idx}" ${applied ? 'disabled' : ''}>
              ${applied ? '✓ Applied' : '+ Apply'}
            </button>
          </div>
        `;
      })
      .join('');
  }

  syncEdgeSelection(edge: SimEdge | null): void {
    this.selectedEdge = edge;
    if (!edge) {
      this.cablePillEl.classList.remove('on');
    } else {
      this.syncWirePopover();
    }
  }

  syncWirePopover(): void {
    if (!this.selectedEdge || !this.game.E.includes(this.selectedEdge)) {
      this.selectedEdge = null;
      this.cablePillEl.classList.remove('on');
      return;
    }
    const pos = this.canvas.getWireMidpointClient(this.selectedEdge);
    this.cableLabelEl.textContent = `${TY[this.selectedEdge.a.t].n} → ${TY[this.selectedEdge.b.t].n}`;
    this.cablePillEl.style.left = `${pos.x.toFixed(1)}px`;
    this.cablePillEl.style.top = `${Math.max(84, pos.y - 22).toFixed(1)}px`;
    this.cablePillEl.classList.add('on');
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
          ? (issues.length === 1 ? '1 Flow Issue' : `${issues.length} Flow Issues`)
          : (issues.length === 1 ? '1 Flow Check' : `${issues.length} Flow Checks`);
    this.flowPanelTitleEl.textContent =
      issues.length === 0 ? 'Architecture Flow · Healthy' : `Flow Check (${issues.length})`;

    if (!issues.length) {
      this.flowPanelBodyEl.innerHTML =
        '<div class="flow-ok">All connected tiers form a clean path with no detected bottlenecks or misdirection.</div>';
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
          <small><b>Fix:</b> ${issue.fix}</small>
        </div>`
      )
      .join('');
  }

  private renderEmptyInspector(): void {
    this.inspEl.innerHTML = `
      <div class="insp-empty">
        <button type="button" class="btn-subtle" data-back-case="1">← Back to Case</button>
        <p>Click any component on the canvas to inspect its live load, scale instances, wire connections, or apply bottleneck fixes.</p>
      </div>
    `;
  }

  syncInspector(selected: SimNode | null, switchTab = true): void {
    this.selected = selected;
    if (!selected || !this.game.N.includes(selected)) {
      this.selected = null;
      if (this.activeRightTab === 'inspector') {
        this.setRightTab('case');
      }
      return;
    }

    if (switchTab) this.setRightTab('inspector');
    const def = TY[selected.t];
    const cap = this.game.capOf(selected);
    const capText = Number.isFinite(cap) ? `${Math.round(cap).toLocaleString('en-US')} RPS` : 'Unlimited';
    const status = describeNodeStatus(this.game, selected);

    const canGrow = (by: number): boolean => this.game.canScale(selected, selected.k + by, selected.big);
    const OVER_BUDGET = 'Over the stage budget. Remove a component or raise the budget first.';
    const scaleControls = def.sc
      ? `
        <div class="scale-axis">
          <div class="scale-axis-head"><b>Horizontal · copies</b><span class="mono-num">${copiesLabel(selected.k)}</span></div>
          <small>Identical copies behind the traffic tier. Each copy adds capacity and cost; if one fails, the others keep serving.</small>
          <div class="scale-row">
            <button type="button" data-a="−" class="scale-btn" ${selected.k <= 1 ? 'disabled' : ''} title="Remove one copy">− copy</button>
            <button type="button" data-a="+" class="scale-btn" ${canGrow(1) ? '' : 'disabled'} title="${canGrow(1) ? 'Add one copy' : OVER_BUDGET}">+ copy</button>
            <button type="button" data-a="+10" class="scale-btn" ${canGrow(10) ? '' : 'disabled'} title="${canGrow(10) ? 'Add ten copies' : OVER_BUDGET}">+10 copies</button>
          </div>
        </div>
        <div class="scale-axis">
          <div class="scale-axis-head"><b>Vertical · instance size</b><span>${selected.big ? `Large ×${LARGE_CAPACITY_X}` : 'Standard ×1'}</span></div>
          <small>One bigger machine: ${LARGE_CAPACITY_X}× capacity for ${LARGE_COST_X}× cost per copy. Quick to apply, but still a single point of failure.</small>
          <div class="scale-row">
            <button type="button" data-a="std" class="scale-btn ${selected.big ? '' : 'on'}" title="${selected.big ? 'Switch back to standard size' : 'Already standard size'}">Standard</button>
            <button type="button" data-a="large" class="scale-btn ${selected.big ? 'on' : ''}" ${selected.big || !this.game.canScale(selected, selected.k, 1) ? 'disabled' : ''} title="${selected.big ? 'Already large' : this.game.canScale(selected, selected.k, 1) ? `Large instance: ${LARGE_CAPACITY_X}× capacity, ${LARGE_COST_X}× cost` : OVER_BUDGET}">Large ×${LARGE_CAPACITY_X}</button>
          </div>
        </div>
        <div class="scale-axis">
          <div class="scale-axis-head"><b>Fault injection</b><span class="mono-num">${selected.k - selected.f}/${selected.k} copies up</span></div>
          <small>Take one copy offline to see how the rest absorb the load. Capacity drops; cost does not.</small>
          <div class="scale-row">
            <button type="button" data-a="fail" class="scale-btn" ${selected.f >= selected.k ? 'disabled' : ''} title="Take one copy offline">Fail a copy</button>
            <button type="button" data-a="restore" class="scale-btn" ${selected.f <= 0 ? 'disabled' : ''} title="Bring one copy back">Restore</button>
          </div>
        </div>
        <div class="scale-result"><span>Running <b>${scalingSummary(selected)}</b>${selected.f > 0 ? ` · ${selected.f} down` : ''}</span></div>`
      : '';

    const deleteButton =
      selected.t === 'client' ? '' : '<button type="button" data-a="✕" class="btn-danger">Delete</button>';
    const connectButton = '<button type="button" data-a="link" class="btn-connect">Wire From Here</button>';
    const fix = this.game.suggestFix(selected);
    const fixButton =
      fix?.action && (this.game.run || selected.u > 0.7 || selected.t === 'db')
        ? `<button type="button" class="fix-btn" data-fix="${fix.action}" title="${fix.why}">✨ ${fix.title}</button>`
        : '';

    const linkCandidates = this.game.N.filter(
      candidate =>
        candidate !== selected &&
        !this.game.E.some(
          edge =>
            (edge.a === selected && edge.b === candidate) ||
            (edge.a === candidate && edge.b === selected)
        )
    ).slice(0, 5);
    const quickLinks = linkCandidates.length
      ? `<div class="quick-links"><span>Quick wire ↔</span>${linkCandidates
          .map(
            c =>
              `<button type="button" data-quick-link="${c.id}" title="Connect ${def.n} ↔ ${TY[c.t].n}">${TY[c.t].n}</button>`
          )
          .join('')}</div>`
      : '';

    const good = def.goodWhen?.length ? `<small><b>Use when:</b> ${def.goodWhen.join(' ')}</small>` : '';
    const bad = def.badWhen?.length ? `<small><b>Costs:</b> ${def.badWhen.join(' ')}</small>` : '';
    const brand = NODE_BRAND[selected.t];
    const exampleChips = def.examples
      .map(example => {
        const eb = exampleBrand(example);
        const ico = eb
          ? `<span class="ex-ico" style="--c:${eb.accent}">${renderLogoImg(eb.file)}</span>`
          : '';
        return `<span class="ex-chip${eb ? '' : ' text-only'}">${ico}<span>${example}</span></span>`;
      })
      .join('');

    this.inspEl.innerHTML = `
      <div class="insp-top-bar">
        <button type="button" class="btn-subtle btn-xs" data-back-case="1">← Case</button>
        <span class="status-pill ${status.tone}">${status.label} · ${status.measure}</span>
      </div>
      <div class="insp-hero">
        <span class="insp-ico-box" style="--c:${brand.accent}">${renderNodeSvg(selected.t)}</span>
        <div>
          <h3>${def.n}</h3>
          <small class="mono-num">${brand.label} · <span class="budget-chip"><i class="budget-coin budget-coin-sm" aria-hidden="true">$</i>${this.game.costOf(selected).toLocaleString('en-US')}</span> · Cap ${capText}</small>
        </div>
      </div>
      <div class="insp-diag">
        <p>${status.figures}</p>
        ${status.detail ? `<small>${status.detail}</small>` : ''}
      </div>
      <div class="insp-controls">
        ${scaleControls}
        <div class="action-row">${connectButton}${deleteButton}</div>
        ${fixButton ? `<div class="fix-row">${fixButton}</div>` : ''}
      </div>
      ${quickLinks}
      <div class="component-knowledge">
        <strong>Architecture Notes</strong>
        <small>${def.what}</small>
        <small>${def.why}</small>
        <small><b>Analogy:</b> ${def.analogy}</small>
        <div class="insp-examples">
          <b>Examples</b>
          <div class="ex-chips">${exampleChips}</div>
        </div>
        ${good}
        ${bad}
      </div>
    `;
  }

  private renderSparkline(
    values: number[],
    maxFloor: number,
    lineEl: SVGPathElement,
    areaEl: SVGPathElement
  ): void {
    if (values.length < 2) {
      lineEl.setAttribute('d', '');
      areaEl.setAttribute('d', '');
      return;
    }
    const maxVal = Math.max(maxFloor, ...values) * 1.1;
    const w = 120;
    const h = 26;
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - clamp(v / maxVal, 0, 1) * (h - 4) - 2;
      return { x, y };
    });
    const dLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const dArea = `${dLine} L ${w} ${h} L 0 ${h} Z`;
    lineEl.setAttribute('d', dLine);
    areaEl.setAttribute('d', dArea);
  }

  syncHud(nowMs = performance.now()): void {
    const active = this.game.RR >= 1;
    const stage = this.game.S;
    const targetSec = stage.sec ?? 8;

    this.rpsEl.textContent = Math.round(this.game.RR).toLocaleString('en-US');
    this.sucEl.textContent = active ? `${Math.round(this.game.succ * 100)}%` : '—';
    this.sucEl.style.color = active
      ? this.game.succ >= 0.97
        ? 'var(--ok)'
        : this.game.succ >= 0.75
          ? 'var(--warn)'
          : 'var(--bad)'
      : '';

    const latMs = Math.round(this.game.lat * 1.8);
    this.latEl.textContent = active ? `${latMs} ms` : '—';

    if (this.game.godMode) {
      this.cstEl.textContent = 'UNLIMITED';
      this.bbEl.style.width = '100%';
      this.bbEl.style.background = 'var(--bad)';
    } else if (this.game.freeMode) {
      this.cstEl.textContent = `${this.game.cst.toLocaleString('en-US')} / ∞`;
      this.bbEl.style.width = '100%';
      this.bbEl.style.background = 'var(--gold)';
    } else {
      this.cstEl.textContent = `${this.game.cst.toLocaleString('en-US')} / ${stage.B.toLocaleString('en-US')}`;
      this.bbEl.style.width = `${clamp((this.game.cst / stage.B) * 100, 0, 100)}%`;
      this.bbEl.style.background =
        this.game.cst > stage.B
          ? 'var(--bad)'
          : this.game.cst > stage.B * 0.85
            ? 'var(--warn)'
            : 'var(--ok)';
    }

    this.hpEl.textContent = '❤'.repeat(this.game.lives) + '🖤'.repeat(3 - this.game.lives);
    this.zoomPctEl.textContent = `${Math.round(this.canvas.zoom * 100)}%`;

    this.palEl.querySelectorAll<HTMLButtonElement>('button[data-t]').forEach(button => {
      const type = button.dataset.t as Exclude<NodeTypeId, 'client'>;
      const locked = !this.game.unlocked(type);
      const overBudget = !locked && !this.game.canAdd(type);
      button.classList.toggle('budget-limit', overBudget);
      button.setAttribute('aria-disabled', String(locked || overBudget));
    });

    if (this.game.run) {
      this.susWrapEl.style.display = 'flex';
      const validationProgress = this.game.validating ? this.game.validation : this.game.sus;
      const phase = this.game.validating ? 'Validating' : 'Stability';
      this.susBarEl.style.width = `${clamp((validationProgress / targetSec) * 100, 0, 100)}%`;
      this.susTxtEl.textContent = `${phase} ${validationProgress.toFixed(1)}/${targetSec}s`;
    } else {
      this.susWrapEl.style.display = 'none';
    }

    // Update live sparklines every ~250ms while running
    if (this.game.run && nowMs - this.lastSparkMs >= 220) {
      this.lastSparkMs = nowMs;
      this.rpsHistory.push(this.game.RR);
      this.latHistory.push(active ? latMs : 0);
      if (this.rpsHistory.length > 42) this.rpsHistory.shift();
      if (this.latHistory.length > 42) this.latHistory.shift();

      this.sparkRpsValEl.textContent = `${Math.round(this.game.RR).toLocaleString('en-US')}/s`;
      this.sparkLatValEl.textContent = active ? `${latMs} ms` : '—';
      this.renderSparkline(this.rpsHistory, stage.r, this.sparkRpsLineEl, this.sparkRpsAreaEl);
      this.renderSparkline(this.latHistory, 120, this.sparkLatLineEl, this.sparkLatAreaEl);
    }

    this.syncCriteria(false);
    this.syncCaseSolutionPanel(false);
    this.syncFlow(false);
    if (this.selectedEdge) this.syncWirePopover();
  }
}

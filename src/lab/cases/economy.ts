import type { CaseDef, Metric, Params, SimResult } from '../types.ts';
import { clampN, fit, gauss, gini, metric, mulberry32, num, str } from '../rng.ts';

const DAYS = 365;
const AGENT_CAP = 600;
const GOODS_PER_PLAYER = 8;
const TRADE_TURNOVER = 0.15;
const BOT_TURNOVER = 0.45;
const BOT_EARN = 2.5;
const SINK_COMPLEXITY: Record<string, number> = { 'tax-only': 0, 'tax-repair': 10, cosmetic: 20 };

export function simulateEconomy(p: Params): SimResult {
  const players = num(p, 'players');
  const faucet = num(p, 'faucet');
  const taxPct = num(p, 'taxRate');
  const repair = num(p, 'repairCost');
  const premiumPct = num(p, 'premiumShare');
  const botPct = num(p, 'botShare');
  const faucetMode = str(p, 'faucetMode');
  const sinkMix = str(p, 'sinkMix');

  const tax = taxPct / 100;
  const botShare = botPct / 100;
  const n = Math.max(1, Math.min(players, AGENT_CAP));
  const scale = players / n;
  const rnd = mulberry32(1337);

  const activity = new Float64Array(n);
  const bot = new Uint8Array(n);
  const gold = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    bot[i] = rnd() < botShare ? 1 : 0;
    activity[i] = bot[i] ? 1 : 0.4 + 0.6 * rnd();
    gold[i] = faucet * 12 * Math.exp(0.9 * gauss(rnd));
  }

  const sum = (arr: Float64Array): number => arr.reduce((a, b) => a + b, 0);
  const startGold = sum(gold);
  const startAvg = startGold / n;
  const goods = players * GOODS_PER_PLAYER;
  const P0 = (startGold * scale) / goods;
  let P = P0;

  const prices: number[] = [];
  const ginis: number[] = [];
  let faucetLast30 = 0;
  let sinkLast30 = 0;
  let premiumAll = 0;
  let sinkAll = 0;

  for (let day = 0; day < DAYS; day++) {
    const throttle = faucetMode === 'throttled' ? clampN(1 / (1 + 4 * Math.max(0, P / P0 - 1)), 0.2, 1) : 1;
    const f = faucet * throttle;
    let dayFaucet = 0;
    let daySink = 0;
    let dayPremium = 0;

    for (let i = 0; i < n; i++) {
      const a = activity[i];
      const earn = f * a * (bot[i] ? BOT_EARN : 1) * (1 + 0.346 * (rnd() - 0.5));
      const turnover = bot[i] ? BOT_TURNOVER : TRADE_TURNOVER;
      const taxSink = gold[i] * turnover * tax * a;
      const repairSink = sinkMix === 'tax-only' ? 0 : repair * a;
      const premiumSink = sinkMix === 'cosmetic' ? gold[i] * (premiumPct / 100) * 0.02 : 0;
      const sink = taxSink + repairSink + premiumSink;
      gold[i] = Math.max(0, gold[i] + earn - sink);
      dayFaucet += earn * scale;
      daySink += sink * scale;
      dayPremium += premiumSink * scale;
    }

    if (day >= DAYS - 30) {
      faucetLast30 += dayFaucet;
      sinkLast30 += daySink;
    }
    premiumAll += dayPremium;
    sinkAll += daySink;
    P = (sum(gold) * scale) / goods;
    prices.push((P / P0) * 100);
    if ((day + 1) % 30 === 0) ginis.push(gini(gold));
  }

  const inflation = Math.abs((P / P0 - 1) * 100);
  const wealthGini = gini(gold);
  const coverage = faucetLast30 > 0 ? (sinkLast30 / faucetLast30) * 100 : 100;
  let broke = 0;
  for (let i = 0; i < n; i++) if (gold[i] < 0.1 * startAvg) broke++;
  const brokePct = (broke / n) * 100;
  const premiumShare = sinkAll > 0 ? (premiumAll / sinkAll) * 100 : 0;

  const metrics: Metric[] = [
    metric('inflation', 'Annual price drift', '%', inflation, 12, 'max'),
    metric('gini', 'Wealth Gini', '', wealthGini, 0.45, 'max'),
    metric('coverage', 'Sink coverage (last 30 days)', '%', coverage, 90, 'min'),
    metric('broke', 'Players under 10% of starting gold', '%', brokePct, 8, 'max'),
  ];

  const scores = {
    performance: fit(inflation / 12),
    security: clampN(Math.round(40 + taxPct * 2 + (sinkMix === 'tax-only' ? 0 : 10) - botPct * 1.2), 0, 100),
    complexity: clampN(Math.round(100 - (faucetMode === 'throttled' ? 20 : 0) - (SINK_COMPLEXITY[sinkMix] ?? 0)), 0, 100),
    scalability: fit(wealthGini / 0.45),
    friction: clampN(Math.round(100 - taxPct * 2.5 - repair / 4 - premiumPct * 2), 0, 100),
  };

  const findings: string[] = [];
  if (inflation > 12) {
    findings.push(
      `Price level moved ${inflation.toFixed(0)}% over the year: gold enters faster than sinks remove it. Raise sink coverage or throttle the faucet.`
    );
  }
  if (wealthGini > 0.45) {
    findings.push('Wealth Gini is above 0.45. Flat repair costs weigh heavier on low balances, so scale them with income or keep them small.');
  }
  if (faucetMode === 'throttled') {
    findings.push('A throttled faucet cuts income as the price index rises. It stabilises the economy but slows progression for new players.');
  }
  if (botPct > 0) {
    findings.push(`Bot farms inject gold at ${BOT_EARN}x and trade at ${BOT_TURNOVER / TRADE_TURNOVER}x turnover. Taxes are the main lever against them in this model.`);
  }
  if (sinkMix === 'cosmetic') {
    findings.push(`The premium sink routes ${premiumShare.toFixed(1)}% of all sinks to revenue. If players feel it as a required purchase, expect churn.`);
  }
  if (!findings.length) {
    findings.push('Faucets and sinks balance inside the budgets. Verify under the stress profiles before shipping.');
  }

  const ginisSeries = ginis.length ? ginis : [wealthGini];

  return {
    metrics,
    scores,
    findings,
    series: [
      { key: 'price', label: 'Price index (day 0 = 100)', unit: 'index', values: prices, limit: 112 },
      { key: 'gini', label: 'Wealth Gini (monthly)', unit: '', values: ginisSeries, limit: 0.45 },
    ],
  };
}

export const economyCase: CaseDef = {
  id: 'mmo-hyperinflation',
  title: 'Hyper-inflation in an MMO economy',
  domain: 'Game Economy & Systems',
  level: 'Senior',
  brief:
    'Gold per active player rose 40% in six weeks while auction prices doubled. Market telemetry shows the gold supply growing faster than the sinks can absorb it, and a bot cluster is farming the quest faucet. Balance faucets and sinks so the price level holds steady without punishing legitimate players.',
  logs: [
    '[day 212] gold supply +38% vs day 170',
    '[day 212] auction median price index 2.1x',
    '[day 213] sink coverage 61% (30-day)',
    '[day 214] bot cluster share of quest gold: 14%',
    '[day 215] new-player gold median: 0.8x of veteran median',
  ],
  constraints: [
    'Annual price drift at or under 12%',
    'Wealth Gini at or under 0.45',
    'Sink coverage at or above 90% of faucet income',
    'At most 8% of players below 10% of starting gold',
  ],
  references: [
    'Ernest Adams and Joris Dormans, Game Mechanics: Advanced Game Design: faucets, sinks and feedback loops',
    'Joris Dormans, Machinations: economy modelling with stock-and-flow diagrams',
    'Raph Koster, A Theory of Fun for Game Design: progression and reward pacing',
    'EVE Online economy telemetry talks (GDC Vault): sink design and market monitoring',
  ],
  failureModes: [
    'Inflation loop: the faucet scales with player count, but sinks scale with holdings only, so gold leaks in faster than it drains.',
    'Bot farms hide inside average metrics; monitor the top decile of income-to-activity ratios separately.',
    'A premium sink that feels mandatory turns a balance tool into a paywall and drives churn.',
    'Flat repair costs push new players into debt and inflate the Gini coefficient over time.',
  ],
  nextSteps: [
    'Ship a dashboard for sink coverage and price drift with alert thresholds.',
    'Pilot the throttled faucet on one server cluster before global rollout.',
    'Model the next content patch in Machinations with the new faucet values before release.',
  ],
  axisLabels: {
    performance: 'Economy stability',
    security: 'Exploit and bot resistance',
    complexity: 'Design complexity',
    scalability: 'Wealth distribution (Gini)',
    friction: 'Player friction vs monetization',
  },
  vars: [
    { kind: 'num', key: 'players', label: 'Active player base', unit: 'players', min: 500, max: 20000, step: 500, value: 5000, hint: 'Goods supply scales with this; faucet and sinks are per player.' },
    { kind: 'num', key: 'faucet', label: 'Quest gold faucet', unit: 'gold/day', min: 50, max: 1500, step: 10, value: 600, hint: 'Average daily gold income per active player.' },
    { kind: 'num', key: 'taxRate', label: 'Auction tax', unit: '%', min: 0, max: 30, step: 0.5, value: 5, hint: 'Applied to trade volume.' },
    { kind: 'num', key: 'repairCost', label: 'Repair cost', unit: 'gold/day', min: 0, max: 300, step: 5, value: 40, hint: 'Flat daily sink per active player.' },
    { kind: 'num', key: 'premiumShare', label: 'Premium sink intensity', unit: '%', min: 0, max: 10, step: 0.5, value: 0, hint: 'Only applies when the cosmetic sink is selected.' },
    { kind: 'num', key: 'botShare', label: 'Bot share of population', unit: '%', min: 0, max: 30, step: 1, value: 0, hint: 'Share of agents running farm behaviour.' },
    {
      kind: 'choice',
      key: 'faucetMode',
      label: 'Faucet policy',
      value: 'static',
      options: [
        { id: 'static', label: 'Static faucet', summary: 'Income is fixed. Simple to balance, but it cannot respond to inflation.' },
        { id: 'throttled', label: 'Inflation-throttled faucet', summary: 'Income drops as the price index rises. Stabilises the market at the cost of progression pace.' },
      ],
    },
    {
      kind: 'choice',
      key: 'sinkMix',
      label: 'Sink mix',
      value: 'tax-repair',
      options: [
        { id: 'tax-only', label: 'Auction tax only', summary: 'Sinks scale with trading. Easy to tune, but inactive gold never drains.' },
        { id: 'tax-repair', label: 'Tax + flat repairs', summary: 'Repairs drain idle wallets too. Adds friction for low-balance players.' },
        { id: 'cosmetic', label: 'Tax + repairs + premium cosmetics', summary: 'Adds a percentage sink to a premium shop. Monetizes gold but must not feel mandatory.' },
      ],
    },
  ],
  stress: [
    { id: 'patch-drop', label: 'Patch doubles drop rate', note: 'Faucet ×2 after a content patch', scale: { faucet: 2 } },
    { id: 'bot-farm', label: 'Bot farm 15%', note: '15% of agents running farms', set: { botShare: 15 } },
    { id: 'influx', label: 'Player influx ×3', note: 'Launch-week population triples', scale: { players: 3 } },
  ],
  simulate: simulateEconomy,
};

export type AxisId = 'performance' | 'security' | 'complexity' | 'scalability' | 'friction';

export const AXES: AxisId[] = ['performance', 'security', 'complexity', 'scalability', 'friction'];

export type Params = Record<string, number | string>;

export interface NumVar {
  kind: 'num';
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  hint: string;
}

export interface ChoiceOption {
  id: string;
  label: string;
  summary: string;
}

export interface ChoiceVar {
  kind: 'choice';
  key: string;
  label: string;
  value: string;
  options: ChoiceOption[];
}

export type CaseVar = NumVar | ChoiceVar;

export interface Metric {
  key: string;
  label: string;
  unit: string;
  value: number;
  limit: number;
  dir: 'max' | 'min';
  pass: boolean;
}

export interface Series {
  key: string;
  label: string;
  unit: string;
  values: number[];
  limit?: number;
}

export type Scores = Record<AxisId, number>;

export interface SimResult {
  metrics: Metric[];
  series: Series[];
  scores: Scores;
  findings: string[];
}

export interface StressProfile {
  id: string;
  label: string;
  note: string;
  scale?: Record<string, number>;
  set?: Params;
}

export interface StressOutcome {
  id: string;
  label: string;
  note: string;
  pass: boolean;
  failing: string[];
}

export interface CaseOutcome {
  base: SimResult;
  stress: StressOutcome[];
  overall: number;
  gate: boolean;
}

export interface CaseDef {
  id: string;
  title: string;
  domain: string;
  level: string;
  brief: string;
  logs: string[];
  constraints: string[];
  references: string[];
  failureModes: string[];
  nextSteps: string[];
  axisLabels: Record<AxisId, string>;
  vars: CaseVar[];
  stress: StressProfile[];
  simulate: (p: Params) => SimResult;
}

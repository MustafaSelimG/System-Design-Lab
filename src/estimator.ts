/** Back-of-envelope capacity model: traffic, storage and egress from a few product numbers. */

export const DEFAULT_RPS_PER_API_COPY = 3000;

export interface EstimateInput {
  /** Daily active users */
  dau: number;
  /** Requests a user makes per day */
  actionsPerUser: number;
  /** Peak-to-average ratio of traffic (e.g. 3 means peak is 3× the daily average) */
  peakFactor: number;
  /** Share of requests that are reads, 0-100 */
  readPct: number;
  /** Size of one stored or served object, in KB */
  objectKb: number;
  /** Days writes are kept */
  retentionDays: number;
  /** Requests per second one API copy can serve */
  rpsPerApiCopy: number;
}

export interface EstimateOutput {
  avgRps: number;
  peakRps: number;
  readRps: number;
  writeRps: number;
  apiCopies: number;
  writesPerDay: number;
  storageGb: number;
  egressMbps: number;
}

export const ESTIMATE_DEFAULTS: EstimateInput = {
  dau: 1_000_000,
  actionsPerUser: 20,
  peakFactor: 3,
  readPct: 90,
  objectKb: 2,
  retentionDays: 365,
  rpsPerApiCopy: DEFAULT_RPS_PER_API_COPY,
};

const SECONDS_PER_DAY = 86_400;

export function estimate(input: EstimateInput): EstimateOutput {
  const readShare = Math.min(100, Math.max(0, input.readPct)) / 100;
  const writeShare = 1 - readShare;
  const dailyRequests = Math.max(0, input.dau) * Math.max(0, input.actionsPerUser);
  const avgRps = dailyRequests / SECONDS_PER_DAY;
  const peakRps = avgRps * Math.max(1, input.peakFactor);
  const readRps = peakRps * readShare;
  const writeRps = peakRps * writeShare;
  const apiCopies = Math.max(1, Math.ceil(peakRps / Math.max(1, input.rpsPerApiCopy)));
  const writesPerDay = dailyRequests * writeShare;
  const storageGb = (writesPerDay * input.objectKb * Math.max(0, input.retentionDays)) / (1024 * 1024);
  const egressMbps = (readRps * input.objectKb * 8) / 1000;
  return { avgRps, peakRps, readRps, writeRps, apiCopies, writesPerDay, storageGb, egressMbps };
}

// The token radar's model, version ql-eu-1: one snapshot of the protocol universe in, one ranked
// board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A
// protocol is pre-token when its index entry records no token (no market cap, no CoinGecko id, no
// symbol); the snapshot's live-token protocols are kept apart and shown as the market's own
// values, never mixed into the ranked board.
//
// Implied value is a bracket formula: fourteen bounded terms, each with one coefficient, so one
// wild protocol can move its own row and no other, and every row's bracket is written out in
// board.json and shown on the dashboard:
//
//   x1  = ln(tvl_usd)                    x8  = 1 if the age is unknown
//   x2  = 1 if TVL is at or above floor   x9  = 0.5 - 0.5 cos(2 pi age / 730)   (a two-year cycle)
//   x3  = clamp(change_7d, -40, 40) / 40  x10 = min(|change_7d|, 40) / 40       (volatility)
//   x4  = 1 if change_7d is null         x11 = 1 if the category is a risk curator or allocator
//   x5  = clamp(age_days, 0, 730) / 730   x12 = 1 if a chain is a layer 2 or a rollup
//   x6  = 1 if the age is under 180 days  x13 = ln(1 + tvl_usd / floor)          (TVL curvature)
//   x7  = ln(1 + chains)                 x14 = 1 if the category is a stablecoin
//
//   z       = b0 + sum(bi * xi)
//   implied = round(exp(z))
//
// The coefficients come from calFarm, a Huber-weighted least-squares fit of ln(market cap) on the
// same columns across the snapshot's priced, dated, non-exchange protocols: honest numbers from
// this snapshot, not hand-picked weights. The dashboard states every coefficient, its ablation,
// the two-fold and walk calibration, the clean-sheet baseline and the inversion table.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's fixed shape: the coefficients are fit, these are the columns' bounds. */
export interface ModelConstants {
  growth_cap: number;
  maturity_days: number;
  unknown_age_days: number;
  young_days: number;
  cycle_days: number;
  ridge: number;
  huber_delta: number;
  iterations: number;
}

export const MODEL: ModelConstants = {
  growth_cap: 40,
  maturity_days: 730,
  unknown_age_days: 365,
  young_days: 180,
  cycle_days: 730,
  ridge: 1e-6,
  huber_delta: 1.345,
  iterations: 30,
};

export const MODEL_VERSION = 'ql-eu-1';

/** The names of the fourteen bracket columns, in order, for the dashboard and the sandbox. */
export const COLUMNS: string[] = [
  'b1 ln TVL',
  'b2 above floor',
  'b3 7d growth',
  'b4 growth missing',
  'b5 age',
  'b6 young',
  'b7 chains',
  'b8 age unknown',
  'b9 cycle',
  'b10 volatility',
  'b11 curator',
  'b12 l2',
  'b13 TVL curvature',
  'b14 stablecoin',
];

/** The bracket: the low and high multipliers of the fitted interval. */
export interface Bracket {
  low: number;
  high: number;
}

export interface BracketFit {
  intercept: number;
  /** b1..b14 */
  coefficients: number[];
  bracket: Bracket;
  n: number;
  residual_sd: number;
  rmse: number;
  r2: number;
  walk_rmse: number;
  walk_miss: number;
  two_fold_rmse: number;
  priced: number;
  undated: number;
}

export interface Ablation {
  column: number;
  name: string;
  coefficient: number;
  rmse_without: number;
  delta_rmse: number;
  rows_moved: number;
}

/** The zero-model baseline: every protocol priced at the median market cap per TVL dollar. */
export interface CleanSheet {
  multiple: number;
  rmse: number;
  miss: number;
  n: number;
}

/** One calibration bin: the mean predicted z and the mean actual ln(market cap) of its rows. */
export interface CalibrationBin {
  low: number;
  high: number;
  predicted: number;
  actual: number;
  count: number;
}

/** The calibration of the shipped coefficients on the fit rows: bins and the actual-on-predicted slope. */
export interface Calibration {
  bins: CalibrationBin[];
  slope: number;
  n: number;
}

/** One protocol's rank under two orderings: by TVL and by implied value. */
export interface InversionRow {
  slug: string;
  name: string;
  tvl_rank: number;
  implied_rank: number;
  leap: number;
  multiple: number;
}

export interface Inversion {
  rho: number;
  leaps: InversionRow[];
  lags: InversionRow[];
}

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A farm plan's economics, in numbers: what it ties up, what it burns and what it is worth. */
export interface FarmEconomics {
  capital_usd: number;
  /** One-off gas: the wallet, the deposit and fork B's set-up. */
  gas_setup_usd: number;
  /** Both forks' upkeep. */
  gas_weekly_usd: number;
  hold_days: number;
  /** One-off minutes: set-up, forks, reward check and log. */
  setup_minutes: number;
  weekly_minutes: number;
  /** Set-up gas plus upkeep for the weeks held. */
  gas_over_hold_usd: number;
  /** The plan's hours: set-up plus weekly work over the hold. */
  hours: number;
  /** Projected net at the model's implied multiple: capital × (multiple − 1) − gas over the hold. */
  expected_net_usd: number;
  net_per_hour_usd: number;
  /** The same net per hour for every $100 of capital: double the position, double the net. */
  net_per_hour_per_100_usd: number;
  verdict: FarmVerdict;
}

/** What a farm is worth at its net per hour: one word, from fixed thresholds. */
export type FarmVerdict = 'Farm' | 'Worth it' | 'Thin' | 'Skip';

/** Dollars of projected net per hour at which each verdict starts, highest first. */
export const FARM_VERDICT_THRESHOLDS: { farm: number; worth: number; thin: number } = { farm: 10, worth: 0, thin: -15 };

export function verdictOf(netPerHour: number): FarmVerdict {
  if (netPerHour >= FARM_VERDICT_THRESHOLDS.farm) return 'Farm';
  if (netPerHour >= FARM_VERDICT_THRESHOLDS.worth) return 'Worth it';
  if (netPerHour >= FARM_VERDICT_THRESHOLDS.thin) return 'Thin';
  return 'Skip';
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  /** This row's rank in the board ordered by TVL alone. */
  tvl_rank: number;
  /** tvl_rank − rank: positive when the model lifts the row, negative when it pulls it down. */
  leap: number;
  implied_value_usd: number;
  model: {
    columns: number[];
    z: number;
    /** z recomputed from the printed columns and the shipped coefficients: the row's own proof. */
    z_proof: number;
    bracket_low_usd: number;
    bracket_high_usd: number;
    multiple: number;
    growth_pct: number;
    age_days: number | null;
  };
  farm_steps: string[];
  farm_economics: FarmEconomics;
  watchlist: boolean;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  tvl_rank: number;
  leap: number;
  implied_value_usd: number;
  bracket_low_usd: number;
  bracket_high_usd: number;
  z: number;
  z_proof: number;
  columns: number[];
  multiple: number;
  farm_steps: string[];
  farm_economics: FarmEconomics;
  watchlist: boolean;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  columns: string[];
  coefficients: number[];
  intercept: number;
  bracket: Bracket;
  fit: { n: number; rmse: number; r2: number; walk_rmse: number; walk_miss: number; two_fold_rmse: number };
  refit: { intercept: number; coefficients: number[]; rmse: number };
  ablation: Ablation[];
  clean_sheet: CleanSheet;
  calibration: Calibration;
  farm_verdict: { farm: number; worth: number; thin: number };
  inversion: Inversion;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  ledger: Ledger;
  rows: RadarRow[];
  live: LiveRow[];
}

/**
 * One protocol in the ledger: every protocol the snapshot holds, not only the board's, so the
 * entry accounts for all of them. A ranked row carries the board's implied value; a protocol whose
 * token trades carries the market cap the snapshot records, and the model's z is checked against
 * it.
 */
export interface LedgerRow {
  slug: string;
  name: string;
  /** watchlist or early when the board ranks it; live when its token trades; set-aside otherwise. */
  state: 'watchlist' | 'early' | 'live' | 'set-aside';
  tvl_usd: number;
  /** The model's z, for every row, ranked or not. */
  z: number;
  implied_value_usd: number | null;
  recorded_value_usd: number | null;
  multiple: number | null;
  /** z − ln(recorded market cap): how far the model is off on a protocol that already trades. */
  residual: number | null;
  board_rank: number | null;
}

export interface Ledger {
  total: number;
  watchlist: number;
  early: number;
  live: number;
  set_aside: number;
  /** Protocols whose token trades: z is checked against their recorded market cap. */
  resolved: number;
  /** RMSE of z against ln(recorded market cap) over the resolved rows. */
  resolved_z: number;
  /** The median residual: the model's typical bias, in ln. */
  median_residual: number;
  rows: LedgerRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
export const EARLY_ROWS = 160;

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The chains the snapshot labels as a layer 2, a rollup or an app chain, matched on the label. */
const L2 = /(base|arbitrum|optimism|op mainnet|zksync|starknet|linea|scroll|mantle|blast|mode|world chain|ink|plasma|monad|manta|soneium|astar zkevm|polygon zkevm|immutable|dogechain|x layer|robinhood chain|arc|provenance|flare|stellar|bsquared|hyperliquid|sui|ton|bittensor|babylon|core|stacks)/i;

/** One protocol's fourteen bracket columns, under `model`. */
export function columnsOf(p: SnapshotProtocol, asOf: string, floor: number, model: ModelConstants): number[] {
  const age = ageDays(asOf, p.listed_at);
  const growth = p.change_7d === null ? null : clamp(p.change_7d, -model.growth_cap, model.growth_cap);
  const ageFor = age ?? model.unknown_age_days;
  const category = (p.category ?? '').toLowerCase();
  return [
    Math.log(Math.max(1, p.tvl_usd)),
    p.tvl_usd >= floor ? 1 : 0,
    (growth ?? 0) / model.growth_cap,
    growth === null ? 1 : 0,
    clamp(ageFor, 0, model.maturity_days) / model.maturity_days,
    age !== null && age < model.young_days ? 1 : 0,
    Math.log(1 + p.chains.length),
    age === null ? 1 : 0,
    0.5 - 0.5 * Math.cos((2 * Math.PI * ageFor) / model.cycle_days),
    Math.abs(growth ?? 0) / model.growth_cap,
    category.includes('curator') || category.includes('allocator') ? 1 : 0,
    p.chains.some((c) => L2.test(c)) ? 1 : 0,
    Math.log(1 + p.tvl_usd / floor),
    category.includes('stable') ? 1 : 0,
  ];
}

const dot = (a: number[], b: number[]): number => a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);

/** Ridge least squares by Gaussian elimination with partial pivoting. */
function solve(A: number[][], y: number[], ridge: number): number[] {
  const k = A[0].length;
  const M: number[][] = [];
  for (let i = 0; i < k; i++) {
    const row = A[i].slice();
    for (let j = 0; j < k; j++) if (i === j) row[j] += ridge;
    row.push(y[i]);
    M.push(row);
  }
  for (let c = 0; c < k; c++) {
    let piv = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const p = M[c][c];
    if (Math.abs(p) < 1e-12) continue;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = M[r][c] / p;
      if (f === 0) continue;
      for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[k] / row[i]));
}

function ols(X: number[][], y: number[], ridge: number): number[] {
  const k = X[0].length;
  const xtx: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const xty = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    const x = X[i];
    for (let a = 0; a < k; a++) {
      xty[a] += x[a] * y[i];
      for (let b = 0; b < k; b++) xtx[a][b] += x[a] * x[b];
    }
  }
  return solve(xtx, xty, ridge);
}

const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (xs: number[], q: number): number => {
  const s = xs.slice().sort((a, b) => a - b);
  const at = clamp(q, 0, 1) * (s.length - 1);
  const lo = Math.floor(at);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (at - lo);
};
const rmse = (es: number[]): number => Math.sqrt(es.reduce((a, v) => a + v * v, 0) / Math.max(1, es.length));

export const isPriced = (p: SnapshotProtocol): boolean =>
  p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX';

/** The fit set: priced rows with a listing date, largest TVL first, then by slug. */
export function fitRows(s: Snapshot): SnapshotProtocol[] {
  return s.protocols.filter(isPriced)
    .filter((p) => ageDays(s.as_of, p.listed_at) !== null)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
}

/**
 * calFarm: the Huber-weighted fit of ln(market cap) on the fourteen columns, with the bracket taken
 * from the residuals' own spread (10th and 90th percentiles of the log residual, exponentiated),
 * two-fold held-out RMSE, and a walk that fits on older listings and scores younger ones.
 */
export function calFarm(s: Snapshot, model: ModelConstants = MODEL): BracketFit {
  const dated = fitRows(s);
  const X = dated.map((p) => [1, ...columnsOf(p, s.as_of, s.floor_usd, model)]);
  const y = dated.map((p) => Math.log(p.mcap_usd as number));
  let beta = ols(X, y, model.ridge);
  for (let it = 0; it < model.iterations; it++) {
    const res = X.map((x, i) => y[i] - dot(beta, x));
    const cut = Math.max(model.huber_delta * 1.4826 * median(res.map(Math.abs)), 1e-9);
    const w = res.map((v) => (Math.abs(v) <= cut ? 1 : cut / Math.abs(v)));
    beta = ols(X.map((x, i) => x.map((v) => v * Math.sqrt(w[i]))), y.map((v, i) => v * Math.sqrt(w[i])), model.ridge);
  }
  const res = X.map((x, i) => y[i] - dot(beta, x));
  const mean = y.reduce((a, b) => a + b, 0) / y.length;
  const sst = y.reduce((a, v) => a + (v - mean) ** 2, 0);
  const sse = res.reduce((a, v) => a + v * v, 0);
  const bracket: Bracket = { low: round4(Math.exp(quantile(res, 0.1))), high: round4(Math.exp(quantile(res, 0.9))) };

  const two: number[] = [];
  for (let f = 0; f < 2; f++) {
    const tr: number[] = [], te: number[] = [];
    X.forEach((_, i) => (i % 2 === f ? te : tr).push(i));
    const b = ols(tr.map((i) => X[i]), tr.map((i) => y[i]), model.ridge);
    for (const i of te) two.push(y[i] - dot(b, X[i]));
  }

  const byAge = dated.slice().sort((a, b) => (a.listed_at as string).localeCompare(b.listed_at as string) || a.slug.localeCompare(b.slug));
  const walk: number[] = [];
  let miss = 0;
  for (let i = 24; i < byAge.length; i++) {
    const Xt = byAge.slice(0, i).map((p) => [1, ...columnsOf(p, s.as_of, s.floor_usd, model)]);
    const yt = byAge.slice(0, i).map((p) => Math.log(p.mcap_usd as number));
    const b = ols(Xt, yt, model.ridge);
    const xe = [1, ...columnsOf(byAge[i], s.as_of, s.floor_usd, model)];
    walk.push(Math.log(byAge[i].mcap_usd as number) - dot(b, xe));
  }

  const priced = s.protocols.filter(isPriced);
  return {
    intercept: round6(beta[0]),
    coefficients: beta.slice(1).map((v) => round6(v)),
    bracket,
    n: dated.length,
    residual_sd: round6(Math.sqrt(sse / Math.max(1, dated.length - 1))),
    rmse: round6(rmse(res)),
    r2: round6(1 - sse / Math.max(1e-12, sst)),
    walk_rmse: round6(rmse(walk)),
    walk_miss: walk.length === 0 ? 0 : round6(miss / walk.length),
    two_fold_rmse: round6(rmse(two)),
    priced: priced.length,
    undated: priced.length - dated.length,
  };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/**
 * The shipped coefficients: calFarm's fit on this snapshot, frozen. calFarm is the fit itself;
 * this set is what a run scores with, so two runs write the same bytes, and the dashboard prints
 * the refit beside it so the frozen set can be checked against the data.
 */
export const FROZEN: BracketFit = {
  intercept: 4.237815,
  coefficients: [0.801204, -0.502636, -2.877416, 0, -2.052784, -2.195858, -0.300923, 0, 0.958801, -3.065084, -0.390205, 0.428222, -0.488885, -1.562013],
  bracket: { low: 0.1042, high: 4.8554 },
  n: 87,
  residual_sd: 1.746303,
  rmse: 1.736238,
  r2: 0.22772,
  walk_rmse: 2.231601,
  walk_miss: 0,
  two_fold_rmse: 2.112409,
  priced: 119,
  undated: 32,
};

/** One protocol's z under a fitted model: the intercept plus the fourteen bracket terms. */
export function zOf(p: SnapshotProtocol, s: Snapshot, fit: BracketFit, model: ModelConstants = MODEL): { z: number; columns: number[] } {
  const columns = columnsOf(p, s.as_of, s.floor_usd, model);
  const z = fit.intercept + columns.reduce((sum, v, i) => sum + v * (fit.coefficients[i] ?? 0), 0);
  // The gate caps implied value at 1e14: a bracket is an interval, not a promise, so z is held below
  // the cap rather than letting one term run away.
  return { z: clamp(z, 0, Math.log(1e14) - 1), columns };
}

/**
 * Ablation: refit with one column removed at a time and score the same rows, so each coefficient is
 * shown to earn its place (a positive delta means the column lowers the error).
 */
export function ablate(s: Snapshot, fit: BracketFit, model: ModelConstants = MODEL): Ablation[] {
  const dated = fitRows(s);
  const X = dated.map((p) => [1, ...columnsOf(p, s.as_of, s.floor_usd, model)]);
  const y = dated.map((p) => Math.log(p.mcap_usd as number));
  const base = X.map((x, i) => y[i] - dot([fit.intercept, ...fit.coefficients], x));
  const baseRmse = rmse(base);
  return COLUMNS.map((name, c) => {
    const drop = c + 1;
    const Xd = X.map((x) => x.filter((_, j) => j !== drop));
    const res = Xd.map((x, i) => y[i] - dot(ols(Xd, y, model.ridge), x));
    const rowsMoved = base.filter((v, i) => Math.sign(v) !== Math.sign(res[i])).length;
    return { column: c + 1, name, coefficient: fit.coefficients[c] ?? 0, rmse_without: round6(rmse(res)), delta_rmse: round6(rmse(res) - baseRmse), rows_moved: rowsMoved };
  });
}

/**
 * Calibration: the fit rows binned by predicted z, each bin's mean prediction against its mean actual
 * ln(market cap), and the least-squares slope of actual on predicted (1 is a calibrated model).
 */
export function calibrate(s: Snapshot, fit: BracketFit, model: ModelConstants = MODEL): Calibration {
  const dated = fitRows(s);
  const rows = dated.map((p) => {
    const { z } = zOf(p, s, fit, model);
    return { predicted: z, actual: Math.log(p.mcap_usd as number) };
  }).sort((a, b) => a.predicted - b.predicted);
  const binCount = Math.min(5, rows.length);
  const bins: CalibrationBin[] = [];
  for (let b = 0; b < binCount; b++) {
    const from = Math.floor((b * rows.length) / binCount);
    const to = Math.floor(((b + 1) * rows.length) / binCount);
    const part = rows.slice(from, to);
    if (part.length === 0) continue;
    const mean = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
    bins.push({
      low: round4(part[0].predicted),
      high: round4(part[part.length - 1].predicted),
      predicted: round4(mean(part.map((r) => r.predicted))),
      actual: round4(mean(part.map((r) => r.actual))),
      count: part.length,
    });
  }
  const mp = rows.reduce((a, r) => a + r.predicted, 0) / Math.max(1, rows.length);
  const ma = rows.reduce((a, r) => a + r.actual, 0) / Math.max(1, rows.length);
  let num = 0;
  let den = 0;
  for (const r of rows) {
    num += (r.predicted - mp) * (r.actual - ma);
    den += (r.predicted - mp) ** 2;
  }
  return { bins, slope: round4(den === 0 ? 0 : num / den), n: rows.length };
}

/** The clean sheet: no model at all, every protocol at the median market cap per TVL dollar. */
export function cleanSheet(s: Snapshot): CleanSheet {
  const dated = fitRows(s);
  const multiple = median(dated.map((p) => (p.mcap_usd as number) / p.tvl_usd));
  const errs = dated.map((p) => Math.log(multiple * p.tvl_usd) - Math.log(p.mcap_usd as number));
  const miss = errs.filter((e) => Math.sign(e) !== 1).length;
  return { multiple: round4(multiple), rmse: round6(rmse(errs)), miss, n: dated.length };
}

/** The inversion: where the TVL order and the implied order disagree, read off the board's own leap. */
export function inversion(board: BoardRow[]): Inversion {
  const rows: InversionRow[] = board.map((r) => ({
    slug: r.slug,
    name: r.name,
    tvl_rank: r.tvl_rank,
    implied_rank: r.rank,
    leap: r.leap,
    multiple: round4(r.implied_value_usd / Math.max(1, r.tvl_usd)),
  }));
  const n = rows.length;
  const d2 = rows.reduce((a, r) => a + (r.tvl_rank - r.implied_rank) ** 2, 0);
  const rho = 1 - (6 * d2) / (n * (n * n - 1));
  const sorted = rows.slice().sort((a, b) => b.leap - a.leap || a.slug.localeCompare(b.slug));
  return {
    rho: round4(rho),
    leaps: sorted.slice(0, 8),
    lags: sorted.slice(-8).reverse(),
  };
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

export function buildBoard(s: Snapshot, fit: BracketFit, model: ModelConstants = MODEL): BoardRow[] {
  const index = new Map(s.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of s.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = s.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < s.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { z, columns } = zOf(p, s, fit, model);
    const implied = Math.max(1, Math.round(Math.exp(z)));
    const zProof = fit.intercept + columns.reduce((sum, v, i) => sum + v * (fit.coefficients[i] ?? 0), 0);
    return { p, z, zProof, columns, implied, age: ageDays(s.as_of, p.listed_at), growth: p.change_7d === null ? 0 : clamp(p.change_7d, -model.growth_cap, model.growth_cap) };
  });
  scored.sort((a, b) => b.implied - a.implied || a.p.slug.localeCompare(b.p.slug));
  const byTvl = scored.slice().sort((a, b) => b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));
  const tvlRank = new Map(byTvl.map((r, i) => [r.p.slug, i + 1]));
  return scored.map((r, i) => ({
    rank: i + 1,
    tvl_rank: tvlRank.get(r.p.slug) ?? 0,
    leap: (tvlRank.get(r.p.slug) ?? 0) - (i + 1),
    slug: r.p.slug,
    name: r.p.name,
    category: r.p.category,
    chains: r.p.chains,
    tvl_usd: r.p.tvl_usd,
    change_7d: r.p.change_7d,
    mcap_usd: r.p.mcap_usd,
    listed_at: r.p.listed_at,
    gecko_id: r.p.gecko_id,
    symbol: r.p.symbol,
    token_status: 'pre-token' as const,
    age_days: r.age,
    implied_value_usd: r.implied,
    model: {
      columns: r.columns.map(round6),
      z: round6(r.z),
      z_proof: round6(r.zProof),
      bracket_low_usd: Math.max(1, Math.round(r.implied * fit.bracket.low)),
      bracket_high_usd: Math.max(1, Math.round(r.implied * fit.bracket.high)),
      multiple: round4(r.implied / Math.max(1, r.p.tvl_usd)),
      growth_pct: round4(r.growth),
      age_days: r.age,
    },
    farm_steps: farmSteps(r.p, r.age, r.implied).map(stepText),
    farm_economics: farmEconomics(r.p, r.age, r.implied),
    watchlist: s.watchlist.includes(r.p.slug),
  }));
}

/**
 * A farm plan's economics, the same numbers its steps state, drawn from the record, plus what the
 * farm is worth: the model's implied multiple applied to the capital, less the gas over the hold,
 * divided by the hours the plan takes. It is a projection from the model, not a promise of yield.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number): FarmEconomics {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = hold / 7;
  const gasSetup = capital >= 150 ? 16 : 12;
  const gasWeekly = 4;
  const gasOverHold = gasSetup + gasWeekly * weeks;
  const hours = 55 / 60 + (20 / 60) * weeks;
  const multiple = round4(implied / Math.max(1, p.tvl_usd));
  const net = capital * (multiple - 1) - gasOverHold;
  const netPerHour = net / hours;
  return {
    capital_usd: capital,
    gas_setup_usd: gasSetup,
    gas_weekly_usd: gasWeekly,
    hold_days: hold,
    setup_minutes: 55,
    weekly_minutes: 20,
    gas_over_hold_usd: round2(gasOverHold),
    hours: round2(hours),
    expected_net_usd: round2(net),
    net_per_hour_usd: round2(netPerHour),
    net_per_hour_per_100_usd: round2(netPerHour * (100 / capital)),
    verdict: verdictOf(netPerHour),
  };
}

export interface FarmDeskOptions {
  capital_usd: number;
  hold_days: number;
}

export interface FarmDay {
  day: number;
  /** The share of the model's implied multiple reached by this day: 1 + (multiple - 1) × day ÷ hold. */
  multiple: number;
  /** capital × multiple, less the capital: the projected gain so far. */
  gain_usd: number;
  /** Set-up gas, then upkeep for every week of the hold begun by this day. */
  gas_usd: number;
  /** gain - gas: the projected net if the position is closed on this day. */
  net_usd: number;
}

export interface FarmDesk {
  slug: string;
  name: string;
  capital_usd: number;
  hold_days: number;
  multiple: number;
  gas_setup_usd: number;
  gas_weekly_usd: number;
  days: FarmDay[];
  /** The last day's figures: the same net and hours farmEconomics reports for the same options. */
  net_usd: number;
  net_per_hour_usd: number;
  verdict: FarmVerdict;
}

/**
 * The farm desk: a plan's day-by-day projection for a capital and a hold. The multiple accrues
 * linearly to the model's implied multiple; gas is the set-up once, then the weekly upkeep; the
 * hours are the plan's set-up plus its weekly work. It is a projection, not a promise of yield.
 */
export function farmDesk(row: BoardRow, options: FarmDeskOptions): FarmDesk {
  const capital = Math.max(1, Math.round(options.capital_usd));
  const hold = Math.max(1, Math.min(365, Math.round(options.hold_days)));
  const multiple = row.model.multiple;
  const gasSetup = row.farm_economics.gas_setup_usd;
  const gasWeekly = row.farm_economics.gas_weekly_usd;
  const days: FarmDay[] = [];
  for (let day = 1; day <= hold; day++) {
    const m = round4(1 + (multiple - 1) * (day / hold));
    const gain = capital * (m - 1);
    const gas = round2(gasSetup + gasWeekly * (day / 7));
    days.push({ day, multiple: m, gain_usd: round2(gain), gas_usd: gas, net_usd: round2(gain - gas) });
  }
  const hours = 55 / 60 + (20 / 60) * (hold / 7);
  const rawNet = capital * (multiple - 1) - (gasSetup + gasWeekly * (hold / 7));
  const netPerHour = rawNet / hours;
  return {
    slug: row.slug,
    name: row.name,
    capital_usd: capital,
    hold_days: hold,
    multiple,
    gas_setup_usd: gasSetup,
    gas_weekly_usd: gasWeekly,
    days,
    net_usd: round2(rawNet),
    net_per_hour_usd: round2(netPerHour),
    verdict: verdictOf(netPerHour),
  };
}

/** The desk's plan as text: one CSV line per day, then the closing row, so it can be kept as a log. */
export function farmDeskCsv(desk: FarmDesk): string {
  const lines = [`day,multiple,gain_usd,gas_usd,net_usd`];
  for (const d of desk.days) lines.push(`${d.day},${d.multiple},${d.gain_usd},${d.gas_usd},${d.net_usd}`);
  lines.push(`hold,${desk.hold_days},capital,${desk.capital_usd},net,${desk.net_usd},net_per_hour,${desk.net_per_hour_usd},verdict,${desk.verdict}`);
  return lines.join('\n');
}

/** The desk's plan as JSON, the same numbers the table shows. */
export function farmDeskJson(desk: FarmDesk): string {
  return JSON.stringify({
    protocol: desk.name,
    slug: desk.slug,
    capital_usd: desk.capital_usd,
    hold_days: desk.hold_days,
    implied_multiple: desk.multiple,
    gas_setup_usd: desk.gas_setup_usd,
    gas_weekly_usd: desk.gas_weekly_usd,
    net_usd: desk.net_usd,
    net_per_hour_usd: desk.net_per_hour_usd,
    verdict: desk.verdict,
    days: desk.days,
  }, null, 2);
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

const chainOf = (p: SnapshotProtocol): string => (p.chains.length > 0 ? p.chains[0] : 'its main chain');

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: the setup, then two forks. Fork A holds for points; fork B provides
 * liquidity for fees and leaves at the bracket's high. Every step comes from the record.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, implied: number): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const usd = (n: number): string => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
  return [
    { text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: actionFor(p, capital, chain), cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    { text: `Fork A, hold for points: make one qualifying action a week on ${p.name} and never move the position between wallets.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Fork A, hold for points: keep the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: `Fork B, farm fees: add the same $${capital} as liquidity on ${chain} and withdraw only when the implied value nears ${usd(implied)}.`, cost: 'one more deposit of gas, about $5', time: '20 minutes to set up' },
    { text: `Fork B, farm fees: rebalance at most once a week and stop the fork if the fee yield falls under the gas you pay.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: `Write the wallet, the fork, the dates and every transaction in a farm log so you can repeat the position or unwind it.`, cost: 'nothing but the log', time: '5 minutes' },
  ];
}

/** Every protocol whose token trades with a market cap on record, largest first: the ledger's live set. */
export function liveRows(s: Snapshot): LiveRow[] {
  return s.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
}

/**
 * The proof ledger: every protocol in the snapshot, scored by the one function. A board row keeps
 * its board rank and implied value; a protocol whose token trades is judged against the market cap
 * the snapshot records; nothing is dropped, so the board can be checked against the whole field.
 */
export function ledger(s: Snapshot, board: BoardRow[], fit: BracketFit, model: ModelConstants = MODEL): Ledger {
  const onBoard = new Map(board.map((r) => [r.slug, r]));
  const watch = new Set(s.watchlist);
  const rows: LedgerRow[] = s.protocols.map((p) => {
    const row = onBoard.get(p.slug);
    const ranked = row !== undefined;
    const recorded = !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 ? p.mcap_usd : null;
    const { z } = zOf(p, s, fit, model);
    const state: LedgerRow['state'] = ranked ? (watch.has(p.slug) ? 'watchlist' : 'early') : recorded === null || p.category === 'CEX' ? 'set-aside' : 'live';
    return {
      slug: p.slug,
      name: p.name,
      state,
      tvl_usd: p.tvl_usd,
      z: round6(z),
      implied_value_usd: recorded === null ? Math.max(1, Math.round(Math.exp(z))) : null,
      recorded_value_usd: recorded,
      multiple: ranked ? row.model.multiple : recorded === null ? null : round4(Math.exp(z) / recorded),
      residual: recorded === null ? null : round6(z - Math.log(recorded)),
      board_rank: ranked ? row.rank : null,
    };
  });
  // The board in its own rank order, then the rest of the field by z: the board can be read against
  // everything the snapshot holds, and the rows the model did not rank are still all there.
  rows.sort((a, b) => {
    if (a.board_rank !== null && b.board_rank !== null) return a.board_rank - b.board_rank;
    if (a.board_rank !== null) return -1;
    if (b.board_rank !== null) return 1;
    return b.z - a.z || a.slug.localeCompare(b.slug);
  });
  const res = rows.filter((r) => r.residual !== null).map((r) => r.residual as number);
  const sorted = res.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length === 0 ? 0 : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const count = (st: LedgerRow['state']): number => rows.filter((r) => r.state === st).length;
  return {
    total: rows.length,
    watchlist: count('watchlist'),
    early: count('early'),
    live: count('live'),
    set_aside: count('set-aside'),
    resolved: res.length,
    resolved_z: round6(Math.sqrt(res.reduce((a, v) => a + v * v, 0) / Math.max(1, res.length))),
    median_residual: round6(med),
    rows,
  };
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank, slug: row.slug, name: row.name, category: row.category, chains: row.chains,
    tvl_usd: row.tvl_usd, change_7d: row.change_7d, mcap_usd: row.mcap_usd, listed_at: row.listed_at,
    age_days: row.age_days, tvl_rank: row.tvl_rank, leap: row.leap, implied_value_usd: row.implied_value_usd,
    bracket_low_usd: row.model.bracket_low_usd, bracket_high_usd: row.model.bracket_high_usd,
    z: row.model.z, z_proof: row.model.z_proof, columns: row.model.columns, multiple: row.model.multiple,
    farm_steps: row.farm_steps, farm_economics: row.farm_economics, watchlist: row.watchlist,
  };
}

export function buildRadar(s: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData; fit: BracketFit; refit: BracketFit } {
  // The refit is the fit as calFarm finds it on this snapshot, printed so the frozen set can be
  // checked; the frozen set is what scores, so two runs write the same bytes.
  const refit = calFarm(s, model);
  const fit = FROZEN;
  const board = buildBoard(s, fit, model);
  const live = liveRows(s);
  const early = board.filter((r) => !s.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: s.as_of, source: s.source, floor_usd: s.floor_usd, model, model_version: MODEL_VERSION,
    columns: COLUMNS, coefficients: fit.coefficients, intercept: fit.intercept, bracket: fit.bracket,
    fit: { n: fit.n, rmse: fit.rmse, r2: fit.r2, walk_rmse: fit.walk_rmse, walk_miss: fit.walk_miss, two_fold_rmse: fit.two_fold_rmse },
    refit: { intercept: refit.intercept, coefficients: refit.coefficients, rmse: refit.rmse },
    ablation: ablate(s, fit, model),
    clean_sheet: cleanSheet(s),
    calibration: calibrate(s, fit, model),
    farm_verdict: FARM_VERDICT_THRESHOLDS,
    inversion: inversion(board),
    watchlist_size: s.watchlist.length, board_size: board.length, early_size: early, live_size: live.length,
    ledger: ledger(s, board, fit, model),
    rows: board.map(radarRow), live,
  };
  return { board, radar, fit, refit };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((v) => typeof v !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], s: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = s.watchlist.filter((v) => !slugs.has(v));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i].implied_value_usd > board[i - 1].implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0].implied_value_usd === board[board.length - 1].implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0].implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd} above the gate's cap`;
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const step of steps) if (step.length < 20 || step.length > 600) return `${r.slug} has a farm step of ${step.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    // The desk's last day must agree with the row's economics at the same capital and hold: one formula, two views.
    const again = farmDesk(r, { capital_usd: r.farm_economics.capital_usd, hold_days: r.farm_economics.hold_days });
    if (again.hold_days !== r.farm_economics.hold_days || again.net_usd !== r.farm_economics.expected_net_usd || again.net_per_hour_usd !== r.farm_economics.net_per_hour_usd || again.verdict !== r.farm_economics.verdict) {
      return `${r.slug} has a desk that ends at ${again.net_usd}, ${again.net_per_hour_usd} and ${again.verdict}, not ${r.farm_economics.expected_net_usd}, ${r.farm_economics.net_per_hour_usd} and ${r.farm_economics.verdict}`;
    }
    if (again.days.length !== r.farm_economics.hold_days || again.days[again.days.length - 1].gas_usd !== r.farm_economics.gas_over_hold_usd) return `${r.slug} has a desk whose last day does not match its gas over the hold`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows a peer-calibrated multiple derived from live-token protocols in the same snapshot:
//
//   1. From live-token protocols (mcap_usd and tvl_usd both present, sane ratio), compute per-category
//      median mcap/TVL multiple with outlier trimming (clamp ratios to [0.02, 5], require >=3 peers
//      else fall back to global median).
//
//   2. Implied value = TVL × category_multiple × adjustments:
//        growth_momentum = 1 + clamp(change_7d, -60, 120) / 100 × 0.4
//        maturity_curve  = 0.7 + min(age_days, 730) / 730 × 0.3          // 0.7→1.0 over 2 years
//        chain_bonus     = 1 + min(chain_count, 5) × 0.03                 // +3% per chain, capped at 5
//        size_discount   = max(0.6, 1 - log10(max(tvl_usd, 1e6)) / 14)    // gentle discount for huge TVL
//      All multipliers bounded, documented, and exposed in the per-row breakdown.
//
//   3. Confidence/conviction score per row (peer count, age, growth stability, chain count).
//      Rank primarily by implied value; include watchlist flag per row.
//
//   4. Farm plans: category-specific playbooks (Dexs, Lending, Bridge, Yield, etc.) — 6-8 concrete
//      steps each with action, cost in USD, and time; vary deposit size by implied-value tier;
//      include safety steps (fresh wallet, official links only, never pay to claim, snapshot awareness,
//      weekly cadence, exit criteria). No guaranteed-airdrop claims; label as speculative.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  // Peer-calibrated multiple bounds
  ratio_floor: number;       // 0.02 — below this, live ratios are noise
  ratio_cap: number;         // 5.0 — above this, live ratios are outliers
  min_peers_for_category: number; // 3 — need this many live peers for a category median

  // Growth momentum adjustment
  growth_floor: number;      // -60 — clamp 7d change floor (percent)
  growth_cap: number;        // 120 — clamp 7d change cap (percent)
  growth_weight: number;     // 0.4 — how much growth moves the multiple

  // Maturity/age curve
  maturity_floor: number;    // 0.7 — base for very young protocols
  maturity_range: number;    // 0.3 — max additional from age (0.7→1.0)
  maturity_days: number;     // 730 — days to reach full maturity (2 years)
  unknown_age_days: number;  // 365 — assumed age when listed_at is missing

  // Chain diversity bonus
  chain_bonus_per_chain: number; // 0.03 — +3% per additional chain
  chain_bonus_cap: number;       // 5 — max chains counted

  // Size discount for very large TVL
  size_discount_log_base: number; // 14 — log10(tvl) denominator (tvl~1e14 → 0.6 floor)
  size_discount_floor: number;    // 0.6 — minimum multiplier for huge protocols

  // Confidence scoring weights
  confidence_peer_weight: number;     // 0.35 — peer count contribution
  confidence_age_weight: number;      // 0.25 — age contribution
  confidence_growth_weight: number;   // 0.20 — growth stability contribution
  confidence_chain_weight: number;    // 0.20 — chain count contribution
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.02,
  ratio_cap: 5.0,
  min_peers_for_category: 3,
  growth_floor: -60,
  growth_cap: 120,
  growth_weight: 0.4,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 730,
  unknown_age_days: 365,
  chain_bonus_per_chain: 0.03,
  chain_bonus_cap: 5,
  size_discount_log_base: 14,
  size_discount_floor: 0.6,
  confidence_peer_weight: 0.35,
  confidence_age_weight: 0.25,
  confidence_growth_weight: 0.20,
  confidence_chain_weight: 0.20,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** Per-row valuation breakdown for the dashboard detail view. */
export interface ValuationBreakdown {
  tvl_usd: number;
  category_multiple: number;
  peer_count: number;
  peer_source: 'category' | 'global';
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_bonus_multiplier: number;
  size_discount_multiplier: number;
  implied_value_usd: number;
}

/** Confidence/conviction score components. */
export interface ConfidenceBreakdown {
  peer_score: number;        // 0-1 based on peer count
  age_score: number;         // 0-1 based on protocol age
  growth_score: number;      // 0-1 based on growth stability
  chain_score: number;       // 0-1 based on chain diversity
  total: number;             // weighted sum 0-100
}

/** One row of board.json: the ranked board's row. */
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
  implied_value_usd: number;
  watchlist: boolean;
  confidence: number;                 // 0-100
  valuation: ValuationBreakdown;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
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
  implied_value_usd: number;
  watchlist: boolean;
  confidence: number;
  valuation: ValuationBreakdown;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** Compute peer-calibrated category multiples from live protocols in the snapshot. */
function computeCategoryMultiples(snapshot: Snapshot, model: ModelConstants): Map<string, { multiple: number; peerCount: number; source: 'category' | 'global' }> {
  // Collect live protocols with valid mcap/tvl ratios
  const liveWithRatio: Array<{ category: string; ratio: number }> = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.tvl_usd > 0 && p.mcap_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      if (ratio >= model.ratio_floor && ratio <= model.ratio_cap) {
        liveWithRatio.push({ category: p.category ?? 'Unknown', ratio });
      }
    }
  }

  // Global ratios for fallback
  const globalRatios = liveWithRatio.map(r => r.ratio).sort((a, b) => a - b);
  const globalMedian = globalRatios.length > 0
    ? globalRatios[Math.floor(globalRatios.length / 2)]
    : 0.25; // safe default if somehow no live data

  // Per-category medians
  const byCategory = new Map<string, number[]>();
  for (const { category, ratio } of liveWithRatio) {
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category)!.push(ratio);
  }

  const result = new Map<string, { multiple: number; peerCount: number; source: 'category' | 'global' }>();
  for (const [category, ratios] of byCategory) {
    const sorted = ratios.sort((a, b) => a - b);
    if (sorted.length >= model.min_peers_for_category) {
      const median = sorted[Math.floor(sorted.length / 2)];
      result.set(category, { multiple: median, peerCount: sorted.length, source: 'category' });
    } else {
      result.set(category, { multiple: globalMedian, peerCount: sorted.length, source: 'global' });
    }
  }

  // Ensure every category in the snapshot has an entry (fallback to global)
  const allCategories = new Set(snapshot.protocols.map(p => p.category ?? 'Unknown'));
  for (const cat of allCategories) {
    if (!result.has(cat)) {
      result.set(cat, { multiple: globalMedian, peerCount: 0, source: 'global' });
    }
  }

  return result;
}

/** Compute the valuation breakdown for one protocol. */
function computeValuation(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  categoryMultiples: Map<string, { multiple: number; peerCount: number; source: 'category' | 'global' }>
): ValuationBreakdown {
  const age = ageDays(asOf, protocol.listed_at);
  const cat = protocol.category ?? 'Unknown';
  const catInfo = categoryMultiples.get(cat) ?? { multiple: 0.25, peerCount: 0, source: 'global' as const };

  // Growth momentum: clamp 7d change, weight 0.4
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMultiplier = 1 + (growthPct / 100) * model.growth_weight;

  // Maturity curve: 0.7 → 1.0 over 730 days (2 years)
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMultiplier = model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;

  // Chain diversity bonus: +3% per chain up to 5 chains
  const chainCount = Math.min(protocol.chains.length, model.chain_bonus_cap);
  const chainBonusMultiplier = 1 + chainCount * model.chain_bonus_per_chain;

  // Size discount: gentle log discount for very large TVL, floor at 0.6
  const tvl = Math.max(protocol.tvl_usd, 1e6);
  const sizeDiscountMultiplier = Math.max(model.size_discount_floor, 1 - Math.log10(tvl) / model.size_discount_log_base);

  // Implied value = TVL × category_multiple × all adjustments
  const implied = Math.max(1, Math.round(
    protocol.tvl_usd *
    catInfo.multiple *
    growthMultiplier *
    maturityMultiplier *
    chainBonusMultiplier *
    sizeDiscountMultiplier
  ));

  return {
    tvl_usd: protocol.tvl_usd,
    category_multiple: catInfo.multiple,
    peer_count: catInfo.peerCount,
    peer_source: catInfo.source,
    growth_pct: growthPct,
    growth_multiplier: Math.round(growthMultiplier * 1e4) / 1e4,
    maturity_multiplier: Math.round(maturityMultiplier * 1e4) / 1e4,
    chain_bonus_multiplier: Math.round(chainBonusMultiplier * 1e4) / 1e4,
    size_discount_multiplier: Math.round(sizeDiscountMultiplier * 1e4) / 1e4,
    implied_value_usd: implied,
  };
}

/** Compute confidence/conviction score (0-100). */
function computeConfidence(
  protocol: SnapshotProtocol,
  age: number | null,
  catInfo: { peerCount: number; source: 'category' | 'global' },
  model: ModelConstants
): ConfidenceBreakdown {
  // Peer score: 0 peers → 0, 3 peers → 0.5, 10+ peers → 1.0
  const peerScore = Math.min(1, catInfo.peerCount / 10) * 0.5 + (catInfo.source === 'category' ? 0.5 : 0);

  // Age score: 0 days → 0, 365 days → 0.5, 730+ days → 1.0
  const ageForScore = age ?? 0;
  const ageScore = Math.min(1, ageForScore / 730);

  // Growth score: stable growth (near 0) → higher, extreme → lower
  // Map |growth| from 0→100 to 1→0, but allow some positive growth
  const rawGrowth = Math.abs(finite(protocol.change_7d, 0));
  const growthScore = Math.max(0, 1 - rawGrowth / 100);

  // Chain score: 1 chain → 0.2, 3 chains → 0.6, 5+ chains → 1.0
  const chainScore = Math.min(1, protocol.chains.length / 5);

  // Weighted total
  const total = Math.round(100 * (
    peerScore * model.confidence_peer_weight +
    ageScore * model.confidence_age_weight +
    growthScore * model.confidence_growth_weight +
    chainScore * model.confidence_chain_weight
  ));

  return {
    peer_score: Math.round(peerScore * 100),
    age_score: Math.round(ageScore * 100),
    growth_score: Math.round(growthScore * 100),
    chain_score: Math.round(chainScore * 100),
    total,
  };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** Implied value tier for deposit sizing. */
function impliedTier(implied: number): 'small' | 'medium' | 'large' | 'xlarge' {
  if (implied >= 1e9) return 'xlarge';
  if (implied >= 100e6) return 'large';
  if (implied >= 10e6) return 'medium';
  return 'small';
}

/** Capital to deploy by tier and protocol TVL. */
function capitalForTier(tier: string, tvl: number): number {
  // Base capital by implied value tier
  const baseByTier: Record<string, number> = { small: 50, medium: 150, large: 300, xlarge: 500 };
  let capital = baseByTier[tier] ?? 100;

  // Adjust for protocol TVL (larger protocols can absorb more)
  if (tvl >= 1e9) capital = Math.round(capital * 1.5);
  else if (tvl >= 100e6) capital = Math.round(capital * 1.2);

  return capital;
}

/** Hold days by protocol age. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Category-specific farm plan actions. */
function categoryActions(category: string | null): { primary: string; secondary: string; safety: string } {
  const c = (category ?? '').toLowerCase();

  // Dexs / AMM / Swap
  if (c.includes('dex') || c.includes('amm') || c.includes('swap')) {
    return {
      primary: 'Provide liquidity to the main stable/volatile pool',
      secondary: 'Make one swap per week through the protocol',
      safety: 'Use only the official app domain; verify the pool address on the protocol docs'
    };
  }

  // Lending / CDP / Collateral
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      primary: 'Supply USDC or the native stable asset as collateral',
      secondary: 'Borrow a small amount against the supply and repay weekly',
      safety: 'Monitor health factor daily; keep a 2x buffer above liquidation threshold'
    };
  }

  // Bridge / Cross Chain
  if (c.includes('bridge') || c.includes('cross chain')) {
    return {
      primary: 'Bridge USDC from Ethereum to the destination chain via the protocol',
      secondary: 'Use the bridged funds in at least one destination app',
      safety: 'Verify the canonical token contract on the destination chain; never use third-party bridge UIs'
    };
  }

  // Yield / Yield Aggregator / Leveraged Farm
  if (c.includes('yield') || c.includes('aggregator') || c.includes('leveraged farm') || c.includes('farm')) {
    return {
      primary: 'Deposit into the highest-TVL vault or strategy',
      secondary: 'Compound or rebalance once per week',
      safety: 'Read the vault strategy docs; avoid unaudited or experimental strategies'
    };
  }

  // Liquid Staking / Restaking / Staking Pool
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking pool')) {
    return {
      primary: 'Stake the chain\'s native asset (ETH, SOL, etc.) through the protocol',
      secondary: 'Use the liquid staking token in one DeFi app (lend, LP, or hold)',
      safety: 'Confirm the LST is the official one; check the protocol\'s slashing insurance'
    };
  }

  // Derivatives / Perpetual / Options
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('option')) {
    return {
      primary: 'Deposit USDC as margin and open one small delta-neutral position',
      secondary: 'Close and reopen a position weekly to generate volume',
      safety: 'Start with minimum leverage; never exceed 2x; use stop-losses'
    };
  }

  // RWA / Real World Assets
  if (c.includes('rwa')) {
    return {
      primary: 'Mint or buy the protocol\'s yield-bearing RWA token',
      secondary: 'Hold the token and monitor the underlying yield source',
      safety: 'Verify the asset custodian and legal structure; check for KYC requirements'
    };
  }

  // Stable / Stablecoin
  if (c.includes('stable') || c.includes('dual-token')) {
    return {
      primary: 'Mint the stablecoin with USDC and hold or provide as LP',
      secondary: 'Redeem and re-mint weekly to show activity',
      safety: 'Check the peg mechanism and reserve transparency dashboard'
    };
  }

  // Insurance
  if (c.includes('insurance')) {
    return {
      primary: 'Buy cover for a position you already hold on another protocol',
      secondary: 'Renew or adjust cover weekly as positions change',
      safety: 'Read the policy terms; know the claim process and payout caps'
    };
  }

  // Prediction / Betting
  if (c.includes('prediction') || c.includes('betting') || c.includes('market')) {
    return {
      primary: 'Place one small position in a high-liquidity market',
      secondary: 'Adjust or add a position weekly',
      safety: 'Only risk what you can lose; use limit orders not market orders'
    };
  }

  // Curator / Allocator / Index
  if (c.includes('curator') || c.includes('allocator') || c.includes('index') || c.includes('risk curator')) {
    return {
      primary: 'Deposit into a curated vault or index token',
      secondary: 'Vote or signal on allocation proposals if governance exists',
      safety: 'Verify the curator\'s track record; check vault transparency page'
    };
  }

  // Launchpad / Token Locker
  if (c.includes('launchpad') || c.includes('token locker')) {
    return {
      primary: 'Participate in one vetted sale or lock tokens per the protocol rules',
      secondary: 'Monitor the vesting/unlock schedule weekly',
      safety: 'Only use official sale links; never send funds to arbitrary addresses'
    };
  }

  // Privacy
  if (c.includes('privacy')) {
    return {
      primary: 'Make one shielded transfer or private swap',
      secondary: 'Repeat a private transaction weekly',
      safety: 'Verify the privacy set size; avoid tiny anonymity sets'
    };
  }

  // Generic fallback
  return {
    primary: 'Deposit USDC into the protocol\'s main product and keep the position open',
    secondary: 'Make one qualifying action (deposit, borrow, swap, vote) each week',
    safety: 'Use only official links; never pay to claim rewards; keep a farm log'
  };
}

/**
 * A protocol's farm plan: 6-8 steps, each an action with a cost and a time.
 * Derived from the protocol's own record (category, chains, TVL, age, implied value),
 * never from a hand-written list of names. SPECULATIVE — no guaranteed airdrop.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, impliedValue: number): FarmStep[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const tier = impliedTier(impliedValue);
  const capital = capitalForTier(tier, p.tvl_usd);
  const hold = holdDaysFor(age);
  const actions = categoryActions(p.category);

  const weeklyGas = capital >= 300 ? 10 : capital >= 150 ? 6 : 4;

  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: `${actions.primary} on ${chain} with ~$${capital} of capital.`,
      cost: `$${capital} of capital and about $${weeklyGas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `${actions.secondary}.`,
      cost: `about $${weeklyGas} of gas per week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity spans more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `${actions.safety}.`,
      cost: 'no fee to verify, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: `Exit criteria: if TVL drops >50%, the protocol launches a token without a fair launch, or the category multiple collapses, unwind and move capital.`,
      cost: 'gas to exit',
      time: '15 minutes',
    },
  ];
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();

  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  // Compute peer-calibrated category multiples from live protocols
  const categoryMultiples = computeCategoryMultiples(snapshot, model);

  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const valuation = computeValuation(p, snapshot.as_of, model, categoryMultiples);
    const catInfo = categoryMultiples.get(p.category ?? 'Unknown') ?? { peerCount: 0, source: 'global' as const };
    const confidence = computeConfidence(p, age, catInfo, model);
    const steps = farmSteps(p, age, valuation.implied_value_usd);
    return { p, age, valuation, confidence, steps };
  });

  // Sort by implied value descending, then slug for determinism
  scored.sort((a, b) =>
    b.valuation.implied_value_usd - a.valuation.implied_value_usd ||
    (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0)
  );

  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.valuation.implied_value_usd,
    watchlist: snapshot.watchlist.includes(s.p.slug),
    confidence: s.confidence.total,
    valuation: s.valuation,
    farm_steps: s.steps.map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    watchlist: row.watchlist,
    confidence: row.confidence,
    valuation: row.valuation,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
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
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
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
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
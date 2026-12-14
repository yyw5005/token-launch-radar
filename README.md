[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yyw5005/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yyw5005/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar — make.fun token-radar-01 entry

A peer-calibrated valuation model and interactive dashboard for discovering pre-token DeFi protocols with the highest implied token value. Built for the make.fun `token-radar-01` competition.

## What it does

- **Scans 758 DefiLlama protocols** (snapshot from 2026-11-14) and identifies **40 watchlist protocols** (TVL ≥ $50M, no token on record).
- **Ranks 200 pre-token protocols** (40 watchlist + 160 early radar below the $50M floor) by **implied token value** — a model-derived estimate, not a price.
- **Sets aside 24 live-token protocols** with their actual market caps shown separately.
- **Generates category-specific farm plans** (6–8 steps each) with concrete capital, gas, and time estimates — labeled speculative, no guaranteed-airdrop claims.
- **Delivers a static, offline-first dashboard** (dark "radar terminal" aesthetic) with search, multi-dimensional filters, URL deep-linking, keyboard accessibility, and per-protocol detail drawers showing the full valuation arithmetic.

## Valuation model formula

The model computes implied value entirely from the snapshot — no external data, no hand-tuned protocol exceptions.

```
implied_value = TVL × category_multiple × growth_momentum × maturity_curve × chain_bonus × size_discount
```

### 1. Category multiple (peer-calibrated)
From live-token protocols in the same snapshot with both `mcap_usd` and `tvl_usd`:
- Compute mcap/TVL ratio for each, clamp to `[0.02, 5.0]` to trim outliers.
- Per category: if ≥ 3 peers, use category median; else fall back to global median across all categories.
- This replaces any flat base multiple — Dexs ~0.34×, Lending ~0.17×, Liquid Staking ~0.05×, etc.

### 2. Growth momentum
```
growth_momentum = 1 + clamp(change_7d, -60%, 120%) / 100 × 0.4
```
7-day TVL change capped and weighted at 40%.

### 3. Maturity curve (age with no token)
```
maturity_curve = 0.7 + min(age_days, 730) / 730 × 0.3
```
Protocols 0 days old start at 0.7×; reaches 1.0× after 2 years (730 days). Unknown `listed_at` → assumes 365 days.

### 4. Chain diversity bonus
```
chain_bonus = 1 + min(chain_count, 5) × 0.03
```
+3% per chain, capped at 5 chains (max +15%).

### 5. Size discount for very large TVL
```
size_discount = max(0.6, 1 - log10(max(TVL, 1e6)) / 14)
```
Gentle logarithmic discount; $1T TVL → ~0.6× floor.

### Confidence / conviction score (0–100)
Weighted blend of:
- **Peer count** (35%): more live peers → higher confidence in the multiple
- **Protocol age** (25%): older protocols have more track record
- **Growth stability** (20%): lower |7d change| → more stable
- **Chain diversity** (20%): more chains → less single-chain risk

Ranking is primarily by implied value; confidence is shown alongside for context.

## How to run

```bash
# Clone or cd into the entry directory
cd token-radar

# Run with the sealed snapshot (or any compatible snapshot.json)
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../../kits/token-radar/token-radar-01-kit/input/snapshot.json
```

Outputs written to `out/`:
- `board.json` — ranked board (200 rows) with full valuation breakdown, confidence, and farm plans
- `data.js` — `window.RADAR` payload for the dashboard
- `dashboard/` — static dashboard (`index.html`, `app.css`, `app.js`)
- `screenshots/` — 3 reference screenshots (board, detail, filtered)
- `dossier.json` — make.fun judge summary

Open `out/dashboard/index.html` in a browser (works from `file://` — no server needed).

### Determinism
Same input → identical output bytes. Verified by running twice and diffing `board.json`, `data.js`, `dossier.json`.

## File list

```
token-radar/
├── main.ts                 # Entrypoint: reads snapshot, scores, writes outputs (stdlib only)
├── lib/model.ts            # Valuation model, peer calibration, farm plans, types
├── dashboard/
│   ├── index.html          # Static shell (loads data.js + app.js)
│   ├── app.css             # Dark radar terminal theme (CSS custom properties)
│   └── app.js              # Dashboard logic: board, filters, detail drawer, deep-linking
├── screenshots/            # 3 reference images (board, detail, filtered view)
├── vendor/makefun-board.ts # Vendored make.fun dossier builder (DO NOT EDIT)
├── LICENSE                 # MIT
└── README.md               # This file
```

## Disclaimer

**This is an analytical tool, not financial advice.**

- Implied values are **model estimates** derived from a single DefiLlama snapshot (2026-11-14). They are **not prices, predictions, or guarantees** of any future token launch or valuation.
- Farm plans are **speculative heuristics** for activity that *might* qualify for a hypothetical airdrop. **No airdrop is guaranteed or implied.** Capital deployed is at risk of total loss (smart contract bugs, market moves, opportunity cost, rug pulls).
- The model uses only on-chain snapshot data. It does not assess team, code audit status, regulatory risk, tokenomics design, or community sentiment.
- Past TVL growth does not predict future token performance. The peer-calibrated multiple reflects historical mcap/TVL ratios of *already-launched* tokens — survival bias is significant.
- Always do your own research (DYOR). Verify current TVL, audit reports, official links, and team before interacting with any protocol.
- The authors and make.fun bear no liability for financial decisions made using this tool.
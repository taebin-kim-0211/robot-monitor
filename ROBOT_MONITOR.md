# Robot monitor

Public path: `https://taebin-kim-0211.github.io/cybersecurity-monitor/robot/`

## Current scope

- `data/robot-members.json` contains only the 54 unique domestic stocks requested on 2026-12-09. The duplicate Hanra Cast entry is stored once. Provider names and IDs are checked before every build.
- Original security and quantum datasets remain independent. The robot page reuses their display components with its own datasets and score storage key.
- Current quotes, capitalization, turnover, period returns, quarterly financials, and market-cap weights use the robot membership. Capitalization means the whole listed company, not a valuation of its robotics division.
- Historical price comparisons exclude companies without a price at the selected starting date. Starting capitalization weights use current implied shares and are approximate. Dividends are excluded.
- Historical capitalization from the security monitor is not reused. The current composition is available; a persistent robot capitalization history needs a separate collection/backfill step.
- Existing navigation is retained for later review. Unconfigured news, calendar, quantum, disclosure, and market-alert pages show a preparation message.

## Updates

`scripts/build-robot-site.mjs` runs in the existing Pages workflow after the original site's checks. `scripts/verify-robot-site.mjs` checks exact membership, positive current quotes, cap totals, 100% weights, and dataset isolation.

The existing Lightsail service reads `loadServiceUniverse()` and serves both sites through the same public quote endpoint. After a membership change, update the server's manifest and restart `cybersecurity-quotes`. The initial expanded service has 159 unique securities, including all 54 robot members; duplicate securities share subscriptions.

## Requested next phase

- Customer grouping, including Samsung, Hyundai/Boston Dynamics, and Tesla; distinguish confirmed supply from research hypotheses.
- Target market cap next to the score and upside computed as `target / current market cap - 1`.
- Rightmost note button opening each stock's note.
- Review which navigation tabs to keep or replace.
- Separate robot coverage for annual forecasts, disclosures, treasury shares, short selling, market alerts, news, and historical market-cap data.

No credentials belong in this repository. The existing server-side Kiwoom credential files and network access settings are unchanged.

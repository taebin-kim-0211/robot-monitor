# Robot monitor

Public path: `https://taebin-kim-0211.github.io/cybersecurity-monitor/robot/`

## Current scope

- `data/robot-members.json` contains only the 54 unique domestic stocks requested on 2026-12-09. The duplicate Hanra Cast entry is stored once. Provider names and IDs are checked before every build.
- Original security and quantum datasets remain independent. The robot page reuses their display components with its own datasets and score storage key.
- Current quotes, capitalization, turnover, period returns, quarterly financials, and market-cap weights use the robot membership. Capitalization means the whole listed company, not a valuation of its robotics division.
- Historical price comparisons exclude companies without a price at the selected starting date. Starting capitalization weights use current implied shares and are approximate. Dividends are excluded.
- Historical capitalization from the security monitor is not reused. The current composition is available; a persistent robot capitalization history needs a separate collection/backfill step.
- Existing navigation is retained for later review. Unconfigured news, calendar, quantum, and disclosure pages show a preparation message.

## Market warnings

The stock-table badges and market-alert board use the original KIND designation parser, release-review dates, price thresholds, market comparison, and short-heat formulas. `RobotAlerts` runs in the existing quote service and shares its Kiwoom client and throttled read-only REST queue. It refreshes official notices every 15 minutes, daily-chart metrics every 5 minutes during the regular session and every 30 minutes otherwise; failed collections retry and retain their original timestamps. The browser checks for updates every minute and uses the Pages snapshot as a fallback.

Public data is available through the existing `/live.json?robotAlerts=1` endpoint, with no new port or Caddy route. The Node service uses `ROBOT_ALERTS_DIR=/var/lib/cybersecurity-quotes/robot-alerts` and `ROBOT_PYTHON=/home/ubuntu/robot-alerts-venv/bin/python`. The venv uses `exchange-calendars==4.13.4` for KRX sessions. The systemd service has `StateDirectory=cybersecurity-quotes` for the public cache; credentials remain in their original private read-only directory.

Fresh official notices determine designation status. Price-only candidates never imply an official designation. Missing or stale inputs remain unknown, including insufficient trading history for recent IPOs. Explicit stock aliases are accepted only with a matching KIND code prefix.

## Updates

`scripts/build-robot-site.mjs` runs in the existing Pages workflow after the original site's checks. `scripts/verify-robot-site.mjs` checks exact membership, positive current quotes, cap totals, 100% weights, and dataset isolation.

The existing Lightsail service reads `loadServiceUniverse()` and serves both sites through the same public quote endpoint. After a membership change, update the server's manifest and restart `cybersecurity-quotes`. The initial expanded service has 159 unique securities, including all 54 robot members; duplicate securities share subscriptions.

## Requested next phase

- Customer grouping, including Samsung, Hyundai/Boston Dynamics, and Tesla; distinguish confirmed supply from research hypotheses.
- Target market cap next to the score and upside computed as `target / current market cap - 1`.
- Rightmost note button opening each stock's note.
- Review which navigation tabs to keep or replace.
- Separate robot coverage for annual forecasts, disclosures, treasury shares, short selling, news, and historical market-cap data.

No credentials belong in this repository. The existing server-side Kiwoom credential files and network access settings are unchanged.

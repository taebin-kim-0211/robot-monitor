# Robot monitor

Public path: `https://taebin-kim-0211.github.io/robot-monitor/robot/`

## Subsector classification and indices (2026-12-16)

`data/robot-subsectors.json` is the user-approved primary classification: 8 finished robot manufacturers (including Zeus), 5 logistics/process automation, 6 service/control (including Hyundai AutoEver, Samsung SDS and LG CNS), 11 drive components, 10 sensing/vision (including DKT and BH), 7 structures/machining/materials and 7 autonomous driving stocks. The remaining 16 domestic names retain separate reference/review groups. Every domestic name occurs once; overseas names stay separate. Industry/humanoid value chains remain overlapping secondary research tags.

On 2026-12-16 the autonomous driving basket joined the six existing indices. `autonomy.html` shows the seven members defined by the primary classification and keeps the existing broader research list separate. `subsectors.html?focus=autonomy` opens the index card and `index.html?subsector=autonomy` opens the filtered stock table.

The stock page supports all-stocks and grouped views, single-subsector filters, colored sector title bands with divider rules, market-cap/turnover subtotals and links to `subsectors.html`. The subsector page presents seven chart cards in two columns (one on narrow screens). Every card pairs a daily equal-weight index line with a historical-cap line and actual-turnover bars on separately labeled axes. The seven index plots share a vertical scale and optional KOSPI/KOSDAQ references. Date ranges and turnover amount/prior-20-session ratio apply to all cards together. The page starts with an Overview of all seven subsector indices, normalized to 0% on the selected start date. A comparison picker adds/removes sectors, all-domestic and market benchmarks; the highest three complete comparable subsector returns are emphasized, with a top-three-only option. Benchmark/total series are excluded from ranking. Individual cards, the domestic all-70 cap/turnover chart and period-return summary follow below. Data come from the existing adjusted daily prices and Daum actual turnover collector; no price-times-volume turnover estimate is introduced.

Historical cap follows the existing monitor's current-cap / current-price × adjusted historical-close method. These are explicitly labeled estimates; past share-count changes are not available. The dataset includes per-group `caps` and `capCounts` aligned to the index calendar. Pre-listing names are excluded and missing trading-day prices or current cap inputs make a group's sum unknown, never forward-filled or silently partial. This cap information does not change the daily equal-weight index calculation.

Each daily index return is the arithmetic mean of eligible constituent daily returns, chained geometrically (daily equal-weight rebalancing, price return, no dividends or costs). These are retrospective baskets using today's classification, not point-in-time index track records. First observed closes are bases; new members enter return calculations only once a preceding close exists on the common KRX calendar. A missing eligible price makes the day's index return unknown, rather than silently changing the denominator; cumulative comparisons crossing that gap are not reported. Turnover never carries forward and partial sums are labeled; charts and 20-day ratios require full turnover coverage. Only common KOSPI/KOSDAQ completed dates (excluding the current day before 20:10 KST) are included. Current intraday amounts remain available on the stock page.

Source-of-truth classifications should only change following user instructions. Do not infer stages or confirmed customers from index membership. Before publishing, recheck the remote main head to avoid overwriting work from another conversation.

## Current scope

- `data/robot-members.json` contains 70 unique domestic stocks. The original 54 requested on 2026-12-09 were joined by eight listed supply-map companies on 2026-12-11 and Hwashin Precision (126640) on 2026-12-14. The Atlas map lists the latter as a possible structural parts supplier. The site visit was reported, while the order and product scope remain unconfirmed. The duplicate Hanra Cast entry is stored once. Provider names and IDs are checked before every build.
- Original security and quantum datasets remain independent. The robot page reuses their display components with its own datasets and score storage key.
- Current quotes, capitalization, turnover, period returns, quarterly financials, and market-cap weights use the robot membership. Capitalization means the whole listed company, not a valuation of its robotics division.
- Historical price comparisons exclude companies without a price at the selected starting date. Starting capitalization weights use current implied shares and are approximate. Dividends are excluded.
- `data/robot-overseas.json` contains TSLA, AGLT, FANUC (6954), Unitree (688836), UBTECH (9880), and NVIDIA (NVDA). Quotes use their Reuters identifiers; display and shared-feed keys use their tickers. AGLT history starts with provider data on or after its 2026-11-05 operating-company listing, excluding the prior SPAC.
- Historical capitalization from the security monitor is not reused. Robot history requests available daily prices from 1990 onwards, with a current-share × adjusted-price estimate and fixed current FX for foreign caps. Listing boundaries and the AGLT merger boundary are respected. This is an estimate, not point-in-time share-count or FX reconstruction.
- Domestic/foreign KPI cards and relative returns are separate. The common chart stops at the latest date with benchmark closes in both markets. Start-period missing stocks are excluded with coverage counts.
- Market composition supports domestic/foreign selection, date picking, 1/3/6 months, 1/2/3/5 years and the full collected period.
- Robot news merges three robot RSS feeds, curated source links and the previously published archive during each existing Pages build (scheduled every three hours). Failed source fetches retain dated archive entries. Events are sourced editorial records in `data/robot-content.json`, with confirmed dates distinguished from company targets.
- Navigation includes autonomy, market warnings, robot news, historical caps, events, industrial/humanoid value chains and manufacturer supply maps. Classification is a research view, not a confirmed supplier map. The original `/quantum.html` outside `/robot/` is unchanged; `/robot/quantum.html` redirects to autonomy.

## Market warnings

The stock-table badges and market-alert board use the original KIND designation parser, release-review dates, price thresholds, market comparison, and short-heat formulas. `RobotAlerts` runs in the existing quote service and shares its Kiwoom client and throttled read-only REST queue. It refreshes official notices every 15 minutes, daily-chart metrics every 5 minutes during the regular session and every 30 minutes otherwise; failed collections retry and retain their original timestamps. The browser checks for updates every minute and uses the Pages snapshot as a fallback.

Public data is available through the existing `/live.json?robotAlerts=1` endpoint, with no new port or Caddy route. The Node service uses `ROBOT_ALERTS_DIR=/var/lib/cybersecurity-quotes/robot-alerts` and `ROBOT_PYTHON=/home/ubuntu/robot-alerts-venv/bin/python`. The venv uses `exchange-calendars==4.13.4` for KRX sessions. The systemd service has `StateDirectory=cybersecurity-quotes` for the public cache; credentials remain in their original private read-only directory.

Fresh official notices determine designation status. Price-only candidates never imply an official designation. Missing or stale inputs remain unknown, including insufficient trading history for recent IPOs. Explicit stock aliases are accepted only with a matching KIND code prefix.

## Updates

The robot news briefing follows the reference site's 24-hour wire, curated major stories and regional search layout. Events use a period-grouped overview table, monitoring priority, related companies, follow-up checks and evidence links. Commercialization/industry metrics are intentionally pending the user's choice; article counts are not event counts.

`RobotNewsCollector` polls the three public RSS feeds every minute inside the existing Lightsail process, persists to `ROBOT_ALERTS_DIR/robot-news.json` and exposes only public news at the existing `/live.json?robotNews=1` route. The browser polls every 30 seconds on all robot pages. Source baselines suppress startup floods; only unseen articles published within six hours create alerts. Alerts expire 45 minutes after first detection, use separate robot local storage and stop when the site is closed. This is an in-page widget, not OS/mobile background push. Failed fetches retain the last successful timestamp. No new resources, network ports or credentials are required.

`scripts/build-robot-site.mjs` runs in the existing Pages workflow after the original site's checks. `scripts/verify-robot-site.mjs` checks exact membership, positive current quotes, cap totals, 100% weights, and dataset isolation.

The existing Lightsail service reads `loadServiceUniverse()` and serves both sites through the same public quote endpoint. After a membership change, update the server's manifest and restart `cybersecurity-quotes`. The service shares duplicate subscriptions across sites. The 2026-12-11 roster covered 172 unique securities including 62 domestic robot stocks and six overseas names. For 126640 and the seven autonomy members, remove `awaitingRelay` once live quotes and both market-alert feeds include it. Until then, missing coverage is identified separately and never represents a normal trading status.

## 2026-12-11 supply hypothesis and warning release reviews

- Korea PIM is shown under Boston Dynamics / Atlas shoulder joint parts with `outlook` evidence. The user inferred the relationship after an IR call; IR did not confirm the customer or supply. The call date, commercial stage and detailed part specification remain unknown. Preserve this distinction in future edits.
- The robot Pages build independently retrieves current designation documents and KRX daily closes to supplement the live warning feed's missing release details. `scripts/lib/robot-release-reviews.mjs` uses the XKRX calendar; the existing three-hour Pages schedule refreshes this supplement. Live designation status and timestamps remain authoritative.
- `public/lib/warning-release.js` merges details only for matching level, announcement and effective dates. It rolls review dates forward, excludes known zero-volume suspension days, and computes strict 5-session, 15-session and prior-14-session-high bounds. All three bounds must be satisfied; unclosed future reference prices remain pending. Stale inputs and missing trading records cannot produce a complete release price. Displayed release dates are conditional, with links to the designation documents.
- This update does not require an AWS service restart or expose new private data. UI and detail dialogs use the shared calculation, while the existing quote/short-heat transport remains in use.
- If the build environment cannot reach KIND, the dated, directly verified documents in `data/robot-release-notices.json` supplement the matching live designation only. The UI identifies the archived source date and pending amendment check. An unresolved correction never falls back to an older document. Historical prices still refresh independently and keep their own cutoff.
- The 800-item news limit reserves space for curated articles within the existing 180-day window, so busy news days do not remove the curated section or block publishing.

## Remaining next phase

- Maintain customer grouping evidence for Samsung, Hyundai/Boston Dynamics, Tesla and other OEMs; distinguish confirmed supply from research hypotheses.
- Target market cap next to the score and upside computed as `target / current market cap - 1`.
- Rightmost note button opening each stock's note.
- Separate robot coverage for annual forecasts, disclosures, treasury shares and short selling.

No credentials belong in this repository. The existing server-side Kiwoom credential files and network access settings are unchanged.

## Telegram delivery

An optional send-only notifier targets the user's existing `@taebin_robot_space_bot` private chat. Run `python3 scripts/setup-robot-telegram.py` interactively on the server: token entry is hidden, `getMe` checks the exact bot, and a known private chat ID or a unique private-chat connection command identifies the recipient. Setup does not change webhooks, consume updates, or alter allowed update types. Existing webhooks/update receivers require a known private chat ID. The helper sends a connection check and writes only `~/.config/cybersecurity-monitor/credentials/telegram.json` with mode 0600. Never paste a token into chat, a browser URL, shell history, or source control.

The running collector discovers configuration on its next one-minute cycle. Only alerts detected after activation enter the private persisted outbox in `ROBOT_ALERTS_DIR/telegram-delivery.json`. Successful deliveries remain deduplicated across restarts; rate-limit rejections retry after Telegram's requested delay. Pending messages expire after six hours. An ambiguous network result is held rather than resent, avoiding a possible duplicate at the cost of a potentially missed message. Private configuration and delivery state never enter the public quote/news endpoints. Removing or renaming the private configuration disables delivery on the next cycle.
## Private chat plus private channel

`scripts/add-robot-telegram-channel.py --channel-id=-100...` reads the existing server credential file, verifies the exact bot, checks that the destination is a private channel and that the bot can post, then sends a connection confirmation and atomically adds a channel target. It preserves the original private chat and activation date. It never changes Telegram webhooks, reads pending updates, or changes channel permissions. Repeating it does not resend the confirmation or reset activation time.

`RobotTelegramNotifier` retains the original private outbox and adds independent, hashed per-channel outboxes inside the same private delivery-state file. Each destination starts at its own activation time; old alerts are not replayed to a newly added channel. Success, retry deadlines and ambiguous sends are tracked independently, so channel failures cannot stop the existing private destination. The same translated headline is reused when sending to both destinations. Deploy the updated notifier to the existing Lightsail service and restart `cybersecurity-quotes` once; later target configuration changes are loaded on the next collection cycle. Do not put actual chat IDs or tokens in this public repository.

## Integrated domestic turnover (2026-12-11)

- Domestic quote turnover retains Naver's cumulative KRX+NXT amount when Kiwoom KRX price ticks arrive. Missing totals remain missing and confirmed zero totals remain zero. KRX-only FID 14 must never override the integrated amount.
- Robot historical turnover uses Daum `totalAccTradePrice` after NXT's 2025-03-04 launch. Missing integrated values stay unavailable; they are not replaced with KRX `accTradePrice`. Before launch, the KRX amount represents the full domestic market. Source for the launch/date and 20:00 close: https://www.fsc.go.kr/no010101/83953.
- The subsector common daily calendar includes today's bar only after 20:10 KST, then on the next scheduled publication. This allows NXT after-hours turnover to finish; a missing provider value is still excluded. Price-index calculation and constituent classifications remain unchanged.
- Incomplete domestic/subsector turnover totals are not plotted as full totals or used in the 20-day ratio. The UI identifies KRX+NXT and reports coverage. This policy also applies when rebuilding historical data on future deployments.

## Telegram headline language

English headlines are translated into Korean before sending. The publisher and original article URL are retained. Korean headlines, including those with English company names, are sent unchanged.

`src/robot-headline-translations.mjs` sends only the public headline to Google's public translation endpoint. This is an unofficial endpoint with no availability guarantee; it does not use a paid Cloud Translation account or receive bot credentials or recipient IDs. Requests have an eight-second timeout. Invalid or unavailable Korean results remain queued and retry after five minutes instead of sending an English-only alert. The existing six-hour delivery expiry still applies. Translated titles persist in the private outbox through Telegram retries and restarts.


## Supply-map listing coverage (2026-12-11)

- User request: add the top Overview comparison and fill stock-dashboard omissions from existing supply maps. Preserve the existing six primary subsectors and daily arithmetic-mean return chaining.
- Added Pixelplus (087600), IL (307180), MCNEX (097520) to sensing/vision; Woorim PTS (101170) and Elensys (264850) to drive. Samsung Electronics (005930) is a group reference; LG Energy Solution (373220) and Samsung SDI (006400) are business-expansion references. These large diversified names do not enter the six subsector indices. NVIDIA (NVDA) is overseas.
- The primary baskets now contain 46 stocks; references contain 16. As before, historical charts reconstruct the current basket and are not point-in-time constituent histories. Domestic turnover remains strictly KRX+NXT, with missing totals explicitly unavailable.
- Supply-map stockId links identify the exact listed company. BH EVS links only via parentStockId 090460; it is not a separately listed company. CTR stays distinct from CTR Mobility and has no stockId link. Never convert an outlook/IR entry into confirmed supply when adding dashboard coverage.
- scripts/lib/robot-supply-coverage.mjs rejects uncovered linked suppliers or entries lacking a listing decision at build time. test/robot-overview.test.mjs covers ranking with negative/missing returns, period changes, membership coverage, and shared-feed uniqueness.
- Updated the existing Lightsail data/robot-members.json and data/robot-overseas.json with verified commit hashes, backed up the prior files, and restarted the existing service. No credentials or recipient settings were changed.

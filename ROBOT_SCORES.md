# Public robot scores, owner-only edits

The robot stock table reads public scores from `https://54-116-244-40.sslip.io/robot-scores` every 30 seconds while the tab is visible. Scores are stored on the existing Lightsail instance, independently of GitHub Pages builds.

## Owner setup

In the existing Lightsail SSH terminal, run:

```sh
cd /home/ubuntu/cybersecurity-monitor
python3 scripts/setup-score-password.py
```

Enter the same password twice (at least 4 characters, per the owner's preference). Longer passwords remain supported. Input is hidden. The script stores a salted scrypt hash in `~/.config/cybersecurity-monitor/credentials/score-owner.json` with mode 0600. No password goes into the repository, source code, URL, logs or browser storage. The password is sent only to the HTTPS score endpoint during login. No Telegram messages are used for score authentication.

On the dashboard, choose **관리자 로그인**, enter the password, then click a stock score and save it. The temporary bearer session lasts up to 12 hours and is stored only in this tab's sessionStorage. Logout, password rotation and server restart invalidate sessions. Changing the password uses the same terminal command. Owner setup has no public web endpoint.

## Existing scores

After login, **기존 브라우저 점수 옮기기** appears when the current browser contains old `robot.stock-score.*` values that have no server record. The confirmation lists exactly which scores will become public. Existing server scores, including deliberate deletions, are not overwritten. Local originals are retained. If older scores live in another browser, open the dashboard and import from that browser.

## Persistence and access

- State: `$ROBOT_ALERTS_DIR/scores/scores.json`; previous snapshot: `scores.json.bak`. Production uses `/var/lib/cybersecurity-quotes/robot-alerts/scores/` under systemd StateDirectory.
- Public GET reveals only allowed robot stock IDs, score values, revision and update time. PATCH requires a valid owner session and exact GitHub Pages origin.
- Updates use an expected revision; conflicting writes return 409 without overwriting. Numeric zero, decimal values and null deletions are supported; absolute values are bounded at 1,000,000.
- Atomic file replacement, fsync before replacement, serialized writes and a previous-version backup protect persistent data. Corrupt state fails closed. Disk failure never reports successful storage.
- Login attempts are serialized and rate limited (one-second interval after a failed password; a 60-second cooldown after every fifth failure). Cooldowns survive service restarts. Password configuration is checked before authorized writes, invalidating old sessions after password changes.
- Caddy proxies only the named score routes. Existing quotes/news remain independent and keep their GET-only routing. No additional server or paid service is required.
- Keep external machine snapshots for disaster recovery; the local previous-version backup is not protection against loss of the server disk.

## Validation

```sh
node --test test/robot-scores.test.mjs test/robot-score-client.test.mjs test/robot-score-auth.test.mjs test/public-live.test.mjs
```

Never commit a production password or temporary bearer token. Production verification should not write fabricated stock scores; use the isolated test store for save/restart tests and check public read/CORS/unauthenticated rejection on the live endpoint.

## Event importance

The events page shares the existing owner login and uses `GET/PATCH /robot-scores?scope=events`.
Only integer ratings 1–3 are accepted (null restores the editorial default). Public responses contain
`ratings`, `revision` and `updatedAt`. Writes require the same exact Origin, bearer session and
revision checks as stock scores. Event IDs are restricted to `data/robot-content.json`.

Overrides are stored separately in `scores/event-ratings.json`, with an atomic backup, so stock
scores and event importance do not overwrite each other. Missing overrides use the content default.
A network failure keeps the last confirmed values; a failed write is never reported as saved.
The UI refreshes public values every minute while visible and checks for concurrent writes.

Deploy the new server code in the existing checkout, then restart `cybersecurity-quotes`.
The existing Caddy score route already accepts this query parameter; no firewall or proxy changes
are required. No password setup or credential migration is needed. A restarted server invalidates
old login sessions, so sign in again when editing.

Verification: `node --test test/robot-event-ratings.test.mjs test/robot-scores.test.mjs test/robot-score-auth.test.mjs`.
Live read: `https://54-116-244-40.sslip.io/robot-scores?scope=events` must return a `ratings` object.

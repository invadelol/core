# Desktop ↔ core: onboarding and match sync (contract v1.12)

The Invade desktop app (`invadelol/app`, Tauri + Rust) reads League data from the League client's
local API (LCU) on the player's computer. This contract lets it:

1. **Onboard** a player by Riot ID when the League client is closed (core resolves it with the Riot API).
2. **Upload finished games** the player took part in, with their LP change when it is known, so the
   website shows them seconds after the game without match-v5 calls, and, since v1.3, every other
   finished game the app reads from the client (§2.5 observed games), so what the app shows is on
   the website too.

Both sides implement exactly this document. Anything not written here is out of scope for v1.

**Since 2 November 2026 core takes no League client data by default.** Uploads (§2.5), observed
games (§2.5, §2.6) and player snapshots (§6) each have a switch, all off unless the environment turns
them on (`DESKTOP_UPLOADS_ENABLED`, `DESKTOP_OBSERVED_ENABLED`, `DESKTOP_PLAYERS_ENABLED`,
`app/services/desktop/switches.ts`; the last two need uploads on too): the website reads games and
players through the Riot API, the source Riot supports for data ingestion. A switch off makes
`GET /config` say so and its routes answer 503 `E_UPLOADS_PAUSED` with `Retry-After: 21600`; with
player snapshots off, snapshots staged earlier are never applied. Apps that still send take that as
a pause, as §2.1 describes. The app stopped sending in 0.3.7; since 0.3.9 it sends the game the
signed-in account just played, with its LP change, and nothing else (no older game, no observed
game, no player snapshot), so production turns uploads on alone. Onboarding (§2.4) and the read
routes are unchanged.

## 0. Ground rules

- **Publishing is part of using the app.** Every finished, matchmade game the signed-in account
  played is uploaded; the app says so in Settings → invade.lol (what is sent and when) and
  there is no switch. A device is registered as soon as an account signs in or onboarding ends
  (or, v1.4, when the app first sends a crash report, §7; since v1.7, a few seconds after the app
  first starts, for the daily ping of §2.7, unless the player switched the ping off).
- **Only finished games.** The games the signed-in account played, and (v1.3) the finished games
  the app reads from the client anyway: a match it opens, the games of a profile it shows. Never
  champ select, never a game in progress, never data the client hides (enemy names in ranked champ
  select). Only matchmade games (`gameType == "MATCHED_GAME"`) in the queues of §4.3. Match-v5
  serves any of these games to anyone; the app only spares core the call.
- **Never invent data.** A field the client does not give is absent, not zero. The server records
  what is missing (`completeness`) and the website hides it. An LP change exists only when the
  app holds a ranked snapshot from before the game and one after it, exactly one game apart (§4.4).
- **Two identities.** The LCU identifies players by a raw PUUID (36-char UUID,
  `5c8a…-…`). The Riot API returns PUUIDs encrypted per API key (78 chars). They are never
  compared to each other. Core maps raw → API PUUIDs through Riot IDs (§3).
- **Riot policy.** Desktop data is what Riot already makes public through match-v5 for the
  player's own games. Core keeps every existing Riot API limit (`CoalescingRiotAPI`, the
  `@fightmegg` limiter); this design only removes calls.

## 1. Transport and authentication

- Base URL: `https://invade.lol` (desktop debug builds: env `INVADE_CORE_URL`, e.g. `http://localhost:3335`).
  Release builds ignore the variable.
- JSON bodies, UTF-8. Every desktop request sends `User-Agent: Invade/<version> (<os>)`.
- **Compressed bodies (v1.3).** The POST routes take `Content-Encoding: gzip` or `deflate` (zlib,
  RFC 1950) when `GET /config` lists it in `encodings`. Size limits apply to the inflated JSON;
  the signature (§1.1) covers the bytes as sent, compressed.
- Authenticated routes take `Authorization: Bearer <token>` **and a signature (§1.1)**. Tokens are
  32 random bytes, base64url, prefixed `inv_dev_`. Core stores only their SHA-256, never the token.
- Errors use core's existing shape: `{ "errors": [{ "message": "...", "code": "E_..." }], "retryAfter"?: s }`
  plus a `Retry-After` header for 429/503.

| status | code | desktop reaction |
| --- | --- | --- |
| 400/422 | `E_VALIDATION_ERROR`, `E_INVALID_MATCH`, `E_INVALID_LP`, `E_RIOT_ID_MISMATCH` | permanent: drop the item, remember the code |
| 401 | `E_DEVICE_UNAUTHORIZED`, `E_BAD_SIGNATURE` | forget the token, register again (once), retry |
| 401 | `E_CLOCK_SKEW`, `E_REPLAY` | correct the clock offset from `Date` / re-sign with a fresh timestamp, retry once (§1.1) |
| 403 | `E_NOT_LINKED` | link the uploader (§2.3), retry once |
| 404 | `E_SUMMONER_NOT_FOUND` | resolve: "no such Riot ID" |
| 413 | `E_PAYLOAD_TOO_LARGE` | permanent: drop the timeline, retry once without it |
| 429 | `E_RATE_LIMITED`, `E_RIOT_RATE_LIMITED` | wait `Retry-After` (min 60 s) |
| 503 | `E_UPLOADS_PAUSED`, `E_RIOT_UNAVAILABLE` | wait `Retry-After` (min 5 min) |
| 5xx / network | — | exponential backoff (§5.3) |

Core notes: every `/api/desktop/*` client error carries a `code` from this table (`E_VALIDATION_ERROR`
entries also keep VineJS's `field` and `rule`). Riot rate limiting answers 429 `E_RIOT_RATE_LIMITED`;
any other Riot failure, a rejected API key included, answers 503 `E_RIOT_UNAVAILABLE`. A 413 is
answered after reading the body (up to 16 MB), so the app receives it instead of a broken pipe.

### 1.1 Request signing and replay protection (contract v1.2)

TLS (certificate validation, no cross-host redirects) already stops anyone on the network from
reading or altering a call. Signing adds two things: the device secret never travels after
registration (a leaked log, proxy capture or HAR file is useless), and a captured request cannot
be replayed or modified.

- `POST /api/desktop/devices` answers `{ "deviceId", "token", "secret" }`. `secret` is 32 random
  bytes, hex (64 chars), shown once. Core stores it encrypted with the app key (`encryption`
  service, never in clear, never logged); the token stays SHA-256 only.
- Every authenticated request (`Authorization: Bearer <token>`) also sends:
  - `X-Invade-Timestamp`: epoch milliseconds;
  - `X-Invade-Signature`: lowercase hex HMAC-SHA256 with the secret over
    `"v1\n" + timestamp + "\n" + METHOD + "\n" + path_with_query + "\n" + hex(SHA-256(raw body bytes))`
    (empty body → SHA-256 of the empty string).
- Core rejects (401) a missing or wrong signature (`E_BAD_SIGNATURE`), a timestamp more than 5 min
  away from its clock (`E_CLOCK_SKEW`, the response's `Date` header lets the app correct its offset
  and retry once), and a signature already seen in the last 10 min (`E_REPLAY`, Redis `SET NX` with
  a 10-min TTL). Comparison is constant-time. Optional-auth routes (`/resolve`) verify the signature
  whenever a token is sent.
- Desktop reactions: `E_CLOCK_SKEW` → offset from `Date`, re-sign, retry once; `E_BAD_SIGNATURE` →
  register again (like `E_DEVICE_UNAUTHORIZED`); `E_REPLAY` → re-sign with a fresh timestamp, retry
  once. The app never logs the token, the secret or a signature.
- A device registered before signing existed has no secret: it gets 401 `E_DEVICE_UNAUTHORIZED`
  and registers again.
- The HMAC key is the secret exactly as received: its 64 hex characters as ASCII bytes (Node
  `createHmac('sha256', secret)` with the hex string), not the 32 bytes they encode.

Core notes: `path_with_query` is the request target exactly as it appears in the request line
(`/api/desktop/resolve?gameName=Mirelight&tagLine=727`, encoded as sent). The body hash covers the bytes
as they arrived, hashed while the body parser reads them. Checks run in this order: token
(`E_DEVICE_UNAUTHORIZED`), secret present (`E_DEVICE_UNAUTHORIZED`), both headers present and well
formed — a timestamp of digits, a signature of exactly 64 lowercase hex characters
(`E_BAD_SIGNATURE`), clock (`E_CLOCK_SKEW`, ±5 min inclusive), signature (`E_BAD_SIGNATURE`),
replay (`E_REPLAY`). Only a valid signature enters the replay cache, under a SHA-256 of itself; if
Redis is down the request is allowed (the 5-min window still bounds a replay), as the rate
limiter does. Body-size limits (413) apply before authentication. Core's logs redact
`Authorization`, `X-Invade-Signature` and any `token`/`secret`/`signature` field.

### 1.2 What signing cannot stop, and what core does about it

Whoever controls a computer can read its device secret and craft requests: no desktop app can
prevent that. So core never takes desktop data on faith:

- everything is validated (shape, ranges, consistency) and rate limited per device and IP;
- desktop data is stored with its provenance (`source = 'desktop'`, `device_id`) and Riot's own
  data always supersedes it;
- **trust is slow to earn**: ≥ 5 uploads verified against match-v5, on ≥ 3 different days, from a
  device at least 3 days old, with no mismatch;
- **trust is checked continuously**: 1 in 10 trusted match uploads and 1 in 20 applied player
  snapshots are verified against Riot afterwards (one call, budgeted, best effort);
- **a lie costs the device everything**: one mismatch revokes it, marks all its data `conflict`,
  deletes the `riot_rank` rows it wrote (`device_id` on desktop rows) and re-reads the affected
  players from Riot when they are next viewed;
- player snapshots from an untrusted device, its own linked accounts included (linking only takes
  a Riot ID, so it proves nothing), are only applied when a second device on another network
  confirms them (§6.4). A new player's rank still moves with each game through the Riot-verified
  match upload and its LP change (§4).

Core notes: days are UTC days, counted when the day of a match-v5 confirmation differs from the
previous one (`desktop_device.verified_days`); a player-snapshot audit that passes does not count
towards trust. The sample rates are constants (`MATCH_AUDIT_ONE_IN = 10`, `PLAYER_AUDIT_ONE_IN =
20`). A sampled snapshot is read back with one league-v4 call a minute after it is applied (one
retry at 4 min on a Riot 5xx; skipped while Riot rate limits) and judged only if Riot was read
within 10 min of `observedAt`. Only what no honest client could report is a mismatch: fewer wins
(or fewer known losses) than reported, or — when no game provably ended in between — another
tier or division, or LP more than 30 away. A game that ended since (more wins, more known
losses) makes the queue inconclusive, and for another player, whose losses are hidden, a drop of
up to 100 ladder points (one unseen loss, a demotion) is inconclusive too. Riot's answer is
stored like any league-v4 read. On any mismatch (match or player) the device is revoked; its
unverified games become `conflict` with their LP hidden; its player reports become `conflict`;
the `riot_rank` rows, rank confirmations and mastery snapshots it wrote are deleted; the response
caches of every player touched are dropped. Profiles then show Riot's own older rows, and the
next read past the freshness windows of §6.5 (resolve, the website's Update) asks Riot again.
Icons, levels and verified renames a device applied are not reverted.

## 2. Endpoints

All under `/api/desktop`. Rate limits are Redis fixed windows per device and per client IP;
exceeding one answers 429 with `Retry-After`.

### 2.1 `GET /api/desktop/config` (public)

```json
{ "uploads": true, "resolve": true, "observed": false, "players": false,
  "encodings": ["gzip", "deflate"], "maxPayloadBytes": 2000000, "minAppVersion": null }
```

`observed` (v1.3, env `DESKTOP_OBSERVED_ENABLED`, default false; false whenever `uploads` is):
core takes observed games (§2.5) and answers `POST /matches/known` (§2.6); when false both answer
503 `E_UPLOADS_PAUSED`. `encodings` (v1.3): what §1 compressed bodies may use. A core without
these fields takes neither: the app sends only its own games, uncompressed. `players` (env
`DESKTOP_PLAYERS_ENABLED`, default false; false whenever `uploads` is): core takes player snapshots
(§6); when false `POST /players` answers 503 `E_UPLOADS_PAUSED`. Only apps before 0.3.7 send them,
and they read `uploads` alone: a refused batch pauses their snapshots.

Kill switches from env (`DESKTOP_UPLOADS_ENABLED`, default false; `DESKTOP_RESOLVE_ENABLED`, default
true). The desktop reads it at most every 6 h, and before its first upload after a launch. A
switched-off feature answers 503 `E_UPLOADS_PAUSED` (resolve included) with `Retry-After: 21600` for
uploads, `1800` for resolve. `minAppVersion` comes
from `DESKTOP_MIN_APP_VERSION` (unset: `null`).

### 2.2 `POST /api/desktop/devices` (public, 10 / hour / IP)

Request `{ "app": "0.2.7", "os": "macos" | "windows" }` → `201 { "deviceId": "<uuid>", "token": "inv_dev_…", "secret": "<64 hex>" }`.
The token and the secret are shown once (§1.1). `DELETE /api/desktop/devices/me` (auth) revokes it → `204`.
A registration counts as the device seen that day (§2.7).

### 2.3 `POST /api/desktop/link` (auth, 20 / hour / device)

Makes an account one of this device's uploaders.

```json
{ "gameName": "Mirelight", "tagLine": "727", "platform": "EUW1", "rawPuuid": "5c8a…" | null, "source": "lcu" | "riot_id" }
```

Core resolves the Riot ID to the API PUUID (stored `riot_player` first, else account-v1 + the
existing multi-platform discovery), stores the link and, when `rawPuuid` is given, the alias
`rawPuuid → API puuid` (§3). → `200 { "puuid": "<api puuid>", "profileUrl": "https://invade.lol/Mirelight-727" }`.
Unknown Riot ID: 404. `DELETE /api/desktop/link/:puuid` (auth) unlinks → `204`.
A `rawPuuid` that match-v5 already tied to another account answers 422 `E_RIOT_ID_MISMATCH`; an
unsupported platform answers 422 `E_VALIDATION_ERROR`. A later `riot_id` link keeps the raw PUUID an
earlier `lcu` link stored.

### 2.4 `GET /api/desktop/resolve?gameName=…&tagLine=…` (auth optional: 30 / hour / device, 20 / hour / IP without a token)

Onboarding without the League client. The device may not be registered yet at that point: the IP
limit applies. Uses `summonerService.resolveAndUpsert` (coalesced, cached),
ranks from `riot_rank` (league-v4 only when none is stored or the newest is older than 10 min),
mastery top 5 (champion-mastery-v4, cached 1 h), and recent games **from ClickHouse only** (no
match-v5 call during onboarding).

```json
{
  "puuid": "<api puuid>", "gameName": "Mirelight", "tagLine": "727", "platform": "EUW1",
  "profileIconId": 6634, "summonerLevel": 412,
  "solo": { "tier": "EMERALD", "division": "II", "lp": 64, "wins": 61, "losses": 52 } | null,
  "flex": null,
  "mastery": [{ "championId": 45, "championLevel": 38, "championPoints": 402115, "lastPlayTime": 1791400000000 }],
  "recent": [{ "matchId": "EUW1_…", "championId": 45, "win": true, "queueId": 420, "gameStartMs": 1791400000000, "durationSec": 1810, "kills": 7, "deaths": 2, "assists": 9 }],
  "profileUrl": "https://invade.lol/Mirelight-727",
  "fetchedAt": 1791450000000, "stale": false
}
```

Errors: 404 `E_SUMMONER_NOT_FOUND`, 429, 503 (`stale: true` with stored data when Riot fails but
the player is stored).

Core notes: an optional `platform` query parameter skips platform discovery. `recent` holds the
player's latest 20 stored games, newest first, and `mastery` the 5 entries with the most points.
A token that is present must be valid (401 otherwise); without one the IP limit applies. When a
rank or mastery refresh fails, the stored values are returned with `stale: true`. Since v1.1 the
10-min rule counts a desktop rank and a rank confirmation as well (§6.5), and `mastery` comes from
a desktop snapshot younger than 24 h when there is one. `solo`/`flex` also carry `source` (`riot` |
`desktop`) and `observedAt` (epoch ms), and `mastery` entries `source` and `observedAt`. **`losses`
is `null`** when the newest rank of that queue came from another player's client (§6.4), which
hides losses.

### 2.5 `POST /api/desktop/matches` (auth, 30 / hour / device, 120 / hour / IP, body ≤ 2 MB; observed games: 60 / hour / device, 240 / hour / IP)

```jsonc
{
  "schema": 1,
  "matchId": "EUW1_7998180573",          // `${game.platformId}_${game.gameId}`
  "uploader": "5c8a…",                    // raw PUUID of the signed-in account (v1.3: a participant, or not: observed)
  "capturedAt": 1791450000000,            // epoch ms the app read the game from the client
  "app": "0.2.7",
  "game": {                               // LCU GET /lol-match-history/v1/games/{gameId}, trimmed:
    "gameId": 7998180573, "platformId": "EUW1", "gameCreation": 1791448000000, "gameDuration": 1810,
    "queueId": 420, "mapId": 11, "gameMode": "CLASSIC", "gameType": "MATCHED_GAME", "gameVersion": "16.20.721.4471",
    "participantIdentities": [
      { "participantId": 1, "player": { "puuid": "<raw>", "gameName": "Mirelight", "tagLine": "727", "profileIcon": 6634 } }
    ],
    "participants": [
      { "participantId": 1, "teamId": 100, "championId": 45, "spell1Id": 4, "spell2Id": 14,
        "position": "MIDDLE",              // inferred by the app (TOP JUNGLE MIDDLE BOTTOM UTILITY), absent off Summoner's Rift
        "stats": { /* the client's stats object: numbers and booleans only, keys unchanged */ },
        "timeline": { "lane": "MIDDLE", "role": "SOLO" } }
    ],
    "teams": [
      { "teamId": 100, "win": "Win", "bans": [{ "championId": 238, "pickTurn": 1 }],
        "baronKills": 1, "dragonKills": 3, "hordeKills": 3, "riftHeraldKills": 1, "towerKills": 8, "inhibitorKills": 2,
        "firstBlood": true, "firstTower": true, "firstBaron": true, "firstDargon": false, "firstInhibitor": true }
    ]
  },
  "timeline": null | {                    // LCU GET /lol-match-history/v1/game-timelines/{gameId}, trimmed:
    "frameInterval": 60000,               // optional: the client sends none (frames are 60 s apart)
    "frames": [{
      "timestamp": 60000,
      "participantFrames": { "1": { "participantId": 1, "totalGold": 500, "currentGold": 500, "xp": 280, "level": 1,
                                    "minionsKilled": 4, "jungleMinionsKilled": 0, "position": { "x": 6000, "y": 6100 } } },
      "events": [ /* types: CHAMPION_KILL ELITE_MONSTER_KILL BUILDING_KILL SKILL_LEVEL_UP ITEM_PURCHASED ITEM_SOLD
                     ITEM_UNDO ITEM_DESTROYED WARD_PLACED WARD_KILL; fields kept: type timestamp participantId killerId
                     victimId assistingParticipantIds teamId monsterType monsterSubType buildingType towerType laneType
                     itemId afterId beforeId skillSlot levelUpType wardType creatorId position */ ]
    }]
  },
  "lp": null | {
    "queue": "RANKED_SOLO_5x5" | "RANKED_FLEX_SR",
    "before": { "tier": "EMERALD", "division": "II", "lp": 45, "wins": 60, "losses": 52, "at": 1791447900000 },
    "after":  { "tier": "EMERALD", "division": "II", "lp": 64, "wins": 61, "losses": 52, "at": 1791450100000 }
  }
}
```

Response `200`:

```json
{ "matchId": "EUW1_7998180573", "status": "stored" | "duplicate" | "verified" | "deferred" | "skipped",
  "lp": "stored" | "rejected" | "none", "url": "https://invade.lol/Mirelight-727/match/EUW1_7998180573" }
```

`deferred`: accepted but not published yet (§4.2); the desktop marks the item done, core finishes
it. `skipped` (observed games only): not published, and never will be from this send; done for the
app like the others (any status but `deferred` is). Re-sending the same match from the same device is idempotent (`duplicate`, with the `lp` answer
of the first send), with one exception (v1.3): when core gave up on a `deferred` game (`expired`),
or the game is still `deferred` 20 minutes after it was received (a restart lost its retries), the
new send is processed from scratch.

**Observed games (v1.3).** An `uploader` that is not one of the participants is the account signed
in to the client that read the game, which it did not play: a match the app opened, a game from
another player's history. It must be linked to the device by its raw PUUID (a client link, §2.3:
the game carries no identity to bridge a Riot ID link with; else 403 `E_NOT_LINKED`). It is
validated and published like any upload (§4), counts toward the device's trust like any upload
Riot confirms, never carries an LP change (`lp` is `rejected` when one is sent, `none` otherwise)
and never moves the uploader's `lastDesktopSyncAt`. Unless core can publish it for free (stored
already, or a trusted device with every player mapped), only one observed game in ten is checked
against match-v5; the others, and a checked one Riot does not answer, are `skipped` (no retries). It has its own rate limits, so it never holds
back a game the player just played; the bucket is chosen by reading `uploader` and
`game.participantIdentities` before validation.

Core notes: `deferred` is also the answer when Riot is rate limiting or unavailable during the
upload, not only when match-v5 has no game yet. 422 `E_INVALID_LP` is reserved for an `lp` that is
neither an object nor `null`; a malformed or implausible LP object only makes `lp: "rejected"`. An
`uploader` that is not one of the participants is a 422 `E_INVALID_MATCH` (linking would not fix it);
403 `E_NOT_LINKED` means a participant uploader that this device has no link for.

The `url` of a `deferred` game opens before the game is stored: `GET /api/matches/:id` answers 202
`{ "status": "pending", "retryAfter": 5 }` (with `Retry-After`) and fetches the game from Riot in the
background, and the match page says the game just ended and fills in once it is stored. 404 once
Riot did not give it (README, `/matches/:id`).

### 2.6 `POST /api/desktop/matches/known` (auth, 60 / hour / device; v1.3)

Which of these games core already holds, so the app sends only the others.

```json
{ "matchIds": ["EUW1_7998180573", "EUW1_7998180574"] }
```

→ `200 { "known": ["EUW1_7998180573"] }`. 1–100 distinct match ids (`/^[A-Z0-9]+_[0-9]+$/`), else 422
`E_VALIDATION_ERROR`. Known: a `match_source` row (stored, or being stored) or rows in ClickHouse.
No Riot call. 503 `E_UPLOADS_PAUSED` while `observed` is off.

### 2.7 `POST /api/desktop/devices/me/seen` (auth, 10 / hour / device, 240 / hour / IP, body ≤ 1 KB; v1.7)

The daily ping: the app says it runs, with its version and system, so core can count the apps in
use each day and the versions they run. Nothing else: no Riot ID, no PUUID, nothing read from the
League client.

```json
{ "app": "0.3.9", "os": "windows" }
```

→ `204`. `app` and `os` as in §2.2, else 422 `E_VALIDATION_ERROR`; any other field is ignored.

Core notes: the device's `app` and `os` take these values (until v1.7 they stayed the
registration's) and `last_seen_at` moves. Core keeps one row per device per day in
`desktop_device_day` (device, day in Europe/Paris, version, system, first time seen that day;
primary key device + day, append-only). The row is written by this ping, by a registration, and by
every other authenticated request, through the same once-a-minute write as `last_seen_at`, so a game
or a crash report also counts the device as seen that day. The first write of the day creates the
row; this ping then sets its version and system, other requests leave them. Rows go with their
device.

Desktop behaviour: the app registers a few seconds after its first launch (§2.2), then checks
about once an hour while it runs and sends the ping when the current UTC day has none that
succeeded yet; it keeps that day locally. No connection, 429 or 5xx: tried again at the next
check. 401: registers again, once, and sends it again. 404 or 405 (a core from before v1.7) and
other 4xx: done for the day, logged once, never retried in a loop. Settings → Data has a switch,
on by default; off, the app neither pings nor registers at launch, and crash reports and uploads
behave as before.

## 3. Identity mapping (core)

Table `riot_puuid_alias (raw_puuid uuid PK, puuid text, game_name, tag_line, status, observed_at)`.
For each participant of an upload, in order, without any Riot call:

1. alias by `raw_puuid` (status `verified` or `asserted`);
2. `riot_player` by `(game_name, tag_line)` (citext, the Riot ID at game time) → alias `asserted`.

Participants still unmapped are mapped by the one match-v5 call of §4.2 (match participants by
`participantId`, checked against Riot ID and champion) → alias `verified`. Core never calls
account-v1 per participant. Two different raw PUUIDs claiming one API PUUID: both aliases
`conflict`, the upload is deferred to Riot. (When one of the two claims is already `verified`, only
the other one becomes `conflict`; a `verified` alias learned from match-v5 overwrites any other.)

## 4. Validation and publication (core)

### 4.1 Structural checks (→ 422 `E_INVALID_MATCH`)

- `matchId` matches `/^[A-Z0-9]+_[0-9]+$/`, equals `${platformId}_${gameId}`, platform is a
  supported platform and the device's linked account plays there.
- `gameType == "MATCHED_GAME"`, queue in §4.3, `mapId` in {11, 12, 30}.
- `gameCreation` within the last 7 days and not in the future (5 min skew), `gameDuration` 0–7200 s,
  `capturedAt ≥ gameCreation + gameDuration·1000 − 5 min`.
- Participants: 10 on maps 11/12 (two teams of 5), 2–16 on Arena; unique `participantId`s and raw
  PUUIDs; each has an identity; champion ids known to the bundled champion list; stats numeric
  and within plausible ranges (kills, deaths, assists ≤ 100; CS ≤ 2000; gold ≤ 150000; damage ≤
  500000); team kills consistent with participant kills; exactly one winning team (maps 11/12).
- `uploader` is linked to the device (else 403 `E_NOT_LINKED`). Up to v1.2 it also had to be a
  participant; since v1.3 a non-participant makes the upload an observed game (§2.5).
- Size ≤ 2 MB.

### 4.2 Publication policy

Postgres `desktop_match_upload (match_id, device_id, uploader_puuid, payload_hash, status, received_at, …)`,
unique `(match_id, device_id)`; Postgres `match_source (match_id PK, source, verification,
completeness jsonb, first_device_id, created_at, verified_at)` is the single writer lock:
`INSERT … ON CONFLICT DO NOTHING` decides who ingests a match into ClickHouse (its tables are plain
`MergeTree`, so a second insert would duplicate rows).

- Match already in ClickHouse (from Riot or an earlier upload): no write; compare the canonical
  hash with the first upload → `corroborated` when a second device (different IP) agrees,
  `conflict` when it disagrees. → `duplicate`.
- New match, **trusted device** (≥ 5 verified uploads, no mismatch) and every participant mapped
  for free: ingest the desktop data (`source desktop`, `verification unverified`). Zero Riot calls.
  One upload in ten is still checked against match-v5 afterwards (sampling).
- Otherwise: **one** `getMatchById` call. Found → ingest the **Riot** match (complete, `verification
  verified`) with the desktop's timeline (saves the timeline call; Riot's timeline if the upload
  has none), learn every alias, compare with the upload (champions, K/D/A, result, duration) and
  count the device verified or mismatched. Not available yet (404) → `deferred`: retried by core
  1, 3, 6 and 15 minutes later (v1.3; before: 2, 5, 15) (in-process timer, best effort); after
  that the app's second send (§5.3) or the normal web sync picks the match up.
- **Riot budget.** Every match-v5 call of this pipeline (checks, timelines, audits, retries) comes
  out of a budget of `DESKTOP_RIOT_BUDGET` calls (default 30) per routing cluster per 2 minutes,
  the window of the key's app limit, and runs at the lowest priority of the Riot queue, so the
  website's own requests (a visitor's Update) always go first. A spent budget answers like a 429
  without reaching Riot: `deferred` for the player's own game, `skipped` for an observed one.
- A device with a mismatch is revoked; its unverified matches are marked `conflict` and hidden
  from LP display (they stay in ClickHouse until re-ingested from Riot).

Core notes: the web sync takes the same lock (a `riot`/`verified` row) before it ingests, so the two
writers can never both insert a game. A duplicate of a game whose stored rows came from Riot (or
were verified) is compared with those rows at no Riot cost and counts the device verified or
mismatched like the Riot path. A conflict between two devices, and the one-in-ten sample of trusted
uploads, are checked against match-v5 with the same 2/5/15-minute retries; the stored rows are then
marked `verified` or `conflict`, and each device involved is counted.

LCU → match-v5 conversion maps the LCU fields onto `MatchDTO.info` for the existing row builders
(`buildMatchRow`, `buildParticipantRows`, `buildTimelineRows`). Fields the LCU does not give
(`summonerLevel`, pings, `challenges`, objective kills per team beyond the team totals above) stay
0 in ClickHouse and are listed in `match_source.completeness` (`{ "pings": false, "summonerLevel":
false, "timeline": true, "position": "inferred" }`, plus `"statPerks": false`: the client's history
has no stat shards) so readers can hide them. Riot games store `{ …: true, "position": "riot" }`.

### 4.3 Queues

400, 420, 430, 440, 450, 480, 490, 700, 720, 900, 1020, 1700, 1710, 1900, 2400.
(Nexus Blitz, 1300, is played on map 21, which §4.1 does not accept.)

Brawl (2300–2305) and League Classic (the client's "Jade" queues: 4300–4311, 4320–4321 and
customs 3260–3262) are never accepted, stored nor shown, from the app or from match-v5: Riot has
not approved Brawl data, and League Classic data must not be shown in any form. Both answer 422
`E_INVALID_MATCH` (`queue 2300 is not accepted`). The list lives in `EXCLUDED_QUEUE_IDS`
(`app/constants/riot.ts`), with the same ranges as the app's `lcu::RESTRICTED_QUEUES`.

### 4.4 LP changes (→ `lp: "rejected"` with the reason logged; the match itself is still accepted)

Stored in Postgres `lp_change (match_id, puuid, queue, before…, after…, delta, source, device_id,
status, created_at)`, unique `(match_id, puuid)`, only for the uploader. Accepted when:

- queue 420 ↔ `RANKED_SOLO_5x5`, 440 ↔ `RANKED_FLEX_SR`;
- `after.wins + after.losses == before.wins + before.losses + 1`, and the result matches
  (`after.wins == before.wins + 1` for a win);
- `before.at < game end` (the app takes it when the game clock starts, after the loading screen,
  so it may trail `gameCreation` by minutes), `after.at ≥ game end`, `after.at − game end ≤ 30 min`,
  where game end is `gameCreation + gameDuration·1000`;
- `delta = ladder(after) − ladder(before)` (Iron IV 0 = 0, +100 per division, Master+ on one
  ladder from 2800), positive for a win and negative for a loss except at 0 LP / promotions, and
  `|delta| ≤ 100`; tiers and divisions valid; neither snapshot provisional.
  (Core reads the exceptions as: a loss may be `0` when `before.lp` is 0; a win may be `0` only
  when `after` is a higher division or tier. Apex divisions are ignored, `"I"` as league-v4 sends
  them. Provisional: a tier outside the ten ranked tiers, e.g. `""`/`NONE` during placements, or
  `provisional: true` if the app ever sends it.)

The `after` snapshot is also written to `riot_rank` (`source desktop`) when it is newer than the
stored one: the web shows the fresh rank without a league-v4 call.

## 5. Desktop behaviour

### 5.1 When a game ends

The poll loop already waits for the new game in the client's history (every 5 s for the first
30 s, then slower, up to 2 min). Then: fetch the full game and timeline from the client **once**
(raw JSON), trim them to §2.5 and queue them. A ranked game (420, 440) waits for its LP change,
computed from the snapshot taken when the game started and the first one that moved since (read
15, 30, 45, 75 and 150 s after the game); any other game is queued at once. Nothing is sent during
a game.

### 5.2 What else is queued (v1.3)

Every finished game the app reads in full from the client for its own use (a match it opens, the
games of a profile it scores) is trimmed from that same read and queued, without an extra client
request: as the signed-in account's own game when it played it (no LP change), otherwise as an
observed game. A game of its own that ended less than 10 minutes ago is left to §5.1. At sign-in
and after each game the account's latest 20 games are compared with the queue; an eligible one of
the last 7 days missing from it (the app was closed when it ended) is read once and queued.
Only games younger than 7 days (§4.1) are queued.

### 5.3 Local queue and sender

SQLite table `uploads (match_id PK, puuid, payload BLOB deflated, state, attempts, next_at, last_error,
created_at, sent_at, kind, game_at, checked)`. `kind`: 0 just played (with its LP change), 1 the
account's own game read from its history, 2 observed. States: `pending`, `deferred` (core said
`deferred`: sent once more 20 minutes later, whatever it answers then), `sent`, `known` (core
already had it), `dropped`. The payload of a row no longer pending is emptied; rows are kept 30
days.

One task, woken by an enqueue, by app start when `pending` items exist, or by its own timer; it
never polls an empty queue and never sends while a game is running. Kinds go in order: 0, then 1,
then 2. Before sending kinds 1 and 2 (core ≥ v1.3), it asks `POST /matches/known` about up to 100
of them at once and sends only the unknown ones. Kinds 1 and 2 keep under core's limits on their
own (15 and 40 per hour). The stored body is sent as it is, `Content-Encoding: deflate`, when core
lists that encoding. Backoff per item: 1 min, 5 min, 15 min, 1 h, 6 h, 24 h; dropped after 8
attempts. One request at a time. A 503 / 429 pauses the whole queue for `Retry-After` (kinds 1
and 2 only, when it answered one of them). Offline = connect errors: the queue waits for the next
game end or app start.

### 5.4 Onboarding

LCU first (`/lol-summoner/v1/current-summoner` + ranked + mastery + recent games), else
`GET /api/desktop/resolve`, else the local database. The resolved account is stored locally so
the app is personalised before the League client is ever opened.

## 6. Player snapshots (contract v1.1)

Whenever the desktop app reads a player from the League client (a profile it opens, a scouting
card, the allies of a champ select, the ten players of a game, the signed-in account), it sends
core what the client showed: identity, ranks, champion mastery. Core uses it to keep web
profiles fresh **instead of** league-v4 / champion-mastery-v4 calls. Match histories of other
players are never read for this; the finished games the app reads anyway go through §2.5.

### 6.1 `POST /api/desktop/players` (auth; 60 requests and 1500 players / hour / device, 240 requests / hour / IP; body ≤ 256 KB)

```jsonc
{
  "schema": 1,
  "platform": "EUW1",                 // the client's platform (the players were read on it)
  "app": "0.2.7",
  "players": [                        // 1–25, unique rawPuuid
    {
      "rawPuuid": "5c8a…",            // LCU puuid (36-char UUID)
      "gameName": "Kesha", "tagLine": "EUW",
      "profileIconId": 4568, "summonerLevel": 245,
      "privacy": "PUBLIC",            // "PUBLIC" | "PRIVATE" (the client's flag)
      "self": false,                  // the account signed in to this client
      "context": "in_game",           // "self" | "profile" | "champ_select" | "in_game"
      "observedAt": 1791450000000,    // epoch ms the client answered
      "ranks": [                      // null: not read. []: read, unranked in both queues
        { "queue": "RANKED_SOLO_5x5", "tier": "EMERALD", "division": "II", "lp": 64,
          "wins": 61, "losses": null, // losses: a number only when self (the client hides others')
          "provisional": false }
      ],
      "mastery": [                    // null: not read, or a PRIVATE profile. Top 10 by points
        { "championId": 45, "championLevel": 38, "championPoints": 402115, "lastPlayTime": 1791400000000 }
      ]
    }
  ]
}
```

Apex tiers use division `"I"` (like league-v4). Response `200`:

```json
{ "results": [ { "rawPuuid": "5c8a…", "status": "applied" } ] }
```

`status` per player: `applied` (stored on the web profile), `staged` (kept until core can tell
whose it is, §6.3), `unchanged` (same as stored; only its freshness moved), `stale` (core holds
newer data), `held` (not applied: untrusted device or implausible change, §6.4), `rejected`
(with `code`, e.g. `E_INVALID_PLAYER`). A malformed body (not 1–25 players, wrong schema) is
422 `E_VALIDATION_ERROR` for the whole batch; other errors as §1.

Core notes: a `rejected` result also carries `message` (the rule broken). The batch is 422 when
`players` is missing, empty or longer than 25, `schema` is not 1, an entry is not an object with a
string `rawPuuid`, or a `rawPuuid` appears twice (case-insensitive). Requests are counted (device,
IP) before validation and players after it; a batch that would take the device past 1500 players
is refused whole (429), and refused attempts still count (fixed windows). `DESKTOP_UPLOADS_ENABLED`
also pauses this route (503 `E_UPLOADS_PAUSED`). An unsupported `platform` rejects every player
(§6.2). Results are in the order of `players`.

### 6.2 Validation (per player → `rejected`)

UUID `rawPuuid`; Riot ID 1–16 + 1–5 characters, no `#`; platform supported; `observedAt` within
the last 24 h and not more than 5 min in the future; tier ∈ IRON…CHALLENGER, division ∈ I–IV
(apex: I), LP 0–100 below Master, 0–5000 from Master; wins/losses 0–5000; `losses` non-null only
when `self`; at most 2 rank entries (solo, flex); mastery ≤ 10 entries, known champion ids,
level 0–1000, points 0–100 000 000, `lastPlayTime` not in the future; level 1–5000; icon id
0–100 000.

Core notes: Riot ID lengths are in characters (not bytes), without leading or trailing spaces.
`profileIconId`, `summonerLevel`, `privacy` and `context` may be absent or `null` (not applied);
an absent `self` is `false`; absent `ranks`/`mastery` mean not read. Tier and division are
case-insensitive; an apex division may be `"I"`, `""` or `null`. A `provisional: true` entry is
dropped (placements have no rank to apply) rather than rejecting the player. A champion listed
twice in `mastery` is rejected; a `PRIVATE` profile's mastery is discarded. "Not in the future"
allows the same 5-min skew as `observedAt`.

### 6.3 Identity and storage (core)

`player_observation (raw_puuid PK, game_name, tag_line, platform, profile_icon_id, summoner_level,
privacy, ranks jsonb, mastery jsonb, observed_at, received_at, device_id, payload_hash,
puuid NULL, applied_at NULL, status)` keeps the **latest** observation per raw PUUID (an older
one never replaces a newer one). Mapping uses §3 order: alias, then `riot_player` by Riot ID on
that platform, without any Riot call. Unmapped observations stay `staged`; whenever core learns
the API PUUID of a Riot ID (`resolveAndPersist`, `upsertFromParticipants`, a verified match
upload's aliases), it applies the staged observation of that Riot ID if it is still recent
(≤ 24 h) and records the alias as `asserted`.

Core notes: a report older than the stored one of its raw PUUID is `stale` and not stored (equal
timestamps are processed again). Mapping is `identity_service` itself, so §3's conflict rules hold
within a batch and against existing aliases: two raw PUUIDs landing on one account are both
`conflict` and the reports stay `staged`. A mapping through `riot_player` records the `asserted`
alias at once. Staged reports are looked up by Riot ID and platform after `resolveAndPersist` and
`upsertFromParticipants`, and by raw PUUID after a verified upload taught core its aliases; the
lookup runs in the background (one probe of a partial index holding only staged rows) and never
delays or fails the flow that triggered it. A staged report is applied through the same rules as
a fresh one (§6.4), and never when its device has been revoked since. `player_observation` also
keeps `self`, `context` and a keyed hash of the sender's IP (for corroboration).

### 6.4 Applying (core) — never overwrite newer or more authoritative data

- **Trust:** a trusted device (§4.2) applies anything. Everything from an untrusted device, its
  own linked accounts (`self`) included, is `held` until a second device (different IP) reports
  the same Riot ID with the same rank within 6 h, or the device becomes trusted: linking an
  account only takes a Riot ID, so it is no proof of being its client. A rank more than 800 ladder points (§4.4 `ladder()`) away from the stored
  one within 24 h is `held`.
- **Ranks:** per queue, insert a `riot_rank` row (`source = 'desktop'`, `fetched_at = observedAt`)
  only when `observedAt` is newer than the newest row of that queue (any source) and something
  changed; `losses` is `NULL` when unknown (the column becomes nullable; readers show W/L only
  when losses are known and fall back to the newest row that has them for the win rate). Riot's
  own rows are always written when fetched, so a later Riot read supersedes desktop data.
- **Profile:** icon and level update `riot_player` when `observedAt` is newer than the last
  refresh. A different Riot ID for the same PUUID is applied only through a `verified` alias
  (a rename), with a `riot_player_history` row, as the Riot path does.
- **Mastery:** `player_mastery (puuid PK, entries jsonb, observed_at, source)`; newest wins.
- **Freshness:** `unchanged` still moves `player_observation.observed_at` and the rank's
  "confirmed at" (`riot_rank_confirmed (puuid, queue_type, confirmed_at)`), so core knows the
  stored rank is current without asking Riot.
- Writes invalidate the response cache of `summoner:<puuid>`.

Core notes:

- *Self* means the player is one of the device's links (by API PUUID, or by the raw PUUID the link
  proved); the `self` flag alone is not believed. Losses are kept only from a trusted device about
  one of its linked accounts; a corroborated report is applied with `losses` `NULL`.
- Corroboration needs the stored report of the same raw PUUID to come from another device, from
  another IP (keyed hash), within 6 h, with the same Riot ID and platform, and the same tier,
  division and LP per queue (both having read ranks). `conflict` reports never corroborate. Held
  reports are not replayed when a device becomes trusted; its next report applies.
- The 800-point rule holds trusted devices too and holds the whole report.
- Per queue: a report equal to the newest row only confirms it (`unchanged`); a different report
  older than the newest row is `stale` for that queue; a different, newer one is a new row. A
  queue absent from a read `ranks` with no stored row is confirmed unranked (a confirmation without
  a rank row); a stored queue the report lacks is left alone.
- A Riot read (`updateRanks`) writes a row when a queue changed or its newest row is not Riot's,
  and otherwise only confirms it (`riot_rank_confirmed.device_id` `NULL`), so a later Riot read
  always supersedes desktop data without duplicating history.
- `riot_rank_confirmed` and `player_mastery` also carry `device_id`, for rollback (§1.2).
  `player_mastery` also keeps Riot's top 10 after every champion-mastery-v4 read (`source riot`),
  so an older desktop snapshot never stands in for a newer Riot read.
- Icon and level are compared with `riot_player.last_refresh_at`, which desktop data never moves.
  An icon change or rename adds a `riot_player_history` row. A rename to a Riot ID another stored
  player still holds on that platform is skipped (Riot settles it).
- The player's status: `applied` when any part was written, `unchanged` when nothing was but
  freshness moved (or nothing applied), `stale` when every part was older than core's data.
- `riot_rank.losses` has been nullable since the table was created; the migration only guarantees
  it. Rolling the migration back fills `NULL` losses from the newest earlier row of that queue
  with losses, else 0.

### 6.5 Fewer Riot calls (core)

- League-v4 is skipped when the newest rank of the player (Riot or desktop, or its confirmation)
  is younger than 10 min for profile reads and `GET /api/desktop/resolve`, and younger than 3 min
  for the website's Update (`POST /api/summoners/sync`).
- Champion-mastery-v4 is skipped when a desktop mastery snapshot younger than 24 h covers what
  the request needs (the top 10).
- APIs expose provenance: rank and mastery responses carry `source` (`riot` = Riot API,
  `desktop` = reported by the Invade app) and `observedAt`; `freshness` of the summoner gains
  `lastObservedAt`.

Core notes: "the newest rank" is the latest `riot_rank.fetched_at` or
`riot_rank_confirmed.confirmed_at` of any queue. Website profile reads never called league-v4
(only Update does), so the 10-min rule applies to `/resolve`. The website's Mastery panel lists
every champion, which no snapshot covers, so it still reads champion-mastery-v4 (cached 1 h);
`GET /api/summoners/puuid/:puuid/mastery?count=N` with N ≤ 10 is served from a desktop snapshot
younger than 24 h, and the profile now asks for `?count=10`, loading the full list only on
Champions → Mastery. Shapes: rank entries (`current`, `history`) gain `source` and `observedAt`
(ISO; for a current rank the later of its row and its confirmation) and may have `losses: null`;
mastery entries gain `source` and `observedAt` (epoch ms; `null` for a Riot read cached before
v1.1); `freshness.lastObservedAt` is the newest applied or unchanged report (ISO, or `null`).

### 6.6 Desktop behaviour

- **What is observed** (LCU only; never another player's match history):
  - **profile**: every player card built from the client (`players::card`, i.e. profile pages and
    scouting), from data already fetched (no extra request);
  - **self**: the signed-in account at sign-in and at each 30-min refresh (losses included);
  - **champ select**: allies whose PUUID the client shows, once per champ select (summoner,
    ranked, mastery: 3 requests each, ~250 ms apart). Hidden players (empty PUUID: enemies in
    ranked champ select) are never looked up;
  - **in game**: the ten players of the game from the gameflow session, 45 s after the game
    starts, skipping bots, players observed in the last 6 h and cards already in the cache.
- **Privacy:** `PRIVATE` profiles send no mastery. Bots and players without a Riot ID are skipped.
- **Dedup and queue:** `player_snapshots (raw_puuid PK, payload, hash, observed_at, state,
  attempts, next_at)` coalesces per player (the newest observation replaces a pending one);
  `player_sent (raw_puuid PK, hash, sent_at)` skips a snapshot identical to the last one sent
  less than 6 h ago. The hash excludes `observedAt` and `context`.
- **Sending:** the §5.3 sender sends pending games first, then players in batches of ≤ 25, never
  during a game. Backoff per batch 1 min, 5 min, 15 min, 1 h; a snapshot is dropped after
  5 attempts or 24 h. 429 / 503 pause the whole queue.
- **Fallback:** with the client closed, a profile the app does not hold is resolved through
  `GET /api/desktop/resolve` (as onboarding does) and shown as a saved profile.

## 7. Crash reports (contract v1.4)

When the app crashes, it tells core which version crashed where, and nothing about who it happened
to. Desktop side: `src-tauri/src/crash.rs` in the app.

### 7.1 `POST /api/desktop/crashes` (auth; 20 / hour / device, 60 / hour / IP; body ≤ 64 KB)

```json
{ "reports": [{ "kind": "panic", "process": "core", "app": "0.3.2", "os": "windows",
  "osVersion": "10.0.22631.4317", "message": "called `Option::unwrap()` on a `None` value",
  "location": "src/lcu.rs:120:9", "at": 1792000000000 }] }
```

→ `202 { "stored": 1 }`. 1–10 reports, else 422 `E_VALIDATION_ERROR`:

| field | value |
| --- | --- |
| `kind` | `panic` (a Rust panic), `exit` (the last run ended without quitting: a crash that is no panic), `error` / `rejection` (a window's uncaught error or promise rejection) |
| `process` | `core` (Rust), `main` (the main window), `overlay` |
| `app`, `os` | as in §2.2 |
| `osVersion` | digits and dots, ≤ 32 (`15.3.1`, `10.0.22631.4317`); optional, may be empty |
| `message` | the error's first line, 1–300 characters |
| `location` | `file:line[:column]`, ≤ 160; optional, may be empty |
| `at` | epoch ms of the crash on the computer |

Core notes: rows go to `desktop_crash_report` without the device, the account or the address
(the device only counts against the rate limit); `at` is clamped to the last 90 days and never
after the receipt; reports older than 90 days are deleted as new ones arrive.

### 7.2 Desktop behaviour

- **Capture.** A panic hook writes the report to disk before the abort (release builds use
  `panic = "abort"`); a marker file present at launch means the last run ended without quitting
  (Quit and update installs remove it), unless a panic of that run already tells it; both windows
  report `window.onerror`, unhandled rejections and Vue errors, each one once per launch and five
  per window at most. Every crash also lands in `invade.log`.
- **Scrubbing**, when written and again when sent: the first line only; the home folder and any
  folder after `Users` / `home` (`<user>`); Riot IDs (`<riot-id>`); the game names of the
  computer's own accounts (`<name>`); UUIDs and runs of 32+ id characters (PUUIDs, tokens,
  secrets: `<id>`); the text Rust quotes from a value it failed to slice. Dependency paths keep
  only the crate and its file; script URLs only their path.
- **Sending.** Signed like every desktop request (§1.1), registering the device first if there is
  none. Up to 10 pending reports, 20 s after launch and then at most once a minute when a window
  reported one. 2xx and permanent 4xx settle them; anything else, a 404 included (a core
  without the route), waits for the next launch.
  Reports older than 30 days are dropped unsent.
- **Switch.** Settings → Data, "Send anonymous crash reports"; until it is touched it follows the
  usage-statistics switch. Off, nothing is sent and pending reports are deleted. Debug builds send
  only to a local core (`INVADE_CORE_URL`).

## 8. Beta builds (contract v1.5, v1.6)

Beta builds of the app go to a few testers before a release. Who is a tester, which builds exist
and their notes are written in the admin dashboard (`invadelol/admin`, its `admin` schema); core
only reads them. A device is a tester while one of its linked accounts (§2.3) holds a live `beta`
grant (`admin.active_entitlement`). Since v1.6 the installers are uploaded to core by the build
workflow (§8.6) and kept in core's object storage under a private key; core streams them, so
nobody else can download a beta.

Versions are semver with a prerelease, e.g. `0.3.5-beta.1`, ordered like semver: a beta comes
before its release, so a tester moves to the stable `0.3.5` once it is out.

### 8.1 `GET /api/desktop/beta` (auth, 120 / hour / device with the feed)

```json
{ "tester": true, "label": "Name#TAG",
  "builds": [{ "version": "0.3.5-beta.1", "title": "...", "publishedAt": "2026-10-20T10:00:00.000Z",
               "changes": [{ "text": "..." }], "tests": [{ "id": "k3f9", "title": "...", "detail": "..." }],
               "known": [{ "text": "..." }], "platforms": ["windows-x86_64", "darwin-aarch64"] }],
  "answers": [{ "version": "0.3.5-beta.1", "test": "k3f9", "verdict": "broken", "note": "..." }],
  "ratings": [{ "version": "0.3.5-beta.1", "rating": 4, "comment": "..." }] }
```

Not a tester: `{ "tester": false, "label": null, "builds": [], "answers": [], "ratings": [] }`.
`builds` are the five newest live builds, newest first. `answers` and `ratings` (v1.6) are this
device's own. Core records the version the app runs (from its `User-Agent`) for the admin.

### 8.2 `GET /api/desktop/beta/feed/:target` (auth)

`target` is `windows-x86_64`, `darwin-aarch64` or `darwin-x86_64`. Answers the Tauri updater's
dynamic format for the newest live build with an installer for that target, or 204 when there is
none. 403 `E_NOT_BETA` when the device is not a tester.

```json
{ "version": "0.3.5-beta.1", "notes": "title", "pub_date": "...",
  "url": "https://invade.lol/api/desktop/beta/download/<link>", "signature": "<minisign of the package>" }
```

The package is signed with the same updater key as stable releases. The app checks this feed next
to the stable one and offers whichever is newer.

### 8.3 `GET /api/desktop/beta/download/:link` (no device auth, 20 / hour / device)

The link is made by core (HMAC with the app key over version, target, device and expiry), valid
30 minutes. Core checks again that the device is not revoked and still a tester, then streams the
installer. 401 for a bad or expired link, 403 `E_NOT_BETA`, 404 `E_NO_BETA_BUILD`, 503
`E_BETA_UNAVAILABLE` when the storage cannot be read.

### 8.4 `POST /api/desktop/beta/feedback` (auth, 60 / hour / device)

```json
{ "version": "0.3.5-beta.1",
  "results": [{ "test": "k3f9", "verdict": "works|broken|skipped", "note": "≤ 1000 chars" }],
  "note": "≤ 4000 chars, anything else",
  "rating": 4, "comment": "≤ 2000 chars" }
```

Every part is optional. A verdict replaces this device's earlier one on the same test; unknown
test ids are ignored. `rating` (1 to 5, v1.6) with its optional `comment` replaces this device's
earlier rating of the build. Answers `{ "results": 1, "note": true, "rating": true }`; 404
`E_NO_BETA_BUILD` for a version that is not live.

### 8.5 Database grants (core's role)

```sql
GRANT USAGE ON SCHEMA admin TO <core role>;
GRANT SELECT ON admin.active_entitlement, admin.live_beta_build TO <core role>;
GRANT SELECT, INSERT, UPDATE ON admin.beta_build, admin.beta_device, admin.beta_result, admin.beta_rating TO <core role>;
GRANT SELECT, INSERT ON admin.beta_note, admin.bug_report, admin.bug_file TO <core role>;
GRANT USAGE ON SEQUENCE admin.beta_note_id_seq, admin.bug_report_id_seq, admin.bug_file_id_seq TO <core role>;
```

Without them (or without the admin schema), every device is answered as not a tester and bug
reports answer 503.

### 8.6 `PUT /api/beta/upload?version=…&target=…&name=…` (build workflow, v1.6)

`Authorization: Bearer <BETA_UPLOAD_SECRET>`, `X-Invade-Signature: <the package's .sig file, base64>`,
the package itself as an `application/octet-stream` body (at most 200 MB). Core stores it, creates
the build as a draft when it does not exist yet, and records the package for `target`, replacing
an earlier upload. Answers `{ "version": "...", "target": "...", "size": 123 }`. 401 without the
secret (or when `BETA_UPLOAD_SECRET` is not set), 422 for a bad version, target or name.

## 9. Bug reports (contract v1.6)

Every player can report a bug from the app: a title, what happened, an optional screenshot or clip.
Core keeps the report for the admin and, when the player asks, posts it on the Discord server's bug
forum through the bot, with the version, system and part of the app as tags. The diagnostics
(version, system, recent errors) go to the admin only, never to Discord.

### 9.1 `GET /api/desktop/reports/similar?q=…` (auth optional, 60 / hour / device or IP)

An open post of the bug forum whose title looks like `q` (2 to 120 characters), if there is one:
`{ "match": { "id": "<thread id>", "title": "...", "url": "https://discord.com/channels/…", "players": 3 } }`
or `{ "match": null }`. `players` counts the people in the thread.

### 9.2 `POST /api/desktop/reports` (auth optional, 10 / hour / device, 20 / hour / IP; at most 16 MB)

```json
{ "title": "≤ 120 chars", "body": "≤ 4000 chars", "page": "profile",
  "area": "Overlay|Champ select|Recording|Profile & stats|Sync|Install & updates|Website|Other",
  "inGame": "Ranked Solo, Ahri, 14:32 (optional, ≤ 120 chars)",
  "diagnostics": "≤ 30000 chars, the app's Copy diagnostics text",
  "screenshot": "<base64 JPEG or PNG, ≤ 3 MB once decoded, optional>",
  "clip": { "name": "Ahri 14-32.mp4", "data": "<base64, ≤ 10 MB once decoded>" },
  "discord": true, "sameAs": "<thread id from §9.1, optional>" }
```

`title` and `body` are required unless `sameAs` is set (then `body` alone). Core stores the report
(source `app`, the device's tester label or linked Riot ID as reporter) with its files, then, when
`discord` is true, creates a forum post (or, with `sameAs`, a reply in that post) with the title,
the text, the version and system, the screenshot and the clip. Answers
`{ "id": 42, "discordUrl": "https://discord.com/channels/…" }` (`discordUrl` null without
`discord`). A failed Discord post still answers 200 with the report kept and `discordUrl: null`,
`discordError: true`. 503 `E_REPORTS_UNAVAILABLE` when the admin schema is missing.

## 10. Invade accounts (contract v1.7, v1.8)

A person signs in on the website with Discord or Google: that is an **Invade account**. It is not
a League account and not a device. It has a handle (its address on the site, `/u/<handle>`), holds the
League accounts the person plays on (one of them the main, each shown on their profile or not),
who and what they follow, the clips and matches they keep (Favorites), their builds (§14), and the
desktop apps they connected. The app connects through the browser: no OAuth token, cookie or
password ever enters the app, and the app's requests stay signed by its device (§1.1). Riot
Sign-On is not used (it needs a production key).

All routes below are signed device routes (§1). Errors keep the shape of §1 with these codes; none
is a 401, which would make the app register again:

| status | code | meaning |
| --- | --- | --- |
| 403 | `E_NOT_CONNECTED` | the device is not connected to an Invade account |
| 403 | `E_ACCOUNT_SUSPENDED` | the Invade account the device is connected to is suspended (added in v1.8, see below) |
| 403 | `E_NOT_DETECTED` | no client link (§2.3, `source: lcu`) of this device for that raw PUUID, or its mapping is disputed |
| 404 | `E_ACCOUNT_NOT_FOUND` | the person, player, pro, clip or match does not exist (or the clip may not be watched) |
| 409 | `E_ACCOUNT_CHANGED` | the app speaks for another account than the one it is connected to (§10.7) |
| 422 | `E_ACCOUNT_INVALID`, `E_ACCOUNT_LIMIT` | a bad change, or over a limit (2,000 follows, 1,000 saved items, 50 changes a request) |
| 429 | `E_RATE_LIMITED` | per device and hour: pair 20, read 600, changes 600, verify 60, build syncs 120 |

**Suspended accounts** (added in v1.8, no version change). The team can suspend an Invade account.
While it is suspended, every route of §10 to §14 that acts for the connected account answers 403
`E_ACCOUNT_SUSPENDED` (§10.2 included, instead of its body): the app keeps the device connected,
shows that the account is suspended (no account, no clips, no sync) and does not offer to connect
again; `DELETE /api/desktop/account` (§10.5) still disconnects the app. Everything comes back as
it was once the suspension is lifted. On the website the account is signed out, `/signin` says it
is suspended, and its profile, clips, comments, reviews and lists are not shown to anyone.

### 10.1 `POST /api/desktop/account/pair` (auth)

`{}` → `201 { "url": "https://invade.lol/account/link/<32 characters>", "expiresAt": <epoch ms> }`.

A single-use link, valid ten minutes; a new one replaces the device's earlier link. Its 32
characters are the secret: there is no code to show, read or type. The app opens `url` in the
browser, shows that it is waiting, and reads §10.2 every three seconds for ten minutes at most
(it stops on success, when its window closes or when the person cancels). The website signs the
person in if needed (and comes back), names the computer (its system and app version) and the
account, and connects the device only when the person presses Connect (`POST /api/account/link`,
same-origin, signed-in). "This is not me" signs the browser out and comes back to the same link
for another account. A device already connected to someone else is never moved (409
`E_APP_TAKEN` on the website); the person disconnects it first. A spent or expired link is 410
`E_LINK_EXPIRED`.

### 10.2 `GET /api/desktop/account` (auth)

```json
{ "user": { "id": "<uuid>", "name": "Ember", "handle": "ember", "avatarUrl": "<url>" | null,
            "providers": ["discord"], "createdAt": "<ISO>", "premium": false },
  "mainPuuid": "<api puuid>" | null,
  "accounts": [{ "puuid": "<api puuid>", "gameName": "Ember", "tagLine": "0002", "platform": "EUW1",
                 "profileIconId": 4025, "tier": "EMERALD", "division": "III", "lp": 44,
                 "verifiedAt": "<ISO>", "shown": true }],
  "following": [{ "kind": "user" | "player" | "pro", "id": "<user uuid | api puuid | pro slug>",
                  "name": "Briar", "subtitle": "Briar Signal#5555" | null, "imageUrl": "<url>" | null,
                  "href": "/u/briar", "since": "<ISO>" }],
  "counts": { "followers": 148, "following": 61, "friends": 24, "saved": 18 },
  "devices": [{ "id": "<uuid>", "os": "windows", "app": "0.4.0", "linkedAt": "<ISO>", "lastSeenAt": "<ISO>" | null }],
  "settings": { "clipVisibility": "everyone" | "link" | "private", "clipComments": "everyone" | "game" | "off",
                "clipsOnProfile": true, "allowTags": true, "streamerMode": true },
  "favoritesRev": "<opaque>" | null }
```

Not connected: `user: null`, empty lists, zero counts, `settings: null` (200). PUUIDs are the Riot
API's (78 characters), as on the website. `tier`/`division`/`lp`: the newest stored Solo/Duo rank.
`avatarUrl` and a person's `subtitle` and `imageUrl` in `following` come from their main League
account only when they show it on their profile. A player's `subtitle` is their rank (else their
server), a pro's their team and role. `following` comes newest first. Friends are the people who
follow the person back. `premium`: Invade+ is active on the account. `settings` are the person's
privacy choices on the website: the default audience and comments of a new clip, whether their
clips show on their League accounts' profiles, whether others may tag them, and whether League's
Hide My Name keeps them off other people's clips and comments.

### 10.3 `POST /api/desktop/account/verify` (auth)

`{ "rawPuuid": "<the client's raw PUUID>", "auto": true | false }` → the §10.2 body plus
`"verified": "<api puuid>" | null` (null: nothing changed).

Proof that the person plays on a League account. The app sends it right after linking the account
the League client is signed in to (§2.3, `source: lcu`), with the raw PUUID it read from the client
itself (`lcu::current_summoner`), never one typed or received. Core requires that same device's
client link for that raw PUUID, and that the raw → API mapping (§3) is not in `conflict` or pointing
elsewhere. A Riot ID link (`source: riot_id`) proves nothing.

- A League account belongs to one Invade account. A newer proof from another person's connected app
  moves it to them (whoever plays it on their own computer now); the previous owner's main moves to
  their next account.
- The first proven account becomes the main.
- The app calls it with `auto: true` at each client sign-in once connected: an account the person
  removed on the website ("Not mine") is not added back. `auto: false` (the person asked, in the
  app) adds it back.

What it cannot stop: a modified client on the person's own computer can make any request its device
can sign (§1.2), including a client link for a raw PUUID it learned elsewhere. Owning a League
account gives no access to anything private; a person's League accounts show on their Invade
profile only once they allow it (`shown`, false for a newly proven account).

### 10.4 `POST /api/desktop/account/changes` (auth)

`{ "ops": [ … ] }`, 1 to 50 changes applied in order, all or none → the §10.2 body. A failed change
applies nothing: the app shows the message and keeps its last answer.

| `op` | fields | effect |
| --- | --- | --- |
| `follow`, `unfollow` | `kind`: `user`, `player`, `pro`; `id` | follows a person (their account id), a League account (its API PUUID; the client's raw PUUID is mapped through a verified alias, §3, never looked up) or a pro (their slug). Following twice, or unfollowing what is not followed, is already done. Nobody follows themselves. |
| `save`, `unsave` | `kind`: `clip`, `match`; `id`; `puuid?` | keeps a clip (one the person may watch) or a stored match in Favorites; `puuid` names whose game a match is (it is drawn from that player's side) |
| `main` | `puuid` | one of the person's own accounts becomes the main |
| `show` | `puuid`, `shown` | whether one of the person's own accounts shows on their profile |

The website sends the same changes to `POST /api/account/changes`, plus its own: `notMine`
(`puuid`: off the list until the app proves it again on request, §10.3), `disconnect`
(`deviceId`), `rename` (`name`, 1 to 32) and `settings` (any of the §10.2 settings).

#### 10.4.1 Removing a League account, signing apps out (auth, v1.9)

The website's `notMine` and `disconnect`, from the connected app, with the same rules. Each
answers the §10.2 body as it now is; they count as changes (600 / hour / device).

- `DELETE /api/desktop/account/accounts/:puuid` (an API PUUID): one of the person's League
  accounts leaves the account, as "Not mine" on the website: off the list until an app proves it
  again on request (§10.3, `auto: false`), the main moving to their next account. Naming an
  account that is not theirs changes nothing; a malformed one is 422 `E_ACCOUNT_INVALID`.
- `DELETE /api/desktop/account/devices/:id`: another app connected to the account leaves it, as
  Disconnect on the website (an app of someone else's is never touched). Its device, games and
  local data stay; it shows signed out at its next read.
- `DELETE /api/desktop/account/devices`: every other app connected to the account leaves it; the
  app asking stays connected.

An app before this version opens `/account/settings` on the website for these; a core before it
answers these routes 404.

### 10.5 `DELETE /api/desktop/account` (auth)

→ `204`. The app leaves the account. Its device, its games and everything kept on the computer stay.

### 10.6 Desktop behaviour

- The app keeps the last §10.2 answer for showing offline, and reads it again when a page that
  shows it opens. A change made offline is not pretended to be saved: it fails with a message.
- Connecting: Sign in opens §10.1's link and reads §10.2 every three seconds until `user` is set
  (ten minutes at most), then verifies the account the client is signed in to (§10.3,
  `auto: false`).
- At every client sign-in, once connected, the app links the account (§2.3) and verifies it with
  `auto: true`.

The website: `/signin` (Discord or Google), `/auth/discord`, `/auth/google` and their callbacks
(`link=1`, signed in: the identity joins the account), `POST /signout` (`next`: a page
of the site to go on to), `/account` (Favorites), `/account/settings`, `/account/link/:code`,
`GET /api/account`, `POST /api/account/changes`, `POST /api/account/link`, `DELETE /api/account`,
`PUT` and `DELETE /api/follows/:kind/:id` and `/api/saved/:kind/:id` (the site's buttons),
`GET /api/saved` (the clips and games a person keeps, for the stars), and a person's lists,
`/u/:handle/followers` and `/u/:handle/following` (`GET /api/users/:handle/followers|following`,
fifty a page, `cursor` for the next). A browser session is a random token in an HttpOnly,
`SameSite=Lax` cookie (core keeps its SHA-256), valid 60 days from the last visit. Every browser
write must carry the site's own `Origin` (`ACCOUNT_ORIGIN`). Signed-in pages are never served
from or stored in the shared page cache. Read from the provider (Discord `identify email`; Google
`openid email profile`): its stable id, a display name (Google's given name), the e-mail address it
has verified, and the username, full name, picture address and language it gives. All but the
display name stay with the sign-in: the address is shown to its owner on `/account/settings`,
nothing of it is in an answer to the app.
`user.providers` lists the account's sign-ins, `discord` and `google`. A handle is made from the
display name at the first sign-in (lower case letters, digits and underscores, 2 to 24, a number
added when it is taken). Deleting the account deletes its follows (both ways), saved items, builds
and clips with their files.

### 10.7 Favorites of the app (auth, contract v1.12)

Every favorite of the app, on the account: the clips and matches the website's Favorites keep
(§10.4), and the kinds only the app draws, the ones that open one of its pages. An app before
v1.12 keeps sending §10.4's `save` and `unsave`, which count here too; core before v1.12 has no
`favoritesRev` in §10.2 and answers these routes 404, and the app then does as before.

`favoritesRev` (§10.2, `null` when not connected) changes when any favorite of the account does,
from the app or the website. The app reads the list again only when it changed.

| `kind` | `id` | what it is |
| --- | --- | --- |
| `champion` | `103` | a champion's page |
| `build`, `runes` | `103:MID:8112` | a champion's build or rune page: champion, role (`TOP`, `JUNGLE`, `MID`, `ADC`, `SUPPORT`), rune tree (0: the popular one) |
| `matchup` | `103:MID:157` | champion, role, opponent |
| `match` | `EUW1_7998180573` | a game, once per account, from one player's side |
| `clip` | `Kq7Zr2mXa9` | a clip posted on Invade (§11), one the person may watch |

A recorded clip that was never posted is a file on one computer: its star stays there. No file
path is ever sent.

#### `GET /api/desktop/account/favorites`

```json
{ "user": "<account uuid>", "rev": "<opaque>",
  "favorites": [
    { "kind": "matchup", "id": "103:MID:157", "added": "<ISO>", "label": "Ahri vs Yasuo" },
    { "kind": "match", "id": "EUW1_7998180573", "added": "<ISO>", "label": "Ezreal",
      "puuid": "<api puuid>" | null, "player": "<as the app named them>" | null,
      "game": { "championId": 81, "queueId": 420, "win": true, "remake": false, "kills": 8, "deaths": 2,
                "assists": 11, "creation": <epoch ms>, "duration": <seconds> } | null },
    { "kind": "clip", "id": "Kq7Zr2mXa9", "added": "<ISO>",
      "clip": { "title": "…", "championId": 81, "durationMs": 21000, "postedAt": "<ISO>" } | null }],
  "removedClips": ["<clip id>"] }
```

The whole list, newest first. A `label` may be empty (a match saved on the website): the app names
the row itself. A `null` `game` or `clip` cannot be drawn now (core does not store the match, the
clip may not be watched any more): the app shows no row for it, and does not take it for a removed
one. `removedClips`: the clips let go of on purpose, so a computer that still has the file knows
its star goes, unlike a clip that was only taken offline.

#### `POST /api/desktop/account/favorites`

`{ "user": "<account uuid>", "ops": [ … ] }`, up to 100 changes → the list as it now is, plus
`"refused": [{ "op", "kind", "id", "code" }]`.

| `op` | fields |
| --- | --- |
| `save` | `kind`, `id`, `ago`, `label` (one line, 80 characters); a match also `player` (whose game: an API PUUID, or the client's raw one, mapped through a verified alias, §3, never looked up) and `game` |
| `unsave` | `kind`, `id`, `ago` |

- `user` is the account the changes were made for. Another one than the device's now: 409
  `E_ACCOUNT_CHANGED` and nothing is written, so one person's favorites never reach another's
  account.
- `ago`: how long ago the person did it, in milliseconds by the computer's clock. Core counts back
  from its own, so a wrong clock changes nothing.
- **The latest change wins**, whenever it arrives. Core remembers when a favorite was removed (the
  last 2,000 per account): a star older than its removal is ignored, and so is a removal older
  than the star kept. At the same moment, it is removed. A star of something already kept only
  moves its date forward. Sending a change again is already done.
- Each change stands alone. One that cannot be kept is in `refused` with its code
  (`E_ACCOUNT_INVALID`, `E_ACCOUNT_NOT_FOUND`, `E_ACCOUNT_LIMIT`) and the others are applied. A
  request of another shape is 422 and applies nothing.
- A match sent with its `game` is kept even before core stores it. Without, core must know it.
- Limits: 1,000 clips and matches (§10.4), and 1,000 of the other kinds; 600 requests of these two
  routes per device and hour. Deleting the account deletes all of it.

#### Desktop behaviour

- Signed in, the app sends what changed a moment later, and reads the list when `favoritesRev`
  differs from the one it holds: at its start, when its window comes back, when Favorites opens,
  and every ten minutes while in sight.
- The first time, it sends every favorite already on the computer with its date.
- What it could not send waits on the computer, with its date, and goes later.
- The list on screen belongs to the account it was synced with. It stays after signing out;
  signing in to another account puts it aside on the computer, to come back with its own account.

## 11. Clips (contract v1.7, v1.8)

A clip is a moment of a game, recorded by the app and posted by a person signed in to an Invade
account (§10). It gets its own page, `/clip/<id>`: the video with what happened in it at its game
times, its comments, and the match it is from. It also shows on the match page, on the person's
Invade profile and, when they allow it, on the profile of the League account that played it.

**One clip per game and account** (any audience): posting another clip of the same game asks to
replace the first, which then goes with its files, its link, its comments, its GGs and the copies
people saved. There is no other quota. The rule is enforced in one transaction that locks the
person's row (two posts of one game at once are taken one after the other) and the
`(user_id, match_id)` unique key stands behind it. Invade+ is the seam for more clips per game
(`clipsPerGame`, one for everyone until it ships; raising it also needs that key replaced).

**Audiences (v1.9).** `visibility` also takes `friends`: the people who follow the poster and whom
the poster follows back (the page, the files, the match page and the profile answer 404 to anyone
else). A clip shared to `everyone` or `friends` is in the feed (§15) with that audience; `link`
and `private` take it out. Existing clips keep their audience.

The app posts a clip in three steps: the details (core answers two signed upload addresses), the
two files sent straight to the storage on those addresses, then `complete`. The storage is the
clip bucket of the site's object storage (`CLIPS_STORAGE=drive`: R2's `CLIPS_BUCKET`, default
`invade-clips`, on the site's R2 key and endpoint); in development, a local folder (`local`,
`CLIPS_DIR`) behind addresses core signs and takes itself. Addresses last 30 minutes.

Once a clip is online, core encodes its video again, smaller (`CLIPS_ENCODE`, on one server: the
claim is in the database). The app's recorder spends a fixed bitrate whatever is on screen; x264
at a constant quality (CRF 28, `slow`, dark-scene adaptive quantization, at most 1080 lines and 60 frames a second, the first audio
track, metadata removed, the index at the front) needs far fewer bits for the same picture. The
copy (`compact.mp4`) is served instead when it is at least 10% smaller, and the upload is deleted
once every read address handed out for it has lapsed; a clip that would not gain keeps its upload.
Nothing changes for the app: the clip's addresses stay the same.

Limits: an H.264 MP4 (an HEVC recording is refused: browsers do not all play it) of 60 seconds and
`CLIPS_MAX_MB` (default 40) MB at most, and a JPEG or WebP picture of 512 KB at most. Per device
and hour: 30 clips created or deleted, 60 completions, 300 reads, 1,200 notification reads. Errors
keep the shape of §1 and the codes of §10, plus:

| status | code                            | meaning                                                                                                                           |
| ------ | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 403    | `E_CLIP_NO_ACCOUNT`             | the account has no League account yet (§10.3)                                                                                     |
| 404    | `E_CLIP_NO_GAME`                | none of the account's League accounts played that game, or Riot has no such game (a custom game, the Practice Tool)               |
| 503    | `E_CLIP_GAME_PENDING`           | no game was named and Riot lists none around `gameStartedAt` yet: post again after `Retry-After` seconds (v1.10)                  |
| 409    | `E_CLIP_EXISTS`                 | this game already has a clip of the account online (the body names it, see below)                                                 |
| 409    | `E_CLIP_NOT_UPLOADED`           | `complete` before both files are in the storage                                                                                   |
| 413    | `E_CLIP_TOO_LARGE`              | the video is over the size limit (the clip is deleted)                                                                            |
| 422    | `E_CLIP_INVALID`, `E_CLIP_HEVC` | bad details or file, an HEVC video (a refused file deletes the clip)                                                              |

### 11.1 `POST /api/desktop/clips` (auth)

```json
{ "matchId": "EUW1_7998180573" | null, "gameStartedAt": 1791873000000, "championId": 81,
  "title": "he really thought he had me", "visibility": "everyone" | "link" | "private",
  "comments": "everyone" | "game" | "off", "clipStartMs": 541000, "durationMs": 21000,
  "replace": false,
  "events": [{ "t": 552300, "kind": "kill", "killer": "<Riot ID or champion>", "victim": "<…>",
               "assisters": ["<…>"], "detail": "…" }] }
```

→ `201 { "clip": { "id": "<10 characters>", "url": "https://invade.lol/clip/<id>", "status": "uploading",
"game": "ready" | "fetching" }, "upload": { "video": "<signed PUT address>", "poster": "<signed PUT address>" } }`.

- The game is found among the stored games of the person's own League accounts (§10.3): the one
  named by `matchId`, else the one starting nearest `gameStartedAt` (epoch ms) within 15 minutes,
  `championId` first.
- **A game core does not store (v1.10).** The app sends only its player's own ranked games (§2), so
  the game of a clip is often not stored: a normal or ARAM game, or a game posted before its
  upload. Core then asks Riot for it itself (match-v5 by `matchId`; without one, the person's
  match ids around `gameStartedAt`, from up to three of their League accounts), through the pending
  queue of §4.2, behind every visitor's request and under its own budget, and waits a few seconds.
  A game Riot gives in that time is stored and the post goes on as usual (`"game": "ready"`). A
  named game Riot has not given yet does not hold the clip back: it is made on the person's League
  account most likely to have played it (the one shown on that server) and answered with
  `"game": "fetching"`; its match card and its place on the match page come once the game is
  stored. Every two minutes core asks again for the games of the clips posted in the last six hours
  that it still lacks (a game Riot has not given by then never comes: a custom game, the Practice
  Tool), and links each clip of the last two days whose game came in to the person's seat in it
  (their League account and champion there). A clip none of the person's League accounts played is
  taken down. Without a `matchId`, a game Riot does not list yet answers `503 E_CLIP_GAME_PENDING`
  (`Retry-After` in seconds): the app posts again. The app never sends the game itself.
- `clipStartMs` (where the clip starts, game time in ms) and `durationMs` (1 to 60 seconds).
  `title`: 1 to 80 characters. `visibility`: `everyone` (the match page and the profiles),
  `friends` (v1.9: friends only, everywhere), `link` (whoever has the link), `private` (its
  owner only). `comments`: everyone signed in, the
  game's players only, or no one. Both default to the person's settings (§10.2).
- `events`: what the recorder kept from the Live Client Data API, `t` in game ms; those inside the
  clip and 3 seconds either side are kept (60 at most), others and unknown kinds are dropped
  without refusing the clip. `kind`: `kill`, `death`, `assist`, `multikill` (`detail`: its size,
  "2" to "5"), `objective` (`detail`: "Baron", "Dragon", …), `first_blood`, `ace`. Players are
  stored as the champions they played in that game; a Riot ID is never kept.
- When the game already has a ready clip of this account and `replace` is not `true`:
  `409 { "code": "E_CLIP_EXISTS", "errors": [ … ], "existing": { "id", "title", "url", "views",
"comments", "postedAt" } }`. With `replace: true` the old clip goes first (its files, link,
  comments, GGs and saved copies), then the new one is made. A clip still `uploading` for the game
  is replaced without asking.
- A clip whose files never come is forgotten after two hours.

### 11.2 The files, then `POST /api/desktop/clips/:id/complete` (auth)

`PUT` each file's bytes to its address with `Content-Type: video/mp4` and `image/jpeg` (a WebP
picture is taken too). These requests go to the storage, not to core's signed routes: they carry
no device signature. Then `complete` (`{}`): core reads both files where they are (the video's
first bytes and size, the picture's) and the clip goes online → `200`, the clip as its page reads
it: `{ "id", "url", "video", "poster", "matchId", "platform", "championId", "startMs",
"durationMs", "title", "moment", "momentAt", "visibility", "comments", "events", "recap", "views",
"commentCount", "gg", "postedAt", "status": "ready", "game": "ready" | "fetching", … }`. Completing a
ready clip answers it again. `game` says whether its game is stored yet (see §11.1).

Once a clip is online, core reads its game's match-v5 timeline once, in the background at the Riot
budget's lowest priority (behind every visitor's request, inside core's existing rate limiter), and
keeps each kill of the clip's window with the damage both ways by ability (`recap`). No page ever
calls Riot for it; a timeline that cannot be read leaves the clip without a recap.

### 11.3 `GET /api/desktop/clips` and `DELETE /api/desktop/clips/:id` (auth)

`{ "clips": [{ "id", "url", "matchId", "title", "championId", "startMs", "durationMs", "visibility",
"comments", "status", "views", "commentCount", "gg", "postedAt" }] }`: the person's clips, every
audience, newest first. `DELETE` → `204`: the clip, its files, comments, GGs and saved copies are
gone.

The website: `/clip/:id` (a link-only clip has no index tag), `/clips/<id>.mp4` and
`/clips/<id>.jpg` (the storage's signed address, or the local file with byte ranges),
`/og/clip/<id>.jpg` (the link preview's cover, drawn on the server), `GET /api/clips?match=<id>`
and `?puuid=<id>` (public clips), and for the signed-in site (same-origin): `PATCH /api/clips/:id`
(its owner: `visibility`, `comments`), `PUT`/`DELETE /api/clips/:id/pin` (pinned on the owner's
profile), `DELETE /api/clips/:id`, `POST /api/clips/:id/comments` (`body` 1 to 500 characters,
`parentId` to answer a comment: one level of replies, `atMs` the moment of the clip it names),
`DELETE /api/clips/:id/comments/:comment` (its writer or the clip's owner; its replies go with it),
`PUT`/`DELETE /api/clips/:id/gg` and `/api/clips/:id/comments/:comment/gg` (a GG, never on one's
own), `POST /api/clips/:id/report` and `/api/clips/:id/comments/:comment/report` (`reason`: `spam`,
`harassment`, `cheating`, `explicit` or `other`, `note` up to 280 characters: a report to the
team, once per person and target, never on one's own, 20 an hour; 201, or 409 `E_REPORT_EXISTS`,
403 `E_REPORT_OWN`). A comment names its writer's Invade account and the champion they played in
that game, never their League account. Deleting an Invade account deletes its clips, comments,
GGs and files.

**Taken down** (added in v1.8, no version change). The team can take a clip or a comment down. It
disappears at once from every page and list, from §11.3's list and from §12 (a comment with its
replies), and is deleted for good seven days later (a clip with its files) unless the team
restores it. A game whose clip was taken down takes a new clip without `replace` (§11.1); the
person is not told in this version.

## 12. Notifications (contract v1.8)

### 12.1 `GET /api/desktop/notifications?after=<cursor>` (auth)

```json
{ "items": [{ "id": "<id>", "kind": "comment" | "reply" | "gg" | "follow", "at": "<ISO>",
              "actor": { "name": "Copper Lane", "handle": "copper_lane", "avatarUrl": "<url>" | null,
                         "championId": 64 | null, "inGame": true | false },
              "clip": { "id": "<id>", "title": "…", "url": "https://invade.lol/clip/<id>" } | null,
              "text": "…" | null }],
  "cursor": "<opaque>" | null }
```

What happened around the person: comments on their clips, replies to their comments, GGs on their
clips and comments, and people who started following them (§10). Never their own doing. Newest
first, 30 at most. `after`: the `cursor` of an earlier answer, to read only what came since (the
answer then keeps that cursor when nothing is new). `text`: the comment or reply. `championId`
and `inGame`: the champion the commenter played in the clip's game, when they played in it.
`avatarUrl`: the actor's main League account's icon, only when they show it on their profile.
Nothing comes from a suspended account (§10) or about a clip or comment taken down (§11.3).

Since v1.9 these are read from the notifications core writes when each thing happens (§15.6), one
index range per person: the answer's shape is unchanged. An item's `id` stays what it was (the
comment's id, `<target kind>:<target id>:<giver>` for a GG), except a follow's, now
`follow:<follower's account id>`. A cursor from before keeps its time.

## 13. Collection (contract v1.8)

The skins a League account owns, as the League client lists them to the app (the app's Collection
page reads them already). They make "owned" on the website: a person's Invade profile counts their
collection by Riot's rarity, keeps the dates bought as a diary, lets them pick a backdrop among
them, and shows "Owns it" beside their skin reviews. Nobody can say on the website that they own a
skin: only this read does. Signed like every desktop route (§1); errors keep the shape of §1 and
the codes of §10.

### 13.1 `PUT /api/desktop/collection` (auth, 60 / hour / device, body ≤ 512 KB)

```json
{ "puuid": "<api puuid>", "readAt": "2026-11-23T18:04:11.000Z",
  "skins": [{ "id": 103097, "purchasedAt": "2026-11-04T21:12:00.000Z" }, { "id": 81033, "purchasedAt": null }] }
```
→ `204`.

- `puuid`: the API PUUID of the League account signed in to the client, one this device proved
  (§10.3) and that belongs to the Invade account the device is connected to. The device must hold
  a client link for it (§2.3, `source: lcu`): a Riot ID link proves nothing. Otherwise 403
  `E_NOT_DETECTED`; a device not connected to an account gets 403 `E_NOT_CONNECTED`.
- `skins`: every skin the client says the account owns, at most 5,000: `id` is the skin's id as the
  game data writes it (`champion id * 1000 + skin number`, 1000 to 999999; base skins and chromas
  are left out), `purchasedAt` when it was bought (ISO), or `null` when the client does not say.
- `readAt`: when the app read the client (ISO). A read older than the one core holds for that
  account changes nothing (still `204`); one more than five minutes ahead of core's clock, or a
  purchase date before 2009 or after the read, is refused whole: 422 `E_ACCOUNT_INVALID`. A body
  of another shape: 422 `E_VALIDATION_ERROR`.

The newest read replaces the account's whole set: a skin missing from it is no longer owned.
Core keeps the set per League account and draws a person's collection as the union over the
accounts they own (an account they marked "Not mine" in §10.4 no longer counts; one that moves to
another person moves with its skins). Ids the game data does not know yet are kept and appear once
the live patch's catalogue has them. Deleting the Invade account deletes what its apps sent.

### 13.2 Desktop behaviour

- After each read of the Collection page's data, once connected (§10.6), the app sends it for the
  account signed in to the client, then not again until the set or a purchase date changes, or a
  day passed.
- A 403 is not retried until the next client sign-in; a 429 waits `Retry-After`; other failures
  retry with the backoff of §5.3.

## 14. Builds (contract v1.8, v1.11)

The builds a person made in the app, kept on their Invade account (§10), and the shared builds
they saved from others. A shared build has its own page on the website, `/build/<id>`, which
says who made it and how often it was opened and imported. Errors and limits as §10; per device
and hour: 600 reads, 120 syncs.

**Spells and runes (v1.11).** A build may carry its summoner spells and its rune page. No version
break: older apps neither send nor read the new fields, and a build without them is as before.

### 14.1 `PUT /api/desktop/builds` (auth)

```json
{ "builds": [{ "localId": "<uuid the app made>", "championId": 81, "lane": "bottom", "name": "Lethality",
               "code": "s1055,2003-b3158-c3042,6692,3071-l6333-mqew", "updatedAt": "<ISO>", "shared": true,
               "spells": [4, 7],
               "runes": [8000, 8008, 9111, 9104, 8014, 8300, 8304, 8345, 5005, 5008, 5011] }] }
```
→ `{ "builds": [{ "localId": "<uuid>", "id": "<10 characters>", "url": "https://invade.lol/build/<id>", "opens": 41, "imports": 12 }] }`.

The whole set, 200 builds at most: absent builds leave the account; the others are matched by
`localId` and keep their `id`, page and counts. `lane`: `top`, `jungle`, `mid`, `bottom`,
`support`. `code`: the item groups of a version 2 build link (the part after the role in
`/desktop/build/2/<champion>/<role>/<code>`: starting sets, early buys, boots, core, later slots,
situational items, elixirs, trinkets, max order); `name` as a build link cleans it (40
characters). Each build is checked against the live game data: an unknown champion or item, or a
build the app would not write, refuses the whole set (422 `E_ACCOUNT_INVALID`). A build with
`shared: false` has a page only its owner sees.

`spells` (v1.11): the two summoner spell ids, D then F, two different integers; absent or `[]`:
none. `runes` (v1.11): the rune page's eleven ids in this order: primary tree, keystone, the
primary tree's rows 1-3, secondary tree, its two runes, then the shards offense, flex, defense
(the order of a build link's `r=`, below); absent or `null`: none. A wrong shape (not an array,
another length, an id that is not an integer, the same spell twice) refuses the whole set like a
bad build (422 `E_ACCOUNT_INVALID`). A shape that is right but not legal against the live game
data (an unknown spell; a keystone or rune not of its tree's row, a secondary rune from the
keystone row or two from one row, the secondary tree the same as the primary, a shard not of its
row) does not refuse the set: that build is stored with no spells or no runes (a patch may have
removed a rune; the build stays useful). Both are replaced on every sync, like `code`.

The app's share link carries them too, in its query (any version, the path unchanged):
`/desktop/build/<version>/<champion>/<role>/<groups>?n=<name>&d=4,7&r=8000,8008,…,5011`, `d` the
two spells, `r` the eleven ids above, commas plain or encoded (`%2C`). A `d` or `r` that is
malformed or not legal is left out and the build shows without it, never a 404. The build's
page, `/desktop/build/…` or `/build/<id>`, shows the spells and the rune page; a rune or spell
removed by a later patch is no longer shown.

### 14.2 `GET /api/desktop/builds` (auth)

`{ "builds": [{ "localId", "id", "url", "opens", "imports", "championId", "lane", "name", "code",
"updatedAt", "shared", "spells": [4, 7] | [], "runes": [<11 ids>] | null, "savedFrom": null |
{ "name": "Ember", "handle": "ember" } }] }`: the person's own builds (`savedFrom: null`), then the
shared builds they saved from others (newest first; `localId` is the author's, never matched
against the app's own). A saved build that its author stops sharing or removes leaves the list.
`spells` (`[]` for none) and `runes` (`null` for none) are v1.11's, as last synced (a saved
build's are its author's).

`opens`: the page was opened, once a day per visitor (never its owner). `imports`: how many people
saved it to their builds (Save to my builds on its page, `PUT /api/builds/:id/save`, same-origin,
signed-in; `DELETE` lets it go).

## 15. Community (contract v1.9)

The feed in the app: posts, the items core makes from the games it already stores, GGs and
comments, notifications, people, search, the rail beside the feed, privacy, the League client's
friends matched once, and presence. Signed device routes for the connected Invade account (§10),
under `/api/desktop/community`; errors keep the shape of §1 and the codes of §10 (403
`E_NOT_CONNECTED`, `E_ACCOUNT_SUSPENDED`, 404 `E_ACCOUNT_NOT_FOUND`, 422 `E_ACCOUNT_INVALID`,
`E_ACCOUNT_LIMIT`, 429 `E_RATE_LIMITED` with `Retry-After`), plus 403 `E_NOT_IN_GAME` (a game's
thread is its players' only). Answers are never cached (`Cache-Control: no-store`).

A **person** is `{ "id": "<account uuid>", "handle", "name", "tag", "icon", "avatar", "rank":
{ "tier", "division", "lp" } | null, "main": <champion> | null, "puuid": "<api puuid>" | null,
"you"?, "following"?, "followsYou"?, "requested"?, "pro": { "team", "role" } | null }`. `name`,
`tag`, `icon`, `rank` and `puuid` are their main League account's only when they show it on their
profile; otherwise `name` is their Invade name, `tag` empty, `icon` 29. A pro without an Invade
account is `pro:<slug>`. Times are epoch ms.

Per device and hour: 1,800 reads, 30 posts and deletions, 120 comments, 600 GGs, 200 follows and
answers, 60 blocks, 20 reports, 120 settings writes, 240 presence writes; 10 League matches a day.

### 15.1 Privacy (`GET`, `PUT /privacy`)

`{ "reach": "everyone" | "friends" | "none", "audience": "everyone" | "friends", "clips": true,
"bestGame": true, "promotions": true, "casual": false, "presence": true, "privateUntil": <ms> |
null, "approve": false }` (the defaults shown). `PUT` takes any of them and answers the whole
settings; one bad value changes nothing.

- `reach` caps everything the person puts in the feed, old items included, on every read: `none`
  keeps it to themselves, `friends` to friends (people they follow who follow them back),
  `everyone` lets each item's `audience` decide. `audience`: what a new post starts on.
- `clips` (their shared clips in the feed), `bestGame` (sittings), `promotions` (rank items) hide
  those kinds at once when off. `casual`: normals and ARAM join sittings from now on.
- `presence`: whoever their reach allows sees them in game (champion, queue, start; never the
  other players), unless `privateUntil` is in the future (36 hours at most).
- `approve`: a new follow of them is a request they answer (§15.5).

### 15.2 The feed

`GET /feed?tab=friends|recommended&filter=all|games|clips|ranks|posts&cursor=<next>` →
`{ "items": [<item>], "next": "<cursor>" | null }`, 20 a page.

- **Friends**: the newest items of the people the person follows (a friends-only item needs a
  friend), their own, and the pros they follow. Pages by cursor (time and id), never by offset.
- **Recommended**: items everyone may see (their author's reach is Everyone) from people the
  person does not follow, from the last three days, ranked by GGs and comments for their age,
  lifted a little for a champion the person plays, two of one author per page at most. The
  candidates are computed once a minute for everyone; the order per viewer is kept a minute.
  Each item says why (`reason`: `watched` a champion, `followed` by someone they follow,
  `climbing`, `patch`).
- `&since=<ms>` instead of a cursor: what came after (Friends; Recommended answers none), for
  "Show N new".

`GET /people/:id/items?cursor=` → one person's (or `pro:<slug>`'s) items as the viewer may see
them; `:id` may also be the API PUUID of a League account its owner shows (their profile in the
app). `GET /items/:id` → one item, 404 when it is not the viewer's to see.

An **item**: `{ "id", "kind", "at", "author", "audience", "reactions": { "gg", "mine", "faces":
[<person>], "comments" }, "comments": [<comment>] (the two newest conversations, two replies
each), "reason"?, … }` and, by `kind`:

| kind | fields |
| --- | --- |
| `post` | `text`, `mentions` [person], `clip` { `id`, `title`, `poster`, `preview`, `duration` (s), `champion`, `moment` { `label`, `on`, `at` (game s) }, `url`, `video`, `visibility` } \| null, `game` { `player`, `game` (the match row), `lp` } \| null |
| `sitting` | `with`, `games` (best first, 10 at most), `from`, `to`, `won`, `lp`, `best` { `score`, `champion` } |
| `rank` | `rank`, `from`, `peak`, `game` |
| `pro` | `game` { `matchId`, `champion`, `kills`, `deaths`, `assists`, `win`, `duration`, `queueId`, `opponent`, `rank`, `recent` } |
| `patch` | `move` { `champion`, `role`, `patch`, `before`, `from`, `to`, `winRate`, `previous`, `games`, `series` (the patch before, then this one), `ability`, `key`, `ranks` }; its author is Invade (`id: "invade"`) |
| `line`, `thread` | shapes the app reads; not made in this version |

`POST /items` `{ "text"?: 1 to 500, "audience"?, "mentions"?: [<account id>] (10 at most, people
the poster follows or is followed by; others are dropped), "clipId"?: <one of theirs online,
not private>, "game"?: { "matchId", "puuid": <one of their League accounts> } }` → 201, the item.
A clip already in the feed gets the words instead of a second item. `DELETE /items/:id` → 204
(its comments, GGs and notifications go too).

**Made by core** (never a Riot request): a **sitting** grows with each game the app uploads for
someone's League account (less than 45 minutes between two games; ranked games, normals and ARAM
too when `casual`); a **promotion** from an accepted LP change that moves up a division or tier
(never a demotion), `peak` when it is the highest seen; a followed **pro**'s newest solo queue
game (their page's stored games), once per six hours; a **patch move**, a champion that climbed
five places or more in its role since the patch before (Emerald+, the tier list's own cached
numbers, 1,000 games at least), five per patch, in Recommended only. A job runs every ten
minutes (production only).

### 15.3 GGs and comments

A thread is an item's, a clip's (`clip:<id>`: its comments and GGs live with the clip, the same on
its page; a shared clip's item answers with its clip's thread) or a game's.

- `GET /comments?item=<id | clip:id>` → `[<comment>]`: 200 conversations, oldest first, each
  with its newest 50 replies (`more`: how many others). A comment: `{ "id", "author", "text",
  "at", "gg", "mine", "champion" (what its writer played in that game), "owner" (the thread's
  author wrote it), "mentions", "replies": [<comment>], "more"? }`.
- `POST /comments` `{ "item", "text": 1 to 500, "parent"?: <a conversation, never a reply>,
  "mentions"?: [<id>] }` → 201, the comment. Without `mentions`, `@names` of people the writer
  follows or is followed by are found in the text. A clip keeps its comment rule (off, the game's
  players). `DELETE /comments/:id` → 204: its writer, or the thread's author.
- `POST /gg` `{ "item", "comment"?, "on": true | false }` → `{ "gg", "mine" }`. Never on one's own.
- `POST /reports` `{ "item", "comment"?, "reason", "note"? }` → 201 (409 `E_REPORT_EXISTS`):
  the same reports as §11.3, now also on items and their comments. A person is reported with
  `{ "person": <account id, or the API PUUID of a League account they show>, "reason", "note"? }`
  instead of `item` (their name, picture or what they do; never oneself, 403 `E_REPORT_OWN`;
  someone one blocked may still be reported): `target_kind = 'user'` for the team's dashboard.
- `GET /games/:matchId` → `{ "item", "comments", "players": [<person> & { "champion", "duo" }] }`:
  the post-game. Only people who played in that game (one of their League accounts) may read or
  write in it; `players` are the others on Invade who show that account.

### 15.4 Notifications

`GET /notifications?cursor=` → `{ "items": [{ "id", "kind": "gg" | "comment" | "reply" |
"mention" | "follow", "at", "read", "actors": [<person>], "others", "text", "target": { "kind":
"clip" | "game" | "post" | "comment", "item", "title", "poster", "champion", "kda" } | null }],
"next", "unread" }`, 30 lines a page; GGs on one thing are one line (three faces, and how many
others). `GET /notifications/unread` → `{ "count" }` (99 at most). `POST /notifications/read` →
204: everything until now is read. `POST /notifications/:id/read` → 204: that line alone is read
(a line of GGs: every GG of it); an id that is not the person's changes nothing. Never about one's own doing, never between people who
blocked each other, nothing from a suspended account or about what was taken down.

### 15.5 People

- `PUT`, `DELETE /follows/:id` (an account id or `pro:<slug>`) → 204. A person who approves new
  followers gets a request instead (`requested` on their card) and a `follow` notification;
  `PUT /requests/:id` accepts, `DELETE` declines.
- `PUT`, `DELETE /blocks/:id` → 204. A block ends follows and requests both ways; neither sees the
  other's posts, comments, presence or search results, nor follows, mentions or GGs the other.
  `GET /blocks` → `[<person>]`: the people the person blocked, newest first (500 at most), for
  their settings; the only place a blocked person still shows to them.
- `GET /people` → `{ "following", "followers", "requests", "playWith", "league" }`: rows are
  people with `plays` (three champions of their last ten games) and `last` (`game` with its
  start, else `idle` with their last game's end), both only when their reach lets the viewer see
  their games. `playWith`: people on Invade in the person's last 20 stored games (`why`:
  `together` or `against`, and how many).
- `GET /people/:id/card` → `{ "person", "followers", "following", "together" (games on the same
  side lately), "relation": "duo" | "regular" | null, "latest": { "text", "at" } | null }`. `:id`
  may also be the API PUUID of a League account its owner shows (another player's profile in the
  app); 404 when nobody shows it, or between people who blocked each other.
- `GET /people/:id/profile` (v1.12) → the person's Invade profile, as a visitor of
  `/u/<handle>` sees it (their own too, so it shows what others see); `:id` and 404 as the card's.
  `{ "id", "name", "handle", "url", "avatar", "backdrop", "bio", "links": [{ "kind", "handle",
  "url" }], "accent", "frame", "followers", "following", "accounts": [{ "puuid", "gameName",
  "tagLine", "platform", "profileIconId", "main", "rank" }] (the ones they show), "customised"
  (they changed what the profile puts forward), "blocks": [<block>] }`. Addresses are absolute. The
  blocks are what the owner puts forward, in their order, the first one leading; a block with
  nothing to show is not sent, and the app skips a `kind` it does not know:

  | kind | fields |
  | --- | --- |
  | `games` | none: the app lists the games it reads for the League profile it has open |
  | `pinned`, `clips` | `clips` [{ `id`, `title`, `url`, `poster`, `championId`, `durationMs`, `moment`, `views`, `gg`, `comments`, `at` }] |
  | `favorites` | `skins` [{ `id`, `name`, `championId`, `poster`, `url` }] |
  | `tierList` | `list`: the tier list they pinned, as §16 describes it |
  | `signature` | `champions` [{ `championId`, `name`, `games`, `wins` }] |
  | `champion` | `champion` { `championId`, `name`, `games`, `wins`, `note`, `splash` } |
  | `match` | `game` (a game of an account they show) |
  | `builds` | `builds` [{ `id`, `name`, `championId`, `url`, `items` }] |
  | `friends` | `people` [person] |
  | `season` | `season` { `points` [{ `at`, `value` }], `from`, `to` } |

  The owner edits it on the website: the app opens `/u/<handle>/edit`, which signs them in there
  first when needed. A core without this route answers 404:
  the app then shows the League profile alone.
- `GET /mentionable` → people the person follows or is followed by, with `relation`.

**League friends, matched once.** `POST /league-friends` `{ "friends": [{ "name", "tag",
"puuid"? }] }` (1,000 at most; `puuid` the client's own id, matched through the aliases the app
already proved, §3) → `{ "matched", "total", "onInvade": [<row>] }`. Only people who show that
League account on their profile are found. Core keeps who was found (Invade accounts) and how
many friends were sent; nothing about anyone else: not the list, not the misses.
`DELETE /league-friends` → 204 forgets it.

### 15.6 Search, the rail, presence, attachments

- `GET /search?q=` (2 to 64 characters) → `{ "people", "posts", "comments", "champions",
  "games", "total" }`, five of each: people by handle, name or shown Riot ID; posts and comments
  (words as prefixes) the searcher may see; champions by name with the searcher's own games and
  wins on them, and their three newest games on them.
- `GET /rail` → `{ "playing": [{ "person", "champion", "queueId", "since" }], "week":
  [{ "person", "rank", "lp" }] (LP since Monday 00:00 UTC, their main account's accepted Solo/Duo
  changes: who climbed, then who went down), "champions": [{ "champion", "who", "games" }] (the
  circle this week),
  "suggested": [<row>] (for someone who follows nobody) }`. Kept a minute per person; only people
  whose reach lets the viewer see their games.
- `PUT /presence` `{ "championId", "queueId", "since" }` when a game starts, `DELETE /presence`
  when it ends → 204. Kept three hours at most (Redis), and not at all while `presence` is off.
- `GET /my/clips`, `GET /my/games` → what a post can attach: the person's clips online (not
  private), their ten newest stored games. In `POST /items`, `game.puuid` may be left out: the
  League account of theirs that played it is found.
- `GET /clips?puuid=<api puuid>` → a League account's clips the viewer may watch, newest first
  (a profile's Clips): `[<clip> & { "matchId", "views", "gg", "comments", "mine", "at" }]`.
- `GET /clips/:id/thread` → `{ "comments", "gg", "mine" }`: a clip's page in the app (its
  comments carry `atMs`, the moment they name; `POST /comments` takes `atMs` on a clip).
  `PUT /clips/:id/audience` `{ "visibility": "everyone" | "friends" | "link" }` → 204: its owner
  only (404 for anyone else); the feed item follows.
- `GET /me` → the person, and `unread`.

### 15.7 Groups

A person names a **group** and adds League accounts to it by Riot ID: their friends', who need no
Invade account. A group is `private` (seen by its owner and by anyone who owns one of its League
accounts on Invade) or `public` (seen by anyone); neither the owner nor the viewer may have blocked
the other, and a suspended owner's groups are seen by nobody else. Only the owner changes a group;
for anyone else, changing it answers 404 as for a group they cannot see. 20 groups per person, 50
accounts per group (`maxMembers`), a name of 1 to 40 characters.

A **group** is `{ "id", "name", "visibility", "crest", "color", "owner": <person>, "mine",
"members" (how many), "maxMembers", "faces": [{ "puuid", "name", "tag", "icon" }] (its first five), "at" }`.
Its look: `crest` a League profile icon id (shown through `/cdn`), `color` one of `blue`, `green`,
`red`, `violet`, `amber`, `grey` (each app maps it to its own palette); either may be null.

- `GET /groups` → `{ "mine": [<group>], "public": [<group>] }`: the person's groups and the
  private ones they are in, then the public ones of others (50), newest first.
- `POST /groups` `{ "name", "visibility"?: "private", "crest"?, "color"? }` → 201, the group with
  its `ranking`. `PUT /groups/:id` `{ "name"?, "visibility"?, "crest"?, "color"? }` (null clears
  the look) → the group. `DELETE /groups/:id` → 204.
- `GET /groups/:id` → the group and its `ranking`: every member `{ "puuid", "name", "tag", "icon",
  "solo", "flex", "person": <person> | null (who shows that account), "addedAt" }`, each rank
  `{ "tier", "division", "lp", "wins", "losses" }` or null, ordered by Solo/Duo, then Flex, then
  name. Ranks older than ten minutes are asked from Riot first (a few seconds at most), and each
  member's recent games are asked in the background, at most every 15 minutes.
- `POST /groups/:id/members` `{ "gameName", "tagLine" }` → the group (404 `E_ACCOUNT_NOT_FOUND` for
  a Riot ID Riot does not know; one already in it changes nothing). `DELETE
  /groups/:id/members/:puuid` → the group.
- `GET /groups/:id/games?before=<ms>&player=<puuid>` → `{ "games": [{ "matchId", "at", "queueId", "players":
  [{ "puuid", "game" (the match row), "lp" }] }], "next": <ms> | null }`: the ranked games (Solo/Duo
  and Flex) of all the members that core stores, newest first, 20 a page, each game once with the
  members who played it. With `player` (one of the members, else 404), only the games that member
  played, still listing the other members who were in them.

- `PUT /groups/:id/webhook` `{ "url", "locale", "timeZone"? }` (owner): the group's Discord
  channel. `url` is a Discord webhook address (`https://discord.com/api/webhooks/<id>/<token>`,
  else 422); a test message is posted to it at once (422 when Discord does not know it). Kept
  encrypted, never sent back: the owner's `GET /groups/:id` carries `webhook: { "broken", "since",
  "games", "dayHour", "weekDay", "timeZone" } | null` instead (no one else's has the key).
  `locale` picks the posts' language (French for `fr…`, else English); `timeZone` (IANA, the
  app's) the recaps' hours (Paris without one). A first channel gets the games, the day's recap at
  23:00 and the week's on Monday; a replaced one keeps its choices.
- `PUT /groups/:id/webhook/posts` `{ "games"?, "dayHour"?, "weekDay"?, "timeZone"? }` (owner; 404
  without a webhook, 422 for a wrong value): what the channel gets. `games` true or false (each
  ranked game); `dayHour` 0 to 23 or null (the day's recap, §15.10); `weekDay` 0 (Sunday) to 6 or
  null (the week's, at 10:00); `timeZone` an IANA zone. Only the keys given change; a new hour or
  day counts from now (no recap at once for a time already past). The group back.
- `GET /groups/:id/webhook/preview?locale=` (owner, with or without a webhook) → `{ "game",
  "day", "week", "challenge" }`: the messages the channel would get now, as Discord gets them (`game`
  the last stored ranked game's, `challenge` the latest challenge's, null without one), in the channel's language (else `locale`'s).
- `DELETE /groups/:id/webhook` (owner): no channel any more. `POST /groups/:id/webhook/test`
  (owner): a test message again; the group back, `broken` when Discord no longer knows it, 502
  `E_UPSTREAM_BUSY` when Discord asks to wait.
- The posts: every 3 minutes core asks Riot for the recent games of the members of every group
  that has a working webhook (friends without Invade too), then posts each ranked game (Solo/Duo,
  Flex) started after the webhook was given, and within the last 6 hours, once to that channel:
  one embed per game, green for a win, red for a loss, grey for a remake, a line per member who
  played it (champion, lane, K/D/A, CS a minute, damage, vision, LP when their app told core),
  a link to the game on the site. A game core cannot read yet waits for the next round, Discord
  asking to wait stops that group's round, a webhook Discord no longer knows is marked broken.
  Production runs it; elsewhere `GROUP_WEBHOOKS_ENABLED=true`.
- **Invade's bot instead of a webhook.** `POST /groups/:id/discord/install` (owner; 503
  `E_DISCORD_UNAVAILABLE` when the bot is not set up) → `{ "url" }`: Discord's page that adds the
  bot to one of the owner's servers (scopes `identify bot`; view channels, send messages, embed
  links, attach files, read history). Its `state` is encrypted by core (the group and its owner,
  ten minutes) and starts with `grp.`; Discord sends the owner back to the sign-in's callback
  (`/auth/discord/callback`), which hands such a state to the group, not to the sign-in. The code
  is exchanged at once and the server is the one Discord's answer names, never the address's
  `guild_id`. The page says to go back to the app. The owner's `GET /groups/:id` then carries
  `discord: { "guildId", "guildName", "channelId", "channelName" } | null`.
  `GET /groups/:id/discord/channels` (owner; 404 without a server, or when the bot left it, which
  forgets it) → `{ "channels": [{ "id", "name" }] }`, the text and announcement channels in the
  server's order. `PUT /groups/:id/discord/channel` `{ "channelId", "locale", "timeZone"? }`
  (owner; 422 for a channel not in the server, or one the bot may not post in): the bot says hello
  there, and the group's posts go there from now on instead of any webhook (`webhook.via` is
  `bot`; the settings, preview, test and recaps above are the channel's either way; a first channel
  gets the same defaults). The bot's game posts add the first member's share card
  (`/og/match/…`) and, under it, a GG button and a link to the game. A GG counts once per Discord
  person and a second press takes it back; the button shows the count (`invade_group_gg`), only in
  the group's own channel. `DELETE /groups/:id/webhook` drops the server and its channel too. The
  bot is the sign-in's application: `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, with
  `DISCORD_BOT_TOKEN` of that same application, whose interactions come to
  `/api/desktop/discord/interactions`.

Per device and hour: 120 group changes (reads count with the community's), 20 webhook settings
and tests (each posts to Discord).

### 15.8 A group's feed

A group has its own feed, for its **insiders**: its owner and the people who own (on Invade) one
of its League accounts. They read it and post in it; anyone else gets 404, public group or not.
`GET /groups/:id` carries `insider: true | false` for the viewer.

- `GET /groups/:id/feed?cursor=` → `{ "items": [<item>], "next" }` (§15.2), newest first.
- `POST /items` with `"group": <id>` → 201, the item: a post (words, a clip of the person's, one
  of their games) in that group's feed only (404 when the person is not an insider). Its audience
  and `mentions` are ignored: the group is its audience, and no one outside is told. A clip
  shared in a group again changes that group's item; a private clip cannot be shared. A clip kept
  to friends that is shared in a group may be watched by its insiders (`clips/:id/media`).
- Its GGs and comments are the item's own (`item: <id>`), never the clip's public thread, and take
  no mentions. `DELETE /items/:id`: its author, or the group's owner.
- These items show nowhere else: not in the Friends or Recommended feeds, a profile's Posts,
  search or notifications of people outside the group.
- When the group has a working Discord webhook (§15.7), each post goes to that channel too: who,
  their words, the clip's poster and link, or the game's K/D/A.

### 15.9 A group's stats: duos and titles

`GET /groups/:id/stats?period=week|patch|season|all&queue=all|solo|flex&offset=<minutes>` (whoever
sees the group; 422 for another period or queue) → `{ "period", "queue", "since": <ms> | null,
"duos", "titles", "members", "hours", "lengths", "champions", "nemesis", "days", "stored",
"oldest" }`, counted on the ranked games of the members that core
stores (remakes left out). `week`: the last 7 days; `patch`: since the newest patch's first game;
`season`: since the season's start; `all`: every stored game. `stored` is how many games of the
members that is and `oldest` the first one's time: games core never fetched do not count.

- `duos`: `[{ "players": [<puuid>, <puuid>], "games", "wins", "last" }]`, each pair of members
  who played on the same side, best win rate first; pairs with fewer than 3 games come last.
- `titles`: `[{ "id", "players": [<puuid>], "value" }]`, each title to the one member who leads
  it, only past 5 games: `carry` (damage a minute), `butcher` (kills a game), `guardian` (assists),
  `feeder` (deaths), `unkillable` (fewest deaths), `farmer` (CS a minute), `seer` (vision a
  minute), `winner` and `blackcat` (best and worst win rate, 10 games), `hot` and `cursed`
  (longest win and loss streak, 4 or more), `nolife` (most games, 10), `insomniac` (games started
  between midnight and 6 a.m. at `offset` minutes from UTC, 3 or more), `onetrick` (share of one
  champion, 60 % of 8 games or more), `duo` (the two players of the best duo, 5 games, above 55 %).
- `members`: `[{ "puuid", "games", "wins", "kills", "deaths", "assists", "damage", "cs", "vision",
  "minutes", "kp" }]`, each member's sums over the period (the app divides), `kp` their kill
  participation (0 to 1, null without their team's kills).
- `hours`: 7 rows (Monday first) of 24 counts, the group's games (each once) by the viewer's
  weekday and hour.
- `lengths`: `[{ "puuid": <puuid> | null, "games": [6], "wins": [6] }]`, games and wins by length
  (under 20 minutes, 20 to 25, 25 to 30, 30 to 35, 35 to 40, 40 and more): the group first (null,
  each game once), then each member.
- `champions`: `[{ "championId", "games", "wins" }]`, the 18 champions the members played most.
- `nemesis`: the champion the group lost to most (8 games against it or more, under 45 %), or null.
- `days`: `[{ "puuid", "day": "YYYY-MM-DD", "games", "lp" }]`, each member's Solo/Duo games of the
  last 28 days by the viewer's day, `lp` the LP of those whose LP core accepted (null if none).

These figures count on the period's latest 4,000 rows (a member in a game is a row).

### 15.10 A group's recaps

A group with a working webhook (§15.7) gets its week in its Discord channel on its owner's weekday
(`weekDay`, Monday by default) from 10:00 in their time zone (Paris without one), once a week
whichever server runs the round (`invade_group.webhook_recap_at`), and only for a webhook given
before then. The recap covers the last 7 days of the members'
ranked games that core stores (remakes left out), ranks refreshed first: the games played, the
best player (best win rate, 5 games or more), the biggest climb (Solo/Duo LP won, tiers and
divisions counted, from the rank snapshots core keeps: the last one against the last one before
the week), the worst losing streak (3 or more), who played most, the group's most played champion
and its best duo (3 games or more). A week without games says so.

The day's recap goes at the owner's hour (`dayHour`, in their time zone; `invade_group.webhook_day_at`
the last one), once, not when core is more than 3 hours late, and only when the members played: it
covers the 24 hours before, ranks refreshed first. The player of the day (most Solo/Duo LP won,
else most wins over 2 games or more) is its title; then the game of the day (the one the most
members played together, the longest first), the worst losing streak (3 or more) and each member
who played with the day's LP and record, best first.

`POST /groups/:id/webhook/recap` `{ "kind"?: "week" | "day" }` (owner only; 404 without a webhook,
503 when Discord asks to wait) sends the week's (or the day's, even without games) now and answers
the group; it counts as that week's (or day's) recap.

### 15.11 A group's board

`GET /groups/:id/board?period=day|week|season&offset=<minutes>` (whoever sees the group; 422 for
another period or an `offset` beyond 14 hours) → `{ "period", "since", "evening", "members",
"events" }`, Solo/Duo only, from the games and the rank snapshots core stores (never Riot: the
group's page refreshes the ranks). `day`: since the viewer's midnight (`offset` their minutes from
UTC); `week`: the last 7 days (the default); `season`: since the season's start.

- `members`: one row per member, in the group's order: `{ "puuid", "gain" (LP won or lost over the
  period, tiers and divisions counted; null when unknown), "ladder", "ladderBefore" (their rank now
  and at `since` as LP from the bottom of Iron, null unknown), "games", "wins", "kills", "deaths",
  "assists" (over the period, remakes left out), "last": [true | false] (their last 10 Solo/Duo
  games this season, newest first), "championId", "role" (most played over the period, else in
  those last games) }`. The apps rank them and show the gaps from `ladder`.
- `events`: since last evening (`evening`, 18:00 the day before at `offset`), newest first:
  `{ "kind": "promoted" | "demoted", "puuid", "at", "tier", "division" }` (a new tier between two
  snapshots; no division from Master up), `{ "kind": "streak", "puuid", "at", "win", "count" }` (3
  or more wins or losses in a row, still going, the newest since then) and `{ "kind": "passed",
  "puuid", "at", "other" }` (below `other` on the ladder last evening, above now).

### 15.12 A group's SoloQ challenge

Its owner starts a challenge between members of the group: over some days, each player's Solo/Duo
LP won (Riot's LP, tiers and divisions counted, from the rank snapshots core keeps), alone or in
two teams. No points, no bets, no entry, no rating of Invade's own.

- `GET /groups/:id/challenge?offset=<minutes>` (whoever sees the group) → `{ "challenge": <c> |
  null }`, its latest one (a cancelled one left out).
- `POST /groups/:id/challenge?offset=` `{ "start", "end" ("YYYY-MM-DD", both days in, in
  "timeZone"), "timeZone", "maxGames" (1 to 500, null for no limit), "teams" (boolean), "teamA",
  "teamB" (names, 24 characters at most, with teams), "players": [{ "puuid", "team": "a" | "b" |
  null }] }` (owner; 422 for a day past, a start more than 31 days ahead, more than 62 days, fewer
  than two players, a player not a member, an empty team, or a challenge already going on) → 201,
  `{ "challenge" }`. It starts at once when its first day is today, the players' ranks asked of
  Riot first; else at that midnight. Teams are the app's to make.
- `DELETE /groups/:id/challenge` (owner; 404 without one going on or to come) calls it off →
  `{ "challenge" }`, the latest one left.

`<c>`: `{ "id", "status": "upcoming" | "live" | "done", "startsAt", "endsAt", "timeZone",
"maxGames", "teams": { "a": <t>, "b": <t> } | null, "evening", "ends", "players", "finished" }`,
`<t>` `{ "name", "gain", "today" }` (its players' LP won, and since `evening`, last evening at
`offset`). `ends`: each midnight after the start up to the end. `players`, best first: `{
"puuid", "name", "tag", "icon", "team", "gain", "today" (null without a rank), "from", "to"
({ "tier", "division", "lp" } | null), "played", "done", "championId", "days" }`. Only a
player's first `maxGames` Solo/Duo games started in the challenge count (remakes left out):
their LP is read from the last snapshot before the first one, to the last one before the next
game (or the end). `days`: their LP won by each of `ends` passed. `done`: all their games played.

In the group's Discord channel, when it takes challenges (`PUT …/webhook/posts { "challenge" }`,
on by default; `webhook.challenge`): a message as soon as the challenge is made; through Invade's
bot it is brought up to date every 30 minutes, with a "Notify me" button (`grp:ch:<id>`: the
presser, told only to them, gets the podium in a direct message, or no longer). 30 minutes after
the end, once, the ranks asked of Riot again: the podium (the first three, the others, the teams'
result) and those direct messages.

### 15.13 A group's pages on the site

`/community/<id>` (ranking, latest games, duos, titles, averages; `?period=day | week | season`) and
`/community/<id>/challenge`, for the people a link is sent to. Who sees them is the rule of
`GET /groups/:id`: anyone for a public group, signed in or not; its owner and its members for a
private one. Everyone else gets one 404, the same for a private group, an unknown id and an address
that is no id. The answer is never cached; what the pages show is, a minute to fifteen, and comes
from what core stores: a visitor never causes a call to Riot. The pages carry no account id, no
Discord id and nothing of the owner. Titles that tease (`feeder`, `blackcat`, `cursed`), demotions
and losing runs are told to members only. Public groups have link previews
(`/og/community/<id>.jpg`, `/og/community/<id>/challenge.jpg`); both pages are `noindex`.

## 16. Player tier lists

The champions a person says they play, in rows they name and order: their opinion, made on the
site or in the app. Nothing to do with the statistics of `/tier-list` and the app's Meta page.
Under `/api/desktop/player-tier-lists`, signed, for the Invade account the app is connected to
(§10: 403 `E_NOT_CONNECTED`, `E_ACCOUNT_SUSPENDED`). An app that gets a 404 on `GET /` talks to a
server older than this section: it hides the feature.

A list:

```json
{
  "id": "k3Vh0aQz9T",
  "name": "What I play",
  "role": "MID",
  "rows": [{ "name": "Main", "champions": [103, 61] }, { "name": "Learning", "champions": [] }],
  "visibility": "private",
  "pinned": false,
  "revision": 1,
  "createdAt": "2026-12-28T12:00:00.000Z",
  "updatedAt": "2026-12-28T12:00:00.000Z",
  "url": "https://invade.lol/u/ember/tierlist/k3Vh0aQz9T"
}
```

`role` is `TOP`, `JUNGLE`, `MID`, `ADC`, `SUPPORT` or null (every role). `visibility` is a clip's:
`everyone`, `friends` (they follow each other), `link` (whoever has the address; listed nowhere),
`private`. A new list is `private`. Champion ids are Riot's; the app keeps one it does not know (a
champion newer than its data) where it is.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /` | | `{ "lists": [<list>], "played": [<champion id>], "limits": { "lists", "rows", "name", "row" } }`: the account's lists, the pinned one first, then the newest changed; the champions the person plays, most played first (24 at most) |
| `GET /:id` | | the account's own list |
| `POST /` | `{ "key", "name", "role", "rows" }` | 201, the list. `key` is a UUID the app draws once per new list: the same create sent again answers the list it made |
| `PUT /:id` | `{ "revision", "name", "role", "rows" }` | the list, `revision` one higher |
| `PUT /:id/visibility` | `{ "visibility" }` | the list; `link` and `private` also unpin it |
| `PUT /:id/pin` | `{ "visibility"? }` | the list, pinned in place of the one before. Only `everyone` and `friends` can be pinned; `visibility` (one of the two) opens it in the same step |
| `DELETE /:id/pin` | | the list, off the profile |
| `DELETE /:id` | | 204 |
| `GET /pinned/:person` | | `{ "list": <pinned> or null }`. `:person` is an account id, or the API PUUID of a League account its owner shows (§15.5) |
| `POST /:id/report` | `{ "reason", "note"? }` | 201; as §15.3's reports: once each, never one's own |

**Limits.** 20 lists an account (422 `E_ACCOUNT_LIMIT`), 1 to 10 rows, 40 characters for a list's
name and 24 for a row's (one line, control and direction characters dropped), each champion once
in a list, known champions only: 422 `E_ACCOUNT_INVALID` otherwise. 503 `E_TRY_AGAIN` when the
server cannot read the champion list. 2400 saves an hour, 60 new lists.

**Two editors.** A save names the `revision` it was made from. When the list was saved somewhere
else since, nothing is written: 409 `E_TIER_LIST_CHANGED`. The app then reads the list again and
asks the person which one to keep; keeping theirs is a save over the revision just read. A save
that says what the list already says is always accepted, so one whose answer was lost can be sent
again. `visibility` and pins are not content and do not change `revision`.

**A pinned list**, ready to draw: up to four rows that hold champions, ten champions a row, with
the totals.

```json
{
  "id": "k3Vh0aQz9T",
  "name": "What I play",
  "role": "MID",
  "url": "https://invade.lol/u/ember/tierlist/k3Vh0aQz9T",
  "updatedAt": "2026-12-28T12:00:00.000Z",
  "total": 11,
  "rows": [{ "name": "Main", "total": 2, "champions": [{ "id": 103, "name": "Ahri" }] }]
}
```

Null when nothing is pinned, the list is empty, this person may not see it, either blocked the
other, its owner is suspended or the team took it down.

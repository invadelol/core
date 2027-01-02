# Draft advice

The desktop app shows which champions to pick in champ select. The advice is computed by a draft
server, a service of its own with one key for all its callers. The app never talks to it: it asks
core, and core asks the draft server with the key from its environment. So no app holds the key,
each computer is limited on its own, and the key can change without an app release.

Code: `app/services/desktop/draft_service.ts`, `app/controllers/desktop_draft_controller.ts`.

## Environment

| Variable                  | Default | What it sets                                                                    |
| ------------------------- | ------- | ------------------------------------------------------------------------------- |
| `DRAFT_API_URL`           | unset   | The draft server's address. Unset: every route below answers 503 `E_DRAFT_OFF`. |
| `DRAFT_API_TOKEN`         | unset   | Its key, sent as `Authorization: Bearer …`.                                     |
| `DRAFT_API_ENABLED`       | `true`  | `false` switches the routes off and keeps the two above.                        |
| `DRAFT_API_TIMEOUT_MS`    | `15000` | How long one call to the draft server may take.                                 |
| `DRAFT_API_CACHE_SECONDS` | `600`   | How long the champion list and the settings are kept in memory.                 |
| `DRAFT_API_ADVICE_LIMIT`  | `1500`  | Advices per device per hour.                                                    |
| `DRAFT_API_PLAYER_LIMIT`  | `30`    | History loads and refreshes per device per hour.                                |
| `DRAFT_API_READ_LIMIT`    | `1200`  | Other reads per device per hour.                                                |
| `DRAFT_API_IP_LIMIT`      | `6000`  | Calls of every kind per address per hour.                                       |

## Routes

All under `/api/desktop/draft`. Every route but `health` wants a registered device and a signed
request, like the other desktop routes (docs/desktop-sync.md §1). Bodies, queries and answers are
the draft server's own, field names included; core reads none of it and logs none of it.

| Route                                | Draft server route            | Limit                                 |
| ------------------------------------ | ----------------------------- | ------------------------------------- |
| `GET /health` (open)                 | `GET /api/sante`              | address; kept 5 s                     |
| `GET /champions`                     | `GET /api/champions`          | reads; kept `DRAFT_API_CACHE_SECONDS` |
| `GET /settings`                      | `GET /api/reglages`           | reads; kept `DRAFT_API_CACHE_SECONDS` |
| `POST /advice`                       | `POST /api/conseil`           | advices; body at most 256 KB          |
| `POST /lane`                         | `POST /api/lane`              | reads; body at most 256 KB            |
| `POST /learn`                        | `POST /api/apprendre`         | advices; body at most 4 KB            |
| `GET /player?riot_id=…&plateforme=…` | `GET /api/joueur`             | reads                                 |
| `POST /player`                       | `POST /api/joueur`            | history loads                         |
| `POST /player/refresh`               | `POST /api/joueur/rafraichir` | history loads                         |

A new field of the draft server's (in `/advice`, the bans, the worst answers and the mastery
slider) needs nothing here. A new route of its own does: until the draft server has it, the route
answers its 404.

## Errors

In the desktop routes' shape, `{ "errors": [{ "message", "code" }], "retryAfter"? }`:

| Status   | Code                  | When                                                                                                         |
| -------- | --------------------- | ------------------------------------------------------------------------------------------------------------ |
| 400, 404 | `E_DRAFT_REFUSED`     | The draft server refused the request (a draft it cannot read, an unknown player, no lane data). `message` is its own text. |
| 422      | `E_VALIDATION_ERROR`  | The body is not a JSON object, or a player has no Riot ID.                                                   |
| 429      | `E_RATE_LIMITED`      | A limit above is reached; `Retry-After` says when the hour ends.                                             |
| 502, 504 | `E_DRAFT_UNAVAILABLE` | The draft server gave no answer, a slow one, or one core cannot read.                                        |
| 503      | `E_DRAFT_UNAVAILABLE` | Its models are loading (about 30 s after it starts), or it refused core's key.                               |
| 503      | `E_DRAFT_OFF`         | Draft advice is switched off or not set up on this site.                                                     |

The draft server's 401 never reaches the app: a 401 on a desktop route means the device must
register again, and a refused key is core's problem, not the device's.

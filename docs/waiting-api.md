# Waiting API

Waiting is what Bourne has put in front of Justin: cards to answer, gates to press, and a tray of answers that is sent back to Bourne as a batch. Every endpoint needs `Authorization: Bearer <token>` (Justin's JWT) and answers `{ "success": true, "data": ..., "error": null }`; the examples below show `data`. Everything is scoped to the token's user: nobody sees or changes another user's items.

Cards and gates are addressed by an external id the caller chooses (`venue`, `gate-2026-11-01`): 1 to 64 characters of letters, digits and `. _ : -`. Every instant is UTC, an ISO string ending in `Z` with milliseconds.

All routes are under `/api/waiting`. Body fields are strict: an unknown field is a 400.

## X-Actor

Every write may send `X-Actor: bourne` or `X-Actor: justin`. It says who made the change and is stored as `updatedBy` and as the actor of a gate event. Without the header the actor is `justin`; any other value is a 400.

## The card object

```json
{
  "id": "venue",
  "title": "Pick a venue",
  "body": null,
  "area": "Events",
  "link": null,
  "weight": "week",
  "status": "open",
  "snoozedUntil": null,
  "createdAt": "2026-11-01T09:00:00.000Z",
  "updatedAt": "2026-11-01T09:00:00.000Z",
  "updatedBy": "bourne",
  "owner": "bourne",
  "dueDate": null,
  "dueTime": null,
  "timeZone": null,
  "placeId": null,
  "trigger": "none",
  "tags": []
}
```

| Field | Meaning |
| ----- | ------- |
| `owner` | `bourne` for cards Bourne puts in front of Justin, `justin` for Justin's own cards |
| `dueDate`, `dueTime` | `YYYY-MM-DD` and `HH:MM` in `timeZone`, or `null`; a time needs a date |
| `timeZone` | Justin's zone when a justin card was created, else `null` |
| `placeId` | one of Justin's places, or `null` |
| `trigger` | `none`, `arrive` or `leave` |
| `tags` | `[{ "id", "name" }]` sorted by name; the tags are the ones used by reminders, one set per user, names matched ignoring case |
| `title` | trimmed, 1 to 150 characters |
| `body` | up to 2000 characters, or `null` |
| `area` | up to 60 characters, or `null` |
| `link` | an http(s) link up to 500 characters, or `null` |
| `weight` | `urgent`, `week` or `whenever`; the list is ordered in that order, then oldest first |
| `status` | `open` until Justin answers it with Done or Reply |
| `snoozedUntil` | a card put off with Later is hidden until this instant |

## The gate object

```json
{
  "id": "g1",
  "title": "Plan the trip",
  "area": "Travel",
  "kind": "plan",
  "ahead": "Book flights",
  "ifNothing": "Keep the dates",
  "minWindowHours": 0,
  "openedAt": "2026-11-01T09:00:00.000Z",
  "closesAt": "2026-11-02T05:00:00.000Z",
  "status": "open",
  "outcome": null,
  "reason": null,
  "outcomeAt": null
}
```

| Field | Meaning |
| ----- | ------- |
| `title` | trimmed, 1 to 150 characters |
| `kind` | one of `game_plan`, `plan`, `problem_phase`, `content` |
| `ahead` | what happens if Justin says go, 1 to 1000 characters |
| `ifNothing` | what is assumed if he says nothing, 1 to 1000 characters |
| `minWindowHours` | whole hours, 0 to 168; the shortest time Justin gets to answer |
| `status` | `open` or `closed` |
| `outcome` | `null`, `green`, `held`, `rejected` or `assumed` |
| `reason` | why it was rejected, or `null` |
| `outcomeAt` | when the outcome was set; for `assumed` it equals `closesAt` |

### The close rule

When PUT gives no `closesAt`, the server picks one: the first 21:00 in Justin's time zone (set with `PUT /settings`, default `America/Los_Angeles`) that is later than the opening plus `minWindowHours`. A Sunday never qualifies; that day rolls to Monday. A `closesAt` you send must be in the future, or the answer is 422.

### Hold and assumed

A press of `hold` keeps the gate `open` with outcome `held`; a held gate is never assumed, and can be pressed again at any time. A gate that is still open with no outcome when `closesAt` passes becomes `closed` with outcome `assumed` and `outcomeAt` equal to `closesAt`. This happens on the caller's next request (and on a minute ticker), and logs an `assumed` event. Two hours before an unanswered gate closes, a `warning` event is logged once.

## The tray

Justin answers a card with Done or Reply. The answer goes into the tray as a line of text, and Bourne reads it from a batch:

| Kind | Tray line |
| ---- | --------- |
| done | `Done: venue "Pick a venue"` |
| reply | `Reply on venue "Pick a venue": Yes please` |

Lines can be undone until they are sent. The tray is sent as one batch, either by Justin (`POST /tray/send`, `sentBy: "justin"`) or automatically 30 minutes after the newest line (`sentBy: "auto"`). `autoSendAt` on `GET /api/waiting` says when. A batch is `{ "id": 7, "text": "<lines joined by newlines>", "lines": [ ...line ], "sentAt": "...", "sentBy": "justin", "receivedAt": null }`; a line is `{ "id", "cardId", "kind", "title", "replyText", "line", "createdAt" }`.

## Endpoints

### GET /api/waiting

Answers `{ "timeZone": "America/Los_Angeles", "gates": [ ...open gates, by closesAt ], "cards": [ ...open cards ], "tray": { "lines": [ ...line ], "autoSendAt": null, "lastBatch": null } }`. `lastBatch` is the newest batch sent, received or not, or `null` before the first send. A bad `X-Actor` gives 400.

```bash
curl -s https://planapp.example.com/api/waiting -H "Authorization: Bearer $TOKEN"
```

### PUT /api/waiting/settings

Body `{ "timeZone": "Asia/Seoul" }`, an IANA zone. Answers `{ "timeZone": "Asia/Seoul" }`.

```bash
curl -s -X PUT https://planapp.example.com/api/waiting/settings -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"timeZone":"Asia/Seoul"}'
```

### PUT /api/waiting/cards/:id

Body `{ title, weight, body?, area?, link? }`. Creates (201) or replaces (200). Answers `{ "card": ..., "created": true }`. 409 when Justin has already answered the card (it is in the tray, sent or done): nothing changes, so ask the new question under a new id. A card put off with Later is still open and is replaced.

```bash
curl -s -X PUT https://planapp.example.com/api/waiting/cards/venue -H "Authorization: Bearer $TOKEN" \
  -H "X-Actor: bourne" -H "Content-Type: application/json" \
  -d '{"title":"Pick a venue","area":"Events","weight":"week"}'
```

### DELETE /api/waiting/cards/:id

Answers `{ "id": "venue", "deleted": true }`; 404 when there is no such card.

```bash
curl -s -X DELETE https://planapp.example.com/api/waiting/cards/venue -H "Authorization: Bearer $TOKEN"
```

### POST /api/waiting/cards

Justin's own card. Body `{ title, dueDate?, dueTime?, placeId?, trigger?, tags? }`; `title` is 1 to 500 characters, `tags` is a list of names up to 32 characters. The card is `owner: "justin"` with the zone from `PUT /settings` (default `America/Los_Angeles`); tags are found or created by name. Answers 201 `{ "card": ... }`. A `placeId` that is not Justin's is 403.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/cards -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Water plants","dueDate":"2026-12-10","dueTime":"18:00","trigger":"arrive","tags":["Home"]}'
```

### PATCH /api/waiting/cards/:id

Justin cards only. Body with any of `title`, `dueDate`, `dueTime`, `placeId`, `trigger`, `tags`; `null` clears a date, time or place; clearing `dueDate` also clears `dueTime`, and a `dueTime` on a card with no date is 400. `tags` replaces the card's tags, and tags nothing uses any more are deleted. Answers `{ "card": ... }`. 404 for no such card, 409 for a Bourne card.

### POST /api/waiting/cards/:id/tags

Cards of either owner. Body `{ "name": "Home" }`. Answers `{ "card": ... }`: 201 when the tag was added, 200 when the card already had it. 404 when there is no such card.

### DELETE /api/waiting/cards/:id/tags/:tagId

Cards of either owner. Removes the tag from the card and deletes it if nothing else uses it. Answers `{ "card": ... }`; 404 when the card does not have that tag.

### POST /api/waiting/cards/:id/done

Empty body `{}`. On a Bourne card it puts a `Done:` line in the tray and takes the card off the list; answers `{ "trayLine": ... }`. On a justin card it closes the card quietly: no tray line, nothing in the tray, batches or `/feed`; answers `{ "card": ... }` with `status: "done"`. 409 when the card is not open.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/cards/venue/done -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{}'
```

### POST /api/waiting/cards/:id/reply

Body `{ "text": "Yes please" }`, 1 to 2000 characters. Same as done, with a `Reply on` line, on a card of either owner. Answers `{ "trayLine": ... }`; a reply on a justin card adds a tray line for Bourne and takes the card off the list. 409 when the card is not open.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/cards/venue/reply -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"text":"Yes please"}'
```

### POST /api/waiting/cards/:id/later

Body `{ "until": "2026-11-02T09:00:00.000Z" }`. Hides the card until then and sends nothing. Answers `{ "card": ... }`.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/cards/venue/later -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"until":"2026-11-02T09:00:00.000Z"}'
```

### DELETE /api/waiting/tray/:lineId

Undoes an unsent line and reopens its card. A card already done (for example a Track item past its deadline) is not reopened; only the line is removed. Answers `{ "id": 12, "deleted": true }`. 409 once the line was sent.

```bash
curl -s -X DELETE https://planapp.example.com/api/waiting/tray/12 -H "Authorization: Bearer $TOKEN"
```

### POST /api/waiting/tray/send

Empty body `{}`. Sends the tray now. Answers 201 `{ "batch": ... }`; 409 when the tray is empty.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/tray/send -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{}'
```

### POST /api/waiting/batches/:id/received

Empty body `{}`. Bourne calls it once it has read a batch. Answers `{ "batch": ... }` with `receivedAt` set.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/batches/7/received -H "Authorization: Bearer $TOKEN" \
  -H "X-Actor: bourne" -H "Content-Type: application/json" -d '{}'
```

### PUT /api/waiting/gates/:id

Body `{ title, kind, ahead, ifNothing, area?, minWindowHours?, closesAt? }`. A new gate answers 201 with a computed close (see the close rule) and logs `opened`. Sending an existing id again answers 200, updates the text and keeps `openedAt`, `closesAt` and the outcome; it logs `edited`. A `closesAt` that is not in the future is a 422. Answers `{ "gate": ... }`.

```bash
curl -s -X PUT https://planapp.example.com/api/waiting/gates/g1 -H "Authorization: Bearer $TOKEN" \
  -H "X-Actor: bourne" -H "Content-Type: application/json" \
  -d '{"title":"Plan the trip","kind":"plan","ahead":"Book flights","ifNothing":"Keep the dates","minWindowHours":24}'
```

### PATCH /api/waiting/gates/:id

Body with at least one of `title`, `ahead`, `ifNothing`, `closesAt`. Logs `edited`. A past `closesAt` is a 422. Answers `{ "gate": ... }`.

```bash
curl -s -X PATCH https://planapp.example.com/api/waiting/gates/g1 -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"closesAt":"2026-11-03T05:00:00.000Z"}'
```

### POST /api/waiting/gates/:id/close

Empty body `{}`. Closes the gate and leaves its outcome; logs `closed`. Answers `{ "gate": ... }`.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/gates/g1/close -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{}'
```

### POST /api/waiting/gates/:id/press

Body `{ "choice": "green" | "hold" | "reject", "reason"? }`. The press is saved at once. `green` and `reject` close the gate (outcomes `green`, `rejected`); `hold` leaves it open as `held`. `reject` needs a `reason` (1 to 500 characters) or the answer is 400. Logs `green`, `held` or `rejected`. Answers `{ "gate": ... }`.

A gate that is closed, or is past `closesAt` with no hold, answers 409 `gate_closed` and nothing is saved.

```bash
curl -s -X POST https://planapp.example.com/api/waiting/gates/g1/press -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"choice":"reject","reason":"Too costly"}'
```

### GET /api/waiting/feed?since=

Answers `{ "cursor": 41, "events": [ ...event ], "batches": [ ...batch ] }`. `events` are gate events with an id above `since` (default 0), oldest first. `batches` are every batch not yet marked received. An event is `{ "id", "gateId", "kind", "reason", "actor", "createdAt" }`; `kind` is one of `opened`, `edited`, `closed`, `green`, `held`, `rejected`, `warning`, `assumed`, and `actor` is `justin`, `bourne` or `server` for sweeps.

```bash
curl -s "https://planapp.example.com/api/waiting/feed?since=40" -H "Authorization: Bearer $TOKEN"
```

## The poll loop

Bourne keeps the `cursor` it last saw, starting at 0, and repeats:

1. `GET /api/waiting/feed?since=<cursor>`.
2. Handle each event, and store the returned `cursor` for the next call (it equals `since` when there are no events).
3. For each batch, act on its `lines`, then `POST /api/waiting/batches/:id/received`. Until then the batch is returned again on every poll, so a crash loses nothing.

Every request sweeps the caller first, so a poll also settles gates that passed their close time and sends a tray that sat for 30 minutes.

## Errors

Errors answer `{ "success": false, "data": null, "error": "<message>" }`.

| Status | When |
| ------ | ---- |
| 400 | invalid body, query, id or `X-Actor`; reject without a reason |
| 401 | missing, invalid or expired token, or an account that is not approved |
| 404 | no such card, gate, tray line or batch for this user |
| 409 | `gate_closed`: the gate is closed or past its close time unheld; card not open; card already answered on PUT (use a new id); line already sent; tray empty |
| 422 | `closesAt must be in the future` |
| 500 | server fault, with a generic message |

## Moving reminders to cards

Open reminders become Justin's own cards once, so the Reminders page can be retired later. Run it from the repo root against the database in `.env`:

```bash
node scripts/moveRemindersToCards.js --owner 1           # dry run: prints { "applied": false, "wouldMove": N }
node scripts/moveRemindersToCards.js --owner 1 --apply   # copies, prints { "applied": true, "cards": N, "tags": M }
```

Each open reminder becomes a `justin` card `r-<reminder id>` with its title, date, time, zone, alert, place, trigger, snooze and tags; done and dismissed reminders are skipped. The move is safe to rerun: reminders already copied add nothing. It never deletes or changes reminders or their tag links.

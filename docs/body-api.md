# Body API

> **Days count in the zone of the `X-Time-Zone` header (for example `America/Los_Angeles`). Without a valid header they count in UTC, the server's zone.**

Exercise cards, the entries logged on them, and the muscle areas they light. Every endpoint needs `Authorization: Bearer <token>` and answers `{ data: ... }`. Everything is scoped to the token's user.

## Headers

| Header | Meaning |
| ------ | ------- |
| `Authorization` | `Bearer <token>`, required on every request |
| `X-Time-Zone` | decides what "today" is for `today`, `daysSince`, brightness, the default date of an entry and the future-date check. Send it on every request |
| `X-Actor` | who is logging: `justin` (the default) or `bourne`. Any other value gives 400. Read by `POST /api/body/cards/:id/entries` |

## Area keys

The 17 muscle areas, in the order `GET /api/body` returns them:

| Key | Name | Key | Name |
| --- | ---- | --- | ---- |
| `trapezius` | Trapezius | `obliques` | Obliques |
| `upper-back` | Upper back | `adductors` | Adductors |
| `lower-back` | Lower back | `abductors` | Abductors |
| `chest` | Chest | `hamstrings` | Hamstrings |
| `biceps` | Biceps | `quads` | Quads |
| `triceps` | Triceps | `calves` | Calves |
| `forearms` | Forearms | `glutes` | Glutes |
| `back-shoulders` | Back shoulders | `abs` | Abs |
| `front-shoulders` | Front shoulders | | |

## Measures

What an entry's `amount` counts: `reps`, `feet`, `steps` or `seconds`. A card has one measure, and each entry copies it when logged. Changing the card's measure leaves old entries as they were.

## Brightness

Each area has a `level` from 0 (grey) to 1, computed on every response and never stored. For each card that works the area and has an entry, count the days from its latest entry to today:

- 0 to 2 days: full brightness.
- 2 to 10 days: fades evenly.
- 10 days or more: 0.

Full brightness is 1 for a `main` muscle and 0.5 for a `secondary` one. The area's `level` is the highest over its cards, and its `daysSince` and `lastDoneOn` come from the most recent. `daysSince` is never negative: an entry dated ahead of the caller's today counts as 0. An area with no entry has `level` 0 and `daysSince` and `lastDoneOn` `null`. Archived cards still light their areas. Changing a card's muscles relights the body from all its entries.

## The card object

```json
{
  "id": 4,
  "name": "Row",
  "measure": "reps",
  "main": ["upper-back"],
  "secondary": ["biceps"],
  "archivedAt": null,
  "daysSince": 2,
  "last": { "sets": 3, "amount": 10, "pounds": 25, "doneOn": "2026-10-29" }
}
```

`daysSince` counts from the latest entry in any measure, or is `null` if never done. It is never negative: an entry dated ahead of the caller's today counts as 0. `last` is the newest entry (latest `doneOn`, then newest) logged in the card's current measure, or `null`.

## The entry object

```json
{
  "id": 90,
  "cardId": 4,
  "cardName": "Row",
  "doneOn": "2026-10-29",
  "sets": 3,
  "amount": 10,
  "measure": "reps",
  "pounds": 25,
  "actor": "justin"
}
```

## Fields and limits

Unknown fields are refused.

| Card field | Type | Limit |
| ---------- | ---- | ----- |
| `name` | string | 1 to 100 characters after trimming; unique per user, archived cards included |
| `measure` | string | one of the measures |
| `main` | array | at least one area key |
| `secondary` | array | area keys, may be empty |

No area may appear twice across `main` and `secondary`. POST requires all four. PATCH needs at least one, and `main` and `secondary` are changed together.

| Entry field | Type | Limit |
| ----------- | ---- | ----- |
| `sets` | number | positive whole number, up to 4294967295; required on POST |
| `amount` | number | positive whole number, up to 4294967295; required on POST |
| `pounds` | number or null | 0 to 9999.99, stored to 2 places; optional, `null` clears it |
| `on` | string | `YYYY-MM-DD`, not after today; defaults to today on POST |

## Endpoints

### GET /api/body

Answers `{ "today": "YYYY-MM-DD", "areas": [ { "area", "name", "level", "daysSince", "lastDoneOn" } ], "cards": [ ...card ], "archived": [ ...card ] }`. `cards` are active and `archived` are archived, both sorted by name.

### POST /api/body/cards

Body `{ name, measure, main, secondary }`. Answers 201 with the card.

### POST /api/body/seed

No body. Creates the starter cards you do not already have, matched by starter key or by name ignoring case. Safe to repeat. Answers `{ "created": [ ...card ], "skipped": [ "name", ... ] }`.

### GET /api/body/cards/:id

Answers the card.

### PATCH /api/body/cards/:id

Body with any of `name`, `measure`, and `main` with `secondary`. Answers the card.

### POST /api/body/cards/:id/archive

No body. Answers the card. Archived cards cannot be logged on, but their history stays editable.

### POST /api/body/cards/:id/restore

No body. Answers the card.

### POST /api/body/cards/:id/entries

Body `{ sets, amount, pounds?, on? }`. `measure` is copied from the card and `actor` comes from `X-Actor`. Answers 201 with `{ "entry": ...entry, "card": ...card }`.

### GET /api/body/cards/:id/entries

Answers `{ "entries": [ ...entry ] }`, newest `doneOn` first, ties newest entry first.

### PATCH /api/body/cards/:id/entries/:entryId

Body with any of `sets`, `amount`, `pounds`, `on`; at least one is required. `measure` and `actor` cannot be changed. The entry must belong to the card in the path. Answers `{ "entry": ...entry, "card": ...card }`.

### DELETE /api/body/cards/:id/entries/:entryId

No body. Answers `{ "id": <entryId>, "card": ...card }`.

### GET /api/body/entries

Query `from` and `to`, both `YYYY-MM-DD` and both required, `from` not after `to`. Answers `{ "entries": [ ...entry ] }` done in that range, inclusive, newest first, archived cards included. It only reads.

## Errors

| Status | When |
| ------ | ---- |
| 400 | a field is missing, unknown, the wrong type or over its limit; a bad area or measure; a PATCH with no fields; a bad or future `on`; a missing, bad or reversed range; a bad `X-Actor`; a bad `:id` or `:entryId` |
| 401 | no or invalid token |
| 403 | the card belongs to another user |
| 404 | no such card, or no such entry under that card |
| 409 | a card name you already have (create or edit); logging on an archived card |

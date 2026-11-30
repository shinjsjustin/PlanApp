# Project overview API

The overview is one project's purpose, open blockers, notes and change log. Justin's page and Bourne both use it with the same JWT. Every endpoint needs `Authorization: Bearer <token>` and answers `{ data: ... }`. Everything is scoped to the token's user: another user's project answers 403 or 404.

All paths are under `/api/projects/:id`, where `:id` is the project's numeric id. Every instant is UTC, an ISO string ending in `Z` with milliseconds.

## X-Actor

Writes record who made them. Send `X-Actor: bourne` when Bourne writes. With no header the actor is `justin`. Any other value is 400 and nothing is written. The actor lands in `createdBy`, `updatedBy` and `actor` below, and on every change the write logs.

## Wire shapes

Blocker:

```json
{ "id": 4, "title": "Need API key", "detail": null, "createdAt": "2026-11-01T12:00:00.000Z", "createdBy": "bourne", "updatedAt": "2026-11-01T12:00:00.000Z" }
```

Note:

```json
{ "id": 7, "text": "Headline\nBody", "createdAt": "2026-11-01T12:00:00.000Z", "updatedAt": "2026-11-01T12:00:00.000Z", "updatedBy": "justin" }
```

Change:

```json
{ "id": 21, "kind": "blocker_added", "text": "Need API key", "actor": "bourne", "source": "planapp", "createdAt": "2026-11-01T12:00:00.000Z" }
```

`kind` is `blocker_added`, `blocker_cleared`, `note_saved` or `posted`. For the first three, `text` is the bare item name (the blocker title, or the note's first line) and `source` is `planapp`. A `posted` entry is one a caller wrote through `POST /changes`, and it carries the `source` the caller sent.

## Endpoints

The examples use `$BASE` for the server and `$TOKEN` for the JWT.

### GET /overview

Answers everything the page shows:

```json
{
  "purpose": "Ship the planner",
  "purposeUpdatedAt": "2026-11-01T12:00:00.000Z",
  "blockers": [ ...open blockers, oldest first ],
  "frontierSequenceId": 12,
  "latestNote": { ...note } ,
  "changes": [ ...newest 20 changes, newest first ]
}
```

`purpose` is `""` and `purposeUpdatedAt` is `null` until set. `latestNote` is `null` with no notes. `frontierSequenceId` is the newest dated sequence whose title starts with `Frontier` (for example `Frontier Nov 20`), or `null`.

```bash
curl -s "$BASE/api/projects/3/overview" -H "Authorization: Bearer $TOKEN"
```

### PUT /purpose

Body `{ "purpose": "..." }`, up to 2000 characters, empty allowed. Answers `{ "purpose": "...", "updatedAt": "..." }`.

```bash
curl -s -X PUT "$BASE/api/projects/3/purpose" \
  -H "Authorization: Bearer $TOKEN" -H "X-Actor: bourne" -H "Content-Type: application/json" \
  -d '{"purpose":"Ship the planner"}'
```

### POST /blockers

Body `{ "title": "...", "detail": null }`: `title` is trimmed, 1 to 80 characters; `detail` is up to 2000 characters or `null`. Answers 201 with the blocker and logs `blocker_added`.

```bash
curl -s -X POST "$BASE/api/projects/3/blockers" \
  -H "Authorization: Bearer $TOKEN" -H "X-Actor: bourne" -H "Content-Type: application/json" \
  -d '{"title":"Need API key","detail":null}'
```

### PATCH /blockers/:blockerId

Body has at least one of `title`, `detail`. Answers the blocker; logs nothing. A blocker of another project is 404.

```bash
curl -s -X PATCH "$BASE/api/projects/3/blockers/4" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"detail":"waiting on vendor"}'
```

### POST /blockers/:blockerId/clear

No body. Clears an open blocker, answers it, and logs `blocker_cleared`. A blocker that is already cleared, or in another project, is 404.

```bash
curl -s -X POST "$BASE/api/projects/3/blockers/4/clear" \
  -H "Authorization: Bearer $TOKEN" -H "X-Actor: bourne"
```

### GET /notes

Answers every note, most recently updated first.

```bash
curl -s "$BASE/api/projects/3/notes" -H "Authorization: Bearer $TOKEN"
```

### POST /notes

Body `{ "text": "..." }`, trimmed, 1 to 20000 characters. Answers 201 with the note and logs `note_saved` with the first line.

```bash
curl -s -X POST "$BASE/api/projects/3/notes" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"text":"Headline\nBody"}'
```

### PATCH /notes/:noteId

Body `{ "text": "..." }`, same rules. Answers the note and logs `note_saved`. A note of another project is 404.

```bash
curl -s -X PATCH "$BASE/api/projects/3/notes/7" \
  -H "Authorization: Bearer $TOKEN" -H "X-Actor: bourne" -H "Content-Type: application/json" \
  -d '{"text":"Edited headline"}'
```

### DELETE /notes/:noteId

No body. Answers `{ "id": 7 }`; logs nothing. A note of another project is 404.

```bash
curl -s -X DELETE "$BASE/api/projects/3/notes/7" -H "Authorization: Bearer $TOKEN"
```

### GET /changes?limit=

Answers changes newest first. `limit` is a whole number from 1 to 100, default 50.

```bash
curl -s "$BASE/api/projects/3/changes?limit=10" -H "Authorization: Bearer $TOKEN"
```

### POST /changes

Body `{ "text": "...", "source": "bourne-nightly" }`: `text` is trimmed, 1 to 300 characters; `source` is 1 to 40 characters of `a-z`, `0-9` and `-`, default `api`. Answers 201 with the change, kind `posted`, so every posted entry carries a source.

```bash
curl -s -X POST "$BASE/api/projects/3/changes" \
  -H "Authorization: Bearer $TOKEN" -H "X-Actor: bourne" -H "Content-Type: application/json" \
  -d '{"text":"Finished the import","source":"bourne-nightly"}'
```

## Errors

| Status | When |
| ------ | ---- |
| 400 | a bad project, blocker or note id; a body with a bad, missing or unknown field; an empty PATCH; a bad `limit`; an `X-Actor` other than `justin` or `bourne`. Nothing is written |
| 401 | no or invalid token |
| 403 or 404 | another user's project |
| 404 | a blocker or note that does not exist or belongs to another project; clearing a blocker that is already cleared |

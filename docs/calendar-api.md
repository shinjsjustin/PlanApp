# Calendar API

Days and notes. Every endpoint needs `Authorization: Bearer <token>` and answers `{ data: ... }`. Everything is scoped to the token's user. Send an `X-Time-Zone` header (an IANA zone name) so a new day is dated by the caller's local today.

## Rules

- Times are minutes from midnight (08:00 is 480, 14:00 is 840, 23:00 is 1380). Both `startMinutes` and `durationMinutes` are integers.
- Both must be a multiple of 5 (5-minute steps). `startMinutes` is 0 or more.
- `durationMinutes` is at least 15 and at most 1440.
- Notes may be at any time of day, but must end by midnight (`startMinutes + durationMinutes` at most 1440), and no more than 4 notes may overlap at once on a day.
- Rows already stored keep their minutes; nothing is migrated.

A broken rule answers 400 with a message.

## Objects

A day:

```json
{ "id": 7, "date": "2026-10-21", "position": 3, "createdAt": "...", "updatedAt": "..." }
```

A note:

```json
{ "id": 5, "dayId": 7, "text": "Last chance to deliver to Western Digital", "startMinutes": 840, "durationMinutes": 60 }
```

## GET /api/calendar

Answers `{ "days": [day, ...], "items": [] }`; `items` is always empty. Days that had no date are dated first.

## POST /api/calendar/days

Body: none (`{}`). Appends a day to the end of the strip, dated the last date + 1, or today when the strip is empty. Answers 201 with the day.

## Notes: /api/calendar/notes

### GET /api/calendar/notes

Answers `{ "notes": [note, ...] }` for every day.

### POST /api/calendar/notes

Body: `dayId`, `text`, `startMinutes`, `durationMinutes`, all required. `text` is trimmed, 1 to 500 characters. Answers 201 with the note.

### PATCH /api/calendar/notes/:id

Body: any of `dayId`, `text`, `startMinutes`, `durationMinutes`; at least one. Sending `dayId` moves the note to that day. The resulting note must still end by midnight and keep the day within 4 overlapping notes. Answers the updated note.

### DELETE /api/calendar/notes/:id

Answers `{ "id": 5 }`.

## Worked example

Add a note from 14:00 to 15:00 on day 7:

```
POST /api/calendar/notes
{ "dayId": 7, "text": "Last chance to deliver to Western Digital", "startMinutes": 840, "durationMinutes": 60 }
```

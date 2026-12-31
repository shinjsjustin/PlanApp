# Track API

Track turns a Frontier to-do into a dated Justin card on the Waiting page (a
mirror card) and back. Mounted at `/api/track` behind `isAuth`; answers use the
`{ success, data, error }` envelope. Every request first pops the caller's items
whose deadline is before today (in the owner's zone) back to the Tray. An
unanswered item's card is deleted. An answered one (Done or Reply waiting in the
Waiting tray, or already sent) is closed instead, and its lines are kept: an
unsent line is still sent and a sent batch still reaches Bourne.

The owner's zone is `waiting_settings.time_zone`, else `America/Los_Angeles`.
Deadlines are `YYYY-MM-DD` date keys; today is allowed, earlier is not.

## Shapes

- Tray entry: `{ todoId, text, projectId, projectTitle, projectColor }`.
- Item: a tray entry plus `id` (the card's external id), `trackedAt` (ISO
  instant) and `dueDate`.

## Endpoints

- `GET /api/track` answers `{ today, tray, items }`. `tray` holds open Frontier
  to-dos (own, then linked) with no live mirror; `items` are live mirrors by
  deadline.
- `POST /api/track/items` with `{ todoId, deadline }` answers 201 `{ item }`. The
  card is titled with the to-do text and tagged with the project title cut to 32
  characters. 400 for a past deadline; 404 for a to-do that is missing or not
  yours; 409 for a complete, non-Frontier or already tracked to-do.
- `PATCH /api/track/items/:id` with `{ deadline }` answers `{ item }` with the
  new `dueDate`; `trackedAt` is unchanged. 400 past deadline; 404 unknown item.
- `DELETE /api/track/items/:id` answers `{ id, deleted: true }`. The card is
  removed and the to-do is back in the Tray, unticked. 404 unknown item.
- `POST /api/track/items/:id/done` with `{}` answers `{ item }`. It ticks the
  to-do, logs `todo_done` on the project and closes the card. 404 unknown item.

An item id that is not a live mirror of the caller's (another owner's, closed, or
a plain card) answers 404.

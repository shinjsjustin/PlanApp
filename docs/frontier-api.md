# Frontier API

Every project has exactly one built-in Frontier sequence.

- `POST /api/projects` creates it, titled `Frontier`, at the end of the project's
  first layer, in the same transaction as the project.
- Sequences carry `isFrontier` (boolean). It is true only for the Frontier, and
  `GET /api/projects/:id` includes it on each sequence.
- It can be moved, renamed and folded like any sequence.

## Linking to-dos

A to-do can be linked into the Frontier without moving it: one row, so ticking or
editing it changes both places. `todos.frontier_position` (`frontierPosition` in
the API) is its place among the project's linked to-dos, dense 0..n-1, null when
unlinked.

- `PUT /api/todos/:id/frontier` with body `{"position": n}` links the to-do at
  `n`, or repositions it if already linked. Answers 200 with the to-do. 400 for a
  bad or out-of-range position, or for a to-do already filed in the Frontier
  sequence. 404 for a to-do that is missing or not yours. 409 when the project
  has no Frontier.
- `DELETE /api/todos/:id/frontier` unlinks it and closes the gap. Answers 200
  with the to-do; unlinking an unlinked to-do changes nothing.
- Deleting a linked to-do, or moving it into the Frontier sequence, also unlinks
  it and closes the gap.

## 409 responses

- `DELETE /api/sequences/:id` on the Frontier answers 409 and leaves it.
- `DELETE /api/layers/:id` on the layer currently holding the Frontier answers
  409 before anything is removed, so the layer's other sequences stay too.
  Move the Frontier to another layer first to delete the layer.

Other sequences and layers delete as before.

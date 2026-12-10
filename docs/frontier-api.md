# Frontier API

Every project has exactly one built-in Frontier sequence.

- `POST /api/projects` creates it, titled `Frontier`, at the end of the project's
  first layer, in the same transaction as the project.
- Sequences carry `isFrontier` (boolean). It is true only for the Frontier, and
  `GET /api/projects/:id` includes it on each sequence.
- It can be moved, renamed and folded like any sequence.

## 409 responses

- `DELETE /api/sequences/:id` on the Frontier answers 409 and leaves it.
- `DELETE /api/layers/:id` on the layer currently holding the Frontier answers
  409 before anything is removed, so the layer's other sequences stay too.
  Move the Frontier to another layer first to delete the layer.

Other sequences and layers delete as before.

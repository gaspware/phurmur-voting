# Voting

An extension for Phurmur. What it can use is in docs/EXTENSIONS.md of gaspware/phurmur.

- `npm test` runs the tests inside a copy of Phurmur in `../phurmur` or `PHURMUR_DIR`.
- Every text needs a translation in `languages/` (a test checks).
- Check permissions in every route, also `section.view`, and answer `null` when they fail.
- If the API lacks something, add it to Phurmur rather than working around it.
- Never edit a migration that has been released.

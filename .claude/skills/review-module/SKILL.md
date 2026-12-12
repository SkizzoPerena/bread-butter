---
name: review-module
description: Review whole files or folders in full (not a diff) for correctness bugs and list numbered findings without editing; use for scheduled module sweeps.
argument-hint: <paths...>
---

Review these paths in full, as they are now: $ARGUMENTS

This is a whole-module sweep, not a diff review. Do not call /code-review or look at git diffs: read every file under each path yourself. Expand globs and folders.

1. Read the repo's CLAUDE.md and ARCHITECTURE.md (or README) first, if they exist, and treat their rules as part of the review.
2. Read every file under the paths. Follow calls into other files when you need to in order to judge correctness, but only report problems that live in the listed paths or are caused by them.
3. Look for correctness bugs: wrong logic, unhandled errors, missing auth or ownership checks, race conditions, stale cache reads, wrong money or date math, broken edge cases (empty, null, deleted, cancelled), and anything that breaks the repo's written rules. Skip style and cleanup ideas; those belong to /simplify-module.
4. Report a numbered list, most serious first. For each finding give: severity (high, medium or low), file:line, what goes wrong and when, and a suggested fix. Say plainly when you are unsure. If you find nothing, say so.
5. Do not edit any file. Stop after the list and wait.

When the user then says which findings to fix (for example "fix 1, 3 and 4" or "fix all"): fix only those, add or update a test for each fix that fails without it (follow the repo's test conventions, such as QAT tests next to the module's existing tests), run the affected tests, and report what changed and the test results.

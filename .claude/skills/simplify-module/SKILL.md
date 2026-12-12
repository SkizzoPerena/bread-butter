---
name: simplify-module
description: Clean up whole files or folders in full (not a diff) for reuse, simplification and efficiency without changing behavior, then run lint and tests.
argument-hint: <paths...>
---

Clean up these paths in full, as they are now: $ARGUMENTS

This is a whole-module pass, not a diff pass. Do not call /simplify: read every file under each path yourself. Expand globs and folders.

1. Read the repo's CLAUDE.md and ARCHITECTURE.md (or README) first, if they exist, and follow their layering and conventions.
2. Read every file under the paths and look for:
   - DRY (don't repeat yourself): logic, queries, validation or markup repeated in two or more places, and code that redoes what an existing helper, composable, util or service elsewhere in the repo already does. Reuse the existing one, or pull the repeat into one shared function when it appears three or more times. Don't merge code that only looks alike but means different things.
   - KISS (keep it simple): dead code, unused exports and imports, needless indirection or wrappers, abstractions with one caller, deep nesting that early returns would flatten, clever one-liners that are hard to read, over-long functions.
   - Efficiency: repeated queries or fetches, work inside loops that could be done once, data loaded and never used.
   Leave structural redesigns (splitting classes or modules, new interfaces, moving responsibilities between layers) to /clean-module.
3. Apply the cleanups. Do not change behavior, public APIs or response shapes. If a cleanup would change behavior, list it instead of making it. If you notice a bug, list it at the end; don't fix it here.
4. Run the repo's lint (and typecheck, if it has one) and the tests that cover the files you changed. Fix anything your edits broke.
5. Report what you changed, grouped by file, plus anything you left alone and why.

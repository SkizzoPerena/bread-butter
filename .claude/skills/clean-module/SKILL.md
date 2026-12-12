---
name: clean-module
description: Check whole files or folders (not a diff) against SOLID design principles and list numbered refactor proposals without editing, fix only the ones the user picks, with tests.
argument-hint: <paths...>
---


Check these paths in full, as they are now, against SOLID design principles: $ARGUMENTS

This is a whole-module design review, not a diff review. Read every file under each path yourself. Expand globs and folders. Small DRY and KISS cleanups belong to /simplify-module and bugs belong to /review-module; mention them only in one line at the end.

Read the repo's CLAUDE.md and ARCHITECTURE.md (or README) first, if they exist. The repo's own layering rules win over textbook SOLID: never propose a change that breaks them.
Read every file under the paths, and the files they depend on as needed, and look for:
Single responsibility: a file, function, component or service that does several unrelated jobs (for example data access, business rules and response shaping in one place, or a page component that also owns API calls, state and formatting).
Open/closed: long if/else or switch chains on a type or status that every new case must edit, where a lookup table or strategy map would let new cases be added without touching old code.
Liskov substitution: variants or implementations that can't stand in for each other (an override that throws, ignores arguments or returns a different shape).
Interface segregation: functions, props or options objects that force callers to pass or know about things they don't use.
Dependency inversion: business logic that reaches directly into infrastructure (database models, Redis, HTTP, third-party SDKs) instead of going through the repo's repository, service or composable layer, making it hard to test.
Only propose a change when it clearly pays off for this codebase: less coupling, easier testing, or fewer places to edit for likely changes. Do not propose abstractions for their own sake, or interfaces with a single implementation and no test need. Keep it simple wins over SOLID-for-show.
Report a numbered list, biggest payoff first. For each: principle, file:line (or files), the problem in one or two sentences, the proposed refactor, its risk (low, medium or high) and which tests cover it. If the code is fine, say so.
Do not edit any file. Stop after the list and wait.
When the user then says which items to do (for example "do 1 and 3" or "do all"): make those refactors one at a time without changing behavior. Before each, make sure tests cover the behavior being moved; add tests first if they don't. Run lint (and typecheck, if the repo has one) and the affected tests after each refactor, and stop to report if anything fails. Finish with a summary of what moved where and the test results.


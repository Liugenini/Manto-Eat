<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Development Rules

- The user is a non-programmer.
  Explain changes in concise Chinese.

- Prefer the simplest maintainable solution,
  not the fewest lines of code.

- Reuse existing components and utilities.
  Avoid duplicate logic and dependencies.

- Change only files related to the request.

- Preserve existing functionality, UI,
  and calculation rules unless requested.

- Never rewrite large sections unnecessarily.

- For small tasks, inspect only relevant files
  and run targeted checks.

- Do not run full-project audits or refactors
  unless requested.

- Ensure a Git checkpoint exists before risky
  changes. Do not commit without approval.

- After coding, briefly report:
  1. What changed
  2. Which files changed
  3. Test results
  4. Risks
  5. What the user should verify

- Do not claim tests passed unless they ran.
- Never sacrifice correctness to shorten code.

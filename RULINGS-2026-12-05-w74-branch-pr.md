# Rulings — 5 December 2026: branch-scoped draft PRs from the cloud session

**Scope:** one owner decision given in chat on 5 December 2026 and confirmed by Babin as his own ruling. It makes one exception to W74 (26 October 2026: a Claude cloud chat session is read-only on GitHub), for one branch only. W74 is not amended for the repository.

---

## R-05.22 — Draft PRs from the cloud session, on `claude/loving-einstein-0p3ume` only

- **Owner's answer:** option 1 of the three offered: push, and open draft pull requests, from this session on this branch only. Babin confirmed in chat that this is his decision.
- **Reading:** W74 says a Claude cloud chat session never pushes, opens, closes or comments on pull requests. This ruling makes one exception: the branch `claude/loving-einstein-0p3ume`.
- **Allowed on that branch:**
  - push commits to `claude/loving-einstein-0p3ume`;
  - open a **draft** pull request from it into `main`;
  - subscribe to activity on that pull request.
- **Not allowed, even on that branch:**
  - merge, auto-merge or approve;
  - close or reopen a pull request;
  - comment or review unless Babin asks;
  - push to any other branch, force-push, or open a pull request from any other branch.
- **History:** commit `c4dd52e` (this file's sibling, `RULINGS-2026-12-05.md`) was pushed to this branch before this ruling was written, on Babin's instruction in chat.
- **Changes:** W74 is not amended. `CLAUDE.md` is not changed. The exception applies only to the branch named above.
- **Revert:** a dated ruling from Babin that withdraws the exception. Until then, it stands for this branch.

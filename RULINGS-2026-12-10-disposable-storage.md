# RULING 2026-12-10 — Windows disposable lane: storage isolation

**Owner choice:** option 1 from `docs/runbooks/WINDOWS_DISPOSABLE_REHEARSAL_REVIEW.md` (Volume and live integration decision): a dedicated disposable engine or isolated storage boundary, with independently demonstrated exclusive access and a fully reviewed destruction lifecycle.

**What this ruling settles:** the lane will not run on the existing shared Docker engine. Option 2 (supervised cleanup on the existing engine) is not chosen.

**What this ruling does NOT authorise:**
- starting Docker Desktop, or changing the Docker context, engine or storage settings;
- creating or provisioning the isolated engine;
- starting the disposable stack, running migrations, or touching any hosted database;
- deleting any Docker volume, container or network;
- enabling automatic volume deletion.

Each of those needs its own explicit owner approval, after the activation gates in the handoff runbook are met.

**Still open after this ruling:** the isolated engine does not exist yet; the lifecycle adapters remain un-integrated; seed provenance, egress proof and the operator's recovery receipt are unmet.

**Revert:** delete this file and the `Ruled` line in the 2026-12-10 PROGRESS entry.

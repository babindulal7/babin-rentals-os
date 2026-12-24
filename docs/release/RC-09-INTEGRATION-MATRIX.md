# RC-09 Integration Reconciliation Matrix

| Source | SHA | Included | Missing | Conflict | Action |
|---|---|---|---|---|---|
| `origin/main` | `343798ce5bebe90625313a14c686132bffc2e760` | Yes (`21718803`) | None | Resolved 23 files semantically | Merged (#681, #683, #684, #686) |
| `origin/integrate/release-rc-20261221` | `118714a0ee631f71142ce1672cd7e773ba5032e7` | Canonical branch | None | None | Pushed & verified |
| `PR #685` | `fd87b5ed1a5bda851a13170e80a7035cbfdaaa8d` | Yes (`165295fe`) | None | Resolved `0298`/`0300`/`0319` | Merged (`0328`, O-71/O-72) |
| `PR #678` (draft) | `79c012eb2a4425bd313a5186c2284b48e6fe4cc8` | Yes (`7d9a3d50` from `09d10e1a0`) | None | Resolved `QuickCreateDialog`, `roleTasks` | Cherry-picked |
| `PR #679` (draft) | `e493026332d135386aa6fa46f51196ed120c7ff2` | Yes (`e11cdc9d`, `c481ad57`) | None | Reconciled with `OS-030` | Cherry-picked & reconciled |
| `backup/local-wip-20261221` | `b90d89c36c2385c65c8198aef2d9a7e0efecc800` | `aa8b8bb02` (`0329`) included | 8 UI/script files | `0325` → `0329` | Preserved on backup branch |
| `PR #682` | `a98f0fb8cfbe1ccd4b9601b14a59523b4af52903` | Superseded by #685 | Pre-#666 excluded files | N/A | Recommend close (owner approval) |

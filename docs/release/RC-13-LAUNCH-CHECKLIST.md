# RC-13 Launch Checklist (Dec 31 Internal Trial)

- [x] Canonical integration branch consolidated (`integrate/release-rc-20261221`)
- [x] Mac Standard CI (`50787494281`), Windows PG17 (`50787507771`), Windows smoke (`50792433315`) PASS
- [x] Migration `0319` inline revert repaired (`6/6` PASS)
- [ ] Re-run `npm run gates` cleanly on final head (`37633951` `test:coverage` failed)
- [ ] Staging DB rehearsal & read-only schema comparison (blocked on `SUPABASE_ACCESS_TOKEN`)
- [ ] Isolated staging 9-role browser acceptance (blocked on staging credentials)
- [ ] Owner decisions (`O-69`, `O-78`–`O-81`, `R-1220.5`, PR #682 closure)
- [ ] Final owner GO/NO-GO sign-off

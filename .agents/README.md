# .agents/

Skill packs for AI coding agents. **This folder is a tool convention: agents look for skills at
exactly `.agents/skills/`, so the path must stay where it is. Do not move or rename it.**

Each skill is a folder with a `SKILL.md` (a name, a one-line description, and instructions) and
sometimes helper scripts, data and references. An agent loads a skill when its description matches the task.

## What is in `skills/`

Eight skills (237 tracked files, not counting this README).

| Skill | Files | Purpose (from its `SKILL.md`) |
|---|---|---|
| `rentals-intelligence` | 65 | Babin-specific: plan and check cinema-equipment kits, quotes, compatibility, field safety, maintenance and fleet decisions from local planning data. |
| `ui-ux-pro-max` | 68 | General UI/UX design guidance for web, mobile and desktop. |
| `design` | 35 | Broad design skill: brand identity, tokens, UI styling, logos, presentations. |
| `design-system` | 27 | Token architecture and component specs. |
| `brand` | 18 | Brand voice, visual identity and messaging. |
| `ui-styling` | 16 | shadcn/ui, Radix and Tailwind styling. |
| `slides` | 6 | HTML presentations. |
| `banner-design` | 2 | Banners for social media, ads and print. |

Only `rentals-intelligence` is about this business. The other seven are generic design skills that
were added to the repo. A 4 Nov 2026 audit of the design skills (it counted 172 files and 7 design skills
then, before `rentals-intelligence` was added) found that none of them states a Babin product rule
(`../docs/audits/RULE_CONFLICT_AUDIT_2026-11-04.md`).

## Where the project rules are

A skill is not a source of product rules. Those are in [`../CLAUDE.md`](../CLAUDE.md),
[`../docs/PRODUCT_RULES.md`](../docs/PRODUCT_RULES.md), [`../AGENTS.md`](../AGENTS.md) and
[`../docs/AGENT_WORKFLOW.md`](../docs/AGENT_WORKFLOW.md).

`.agents/teamwork/` is git-ignored scratch space and is not part of the repo.

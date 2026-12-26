---
name: run-audits
description: Run user-requested Alchemy audits from Docs/Audits (either a named audit or all audits).
---

# Run Alchemy audits

[Docs/Audits/README.md](../../../Docs/Audits/README.md) owns the shared audit conventions; each guide under `Docs/Audits/` defines its own scope, evidence bar, and hard stops.

## Scoping

- Read `Docs/Audits/README.md` and the requested guide(s) so your checks match their criteria. "All audits" means every guide directly under `Docs/Audits/` except `README.md`.
- Stay focused on the requested audit(s) rather than expanding into uncited audits or unrelated cleanup. Zero confirmed findings is a good outcome—don't manufacture findings. Clear incidental issues you run into can still be fixed under normal repo conventions.

## Investigating and verifying

- See the [discovery and confirmation contract](../../../Docs/Audits/README.md#discover-and-confirm) for evidence and coverage guidance, and the [test value policy](../../../CONTRIBUTING.md#test-value-and-coverage-strategy) when adding or retiring tests.
- Check counterevidence and [intentional seams](../../../Docs/Audits/README.md#intentional-seams-do-not-collapse) before confirming a finding. Prioritize high-consequence defects (data loss, blocked flows, wrong outcomes) over cosmetic or style nits.
- Pick probes that directly answer the audit question; `npm run audit:all` is an optional sweep, not a prerequisite for every audit.
- Group connected findings by root cause and verify with the lightest check that matches the change.
- Don't edit audit guides to log run results—put reusable rationale in the canonical owner doc and keep only unresolved product choices in `Docs/Audits/README.md`.

## Handoff

Summarize findings fixed by audit, zero-finding audits, unresolved decisions, verification status, and any toolchain limitations. Be clear about what was inspected versus sampled.

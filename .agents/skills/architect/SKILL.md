---
name: architect
description: Guidance for designing new or structurally revised contracts across Alchemy feature boundaries, such as capability ports, store schemas, persistence contracts, and screen-controller props.
---

# Public-contract design

When a change introduces or reshapes a boundary across features, start by checking the relevant [architecture owner](../../../AGENTS.md#find-the-owner), the existing contract, and its consumers.

- **Prefer extending existing owners** when they fit the requirement; introduce a new boundary when a distinct consumer or invariant calls for it.
- **Keep types tight and consumer-driven**: express valid states and operations in TypeScript around how consumers actually read, write, and handle failure, avoiding speculative options or duplicate representations.
- **Respect persistence and transaction invariants**: see [MIGRATIONS.md](../../../src/features/alchemy/shared/storage/MIGRATIONS.md) for persisted data, and [command atomicity](../../../Docs/RUN_STATE.md#command-atomicity) / [transaction lifetime](../../../Docs/RUN_STATE.md#transaction-reads-and-lifetime) for run commands.
- **Clarify async ownership**: for asynchronous contracts, make completion, cancellation, and stale-callback ownership explicit.
- **Keep owners and consumers in sync** when a contract changes.

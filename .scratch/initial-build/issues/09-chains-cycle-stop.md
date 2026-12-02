# 09: Chains: any bot, cycle guard, Stop, lead-only UI

**What to build:** Work moves across the team. Any bot may hand a task onward, the lead can chain several hops without a numeric limit, an agent cannot receive the same task twice, and the owner can stop a chain. The lead thread stays the primary view: inline handoff statuses, one chain bar, and Open thread links.

**Blocked by:** 08 — Handoff: lead delegates with async result.

**Status:** ready-for-agent

- [ ] Every agent bot has the handoff tool; handoffs can continue past one hop.
- [ ] A task records the bots that have received it; a handoff to a bot already in that set is refused with a visible tool error and creates nothing.
- [ ] There is no handoff budget, depth limit, or cap UI. A task can visit each bot once.
- [ ] The lead thread shows inline status lines under each handoff and a chain bar with live activity, Stop, and Open thread links; no live chain rail.
- [ ] Stop prevents new handoffs. A running step finishes; its result is stored but not propagated.
- [ ] An agent thread shows its delegated tasks and progress when opened; the roster shows working, queued, waiting, and idle.
- [ ] A failed step stops that branch and leaves the rest of the chain running.
- [ ] Reload and restart preserve the chain and its outcomes.
- [ ] E2E tests run a multi-hop chain, provoke the repeat refusal, Stop a chain, isolate a failure, reload, and render the lead UI at 320px and 1280px.

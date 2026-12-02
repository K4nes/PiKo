# 07: Lead creates agent bots by tool

**What to build:** Asking Pi in chat to create a specialist produces a real agent bot. The lead calls its creation tool on an explicit request only; the new bot appears in the roster, gets its own thread, and is ready to talk to. Ordinary chat never spawns bots.

**Blocked by:** 04 — Agent roster and manual creation.

**Status:** ready-for-agent

- [ ] The lead has `create_agent`; other bots do not have it.
- [ ] An explicit request such as “create a Research agent for travel” results in one bot with the requested name, purpose, and instructions, and a tool card in the lead thread.
- [ ] A normal chat turn that does not ask for an agent creates nothing, even if the model mentions one.
- [ ] The created bot uses the app default model unless the request names an available model, and its model can be changed in Profile.
- [ ] The roster updates live and the new thread is immediately usable.
- [ ] Reload and restart preserve the created bot and its thread.
- [ ] E2E tests ask Pi to create a bot and assert the roster; a separate test proves an ordinary chat creates nothing.

# 04: Agent roster and manual creation

**What to build:** The owner can grow the team from the UI. The New agent overlay creates a persistent agent bot with a name, purpose, avatar tone, and model from the configured catalog. Each bot gets its own thread; the roster shows and switches between them.

**Blocked by:** 03 — Model settings: OpenRouter + Custom.

**Status:** ready-for-agent

- [ ] The roster lists Pi and every created bot with state and current task, and switching opens that bot's thread.
- [ ] The New agent overlay validates a name, stores purpose, avatar tone, and model, and creates the bot immediately.
- [ ] A new bot has an empty thread, an empty memory store, and the app default model unless another is chosen.
- [ ] Creating several bots is allowed; there is no cap and no cap control.
- [ ] Reload and restart preserve the roster and every thread.
- [ ] The roster and overlay render at 320px and 1280px; mobile uses a sheet or a single column, not a clipped sidebar.
- [ ] E2E tests create two bots, switch threads, check isolation, reload, and reject a blank name.

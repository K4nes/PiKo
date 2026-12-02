# 06: Per-agent memory and Memory screen

**What to build:** Every agent bot can remember and recall facts on its own. The owner can inspect and edit each bot's memory from its Memory tab and audit the whole team from a new Memory screen in Settings.

**Blocked by:** 04 — Agent roster and manual creation.

**Status:** ready-for-agent

- [ ] `remember` stores a fact for the calling agent with category, confidence, and timestamp; `recall` returns only that agent's facts.
- [ ] A fact stored by one bot is absent from another bot's recall and Memory tab.
- [ ] The agent Memory tab lists facts with search, edit, and delete; edits and deletes persist.
- [ ] Settings gains a Memory screen listing every bot with fact count and direct edit access.
- [ ] Reload and restart preserve all memory.
- [ ] Memory surfaces render at 320px and 1280px without clipping.
- [ ] E2E tests store and recall a fact in one bot, prove the other bot cannot recall it, edit and delete it, and reload.

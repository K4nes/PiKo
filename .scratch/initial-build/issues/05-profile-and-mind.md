# 05: Agent Profile and Mind

**What to build:** The owner can shape an existing agent bot. Profile edits the name, purpose, avatar, and model; Mind edits its instructions. The next turn uses the new identity and instructions, and the roster reflects the change.

**Blocked by:** 04 — Agent roster and manual creation.

**Status:** ready-for-agent

- [ ] Agent settings open from the roster or the thread header with Profile and Mind; no Skills tab.
- [ ] Profile saves name, purpose, avatar tone, and model, and the roster and thread header update immediately.
- [ ] Mind saves free-form instructions and the agent's next turn receives them in its system prompt.
- [ ] Validation rejects an empty name and an unavailable model without losing the draft.
- [ ] Changes persist across reload and restart.
- [ ] The tabs render at 320px and 1280px without clipping.
- [ ] E2E tests edit Profile and Mind, then a message replies in the edited voice; the roster and header update.

# 10: General settings

**What to build:** Settings gains General. The owner can rename the app, set the timezone used by the team, choose the start page, and reduce motion. The changes apply immediately and persist. The screen is web-appropriate: no launch-at-login or macOS rows.

**Blocked by:** 03 — Model settings: OpenRouter + Custom.

**Status:** ready-for-agent

- [ ] Settings shows General alongside Models as a real screen.
- [ ] App name updates the chrome and the agents' context immediately.
- [ ] Timezone changes the local time the agents see; a turn after the change reflects it.
- [ ] Start page selects the initial view after launch; the choice persists.
- [ ] Reduce motion disables the app's transitions.
- [ ] The device card reports build, runtime, and storage from the deployment, not a desktop OS.
- [ ] All fields persist across reload and restart; invalid values are refused.
- [ ] The screen renders at 320px and 1280px without clipping.
- [ ] E2E tests change each setting, assert its effect, reload, and check 320px.

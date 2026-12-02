# 11: Appearance settings

**What to build:** Settings gains Appearance. The owner can choose light, dark, or system mode and one of the designed theme families. The whole app switches immediately and the choice survives reload.

**Blocked by:** 03 — Model settings: OpenRouter + Custom.

**Status:** ready-for-agent

- [ ] Settings shows Appearance as a real screen with mode and family controls.
- [ ] Light, dark, and system change the app tokens immediately; system follows the OS setting.
- [ ] The designed theme families apply as token packs and are previewed in the gallery.
- [ ] A chosen mode and family persist across reload and restart.
- [ ] Contrast and focus styles remain legible in every shipped theme; text does not disappear against its surface.
- [ ] The screen and the rest of the app render at 320px and 1280px without clipping.
- [ ] E2E tests switch mode and family, assert the applied tokens, reload, and check both widths.

# 03: Model settings: OpenRouter + Custom

**What to build:** The Settings app appears with its first real screen, Models. The owner can connect OpenRouter or a Custom OpenAI-compatible endpoint, test the key, browse the model catalog, choose the app default, and have Pi answer on that model. Keys are encrypted and never returned.

**Blocked by:** 02 — Durable lead conversation.

**Status:** done

- [ ] The Settings shell and nav render with Models; later settings items appear only with their own screens.
- [ ] OpenRouter can be connected with a key; a test call reports success or a specific failure before saving.
- [ ] A Custom provider accepts a base URL and key, tests, and lists models from its OpenAI-compatible catalog.
- [ ] The default chat model is selectable from the catalog and persists; Pi's next turn uses it.
- [ ] Keys are sealed at rest, never included in a read response, and never logged.
- [ ] The Models screen renders at 320px and 1280px without clipping.
- [ ] E2E tests connect Custom, test a key, select the default model, and show OpenRouter's no-key error. Custom points at the local gateway, so no provider is mocked. OpenRouter's live connection needs a real key in production.

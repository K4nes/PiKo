# 02: Durable lead conversation

**What to build:** The app now has a real lead. Pi is seeded in the Companion DO, the roster shows Pi, and the lead thread sends and streams a reply. A reload or a Worker restart keeps the transcript and Pi's state.

**Blocked by:** 01 — Clean scaffold, access login, and app shell.

**Status:** ready-for-agent

- [ ] The Companion DO owns the lead's thread and memory namespace. Pi is seeded once with the app name.
- [ ] The roster shows Pi with a live state; the lead thread is the default view and can be sent a message.
- [ ] A reply streams into the thread; the composer is disabled while the turn runs and re-enabled when it ends.
- [ ] Reloading the SPA restores the transcript and roster. Restarting the DO resumes the same thread.
- [ ] The provider is read from a Worker secret until the Models screen exists; e2e points it at the local gateway.
- [ ] The thread and composer render at 320px and 1280px without clipping.
- [ ] E2E tests cover sending, streaming, reload persistence, and the 401 API response.

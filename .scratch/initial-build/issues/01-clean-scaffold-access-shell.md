# 01: Clean scaffold, access login, and app shell

**What to build:** Delete the current application and stand up a fresh Cloudflare Workers app from the Hono + React + Vite template. A person can sign in with Cloudflare Access or the local password, then land in the designed shell with the Page 1 visual system and responsive chrome. No chat, roster, or settings screens yet.

**Blocked by:** None (can start immediately).

**Status:** done

- [ ] Old application source, tests, build output, configuration, environment file, dependency directory, and data are deleted. No backup is made. `AGENTS.md`, `skills-lock.json`, `.agents/`, `.claude/`, `docs/agents/`, `.scratch/`, and `GLOSSARY.md` remain. A Git baseline exists.
- [ ] A fresh install builds, passes its checks, and runs on the Workers dev runtime. The app is deployable with a SQLite-backed Durable Object migration declared but no DO logic yet.
- [ ] Local development uses `AUTH_DEV_BYPASS=1`; production never sets it. Cloudflare Access is the only interactive login. An unauthenticated API request in Access mode returns 401.
- [ ] Access mode: a valid Cloudflare Access JWT is accepted and a missing or invalid one is rejected. `/login` renders the normal and denied states from the approved design and is reachable without app auth.
- [ ] The signed-in shell renders the Page 1 chrome and tokens with Geist and the 44px / 280px structure. It has no inert settings screens; the Settings entry is added with the first settings ticket.
- [ ] The shell renders at 320px, 390px, and 1280px without clipping or horizontal scroll.
- [ ] E2E tests cover the Access login page, the denied login page, and the shell at 320px and 1280px.

# 12: Deploy behind Access and run browser end-to-end

**What to build:** The app runs on Workers behind Cloudflare Access. A blocked account sees the denied page, an allowed account enters, and the full team flow works in a real browser: create a bot by asking Pi, chat, use memory, hand off, hit the cycle guard, stop a chain, and reload.

**Blocked by:** 05 — Agent Profile and Mind; 06 — Per-agent memory and Memory screen; 09 — Chains: any bot, cycle guard, Stop, lead-only UI; 10 — General settings; 11 — Appearance settings.

**Status:** ready-for-agent

- [ ] The Worker deploys with its Durable Object migration and secrets; the production URL serves the SPA and API.
- [ ] The Access application has a bypass for `/login`, the Cloudflare IdP with account-member restriction, and a block page redirect to `/login?denied=1`.
- [ ] An allowed Cloudflare account signs in and reaches the lead thread; a disallowed account sees denied and can try another.
- [ ] Direct origin access is closed or documented as required; API calls are rejected without a valid JWT.
- [ ] A Brave/OMP Tern session completes: create Research by asking Pi, switch to Research, store and recall a fact, hand off a task, force a repeat handoff to see the refusal, stop a chain, reload and confirm persistence.
- [ ] The same flow works at a 320px viewport for workspace and settings; 1280px remains intact.
- [ ] Local password mode still works for development.
- [ ] The production checks and the e2e suite pass; no e2e test is skipped.

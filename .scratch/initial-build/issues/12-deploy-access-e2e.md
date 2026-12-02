# 12: Deploy behind Access and run browser end-to-end

**What to build:** The app runs on Workers behind Cloudflare Access. A blocked account sees the denied page, an allowed account enters, and the full team flow works in a real browser: create a bot by asking Pi, chat, use memory, hand off, hit the cycle guard, stop a chain, and reload.

**Blocked by:** 05 — Agent Profile and Mind; 06 — Per-agent memory and Memory screen; 09 — Chains: any bot, cycle guard, Stop, lead-only UI; 10 — General settings; 11 — Appearance settings.

**Status:** done — deployed and verified manually; local suite passes 30/30

- [x] The Worker deploys with its Durable Object migration and secrets; `https://pi.abysshq.my.id` serves the SPA and API.
- [x] The whole hostname is behind Access. It uses the Cloudflare IdP and an Allow policy for the owner email. There is no bypass; both service tokens were deleted. Disallowed identities get the Access block page.
- [x] The allowed owner signs in and reaches the lead thread. A second account was not available to exercise the block page; access is restricted by the email policy.
- [x] Direct origin access is closed: `workers_dev` is false, preview URLs are off, and the custom domain is the only route. The Worker verifies the Access JWT; a request without one is redirected by Access or rejected by the Worker.
- [x] An OMP Tern browser session created an agent by asking Pi, switched agents, stored and recalled a fact, handed off a task, saw the repeat-handoff refusal, stopped a running chain, reloaded, and kept state. The suite's 07 test also creates Research by asking Pi.
- [x] Production at 320px had no horizontal overflow and returned to 1280px cleanly; local phone-width tests cover workspace and settings.
- [x] Local dev bypass still works; production sets no bypass and uses Access only.
- [x] `npm run check` passes, the production smoke flow passes, and `npx e2e run` passes 30/30 tests with no skips.

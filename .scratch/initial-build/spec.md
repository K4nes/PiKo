# Pi Companion v2 — initial build

Status: approved — tickets published.
Depends on: none.

## Problem Statement

The current app grew around one Node process and one conversation: a single Pi, a local SQLite harness, a password gate, and a warm, rounded visual system that no longer matches the Page 1 design. It has no persistent agent team, no automatic handoffs, and no path to run on Cloudflare.

The user wants a clean rebuild in this folder, from a Cloudflare template, following the designs already made. The roster should behave like a small company: a lead that can create persistent specialist bots on request, and bots that hand work to each other without the user relaying messages.

## Solution

Delete the current application code and scaffold a Workers app from Cloudflare's Hono + React + Vite template. Build the Page 1 workspace with a lead thread, agent roster, persistent agent threads, and automatic handoffs. Agents are uncapped and created only on explicit request. Chains have no numeric limit; a cycle guard and a Stop control are the guardrails. Settings ship as four screens: General, Models, Appearance, Memory. Each agent has Profile, Mind, and Memory tabs. Models come from OpenRouter or a Custom OpenAI-compatible endpoint, with app-wide keys.

## User Stories

1. As the owner, I want to sign in with the Cloudflare account that has access, so that no password is shared.
2. As a blocked user, I want a clear Access denied page, so that I know the account is not allowed and can try another.
3. As a developer, I want a local auth bypass, so that e2e and local work do not need Cloudflare Access.
4. As the owner, I want my access session to survive a reload, so that I do not sign in repeatedly.
5. As the owner, I want to sign out, so that a shared browser does not keep access.
6. As the owner, I want the origin to verify every API call, so that bypassing the UI does not bypass access.
7. As the owner, I want the workspace to open on Pi's thread, so that I can start talking immediately.
8. As the owner, I want a roster of every agent with its state and current task, so that I can see who is working.
9. As the owner, I want to switch to an agent's thread, so that I can read and continue its work.
10. As the owner, I want messages to stream, so that a slow model does not look frozen.
11. As the owner, I want to stop a running chain, so that I can interrupt expensive or wrong work.
12. As the owner, I want to ask Pi to create a specialist agent, so that I do not fill a form for every new role.
13. As the owner, I want a New agent overlay, so that I can create one directly when I know the details.
14. As the owner, I want to edit an agent's name, purpose, instructions, avatar, and model, so that its behaviour matches its role.
15. As the owner, I want no cap on how many agents I create, so that the team can grow to fit the work.
16. As the owner, I want Pi to decide when to hand work to a specialist, so that I do not relay messages between bots.
17. As the owner, I want a handoff card in the source thread, so that I can see who received what.
18. As the owner, I want the delegated task in the recipient's thread, so that its work has context.
19. As the owner, I want the result to return to the source thread, so that I see the outcome without hunting.
20. As an agent, I want to hand work to another agent, so that a chain can continue past one hop.
21. As the owner, I want an agent to appear at most once per task, so that two bots cannot loop a task forever.
22. As the owner, I want chains to run without a numeric handoff limit, so that a large team is not artificially cut off.
23. As the owner, I want Stop to prevent further handoffs, so that a chain cannot continue after I interrupt it.
24. As the owner, I want chains to continue while the tab is closed, so that background work is not tied to a page.
25. As the owner, I want the roster to update live, so that I can see working and queued agents.
26. As the owner, I want chain visibility in the lead thread only, so that the chat stays focused while agent threads remain inspectable.
27. As the owner, I want an agent failure to show an error and stop that branch, so that a broken step is visible and contained.
28. As the owner, I want each agent to handle one task at a time, with later handoffs queued, so that threads never interleave.
29. As an agent, I want to remember a fact, so that later turns can use it.
30. As an agent, I want to recall relevant facts, so that I do not repeat questions.
31. As the owner, I want to read, edit, and delete stored facts, so that I control what the team knows.
32. As the owner, I want memory isolated per agent, so that a specialist does not inherit another role's context.
33. As the owner, I want to edit an agent's Mind, so that I can change its instructions without recreating it.
34. As the owner, I want to add an OpenRouter key, so that models work immediately.
35. As the owner, I want to add a Custom base URL and key, so that any OpenAI-compatible endpoint works.
36. As the owner, I want to test a provider key, so that I know it works before saving.
37. As the owner, I want a default model for new agents, so that creation has a sane choice.
38. As the owner, I want each agent to choose from the configured models, so that roles can use different models.
39. As the owner, I want keys stored encrypted and never returned, so that they cannot leak through the UI.
40. As the owner, I want four settings screens, so that configuration is not scattered.
41. As the owner, I want to set app name, timezone, start page, and reduced motion, so that the app fits my context.
42. As the owner, I want light, dark, and system modes with the designed theme families, so that appearance follows the design.
43. As the owner, I want a memory index across agents, so that I can audit the whole team from one place.
44. As the owner, I want the workspace and settings to work from 320px up, so that the app is usable on a phone.
45. As the owner, I want the workspace to match the Page 1 design, so that the rebuilt app does not drift again.
46. As the owner, I want to start from an empty install, so that no stale schema or data survives the rebuild.
47. As the owner, I want the roster, threads, memory, settings, and tasks to survive a restart, so that the team is durable.
48. As the owner, I want a clear deployment path, so that the app runs on Workers with Access in front.

## Implementation Decisions

### Reset and scaffold

- Delete the application source, tests, build output, configuration, environment file, dependency directory, and data. The user chose no backup. Print the exact deletion list before running.
- Preserve agent tooling and planning artifacts: `AGENTS.md`, `skills-lock.json`, `.agents/`, `.claude/`, `docs/agents/`, `.scratch/`, `GLOSSARY.md`.
- Initialize Git before scaffolding so the rebuilt app has a baseline.
- Scaffold in place with Cloudflare's `vite-react-template`: Hono API, React SPA, Workers Assets, Cloudflare Vite plugin. Use npm.
- No migration of old data. Current data has no chat entries; it is abandoned.

### Runtime

- One Worker serves the SPA and `/api/*`. Production puts Access in front of the whole hostname; `/login` is a local-only SPA fallback, not a public production route.
- One SQLite-backed `CompanionDO` per install owns the roster, every agent thread and memory, tasks, settings, and encrypted keys. This is the single-writer boundary.
- Each agent bot is a runtime inside the DO with its own storage namespace and harness, sharing the DO's SQLite operation queue. A DO alarm resumes due work; the harness's wake callback arms the next alarm.
- pi-durable supplies the harness, storage, task, and memory primitives. pi-ai supplies the providers. Only Workers-safe entry points are used.
- Streaming is SSE for v1: initial state via HTTP, live updates via one stream, commands via POST. Reconnect refetches state. WebSocket is a later replacement, not a v1 requirement.
- No D1, KV, or R2 in v1. Attachments and backups are out of scope.

### Auth

- Production uses Cloudflare Access with the Cloudflare identity provider. The Worker verifies `cf-access-jwt-assertion` against the team JWKS and audience on every `/api/*` request.
- Production has no Access bypass. Unauthenticated visitors sign in through the Cloudflare identity provider at the edge. Disallowed identities see the Access block page and can retry with another account. `/login` is not reachable before Access.
- The designed login page remains the local fallback when auth is off or `AUTH_DEV_BYPASS=1`; it is not a production entry point.
- Local development uses `AUTH_DEV_BYPASS=1`, which authenticates a local owner only when Access is not configured. Production never sets it and always verifies Access.
- The SPA login page is local-only and renders the Access design for development.
- API authorization never trusts query parameters.

### Agents

- Seed one agent: Pi, the lead, with the app name and empty memory.
- Agent fields: id, name, purpose, instructions (Mind), avatar tone, model id, created timestamp, lead flag.
- The lead has `create_agent`; other agents do not. Creation is allowed only when the user explicitly asks for a new agent; the tool description and system prompt enforce that. The lead must not create agents proactively.
- The New agent overlay calls the same creation path with the same fields.
- No numeric roster cap and no cap UI. System limits (DO memory and storage) are the only ceiling.
- Agents cannot be deleted in v1.
- Each agent owns one continuous thread and one memory store. There is no shared transcript. A handoff carries only its instruction and the context the caller supplies.

### Chains and handoffs

- A task records id, origin agent, root request, visited agent ids, status, and stop flag.
- The `handoff` tool is available to every agent. It names a recipient, an instruction, and optional context. The recipient must not already appear in the task's visited set; a repeat is refused with a tool error.
- A valid handoff appends a labeled task message to the recipient's thread, marks the source card working or queued, and enqueues the recipient. The caller's turn can end; execution is asynchronous.
- The recipient's result returns to the caller as a handoff result card. The caller may continue or hand off again.
- Each agent processes one task at a time. Additional tasks queue for that agent; other agents continue in parallel.
- Cycle guard plus Stop are the only chain guardrails. There is no handoff budget, depth counter, or time cap.
- Stop sets the task's stop flag and prevents new handoffs. A running model step finishes; its result is stored but not propagated.
- A failed step writes an error card, marks that branch failed, and creates no further handoffs.
- Visibility is lead thread only: handoff and status cards in the source thread, one chain bar above the composer with Stop, and Open thread links. Agent threads show their tasks and progress when opened. No live chain rail.
- The roster shows working, waiting, queued, and idle states with the current task.

### Tools and memory

- v1 tools: `remember`, `recall`, `create_agent` (lead only), `handoff` (all agents).
- Memory is per agent: profile facts with category, confidence, and timestamps. Daily episodes, open loops, consolidation, web search, and attachments are deferred.
- Memory is editable and deletable from the agent's Memory tab and from the app-level Memory index.
- Mind is the agent's instruction block, editable, and injected into its system prompt.
- Tool calls and results persist in the transcript and render as tool cards.

### Models

- Supported providers: OpenRouter (fixed base URL) and Custom (OpenAI-compatible base URL). Direct OpenAI and Anthropic rows are hidden in v1; the design's Custom row is real.
- Keys are app-wide, sealed with a Worker secret, never returned to the client. A test call validates a key before save.
- Model catalogs are fetched from the provider and cached. The Models screen lists providers, connection state, models, and the default chat model.
- Each agent chooses its model from the configured catalog; new agents default to the app default.
- E2E uses the real local Custom endpoint; no provider is mocked.
- No consolidation model, spend tracking, or fallback keys.

### Settings and UI

- Four screens in the settings nav: General, Models, Appearance, Memory. Check-ins and Connected apps are hidden until their features exist.
- General: app name, timezone, start page, reduce motion. Language and launch-at-login are dropped (web app); the device card shows build, runtime, and storage, not macOS.
- Models: OpenRouter and Custom only.
- Appearance: light, dark, and system modes plus the designed theme families as token packs.
- Memory: all agents, their fact counts, and direct edit access.
- Agent settings: Profile, Mind, Memory. No Skills tab.
- Visual system follows Page 1: tokens, Geist, amber accent, dark surfaces. ui-sdk supplies behaviour for dialogs, fields, selects, switches, and buttons; the design supplies appearance.
- The Handoff Card pattern needs a status prop (working/queued/done) that the current Doop component lacks. The implementation's card supports all three.
- Responsive from 320px: desktop uses the 280px roster and 720px thread; mobile uses a single column with roster and thread as sheets. Below 320px is unsupported.
- The login page is self-contained HTML, matching the approved design.

### Data and contracts

- Conceptual records: agent, thread entry, memory fact, task, handoff, settings, provider connection.
- Core HTTP surface: health and auth mode; state; stream; send message; create and edit agent; stop chain; settings read/write; provider save/test; model catalog; login and logout.
- All writes are validated in the Worker and again at the DO boundary where they affect a task.
- The DO is only reachable through the Worker; no public DO stub.

### Deployment

- `wrangler` deployment with Workers Assets, a SQLite-backed DO migration, and secrets for the session key and key-encryption key.
- Cloudflare Access application: whole hostname behind Access; Cloudflare IdP; allow policy for the owner email; no bypass. Access's default block page; no redirect.
- A custom domain or workers.dev hostname is an operational choice at deploy time, not a code change.

## Testing Decisions

- E2E only. Do not add unit, component, or integration tests while building. The installed `e2e` project is the test runner; the old unit and component suite is deleted with the app.
- One seam: the running app. E2E tests drive the browser and the HTTP API through the Worker and the Companion DO; they never import app internals.
- Agent steps use the local OMP Magpie gateway at `http://127.0.0.1:3425/v1`, model `river/deepseek-ai/DeepSeek-V4.1-Flash-1017`, through `@ai-sdk/openai-compatible`. No Vercel Gateway key is required locally; CI can override the base URL and model.
- Each ticket adds its own e2e test: one behaviour, arrange-act-assert, every assertion at the end, and state owned by the test. Every test must pass alone by `file:line` and twice in a row.
- Provider keys use `secrets` handles and are never literals or reach model input. Local e2e uses the dev auth bypass; ticket 12 covers real Access identities.
- The rebuilt app keeps the same e2e project; ticket 01 updates its target URL and start command to the Workers dev server.
- Ticket 12 runs the same suite against production and the Brave/OMP Tern flow. No ticket creates a separate manual-only check.

## Out of Scope

- Daily check-ins, consolidation, push notifications, service-worker install, backups, usage and spend.
- Attachments, image input, R2 storage.
- Connected apps, MCP servers, web search, calendar and mail.
- Skills tab and tool permissions.
- Agent deletion, archiving, and transfer.
- Multi-user support and sharing.
- Per-agent provider keys.
- Numeric caps on agents, handoffs, depth, or concurrency beyond one active task per agent.
- The full-visibility chain rail (rejected in favour of lead-thread only).
- Onboarding interview.
- Import or migration of the old database and settings.

## Further Notes

- No numeric cap is deliberate. A long task can visit every agent once; with a large roster that can be expensive. Stop is the human control; the cycle guard is the loop control. This risk is accepted.
- One Companion DO is a v1 simplification. If roster size or concurrent work hits DO memory or single-writer limits, per-agent DOs are the next architecture.
- The Doop canvas is the visual source: Page 1 workspace (`DQjjWWCRd-`, lead-thread chain), settings frames, and login frames. The rejected full-visibility and cap frames were deleted.
- Access is edge configuration; the Worker also verifies the Access JWT. The custom `/login` is local-only and is not used in production.
- The reset is irreversible. No backup was requested.

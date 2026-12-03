# Glossary

- **Agent bot**: A persistent named participant with its own conversation, model, instructions, and memory. Not an ephemeral subagent.
- **Lead**: Pi, the default agent. May create agent bots and route work. Only the lead has the creation tool.
- **Roster**: The list of agent bots in the workspace. Uncapped; each bot is created on explicit request.
- **Thread**: One agent bot's persistent conversation. It is the Pi session recorded in `agent_sessions`; handoffs appear as labeled task entries in the recipient's transcript.
- **Task**: A unit of work with an id, root, origin, visited agents, status, and stop flag. The app's `tasks` table is the chain ledger and UI record. Inside Pi, a task is the durable state machine for a run or tool call that checkpoints each phase and resumes after a restart.
- **Handoff**: Moving a task from one agent bot to another through the handoff tool. The source gets a status card; the recipient gets a labeled task entry and a Pi submission keyed by the app task id.
- **Chain**: A task plus every handoff and agent run it causes.
- **Cycle guard**: An agent bot cannot receive the same task twice. There is no numeric cap on handoffs.
- **Stop**: The user control that aborts the running Pi tasks in a chain and prevents further handoffs. Nothing downstream starts.
- **Mind**: An agent bot's instructions and persona.
- **Memory**: An agent bot's stored facts. Separate for every bot; editable in settings.
- **Skills**: An agent bot's tools: `read`, `write`, `edit`, `bash`, `fetch_url`, `web_search`, `remember`, `recall`, `list_agents`, and `handoff`; the lead also has `create_agent`.
- **Settings app**: The four-screen surface: General, Models, Appearance, Memory.
- **Companion runtime**: The single Node process that owns the Hono API, the Pi Harness on `pi.sqlite`, the app database on `app.sqlite`, and per-agent workspaces.
- **Pi Harness**: Pi Durable's durable agent runtime: one open SQLite store plus the scheduler that commits transcript entries, runs model turns and tools, retries failures, and resumes interrupted work.
- **Session**: A Pi conversation. Every agent bot has exactly one, mapped by `agent_sessions`; its transcript, live run state, submissions, and Pi tasks live in `pi.sqlite`.
- **Submission**: An input admitted to a session and answered by a run. It is stored before work starts, can be waited on, and a repeated request id returns the original instead of admitting a second one.
- **Tool park**: A Pi tool call suspended durably on a signal or deadline. It holds no process while waiting; a restart or wake resumes it from its checkpoint.

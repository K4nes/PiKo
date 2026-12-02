# Glossary

- **Agent bot**: A persistent named participant with its own thread, model, instructions, and memory. Not an ephemeral subagent.
- **Lead**: Pi, the default agent. May create agent bots and route work. Only the lead has the creation tool.
- **Roster**: The list of agent bots in the workspace. Uncapped; each bot is created on explicit request.
- **Thread**: One agent bot's persistent conversation. Handoffs appear as labeled messages in the recipient's thread.
- **Task**: A unit of work with an id, origin, visited agents, status, and stop flag. A user request starts a task.
- **Handoff**: Moving a task from one agent bot to another through the handoff tool. The source gets a status card; the recipient gets a labeled message.
- **Chain**: A task plus every handoff and agent run it causes.
- **Cycle guard**: An agent bot cannot receive the same task twice. There is no numeric cap on handoffs.
- **Stop**: The user control that prevents further handoffs in a chain. The running step finishes; nothing downstream starts.
- **Mind**: An agent bot's instructions and persona.
- **Memory**: An agent bot's stored facts. Separate for every bot; editable in settings.
- **Skills**: An agent bot's tools. The tab is deferred; v1 ships memory, creation, and handoff tools.
- **Settings app**: The four-screen surface: General, Models, Appearance, Memory.
- **Companion DO**: The single SQLite-backed Durable Object that owns the roster, threads, tasks, settings, and keys.

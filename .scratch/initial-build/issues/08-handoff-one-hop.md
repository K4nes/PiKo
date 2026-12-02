# 08: Handoff: lead delegates with async result

**What to build:** Pi can hand a task to another bot without relaying. The recipient sees the task in its thread, runs it in the background, and returns a result to the lead thread. The owner sees working and queued cards while it runs.

**Blocked by:** 07 — Lead creates agent bots by tool.

**Status:** ready-for-agent

- [ ] A lead handoff creates a task with origin, recipient, instruction, context, and status, and appends a labeled task message to the recipient's thread.
- [ ] The source thread shows a handoff card that moves through working and done, or failed, without manual refresh.
- [ ] The recipient runs asynchronously; the lead's turn can finish first. Reload and restart preserve the task and result.
- [ ] The result returns to the source thread as a result card; the recipient's thread keeps its own record.
- [ ] A second handoff to an agent already busy queues behind its active task; other agents are unaffected.
- [ ] A failed recipient step shows an error card and marks that branch failed.
- [ ] E2E tests hand off a task, see working and queued states, receive the result, reload, and show a failed step.

import { useMemo, useState } from "react";
import type { MemoryFact } from "../shared/types";
import { deleteMemory, updateMemory } from "./api";

export function MemoryList({
  facts,
  onChanged,
  empty = "Nothing remembered yet.",
}: {
  facts: MemoryFact[];
  onChanged: () => void;
  empty?: string;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [category, setCategory] = useState("general");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return facts;
    return facts.filter((fact) => `${fact.category} ${fact.text}`.toLowerCase().includes(needle));
  }, [facts, query]);

  function startEdit(fact: MemoryFact) {
    setEditing(fact.id);
    setText(fact.text);
    setCategory(fact.category);
    setError(null);
  }

  async function save(id: string) {
    setBusy(true);
    setError(null);
    try {
      await updateMemory(id, { text, category });
      setEditing(null);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteMemory(id);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Delete failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="memory-list">
      <label className="memory-search">
        <span className="sr-only">Search memory</span>
        <input
          className="settings-input"
          aria-label="Search memory"
          placeholder="Search memory"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {filtered.length === 0 ? (
        <div className="empty-section">{query ? "No facts match that search." : empty}</div>
      ) : (
        filtered.map((fact) => (
          <div className="memory-fact" key={fact.id} data-testid="memory-fact">
            {editing === fact.id ? (
              <div className="memory-edit">
                <input
                  className="settings-input"
                  aria-label="Fact text"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                <input
                  className="settings-input"
                  aria-label="Fact category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                />
                <div className="memory-actions">
                  <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy}
                    onClick={() => void save(fact.id)}
                  >
                    Save fact
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="memory-text">{fact.text}</p>
                <div className="memory-meta">
                  <span>{fact.category}</span>
                  <span>{Math.round(fact.confidence * 100)}%</span>
                  <span>{new Date(fact.updatedAt).toLocaleDateString()}</span>
                  <span className="memory-spacer" />
                  <button
                    type="button"
                    className="tlink"
                    aria-label="Edit fact"
                    onClick={() => startEdit(fact)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="tlink danger"
                    aria-label="Delete fact"
                    disabled={busy}
                    onClick={() => void remove(fact.id)}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function MemoryIndex({
  agents,
  facts,
  onChanged,
}: {
  agents: { id: string; name: string }[];
  facts: MemoryFact[];
  onChanged: () => void;
}) {
  const [selected, setSelected] = useState<string>(agents[0]?.id ?? "");
  const selectedAgent = agents.find((agent) => agent.id === selected) ?? agents[0];
  const selectedFacts = selectedAgent
    ? facts.filter((fact) => fact.agentId === selectedAgent.id)
    : [];

  return (
    <div className="memory-index">
      <aside className="memory-agents" aria-label="Agents">
        <div className="provider-label">Agents</div>
        {agents.map((agent) => {
          const count = facts.filter((fact) => fact.agentId === agent.id).length;
          return (
            <button
              key={agent.id}
              type="button"
              className="provider-row"
              data-selected={selected === agent.id ? "yes" : "no"}
              onClick={() => setSelected(agent.id)}
            >
              <span className="provider-name">{agent.name}</span>
              <span className="provider-state">{count} {count === 1 ? "fact" : "facts"}</span>
            </button>
          );
        })}
      </aside>
      <div className="memory-detail">
        <section className="settings-section">
          <div className="section-head">
            <h2>{selectedAgent?.name ?? "Agent"} memory</h2>
            <span className="section-count">{selectedFacts.length} facts</span>
          </div>
          <div className="memory-body">
            <MemoryList facts={selectedFacts} onChanged={onChanged} empty="This agent has not stored anything." />
          </div>
        </section>
      </div>
    </div>
  );
}

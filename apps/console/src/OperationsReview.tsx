import { useState } from "preact/hooks";

export interface CompletedTask {
  taskId: string;
  agentId: string;
  ok: boolean;
}

export function Deliberation({ id }: { id: string }) {
  const [history, setHistory] = useState<{ kind: string; body: string; by: string; id: string }[]>(
    [],
  );
  const [message, setMessage] = useState("");
  async function load() {
    setMessage("Loading review history…");
    setHistory([]);
    try {
      const result = await fetch("/api/exceptions/" + encodeURIComponent(id) + "/deliberation");
      if (!result.ok) throw Error();
      const rows = await result.json();
      if (!Array.isArray(rows)) throw Error();
      setHistory(rows);
      setMessage(rows.length ? "" : "No entries recorded.");
    } catch {
      setMessage("The review history is unavailable.");
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>Review history</summary>
      <small>{id}</small>
      <p role="status">{message}</p>
      {history.map((row) => (
        <p key={row.id}>
          <strong>{row.kind}</strong> · {row.by}
          <br />
          {row.body}
        </p>
      ))}
    </details>
  );
}

type Diff = { tool: string; did: string; would: string };
type Result = { count: number; diffs: Diff[] };

export function TraceReview({
  tasks,
  post,
}: {
  tasks: CompletedTask[];
  post: <T>(path: string, body: object) => Promise<T>;
}) {
  const [chosen, choose] = useState("");
  const [effect, setEffect] = useState("deny");
  const [review, setReview] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, wait] = useState(false);
  const task = tasks.find((t) => t.taskId === chosen) ?? tasks[0];
  function reset() {
    setReview(null);
    setError("");
  }
  async function compare() {
    if (!task) return;
    reset();
    wait(true);
    choose(task.taskId);
    const path = "/api/traces/" + encodeURIComponent(task.taskId);
    try {
      const saved = await fetch(path);
      if (!saved.ok) throw Error("No saved trace is available for this task.");
      const { steps } = (await saved.json()) as { steps: { tool?: string; decision?: unknown }[] };
      const count = steps.filter((s) => s.tool && s.decision).length;
      const { diffs } = await post<{ diffs: Diff[] }>(path + "/counterfactual", {
        rules: [{ tool: "*", effect }],
      });
      setReview({ count, diffs });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not compare this trace.");
    } finally {
      wait(false);
    }
  }
  return (
    <section class="op-wide" id="op-traces" tabIndex={-1}>
      <h2>Compare saved traces</h2>
      <p>
        <strong>Experimental · read only.</strong> Apply a candidate rule to decisions from a
        completed task. This compares policy effects without executing tools or changing the active
        policy. It omits spending and runtime checks.
      </p>
      {task ? (
        <>
          <div class="op-compare">
            <label>
              Completed task
              <select
                disabled={loading}
                value={task.taskId}
                onChange={(e) => {
                  reset();
                  choose(e.currentTarget.value);
                }}
              >
                {tasks.map((t) => (
                  <option key={t.taskId} value={t.taskId}>
                    {t.agentId} · {t.taskId}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Rule for all tools
              <select
                disabled={loading}
                value={effect}
                onChange={(e) => {
                  reset();
                  setEffect(e.currentTarget.value);
                }}
              >
                <option value="deny">Deny</option>
                <option value="approve">Require approval</option>
                <option value="draft">Stage a draft</option>
              </select>
            </label>
            <button disabled={loading} onClick={() => void compare()}>
              Compare rule
            </button>
          </div>
          <div role="status">
            {loading && "Comparing…"}
            {error}
            {review && (
              <>
                <p>
                  {review.diffs.length} of {review.count} recorded decisions would change.
                </p>
                <ul>
                  {review.diffs.map((d, i) => (
                    <li key={i}>
                      <code>{d.tool}</code> · {d.did} → {d.would}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </>
      ) : (
        <p>
          Waiting for completed tasks from the event stream. Run a company day to collect traces.
        </p>
      )}
      <small>
        Recent successful tasks only. Paused approvals have a review history in the queue.
      </small>
    </section>
  );
}

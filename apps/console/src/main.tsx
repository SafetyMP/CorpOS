import { Deliberation, TraceReview, type CompletedTask } from "./OperationsReview";
import { render } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { parseSelection, workspaceLink, type Selection } from "./case-selection";
import { TechnicalGuide } from "./TechnicalGuide";
import { ApprovalComparison } from "./ApprovalComparison";
import { BillingCase } from "./BillingCase";
import "./styles.css";
import { Rollout } from "./Rollout";

type Firm = {
  departments: { id: string; name: string; capitalBudget: number; capitalSpent: number }[];
  agents: {
    id: string;
    role: string;
    department: string;
    owner: string;
    maxAutonomousRisk: number;
    trustScore: number;
  }[];
  killed: boolean;
  auditHead: string;
};

type Exception = {
  id: string;
  tool: string;
  reason: string;
  riskLevel: number;
  appealUsed: number;
  ttlAt: string;
  agentId: string;
};

type Contract = {
  id: string;
  title: string;
  state: string;
};

type TimelineEvent = {
  id: string;
  agentId: string;
  role: string;
  kind: string;
  summary: string;
};

type CompanyDay = {
  contractId: string;
  handoffs: number;
  autonomousSettles: number;
  exceptionSettles: number;
  compensated: number;
  trustAfter: number;
  slaExceptions: number;
  auditHead: string;
  ok: boolean;
  timeline: TimelineEvent[];
};

type Governance = {
  aibom: { schema?: string; policyBundleHash?: string; agents?: unknown[]; tools?: string[] };
  auditOk: boolean;
  enforcement: string;
  transparency: { id: string; kind: string; summary: string; createdAt: string }[];
  killed: boolean;
  asiControls: Record<string, string>;
  nistRmf: Record<string, string>;
  note: string;
  spans: { operation: string; name: string; decisionId?: string }[];
};

const REVEAL_MS = 500;

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = (import.meta as { env?: { VITE_DASHBOARD_API_TOKEN?: string } }).env
    ?.VITE_DASHBOARD_API_TOKEN;
  const headers: Record<string, string> = { ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: authHeaders({ "content-type": "application/json" }),
    body: JSON.stringify(body),
  });
  if (response.status === 401)
    throw new Error(
      "Dashboard credentials are required for this action. You can explore the billing case without signing in.",
    );
  if (!response.ok)
    throw new Error(
      `The simulator declined the request (HTTP ${response.status}). Refresh the queue before retrying.`,
    );
  return response.json() as Promise<T>;
}

function OpsConsole({ tab }: { tab: "ops" | "governor" }) {
  const [firm, setFirm] = useState<Firm | null>(null);
  const [exceptions, setExceptions] = useState<Exception[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [day, setDay] = useState<CompanyDay | null>(null);
  const [gov, setGov] = useState<Governance | null>(null);
  const [visibleCount, setVisibleCount] = useState(0);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState("");
  const [dissent, setDissent] = useState<Record<string, string>>({});
  const [tasks, setTasks] = useState<CompletedTask[]>([]);
  const [rejected, setRejected] = useState<Exception | null>(null);
  const [reason, setReason] = useState("");
  const [appealing, setAppealing] = useState(false);
  const [provider, setProvider] = useState("");
  const [liveTimeline, setLiveTimeline] = useState<TimelineEvent[]>([]);

  const refresh = async () => {
    const f = await fetch("/api/firm").then((r) => r.json());
    const e = await fetch("/api/exceptions").then((r) => r.json());
    const c = await fetch("/api/contracts").then((r) => r.json());
    const g = await fetch("/api/governance").then((r) => r.json());
    const health = await fetch("/api/health").then((r) => r.json());
    setProvider(health.provider);
    setFirm(f);
    setExceptions(e);
    setContracts(c);
    setGov(g);
  };

  useEffect(() => {
    void refresh().catch(() =>
      setNotice("Start the local CorpOS API to inspect the simulated company day."),
    );
  }, []);

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data) as {
          type?: string;
          payload?: TimelineEvent;
          kind?: string;
          recent?: { type: string; payload?: unknown }[];
        };
        const completed = (data.recent ?? [data]).flatMap((event) => {
          const payload = event.payload as Partial<CompletedTask> | undefined;
          return event.type === "task.finished" && payload?.ok && payload.taskId && payload.agentId
            ? [{ taskId: payload.taskId, agentId: payload.agentId, ok: true }]
            : [];
        });
        if (completed.length)
          setTasks((previous) =>
            Array.from(
              new Map([...previous, ...completed].map((t) => [t.taskId, t])).values(),
            ).slice(-20),
          );
        if (data.type === "timeline" && data.payload) {
          setLiveTimeline((prev) => [...prev, data.payload as TimelineEvent]);
        } else if (data.kind && (data as unknown as TimelineEvent).summary) {
          setLiveTimeline((prev) => [...prev, data as unknown as TimelineEvent]);
        }
      } catch {
        /* ignore heartbeat/parse */
      }
    };
    return () => es.close();
  }, []);

  useEffect(() => {
    if (!day?.timeline.length) {
      setVisibleCount(0);
      return;
    }
    setVisibleCount(0);
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setVisibleCount(n);
      if (n >= day.timeline.length) {
        window.clearInterval(id);
      }
    }, REVEAL_MS);
    return () => window.clearInterval(id);
  }, [day]);

  const runDay = async () => {
    setRunning(true);
    setDay(null);
    setVisibleCount(0);
    setLiveTimeline([]);
    setTasks([]);
    try {
      setNotice("");
      const result = await post<CompanyDay>("/api/company-day", { autoApproveException: false });
      setDay(result);
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The simulator could not run this day.");
    } finally {
      setRunning(false);
    }
  };

  const decide = async (entry: Exception, decision: "approved" | "rejected") => {
    try {
      const id = entry.id;
      const result = await post<{
        resumed?: boolean;
        quorumPending?: boolean;
        votes?: number;
        executed?: boolean;
      }>(`/api/exceptions/${id}/decide`, {
        decision,
        dissentReason: decision === "rejected" ? dissent[id] || "rejected by operator" : undefined,
      });
      if (result.quorumPending) {
        setNotice(`Exception pending. Eligible approval votes recorded: ${result.votes ?? 0}.`);
      } else if (!result.resumed) {
        setNotice("No new decision was recorded. Check the current review queue.");
      } else if (decision === "approved" && result.executed === false) {
        setNotice("Approval recorded. The gateway blocked execution.");
      } else {
        setNotice("The decision was recorded. Check the queue for the latest state.");
      }
      if (decision === "rejected" && result.resumed && !entry.appealUsed) {
        setRejected(entry);
        setReason("");
      }
      setDissent((previous) => ({ ...previous, [id]: "" }));
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The decision could not be submitted.");
    }
  };

  const appeal = async () => {
    if (!rejected || !reason.trim() || appealing) return;
    setAppealing(true);
    try {
      await post("/api/exceptions/" + encodeURIComponent(rejected.id) + "/appeal", {
        reason: reason.trim(),
      });
      setRejected(null);
      setNotice("Appeal recorded. The request is pending review again.");
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to submit appeal.");
    } finally {
      setAppealing(false);
    }
  };
  const toggleKill = async () => {
    const next = !firm?.killed;
    if (next && !window.confirm("Engage kill switch? All tool invokes will deny.")) return;
    try {
      await post("/api/kill", { killed: next });
      await refresh();
      setNotice(next ? "Kill switch engaged." : "Kill switch released.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The kill switch could not be changed.");
    }
  };

  const timelineDone = Boolean(day && visibleCount >= day.timeline.length);
  const dayStatus = !day ? "idle" : timelineDone ? "complete" : "running";

  return (
    <div class="shell">
      <header>
        <div>
          <p class="eyebrow">
            <a href="#rollout">← Shift timeline</a> · <a href="#case">Billing case</a> ·{" "}
            <a href="#guide">Technical reference</a>
          </p>
          <h1>Autonomous company ops</h1>
          <p class="lede">
            {firm ? (
              <>
                Connected · {provider} · {gov?.enforcement} enforcement
              </>
            ) : (
              "Company simulator · waiting for the local API"
            )}
          </p>
        </div>
        <div class="actions">
          <button type="button" disabled={running || !firm} onClick={() => void runDay()}>
            {running ? "Running…" : "Run company day"}
          </button>
          <button type="button" class="ghost" disabled={!firm} onClick={() => void toggleKill()}>
            {firm?.killed ? "Release kill" : "Kill switch"}
          </button>
          <button
            type="button"
            class="ghost"
            onClick={() => {
              window.location.hash = tab === "ops" ? "#governor" : "#ops";
            }}
          >
            {tab === "ops" ? "Governor" : "Ops"}
          </button>
        </div>
      </header>

      <div class="op-nav">
        <button
          type="button"
          class="ghost"
          onClick={() => void refresh().catch(() => setNotice("Could not refresh the simulator."))}
        >
          Refresh records
        </button>
        {tab === "ops" && (
          <button
            type="button"
            class="ghost"
            onClick={() => {
              const target = document.getElementById("op-traces");
              target?.focus();
              target?.scrollIntoView({ block: "start" });
            }}
          >
            Review traces
          </button>
        )}
        <a href="#rollout?view=evidence" target="_blank" rel="noopener noreferrer">
          Explore system capabilities ↗
        </a>
      </div>
      <p role="status">{notice}</p>
      {rejected && (
        <section class="op-wide">
          <h2>Appeal the last rejection</h2>
          <p>
            {rejected.tool} · {rejected.id}. One appeal is available per rejected request. Reopening
            sends it back for review. The original deadline still applies.
          </p>
          <label>
            Reason for appeal
            <input
              disabled={appealing}
              value={reason}
              onInput={(e) => setReason(e.currentTarget.value)}
            />
          </label>
          <button
            type="button"
            disabled={appealing || !reason.trim()}
            onClick={() => void appeal()}
          >
            Submit one-time appeal
          </button>
        </section>
      )}

      {tab === "ops" ? (
        <main class="grid">
          <section>
            <h2>Capital</h2>
            <ul>
              {firm?.departments.map((d) => (
                <li key={d.id}>
                  <strong>{d.name}</strong> {d.capitalSpent}/{d.capitalBudget}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>Trust</h2>
            <ul>
              {firm?.agents.map((a) => (
                <li key={a.id}>
                  <strong>{a.role}</strong> · trust {a.trustScore} · risk limit{" "}
                  {a.maxAutonomousRisk} · {a.owner}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>Contracts</h2>
            {contracts.length === 0 ? (
              <p class="muted">{firm ? "No open contracts" : "Contracts unavailable"}</p>
            ) : (
              <ul>
                {contracts.map((c) => (
                  <li key={c.id}>
                    <strong>{c.title}</strong> {c.state}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section class="op-wide op-queue">
            <h2>Exception queue</h2>
            <p class="muted">
              Each bearer represents one operator. Repeated votes cannot complete a two-owner
              approval.
            </p>
            {exceptions.length === 0 ? (
              <p class="muted">{firm ? "No pending exceptions" : "Queue unavailable"}</p>
            ) : (
              <ul>
                {exceptions.map((e) => (
                  <li key={e.id} data-review-tool={e.tool}>
                    <div>
                      <strong>
                        L{e.riskLevel} · {e.tool}
                      </strong>{" "}
                      · {e.agentId}
                      <br />
                      {e.reason}
                    </div>
                    <small>
                      Review by {new Date(e.ttlAt).toLocaleString()}
                      {e.appealUsed ? " · Appeal used" : ""}
                    </small>
                    <Deliberation id={e.id} />
                    <label class="muted">
                      Dissent reason
                      <input
                        value={dissent[e.id] ?? ""}
                        onInput={(ev) => setDissent({ ...dissent, [e.id]: ev.currentTarget.value })}
                        placeholder="Optional reason for rejecting"
                      />
                    </label>
                    <div class="actions" style="margin-top:0.5rem">
                      <button type="button" onClick={() => void decide(e, "approved")}>
                        Approve
                      </button>
                      <button
                        type="button"
                        class="ghost"
                        onClick={() => void decide(e, "rejected")}
                      >
                        Reject
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section
            class="company-day"
            data-company-day={dayStatus}
            data-timeline-visible={String(visibleCount)}
          >
            <h2>Company day</h2>
            {!day && liveTimeline.length === 0 ? (
              <p class="muted">Not run yet — watch agents hand off work across the firm.</p>
            ) : (
              <>
                {day ? (
                  <div class="metrics" data-testid="day-metrics">
                    <span>
                      Handoffs <strong>{day.handoffs}</strong>
                    </span>
                    <span>
                      Autonomous <strong>{day.autonomousSettles}</strong>
                    </span>
                    <span>
                      Exceptions <strong>{day.exceptionSettles}</strong>
                    </span>
                    <span>
                      Trust <strong>{day.trustAfter}</strong>
                    </span>
                    <span>
                      Status <strong>{day.ok ? "ok" : "incomplete"}</strong>
                    </span>
                  </div>
                ) : null}
                <ol class="timeline" aria-live="polite">
                  {(day ? day.timeline.slice(0, visibleCount) : liveTimeline).map((evt) => (
                    <li key={evt.id} data-timeline-id={evt.id} data-timeline-kind={evt.kind}>
                      <div class="role">{evt.role}</div>
                      <div>
                        <p class="summary">{evt.summary}</p>
                        <span class="kind">{evt.kind.split("_").join(" ")}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
          <TraceReview key={tasks[0]?.taskId ?? "empty"} tasks={tasks} post={post} />
        </main>
      ) : (
        <main class="grid">
          <section>
            <h2>Governor</h2>
            <p>
              Audit head: <code>{firm?.auditHead ?? "—"}</code>
            </p>
            <p>Kill switch: {!firm ? "unknown" : firm.killed || gov?.killed ? "ENGAGED" : "off"}</p>
            <p>
              Audit chain ·{" "}
              {gov ? (gov.auditOk ? "verified locally" : "verification failed") : "unavailable"}
            </p>
            <p class="muted">{gov?.note}</p>
          </section>
          <section>
            <h2>AIBOM</h2>
            <p>
              Policy bundle: <code>{gov?.aibom?.policyBundleHash ?? "—"}</code>
            </p>
            <p>
              {gov?.aibom?.agents?.length ?? 0} agents · {gov?.aibom?.tools?.length ?? 0} tools
            </p>
            <details>
              <summary>Registered tool inventory</summary>
              <ul>
                {gov?.aibom.tools?.map((tool) => (
                  <li key={tool}>{tool}</li>
                ))}
              </ul>
            </details>
          </section>
          <section>
            <h2>Recorded decisions</h2>
            {gov?.transparency.length ? (
              gov.transparency
                .slice()
                .reverse()
                .map((r) => (
                  <p key={r.id}>
                    {r.summary}
                    <br />
                    <small>{r.createdAt}</small>
                  </p>
                ))
            ) : (
              <p>No decisions recorded.</p>
            )}
          </section>
          <section>
            <h2>Recent spans</h2>
            <p>In-memory telemetry. Collector delivery is unverified.</p>
            <details>
              <summary>Inspect {gov?.spans.length ?? 0} spans</summary>
              <ul>
                {gov?.spans.map((span, i) => (
                  <li key={i}>
                    {span.operation} · {span.name}
                    {span.decisionId && (
                      <>
                        <br />
                        <code>{span.decisionId}</code>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </section>
          <section>
            <h2>OWASP ASI controls</h2>
            <ul>
              {gov &&
                Object.entries(gov.asiControls).map(([k, v]) => (
                  <li key={k}>
                    <strong>{k}</strong> {v}
                  </li>
                ))}
            </ul>
          </section>
          <section>
            <h2>NIST AI RMF crosswalk</h2>
            <ul>
              {gov &&
                Object.entries(gov.nistRmf).map(([k, v]) => (
                  <li key={k}>
                    <strong>{k}</strong> {v}
                  </li>
                ))}
            </ul>
          </section>
        </main>
      )}
    </div>
  );
}

function App() {
  const [hash, setHash] = useState(window.location.hash);
  const route = hash.split("?")[0];
  const selection = parseSelection(hash);
  const change = (patch: Partial<Selection>) => {
    const next = workspaceLink(route === "#guide" ? "guide" : "case", { ...selection, ...patch });
    window.history.replaceState(window.history.state, "", next);
    setHash(next);
  };
  useLayoutEffect(() => {
    const navigate = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  if (!route || route === "#rollout")
    return (
      <Rollout
        caseId={new URLSearchParams(hash.split("?")[1]).get("case")}
        view={new URLSearchParams(hash.split("?")[1]).get("view")}
      />
    );
  const consoleRoute = route === "#ops" || route === "#governor";
  return (
    <>
      {route === "#approval-check" && <ApprovalComparison />}
      <div hidden={consoleRoute || route === "#guide" || route === "#approval-check"}>
        <BillingCase selection={selection} change={change} showReplay={route === "#approval"} />
      </div>
      {route === "#guide" && <TechnicalGuide selection={selection} change={change} />}
      {consoleRoute && <OpsConsole tab={route === "#ops" ? "ops" : "governor"} />}
    </>
  );
}

const root = document.getElementById("app");
if (!root) {
  throw new Error("CorpOS console root #app not found");
}
render(<App />, root);

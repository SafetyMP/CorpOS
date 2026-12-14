import type { ComponentChildren } from "preact";
import { TraceLab } from "./TraceLab";
import { useState } from "preact/hooks";
import { evaluateThreeLayer } from "../../../packages/core/src/authz";
import { createSeedTools } from "../../../packages/core/src/tools";
import { riskLadder } from "../../../packages/core/src/risk-ladder.generated";
import {
  approvalHandoff,
  examples,
  findings,
  sample,
  type Example,
} from "../../../packages/core/src/approval-handoff";
import { SourceLink } from "./ApprovalSource";
import { areas } from "./system-areas";
import "./system-map.css";

const registry = createSeedTools({ refunds: [], messages: [], knowledge: {} });

function ToolLookup() {
  const [tool, select] = useState(
    registry.findIndex((item) => item.name === "billing.issue_refund"),
  );
  const [limit, setLimit] = useState(3);
  const { permission, description } = registry[tool];
  const risk = permission.riskLevel;
  const column = (permission.requiresApproval ? 2 : 0) + Number(risk <= limit);
  return (
    <>
      <label>
        Seed tool
        <select value={tool} onChange={(e) => select(Number(e.currentTarget.value))}>
          {registry.map((item, i) => (
            <option key={item.name} value={i}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Agent risk limit
        <select value={limit} onChange={(e) => setLimit(Number(e.currentTarget.value))}>
          {riskLadder.map((_, i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
      </label>
      <output>
        {description} · {permission.category} · risk {risk} · requiresApproval ={" "}
        {String(!!permission.requiresApproval)}
        <strong>
          riskLadder[{risk}][{column}] → {riskLadder[risk][column]}
        </strong>
      </output>
    </>
  );
}

function AuthorityCheck() {
  const [scenario, setScenario] = useState("depth");
  const [audit, setAudit] = useState(false);
  const tool = registry.find((item) => item.name === "knowledge.search");
  const result = evaluateThreeLayer({
    tool,
    agentId: "agent_support",
    agentActive: scenario !== "inactive",
    agentToolAllowlist: scenario === "tool" ? ["crm.lookup"] : ["knowledge.search"],
    toolName: "knowledge.search",
    delegation: {
      depth: scenario === "depth" ? 4 : 3,
      originatingAuthority: "alice@corpos.local",
      originatorToolAllowlist: scenario === "origin" ? ["crm.lookup"] : ["knowledge.search"],
    },
    mode: audit ? "audit" : "strict",
  });
  return (
    <>
      <label>
        Delegation input
        <select value={scenario} onChange={(e) => setScenario(e.currentTarget.value)}>
          <option value="ok">Three handoffs</option>
          <option value="depth">Four handoffs</option>
          <option value="inactive">Inactive agent</option>
          <option value="tool">Agent lacks permission</option>
          <option value="origin">Originator lacks permission</option>
        </select>
      </label>
      <label>
        Enforcement mode
        <select
          value={audit ? "audit" : "strict"}
          onChange={(e) => setAudit(e.currentTarget.value === "audit")}
        >
          <option value="strict">Strict</option>
          <option value="audit">Audit</option>
        </select>
      </label>
      <output>
        {result.reason}
        <strong>
          evaluateThreeLayer → {result.effect} · {result.layer ?? "all layers passed"}
        </strong>
      </output>
    </>
  );
}

const endpoints = [
  ["GET /api/health", "Service health and provider mode."],
  ["GET /api/firm", "Department budgets, agent trust, kill state and audit head."],
  ["GET /api/contracts", "Stored work contracts."],
  ["GET /api/exceptions", "Pending review queue."],
  ["GET /api/exceptions/:id/deliberation", "Recorded discussion and vote history."],
  [
    "POST /api/exceptions/:id/decide",
    "Approve or reject a pending review. A recorded approval can still leave execution blocked.",
  ],
  ["POST /api/exceptions/:id/appeal", "Reopen an eligible rejection once."],
  ["POST /api/kill", "Set the global stop with a boolean."],
  [
    "POST /api/company-day",
    "Run the shared company simulator. The API ignores autoApproveException.",
  ],
  ["GET /api/governance", "Inventory, spans, enforcement state, audit status and transparency."],
  ["POST /api/governance/enforcement", "Select strict or audit mode."],
  ["GET /api/traces/:taskId", "Read the stored task trace and parsed steps."],
  [
    "POST /api/traces/:taskId/counterfactual",
    "Compare proposed rule effects without executing the tools.",
  ],
  ["GET /api/events", "Server-sent events with an initial snapshot and 15-second heartbeat."],
] as const;

function RouteLookup() {
  const [index, select] = useState(0);
  return (
    <>
      <label class="sys-wide">
        API route
        <select value={index} onChange={(e) => select(Number(e.currentTarget.value))}>
          {endpoints.map(([name], i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <output>
        <strong>{endpoints[index][0]}</strong>
        {endpoints[index][1]}
      </output>
    </>
  );
}

function Comparison() {
  const [example, select] = useState<Example>("Ignore stop");
  const [position, inspect] = useState(0);
  const { counts, rows } = sample(example);
  const issues = rows.filter((row) => row.result !== "match");
  const row = issues[position];
  const report = approvalHandoff(row.id, row.observed, { example });
  return (
    <>
      <label class="sys-wide">
        Synthetic implementation
        <select
          value={example}
          onChange={(e) => {
            select(e.currentTarget.value as Example);
            inspect(0);
          }}
        >
          {Object.keys(examples).map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      </label>
      <output>
        {examples[example]}
        <strong>
          {Object.entries(counts)
            .filter(([, v]) => v > 0)
            .map(([key, v]) => key + " = " + v)
            .join(" · ")}
        </strong>
      </output>
      <label class="sys-wide">
        Difference to investigate
        <select value={position} onChange={(e) => inspect(Number(e.currentTarget.value))}>
          {issues.map((item, i) => (
            <option key={item.id} value={i}>
              {item.id} · {findings[item.result]}
            </option>
          ))}
        </select>
      </label>
      <div class="sys-wide sys-handoff" role="status">
        <strong>
          {row.id} · {report.finding}
        </strong>
        <p>
          Observed {row.observed} · expected {report.reference.expected}
        </p>
        <code>
          {row.input.first} → {row.input.second}
        </code>
        <p>
          Roster change · {row.input.change} · manager stop {row.input.stop ? "on" : "off"} ·{" "}
          {report.reference.distinctVotes} distinct votes
        </p>
        <strong>{report.owner}</strong>
        <p>{report.nextStep}</p>
      </div>
      <button
        type="button"
        class="sys-wide"
        onClick={() => {
          select("Ignore stop");
          inspect(0);
        }}
      >
        Reset comparison
      </button>
    </>
  );
}

function jumpTo(id: string) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start" });
}

export function TechnicalWorkspace({ children }: { children: ComponentChildren }) {
  const [index, select] = useState(0);
  const area = areas[index];
  const Control = {
    tools: ToolLookup,
    authority: AuthorityCheck,
    api: RouteLookup,
    compare: Comparison,
  }[area.id];
  return (
    <>
      <div class="sys-shortcuts">
        <button type="button" class="sys-jump" onClick={() => jumpTo("corp-trial")}>
          Test a vote ↓
        </button>
        <button
          type="button"
          class="sys-jump"
          onClick={() => {
            select(areas.findIndex((a) => a.id === "compare"));
            jumpTo("corp-systems");
          }}
        >
          Inspect 288 comparisons ↓
        </button>
        <button type="button" class="sys-jump" onClick={() => jumpTo("corp-systems")}>
          Explore all 12 systems ↓
        </button>
      </div>
      <TraceLab />
      {children}
      <section class="sys-map" aria-label="Explore CorpOS systems" id="corp-systems" tabIndex={-1}>
        <div class="sys-head">
          <h3>Explore CorpOS systems</h3>
          <span class="ro-tag">
            {String(index + 1).padStart(2, "0")} / {areas.length}
          </span>
        </div>
        <div class="sys-path">
          <button
            type="button"
            aria-label="Previous system"
            disabled={index === 0}
            onClick={() => select(index - 1)}
          >
            ←
          </button>
          <select
            aria-label="System area"
            value={index}
            onChange={(e) => select(Number(e.currentTarget.value))}
          >
            {areas.map((entry, i) => (
              <option key={entry.id} value={i}>
                {entry.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next system"
            disabled={index === areas.length - 1}
            onClick={() => select(index + 1)}
          >
            →
          </button>
        </div>
        <div class="sys-evidence" data-system={area.id}>
          <div>
            <div aria-live="polite">
              <span class="ro-tag">{area.boundary}</span>
              <h4>{area.title}</h4>
              <p>{area.body}</p>
            </div>
            {area.id === "replay" && (
              <button type="button" onClick={() => jumpTo("saved-trace")}>
                ↑ Try a saved task
              </button>
            )}
            {Control && (
              <div class="sys-demo">
                <Control />
              </div>
            )}
            <p>
              <strong>Verify locally</strong> · {area.inspect}
            </p>
          </div>
          <div class="sys-links">
            <h4>Implementation</h4>
            {area.sources.map(([label, file]) => (
              <SourceLink key={file} file={file}>
                {label}
              </SourceLink>
            ))}
            <h4>Tests and checks</h4>
            {area.checks.map(([label, file]) => (
              <SourceLink key={file} file={file}>
                {label}
              </SourceLink>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => jumpTo("corp-trial")}>
          ↑ Back to the vote trial
        </button>
      </section>
    </>
  );
}

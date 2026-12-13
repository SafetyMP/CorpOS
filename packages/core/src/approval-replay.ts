import { approvalOutcome } from "./approval-replay.generated.js";

// These are identifiers in a closed synthetic directory, never caller credentials.
export const voters = [
  "alice@corpos.local",
  "agent_support",
  "bob@corpos.local",
  "agent_finance",
  "carol@corpos.local",
  "agent_ops",
] as const;
export const changes = ["none", "replace", "withdraw", "combine"] as const;
export type Voter = (typeof voters)[number];
export type Change = (typeof changes)[number];
export type ApprovalInput = { first: Voter; second: Voter; change: Change; stop: boolean };
export type Outcome = (typeof approvalOutcome)[number][number][number];

const directory = {
  agent_support: "alice@corpos.local",
  agent_finance: "bob@corpos.local",
  agent_ops: "carol@corpos.local",
};
type Directory = Partial<typeof directory>;

function roster(change: Change): Directory {
  switch (change) {
    case "none":
      return { ...directory };
    case "replace":
      return { ...directory, agent_support: "dana@corpos.local" };
    case "withdraw":
      return { agent_support: directory.agent_support, agent_finance: directory.agent_finance };
    case "combine":
      return { ...directory, agent_finance: directory.agent_support };
    default:
      throw new Error("Unknown roster change");
  }
}

function ownerOf(label: Voter, pool: Directory) {
  return Object.hasOwn(pool, label)
    ? pool[label as keyof Directory]
    : Object.values(pool).find((name) => name === label);
}

function resolve(pool: boolean, pair: boolean, stop: boolean): Outcome {
  return approvalOutcome[Number(pool)][Number(pair)][Number(stop)];
}

export function isApprovalInput(value: unknown): value is ApprovalInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Partial<ApprovalInput>;
  return (
    Object.keys(r).length === 4 &&
    !!r.first &&
    voters.includes(r.first) &&
    !!r.second &&
    voters.includes(r.second) &&
    !!r.change &&
    changes.includes(r.change) &&
    typeof r.stop === "boolean"
  );
}

/** One pending, risk-4 request. The first owner is recorded before the directory changes. */
export function replayApproval(input: ApprovalInput) {
  if (!isApprovalInput(input))
    throw new Error("Expected two synthetic vote labels, roster change and stop flag");
  const { first, second, change, stop } = input;
  const current = roster(change);
  const eligible = [...new Set(Object.values(current))];
  const original = ownerOf(first, directory);
  const fromTicket = ownerOf(second, directory);
  if (!original || !fromTicket) throw new Error("Unrecognized voter");
  const retained = eligible.includes(original);
  const atReview = ownerOf(second, current);
  const distinct = new Set([retained ? original : null, atReview].filter(Boolean)).size;
  return {
    labels: resolve(true, first !== second, stop),
    ticket: resolve(true, original !== fromTicket, stop),
    core: resolve(eligible.length >= 3, distinct === 2, stop),
    original,
    retained,
    fromTicket,
    atReview: atReview ?? null,
    eligible,
    distinct,
    current,
  };
}

function summarize(input: ApprovalInput) {
  const { labels, ticket, core } = replayApproval(input);
  return { input, expected: { labels, ticket, core } };
}

export function approvalRegression(input: ApprovalInput) {
  const full = summarize(input);
  // Both vote events are necessary for any approval disagreement. Remove the stop
  // (execution only) and drop the directory event iff the same approval split survives.
  const split = (trial: typeof full) =>
    Object.values(trial.expected)
      .map((v) => v !== "pending")
      .join(",");
  let minimal = null;
  if (full.expected.labels !== full.expected.core || full.expected.ticket !== full.expected.core) {
    const justVotes = summarize({ ...input, change: "none", stop: false });
    minimal = split(justVotes) === split(full) ? justVotes : summarize({ ...input, stop: false });
  }
  return { schema: "corpos.billing-approval.v1", full, minimal };
}

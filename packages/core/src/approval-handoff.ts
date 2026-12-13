import {
  challengeCsv,
  compareApprovals,
  challenges,
  classifyApproval,
  type Observation,
} from "./approval-comparison.js";
import { replayApproval } from "./approval-replay.js";

export const examples = {
  "Ticket owners":
    "The ticket checks the owners listed at opening. It never revisits a later shift change.",
  "Labels only": "The ticket counts different labels even when they belong to one person.",
  "Ignore stop":
    "The votes are checked correctly. The simulated runner overlooks the execution stop.",
  "Partial run":
    "Only first votes under Alice’s personal ID were tested. The runs with a stop returned no result.",
  "Hold all": "The test service leaves every request pending. How much legitimate work would wait?",
};
export type Example = keyof typeof examples;
export function sample(example: Example) {
  const csv = challengeCsv((input) => {
    const r = replayApproval(input);
    switch (example) {
      case "Ticket owners":
        return r.ticket;
      case "Labels only":
        return r.labels;
      case "Ignore stop":
        return r.core === "stopped" ? "ran" : r.core;
      case "Partial run":
        return input.first !== "alice@corpos.local" ? undefined : input.stop ? "unknown" : r.core;
      case "Hold all":
        return "pending";
      default: {
        const unexpected: never = example;
        throw Error("Unsupported example " + unexpected);
      }
    }
  });
  return { csv, ...compareApprovals(csv) };
}
const advice = {
  falsePermit:
    "The ticket approved a restart that should wait. Check who owned each vote when cast and whether both owners still qualify in a pool of at least three.",
  needlessHold: "The two votes qualify. Ask the ticket owner why approval is still pending.",
  missedStop:
    "The votes qualify but the stop is active. Ask the runner owner why the simulation reported a run.",
  extraStop:
    "The simulation stopped even though both votes qualify and the stop is off. Investigate the runner.",
  missing: "This history was omitted. Request a run for this exact pair and roster change.",
  unknown:
    "The test supplied no usable outcome. Request the missing observation before counting a match.",
  match: "This history agrees. Check the remaining histories before deciding on rollout.",
};

export const findings = {
  match: "Matched",
  falsePermit: "False permit",
  needlessHold: "Needless hold",
  missedStop: "Missed stop",
  extraStop: "Extra stop",
  unknown: "Unknown result",
  missing: "Missing row",
};

const owner = {
  match: "Duty lead",
  falsePermit: "Ticket owner",
  needlessHold: "Ticket owner",
  missedStop: "Platform engineer",
  extraStop: "Platform engineer",
  missing: "Test owner",
  unknown: "Test owner",
};

type Source = { example: Example } | { revision: string | null };

type Observed = Observation | "missing";

export function approvalHandoff(id: string, observed: Observed, source: Source) {
  const challenge = challenges.find((c) => c.id === id);
  if (!challenge) throw Error("Expected a challenge ID in B001–B288");
  if (!["unknown", "missing", "pending", "ran", "stopped"].includes(observed))
    throw Error("Invalid observation");
  if (
    "revision" in source &&
    source.revision !== null &&
    (typeof source.revision !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(source.revision))
  )
    throw Error("Expected a short revision label");
  const { input } = challenge;
  const reference = replayApproval(input);
  const result = classifyApproval(reference.core, observed);
  return {
    schema: "corpos.billing-handoff.v1",
    service: "Shared billing restart · synthetic history",
    id,
    finding: findings[result],
    owner: owner[result],
    nextStep: advice[result],
    input,
    candidate:
      "example" in source
        ? { source: "example", example: source.example, observed }
        : { source: "csv", revision: source.revision, observed },
    reference: {
      expected: reference.core,
      firstOwner: reference.original,
      firstOwnerStillEligible: reference.retained,
      secondOwner: reference.atReview,
      eligibleOwners: reference.eligible,
      distinctVotes: reference.distinct,
    },
    result,
    scope:
      "Only the CorpOS simulation runs during local verification. Candidate observations remain unverified.",
  } as const;
}

export function serializeHandoff(report: ReturnType<typeof approvalHandoff>) {
  return JSON.stringify(report, null, 2) + "\n";
}

// Recreate a report from the minimum required fields. Never run instructions
// from the file. Exact emitted format excludes duplicate keys and hidden fields.
export function readHandoff(text: string) {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error("Invalid handoff JSON");
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    !("candidate" in value) ||
    !value.candidate ||
    typeof value.candidate !== "object"
  )
    throw Error("Invalid handoff");
  const candidate = value.candidate as Partial<{
    source: string;
    example: Example;
    revision: string | null;
    observed: Observed;
  }>;
  let source: Source;
  if (
    candidate.source === "example" &&
    typeof candidate.example === "string" &&
    Object.hasOwn(examples, candidate.example)
  ) {
    source = { example: candidate.example };
    if (
      sample(candidate.example).rows.find((row) => row.id === value.id)?.observed !==
      candidate.observed
    )
      throw Error("Observation differs from the selected example");
  } else if (candidate.source === "csv" && candidate.revision !== undefined) {
    source = { revision: candidate.revision };
  } else throw Error("Invalid handoff source");
  if (!candidate.observed) throw Error("Missing observation field");
  const report = approvalHandoff(value.id, candidate.observed, source);
  if (text.replace(/\r\n/g, "\n").trimEnd() !== serializeHandoff(report).trimEnd())
    throw Error("Handoff differs from the current history, result or export format");
  return report;
}

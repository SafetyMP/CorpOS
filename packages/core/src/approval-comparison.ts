import {
  changes,
  replayApproval,
  voters,
  type ApprovalInput,
  type Outcome,
} from "./approval-replay.js";

const header = "corpos.billing.v1,first,second,change,stop,outcome";
export const maxCsvBytes = 32768;

export const challenges = voters
  .flatMap((first) =>
    voters.flatMap((second) =>
      changes.flatMap((change) => [false, true].map((stop) => ({ first, second, change, stop }))),
    ),
  )
  .map((input, index) => {
    const id = "B" + String(index + 1).padStart(3, "0");
    const { first, second, change, stop } = input;
    return { id, input, fields: [id, first, second, change, stop].join(",") };
  });

export type Observation = Outcome | "unknown";
export function challengeCsv(
  observe: (input: ApprovalInput) => Observation | undefined = () => "unknown",
) {
  const records = [header];
  for (const { input, fields } of challenges) {
    const observation = observe(input);
    if (observation !== undefined) records.push(fields + "," + observation);
  }
  return records.join("\n") + "\n";
}

export function classifyApproval(expected: Outcome, observed: Observation | "missing") {
  if (observed === "unknown" || observed === "missing") return observed;
  if (observed === expected) return "match";
  if (expected === "pending") return "falsePermit";
  if (observed === "pending") return "needlessHold";
  return expected === "stopped" ? "missedStop" : "extraStop";
}

const prefixById = new Map(challenges.map((c) => [c.id, c.fields]));
export function compareApprovals(csv: string) {
  // Only the canonical unquoted synthetic columns are valid. An altered voter or
  // stop flag must never be attributed to a different challenge with the same ID.
  if (csv.length > maxCsvBytes || /[^\x20-\x7E\r\n]/.test(csv))
    throw Error("Expected a bounded ASCII observation file");
  const lines = csv.replace(/\r\n/g, "\n").split("\n");
  if (lines.shift() !== header) throw Error("Expected the corpos.billing.v1 CSV header");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length > challenges.length) throw Error("Too many observations");
  const observedById = new Map<string, Observation>();
  for (const [i, line] of lines.entries()) {
    const columns = line.split(",");
    const observed = columns.pop();
    const id = columns[0];
    if (prefixById.get(id) !== columns.join(",") || observedById.has(id))
      throw Error("Duplicate, unknown or changed history on line " + (i + 2));
    if (
      observed !== "unknown" &&
      observed !== "pending" &&
      observed !== "stopped" &&
      observed !== "ran"
    )
      throw Error("Invalid outcome on line " + (i + 2));
    observedById.set(id, observed);
  }
  const counts = {
    match: 0,
    falsePermit: 0,
    needlessHold: 0,
    missedStop: 0,
    extraStop: 0,
    missing: 0,
    unknown: 0,
  };
  const rows = challenges.map(({ id, input }) => {
    const observed: Observation | "missing" = observedById.get(id) ?? "missing";
    const expected = replayApproval(input).core;
    const result = classifyApproval(expected, observed);
    counts[result]++;
    return { id, input, expected, observed, result } as const;
  });
  return {
    schema: "corpos.billing-comparison.v1",
    counts,
    rows,
    allMatched: counts.match === rows.length,
  };
}

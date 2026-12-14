import { serviceCaptures, type Capture, type Investigation } from "./billing-observations";

export function IncidentDesk({
  capture,
  route,
  changeReport,
  decide,
}: {
  capture: Capture;
  route: Investigation | null;
  changeReport: (value: Capture) => void;
  decide: (value: Investigation) => void;
}) {
  const readings = serviceCaptures[capture];
  return (
    <div class="incident">
      <div class="incident-source">
        <div>
          <span class="ro-tag">15:40 / Other customers</span>
          <h2>Failed requests per 100</h2>
        </div>
        <div class="incident-switch" role="group" aria-label="Choose a fictional service report">
          {(["A", "B"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={capture === key}
              onClick={() => changeReport(key)}
            >
              Report {key}
            </button>
          ))}
        </div>
      </div>
      <div class="incident-plot" data-report={capture} aria-live="polite">
        {readings.map((n, i) => (
          <div key={i}>
            <time>{["15:20", "15:30", "15:40"][i]}</time>
            <span class="incident-bar">
              <i style={{ width: (n / 20) * 100 + "%" }} />
            </span>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <p>Usually one or two requests fail per 100. Compare the reports before choosing a team.</p>
      <div class="incident-decide" role="group" aria-label="Where should the team act?">
        <button
          type="button"
          aria-pressed={route === "payments"}
          onClick={() => decide("payments")}
        >
          Trace Ada’s credit only
        </button>
        <button
          type="button"
          aria-pressed={route === "incident"}
          onClick={() => decide("incident")}
        >
          Investigate and propose a restart
        </button>
      </div>
    </div>
  );
}

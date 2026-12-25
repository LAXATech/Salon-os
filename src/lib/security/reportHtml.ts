import { escapeHtml } from "../sanitize.ts";
import type {
  SecurityFinding,
  SecurityScanComparison,
  SecurityScanReport,
  SecuritySeverity,
} from "./types.ts";

const SEVERITY_COLOR: Record<SecuritySeverity, string> = {
  critical: "#991B1B",
  high: "#C42B2B",
  medium: "#9A5B13",
  low: "#2563EB",
  informational: "#525252",
};

const SEVERITY_ORDER: SecuritySeverity[] = ["critical", "high", "medium", "low", "informational"];

function scoreCard(label: string, score: number | null): string {
  return `
    <div class="card">
      <div class="muted">${escapeHtml(label)}</div>
      <div class="score">${score === null ? "—" : `${score}/100`}</div>
    </div>`;
}

function renderFinding(finding: SecurityFinding): string {
  const refs = finding.references.length
    ? `<div class="refs">${finding.references
        .map(
          (ref) =>
            `<a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ref.label)}</a>`,
        )
        .join(" · ")}</div>`
    : "";

  return `
    <div class="finding">
      <div class="finding-head">
        <strong>${escapeHtml(finding.title)}</strong>
        <span class="sev" style="background:${SEVERITY_COLOR[finding.severity]}">${escapeHtml(finding.severity)}</span>
      </div>
      <div class="muted small">${escapeHtml(finding.domain)} · ${escapeHtml(finding.component)} · ${escapeHtml(finding.confidence === "confirmed" ? "Confirmed" : "Needs review")} · ${escapeHtml(finding.source)}</div>
      <p><strong>Description:</strong> ${escapeHtml(finding.description)}</p>
      <p><strong>Potential impact:</strong> ${escapeHtml(finding.impact)}</p>
      <p><strong>Evidence:</strong> <code>${escapeHtml(finding.evidence)}</code></p>
      <p><strong>Recommended solution:</strong> ${escapeHtml(finding.remediation)}</p>
      ${refs}
    </div>`;
}

function renderComparison(comparison: SecurityScanComparison | null): string {
  if (!comparison) return "";
  return `
    <section>
      <h2>Comparison with previous scan</h2>
      <p class="small">
        Previous scan: ${escapeHtml(comparison.previousCompletedAt)} ·
        New: ${comparison.newFindings.length} ·
        Resolved: ${comparison.resolvedFindings.length} ·
        Persistent: ${comparison.persistentCount} ·
        Overall delta: ${comparison.overallDelta === null ? "—" : `${comparison.overallDelta >= 0 ? "+" : ""}${comparison.overallDelta}`}
      </p>
    </section>`;
}

/**
 * Builds a self-contained printable HTML security report.
 * All interpolated values are HTML-escaped.
 */
export function buildSecurityReportHtml(
  report: SecurityScanReport,
  comparison: SecurityScanComparison | null,
): string {
  const findingsBySeverity = SEVERITY_ORDER.map((severity) => ({
    severity,
    items: report.findings.filter((f) => f.severity === severity),
  })).filter((group) => group.items.length > 0);

  const checksRows = report.checks
    .map(
      (check) => `
        <tr>
          <td>${escapeHtml(check.title)}</td>
          <td>${escapeHtml(check.domain)}</td>
          <td class="status-${escapeHtml(check.status)}">${escapeHtml(check.status)}</td>
          <td>${escapeHtml(check.detail)}</td>
        </tr>`,
    )
    .join("");

  const findingsHtml =
    findingsBySeverity.length > 0
      ? findingsBySeverity
          .map(
            (group) => `
            <h3>${escapeHtml(group.severity.toUpperCase())} (${group.items.length})</h3>
            ${group.items.map(renderFinding).join("")}`,
          )
          .join("")
      : `<p>No findings recorded.</p>`;

  const limitationsHtml =
    report.limitations.length > 0
      ? `<ul>${report.limitations.map((lim) => `<li>${escapeHtml(lim)}</li>`).join("")}</ul>`
      : "<p>None.</p>";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Security Report — ${escapeHtml(report.targetLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Helvetica, Arial, sans-serif; color: #171717; max-width: 860px; margin: 0 auto; padding: 28px; font-size: 13px; line-height: 1.5; }
    h1 { font-size: 24px; font-weight: 600; margin: 0 0 4px; }
    h2 { font-size: 16px; font-weight: 600; margin: 28px 0 8px; border-bottom: 1px solid #E7E7E7; padding-bottom: 6px; }
    h3 { font-size: 13px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .04em; color: #525252; }
    .muted { color: #737373; }
    .small { font-size: 12px; }
    .header { border-bottom: 2px solid #B84A2C; padding-bottom: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; gap: 16px; }
    .brand { color: #B84A2C; font-weight: 600; font-size: 12px; }
    .cards { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0; }
    .card { flex: 1 1 130px; border: 1px solid #E7E7E7; border-radius: 10px; padding: 12px; background: #FAFAFA; }
    .score { font-size: 22px; font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .finding { border: 1px solid #E7E7E7; border-radius: 10px; padding: 12px; margin: 10px 0; }
    .finding-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .sev { color: #FFFFFF; border-radius: 6px; padding: 2px 7px; font-size: 11px; font-weight: 600; text-transform: uppercase; }
    .finding p { margin: 6px 0 0; }
    code { background: #F4F4F5; padding: 1px 4px; border-radius: 4px; word-break: break-word; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border-bottom: 1px solid #E7E7E7; padding: 7px 8px; text-align: left; vertical-align: top; }
    th { background: #FAF7F4; }
    .status-passed { color: #16794B; font-weight: 600; }
    .status-failed { color: #C42B2B; font-weight: 600; }
    .status-unavailable, .status-skipped { color: #737373; }
    .refs a { color: #8F351C; }
    footer { margin-top: 28px; border-top: 1px solid #E7E7E7; padding-top: 10px; font-size: 11px; color: #737373; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">VN COMPANY · SECURITY ANALYZER</div>
      <h1>${escapeHtml(report.targetLabel)}</h1>
      <div class="muted small">
        ${report.targetUrl ? `${escapeHtml(report.targetUrl)} · ` : ""}
        ${escapeHtml(report.source)} · ${escapeHtml(report.completedAt)} · ${report.coveragePercent}% coverage
      </div>
    </div>
  </div>

  <div class="cards">
    ${scoreCard("Overall score", report.overallScore)}
    ${scoreCard("Network", report.networkScore)}
    ${scoreCard("Computer", report.computerScore)}
    ${scoreCard("Application", report.applicationScore)}
  </div>

  <p class="small">
    Findings: ${report.counts.critical} critical · ${report.counts.high} high · ${report.counts.medium} medium ·
    ${report.counts.low} low · ${report.counts.informational} informational
    (${report.counts.confirmed} confirmed · ${report.counts.needsReview} needs review)
  </p>
  <p class="small muted">
    Checks: ${report.counts.passed} passed · ${report.counts.failed} failed · ${report.counts.unavailable} unavailable
    out of ${report.checks.length} total.
  </p>

  ${renderComparison(comparison)}

  <section>
    <h2>Findings</h2>
    ${findingsHtml}
  </section>

  <section>
    <h2>Executed checks</h2>
    <table>
      <thead>
        <tr><th>Check</th><th>Domain</th><th>Status</th><th>Detail</th></tr>
      </thead>
      <tbody>${checksRows}</tbody>
    </table>
  </section>

  <section>
    <h2>Scope, environment &amp; limitations</h2>
    <p class="small">
      Platform: ${escapeHtml(report.environment.platform)} · Runtime: ${escapeHtml(report.environment.runtime)} ·
      Privileged access: ${report.environment.privilegedAccess ? "yes" : "no"} · Authorized at ${escapeHtml(report.authorizedAt)}
    </p>
    ${limitationsHtml}
  </section>

  <footer>
    Generated by VN Premium Salon OS Security Analyzer. This report reflects only the checks executed at the time of the scan
    and is not a substitute for a full penetration test.
  </footer>
</body>
</html>`;
}

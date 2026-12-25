import type {
  SecurityCheck,
  SecurityCounts,
  SecurityDomain,
  SecurityFinding,
  SecurityScanComparison,
  SecurityScanReport,
  SecuritySeverity,
} from "./types.ts";

export const SEVERITY_PENALTY: Record<SecuritySeverity, number> = {
  critical: 30,
  high: 18,
  medium: 9,
  low: 4,
  informational: 0,
};

export function countChecks(checks: SecurityCheck[]) {
  let passed = 0;
  let failed = 0;
  let unavailable = 0;
  for (const check of checks) {
    if (check.status === "passed") passed += 1;
    else if (check.status === "failed") failed += 1;
    else if (check.status === "unavailable") unavailable += 1;
  }
  return { passed, failed, unavailable };
}

export function countFindings(findings: SecurityFinding[]): SecurityCounts {
  const counts: SecurityCounts = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    informational: 0,
    passed: 0,
    failed: 0,
    unavailable: 0,
    confirmed: 0,
    needsReview: 0,
  };
  for (const finding of findings) {
    counts[finding.severity] += 1;
    if (finding.confidence === "confirmed") counts.confirmed += 1;
    else counts.needsReview += 1;
  }
  return counts;
}

export function buildCounts(checks: SecurityCheck[], findings: SecurityFinding[]): SecurityCounts {
  const counts = countFindings(findings);
  const checkCounts = countChecks(checks);
  counts.passed = checkCounts.passed;
  counts.failed = checkCounts.failed;
  counts.unavailable = checkCounts.unavailable;
  return counts;
}

export function coveragePercent(checks: SecurityCheck[]): number {
  if (checks.length === 0) return 0;
  const { passed, failed } = countChecks(checks);
  return Math.round(((passed + failed) / checks.length) * 100);
}

export function domainScore(domain: SecurityDomain, checks: SecurityCheck[], findings: SecurityFinding[]): number | null {
  const domainChecks = checks.filter((check) => check.domain === domain);
  const executed = domainChecks.filter((check) => check.status === "passed" || check.status === "failed");
  if (executed.length === 0) return null;

  const failed = executed.filter((check) => check.status === "failed").length;
  let score = Math.round(((executed.length - failed) / executed.length) * 100);

  // A failed check surfaces as a finding; subtract additional severity-weighted penalty.
  const penalty = findings
    .filter((finding) => finding.domain === domain)
    .reduce((acc, finding) => acc + SEVERITY_PENALTY[finding.severity], 0);

  if (failed > 0 && penalty > 0) {
    score = Math.min(score, 100 - penalty);
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function computeScores(checks: SecurityCheck[], findings: SecurityFinding[]) {
  const networkScore = domainScore("network", checks, findings);
  const computerScore = domainScore("computer", checks, findings);
  const applicationScore = domainScore("application", checks, findings);
  const available = [networkScore, computerScore, applicationScore].filter((v): v is number => v !== null);
  const overallScore =
    available.length > 0 ? Math.round(available.reduce((a, b) => a + b, 0) / available.length) : null;
  return { networkScore, computerScore, applicationScore, overallScore };
}

export function getScoreLabel(score: number | null, coveragePercentValue: number): string {
  if (score === null) return "Not scored yet";
  const lowCoverage = coveragePercentValue < 50 ? " · partial coverage" : "";
  if (score >= 90) return `Excellent posture${lowCoverage}`;
  if (score >= 80) return `Strong posture${lowCoverage}`;
  if (score >= 60) return `Needs attention${lowCoverage}`;
  return `High risk${lowCoverage}`;
}

function findingKey(finding: SecurityFinding): string {
  return `${finding.checkId}::${finding.title}`;
}

export function compareScans(
  current: SecurityScanReport,
  previous: SecurityScanReport | null,
): SecurityScanComparison {
  if (!previous) {
    return {
      previousCompletedAt: current.completedAt,
      newFindings: current.findings,
      resolvedFindings: [],
      persistentCount: 0,
      overallDelta: null,
    };
  }

  const currentKeys = new Set(current.findings.map(findingKey));
  const previousKeys = new Set(previous.findings.map(findingKey));

  const newFindings = current.findings.filter((f) => !previousKeys.has(findingKey(f)));
  const resolvedFindings = previous.findings.filter((f) => !currentKeys.has(findingKey(f)));
  const persistentCount = current.findings.filter((f) => previousKeys.has(findingKey(f))).length;
  const overallDelta =
    current.overallScore !== null && previous.overallScore !== null
      ? current.overallScore - previous.overallScore
      : null;

  return {
    previousCompletedAt: previous.completedAt,
    newFindings,
    resolvedFindings,
    persistentCount,
    overallDelta,
  };
}

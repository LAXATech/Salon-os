export type SecuritySeverity = "critical" | "high" | "medium" | "low" | "informational";

export type SecurityConfidence = "confirmed" | "needs_review";

export type SecurityDomain = "network" | "computer" | "application";

export type SecurityCheckStatus = "passed" | "failed" | "unavailable" | "skipped";

export type SecurityFindingSource = "live" | "imported" | "host_cli";

export interface SecurityReference {
  label: string;
  url: string;
}

export interface SecurityFinding {
  id: string;
  checkId: string;
  title: string;
  domain: SecurityDomain;
  component: string;
  severity: SecuritySeverity;
  confidence: SecurityConfidence;
  description: string;
  impact: string;
  evidence: string;
  remediation: string;
  references: SecurityReference[];
  source: SecurityFindingSource | string;
}

export interface SecurityCheck {
  id: string;
  title: string;
  domain: SecurityDomain;
  status: SecurityCheckStatus;
  detail: string;
}

export interface SecurityCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  informational: number;
  passed: number;
  failed: number;
  unavailable: number;
  confirmed: number;
  needsReview: number;
}

export interface SecurityEnvironment {
  platform: string;
  runtime: string;
  privilegedAccess: boolean;
}

export interface SecurityScanReport {
  id: string;
  salonId: string | null;
  targetLabel: string;
  targetUrl: string | null;
  authorizedAt: string;
  startedAt: string;
  completedAt: string;
  source: string;
  overallScore: number | null;
  networkScore: number | null;
  computerScore: number | null;
  applicationScore: number | null;
  coveragePercent: number;
  counts: SecurityCounts;
  checks: SecurityCheck[];
  limitations: string[];
  environment: SecurityEnvironment;
  findings: SecurityFinding[];
}

export interface SecurityScanComparison {
  previousCompletedAt: string;
  newFindings: SecurityFinding[];
  resolvedFindings: SecurityFinding[];
  persistentCount: number;
  overallDelta: number | null;
}

export interface SecuritySchedule {
  id: string;
  salonId: string | null;
  targetUrl: string;
  cadence: "daily" | "weekly" | "monthly";
  enabled: boolean;
  executionMode: "host_cli_cron";
  createdAt: string;
}

export interface RunSecurityScanInput {
  salon: {
    id: string;
    name: string;
    phone?: string;
    email?: string;
    gst_number?: string;
    upi_id?: string;
  } | null;
  staffCredentials: Array<{
    id: string;
    login_id: string;
    display_name: string;
    is_active: boolean;
    allowed_features: string[];
  }>;
  userId: string | null;
  hasDeviceLock: boolean;
  targetUrl: string | null;
  authorized: boolean;
}

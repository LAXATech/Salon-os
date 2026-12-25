import { Platform } from "react-native";
import { buildCounts, computeScores, coveragePercent } from "./scoring.ts";
import type {
  RunSecurityScanInput,
  SecurityCheck,
  SecurityFinding,
  SecurityScanReport,
  SecuritySeverity,
} from "./types.ts";

const CHECK_TIMEOUT_MS = 8000;
const MAX_EVIDENCE = 600;

interface FindingDraft {
  checkId: string;
  title: string;
  domain: SecurityFinding["domain"];
  component: string;
  severity: SecuritySeverity;
  confidence: SecurityFinding["confidence"];
  description: string;
  impact: string;
  evidence: string;
  remediation: string;
  references?: SecurityFinding["references"];
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function findingFrom(draft: FindingDraft, source: string): SecurityFinding {
  return {
    id: makeId("finding"),
    checkId: draft.checkId,
    title: draft.title,
    domain: draft.domain,
    component: draft.component,
    severity: draft.severity,
    confidence: draft.confidence,
    description: draft.description,
    impact: draft.impact,
    evidence: draft.evidence.slice(0, MAX_EVIDENCE),
    remediation: draft.remediation,
    references: draft.references ?? [],
    source,
  };
}

/** Rejects non-HTTP(S), localhost and private-network targets (SSRF guard). */
export function normalizePublicTargetUrl(input: string | null): { url: string | null; error?: string } {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return { url: null };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { url: null, error: "Enter a valid URL starting with https:// or http://" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { url: null, error: "Only http:// and https:// targets are allowed" };
  }

  const host = parsed.hostname.toLowerCase();
  const isPrivate =
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^0\./.test(host);

  if (isPrivate) {
    return { url: null, error: "Private and internal network targets are blocked" };
  }

  parsed.hash = "";
  return { url: parsed.toString() };
}

export async function runLiveSecurityScan(input: RunSecurityScanInput): Promise<SecurityScanReport> {
  if (!input.authorized) {
    throw new Error("Authorization confirmation is required before running a scan");
  }

  const startedAt = new Date().toISOString();
  const checks: SecurityCheck[] = [];
  const findings: SecurityFinding[] = [];
  const limitations: string[] = ["OS firewall, disk encryption, open ports, file permissions and npm CVE checks require the local host CLI analyzer."];
  const source = "live";
  const target = normalizePublicTargetUrl(input.targetUrl);
  if (target.error) {
    throw new Error(target.error);
  }

  function addCheck(check: SecurityCheck) {
    checks.push(check);
  }

  function addFinding(draft: FindingDraft) {
    findings.push(findingFrom(draft, source));
  }

  // --- Application: local device & app configuration checks ---
  if (input.hasDeviceLock) {
    addCheck({
      id: "app-device-lock",
      title: "Device screen lock configured",
      domain: "application",
      status: "passed",
      detail: "A pattern/PIN device lock is active for the signed-in staff account.",
    });
  } else {
    addCheck({
      id: "app-device-lock",
      title: "Device screen lock configured",
      domain: "application",
      status: "failed",
      detail: "No local pattern/PIN lock is set for the current account.",
    });
    addFinding({
      checkId: "app-device-lock",
      title: "Device screen lock not configured",
      domain: "application",
      component: "local device lock",
      severity: "medium",
      confidence: "confirmed",
      description: "The staff quick-unlock lock is not set on this device.",
      impact: "Anyone with physical access to an unlocked device could view salon and customer data.",
      evidence: "device lock present: false",
      remediation: "Set up a pattern or PIN lock after the first staff sign-in, or from Settings → Lock this device.",
    });
  }

  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
  const supabaseConfigured = /^https:\/\//i.test(supabaseUrl);
  addCheck({
    id: "app-supabase-https",
    title: "Backend endpoint uses HTTPS",
    domain: "application",
    status: supabaseConfigured ? "passed" : "failed",
    detail: supabaseConfigured
      ? "EXPO_PUBLIC_SUPABASE_URL is configured over HTTPS."
      : supabaseUrl
        ? "EXPO_PUBLIC_SUPABASE_URL is not using HTTPS."
        : "EXPO_PUBLIC_SUPABASE_URL is not configured in this build.",
  });
  if (!supabaseConfigured) {
    addFinding({
      checkId: "app-supabase-https",
      title: supabaseUrl ? "Backend endpoint is not HTTPS" : "Backend endpoint missing",
      domain: "application",
      component: "environment configuration",
      severity: supabaseUrl ? "high" : "medium",
      confidence: "confirmed",
      description: "The app build is missing a secure Supabase backend URL.",
      impact: "Production data could be sent in plaintext or the build may be pointed at the wrong backend.",
      evidence: supabaseUrl ? supabaseUrl.replace(/\/\/.*@/, "//<redacted>@") : "EXPO_PUBLIC_SUPABASE_URL=<empty>",
      remediation: "Set EXPO_PUBLIC_SUPABASE_URL to your https://<project>.supabase.co URL and rebuild.",
    });
  }

  const inactiveAdmins = input.staffCredentials.filter((c) => !c.is_active).length;
  if (input.staffCredentials.length === 0) {
    addCheck({
      id: "app-staff-credentials",
      title: "Staff credentials reviewed",
      domain: "application",
      status: "passed",
      detail: "No staff login credentials exist for this workspace.",
    });
  } else if (inactiveAdmins > 0) {
    addCheck({
      id: "app-staff-credentials",
      title: "Staff credentials reviewed",
      domain: "application",
      status: "passed",
      detail: `${input.staffCredentials.length} credential(s), ${inactiveAdmins} disabled.`,
    });
  } else {
    addCheck({
      id: "app-staff-credentials",
      title: "Staff credentials reviewed",
      domain: "application",
      status: "passed",
      detail: `${input.staffCredentials.length} active staff credential(s); review permissions regularly.`,
    });
  }

  // --- Network checks (only when a public target URL is supplied) ---
  if (!target.url) {
    limitations.push("No public target URL supplied; network header and TLS checks were skipped.");
  } else {
    let response: Response | null = null;
    let fetchError: string | null = null;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
      try {
        response = await fetch(target.url, {
          method: "GET",
          redirect: "follow",
          signal: controller.signal,
          headers: { "User-Agent": "VN-Security-Analyzer/1.0" },
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      fetchError = err instanceof Error ? err.message : "Request failed";
    }

    const isHttps = target.url.startsWith("https://");
    if (!isHttps) {
      addCheck({
        id: "net-https",
        title: "HTTPS transport",
        domain: "network",
        status: "failed",
        detail: "Target URL uses plain HTTP.",
      });
      addFinding({
        checkId: "net-https",
        title: "Target is served over plain HTTP",
        domain: "network",
        component: target.url,
        severity: "high",
        confidence: "confirmed",
        description: "The supplied target URL does not use TLS.",
        impact: "Credentials and customer data can be intercepted in transit.",
        evidence: target.url,
        remediation: "Redirect all traffic to HTTPS and enable HSTS.",
      });
    } else {
      addCheck({
        id: "net-https",
        title: "HTTPS transport",
        domain: "network",
        status: "passed",
        detail: "Target URL uses HTTPS.",
      });
    }

    if (fetchError || !response) {
      addCheck({
        id: "net-headers",
        title: "Security response headers",
        domain: "network",
        status: "unavailable",
        detail: `Could not read response headers${fetchError ? `: ${fetchError}` : ""}`,
      });
      limitations.push("Response header probe failed (network error or browser CORS restriction).");
    } else {
      const headers = response.headers;
      const hsts = headers.get("strict-transport-security");
      const csp = headers.get("content-security-policy");
      const xcto = headers.get("x-content-type-options");
      const xfo = headers.get("x-frame-options");
      const refPolicy = headers.get("referrer-policy");
      const cors = headers.get("access-control-allow-origin");
      const server = headers.get("server");

      const headerChecks: Array<{
        id: string;
        title: string;
        ok: boolean;
        detail: string;
        severity: SecuritySeverity;
        remediation: string;
      }> = [
        {
          id: "net-hsts",
          title: "Strict-Transport-Security header",
          ok: Boolean(hsts),
          detail: hsts ? `HSTS: ${hsts}` : "HSTS header missing",
          severity: "medium",
          remediation: "Add Strict-Transport-Security: max-age=63072000; includeSubDomains; preload.",
        },
        {
          id: "net-csp",
          title: "Content-Security-Policy header",
          ok: Boolean(csp),
          detail: csp ? `CSP present (${csp.length} chars)` : "CSP header missing",
          severity: "medium",
          remediation: "Define a restrictive Content-Security-Policy for the web deployment.",
        },
        {
          id: "net-xcto",
          title: "X-Content-Type-Options header",
          ok: Boolean(xcto && xcto.toLowerCase().includes("nosniff")),
          detail: xcto ? `X-Content-Type-Options: ${xcto}` : "Header missing",
          severity: "low",
          remediation: "Send X-Content-Type-Options: nosniff.",
        },
        {
          id: "net-xfo",
          title: "Clickjacking protection",
          ok: Boolean(xfo) || Boolean(csp && /frame-ancestors/i.test(csp)),
          detail: xfo ? `X-Frame-Options: ${xfo}` : csp ? "CSP frame-ancestors present" : "Neither X-Frame-Options nor CSP frame-ancestors present",
          severity: "medium",
          remediation: "Send X-Frame-Options: DENY (or CSP frame-ancestors 'none').",
        },
        {
          id: "net-referrer",
          title: "Referrer-Policy header",
          ok: Boolean(refPolicy),
          detail: refPolicy ? `Referrer-Policy: ${refPolicy}` : "Header missing",
          severity: "low",
          remediation: "Send Referrer-Policy: strict-origin-when-cross-origin.",
        },
      ];

      for (const item of headerChecks) {
        if (item.ok) {
          addCheck({
            id: item.id,
            title: item.title,
            domain: "network",
            status: "passed",
            detail: item.detail,
          });
        } else {
          addCheck({
            id: item.id,
            title: item.title,
            domain: "network",
            status: "failed",
            detail: item.detail,
          });
          addFinding({
            checkId: item.id,
            title: `Missing or weak ${item.title.replace(/ header$/i, "")}`,
            domain: "network",
            component: target.url!,
            severity: item.severity,
            confidence: "confirmed",
            description: item.detail,
            impact: "Weakens browser-side protection against common web attacks.",
            evidence: item.detail,
            remediation: item.remediation,
          });
        }
      }

      if (cors === "*") {
        addCheck({
          id: "net-cors",
          title: "CORS policy",
          domain: "network",
          status: "failed",
          detail: "Access-Control-Allow-Origin: *",
        });
        addFinding({
          checkId: "net-cors",
          title: "Permissive CORS policy",
          domain: "network",
          component: target.url!,
          severity: "high",
          confidence: "confirmed",
          description: "The target allows cross-origin requests from any origin.",
          impact: "Sensitive APIs may be readable by arbitrary third-party websites.",
          evidence: "Access-Control-Allow-Origin: *",
          remediation: "Restrict Access-Control-Allow-Origin to trusted origins only.",
        });
      } else {
        addCheck({
          id: "net-cors",
          title: "CORS policy",
          domain: "network",
          status: "passed",
          detail: cors ? `Access-Control-Allow-Origin: ${cors}` : "No wildcard CORS header returned.",
        });
      }

      if (server) {
        addCheck({
          id: "net-server-banner",
          title: "Server banner disclosure",
          domain: "network",
          status: "failed",
          detail: `Server: ${server}`,
        });
        addFinding({
          checkId: "net-server-banner",
          title: "Server version disclosed in headers",
          domain: "network",
          component: target.url!,
          severity: "informational",
          confidence: "confirmed",
          description: "The Server response header exposes implementation details.",
          impact: "Helps attackers fingerprint the hosting stack.",
          evidence: `Server: ${server}`,
          remediation: "Remove or genericize the Server header at the proxy/CDN.",
        });
      } else {
        addCheck({
          id: "net-server-banner",
          title: "Server banner disclosure",
          domain: "network",
          status: "passed",
          detail: "No Server header disclosed.",
        });
      }
    }
  }

  // --- Computer checks are only available through the local CLI analyzer ---
  addCheck({
    id: "host-os-hardening",
    title: "Host OS hardening (firewall, disk encryption, ports)",
    domain: "computer",
    status: "unavailable",
    detail: "Run scripts/security-analyzer/cli.mjs on the host machine and import the JSON report.",
  });

  const completedAt = new Date().toISOString();
  const counts = buildCounts(checks, findings);
  const scores = computeScores(checks, findings);

  return {
    id: makeId("scan"),
    salonId: input.salon?.id ?? null,
    targetLabel: target.url ? new URL(target.url).host : input.salon?.name ?? "App workspace",
    targetUrl: target.url,
    authorizedAt: startedAt,
    startedAt,
    completedAt,
    source,
    overallScore: scores.overallScore,
    networkScore: scores.networkScore,
    computerScore: scores.computerScore,
    applicationScore: scores.applicationScore,
    coveragePercent: coveragePercent(checks),
    counts,
    checks,
    limitations,
    environment: {
      platform: Platform.OS,
      runtime: typeof navigator !== "undefined" && navigator.product === "ReactNative" ? "React Native" : Platform.OS === "web" ? "Web" : "Mobile",
      privilegedAccess: false,
    },
    findings,
  };
}

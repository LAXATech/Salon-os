import { useMemo, useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { useDeviceLockStore } from "@/stores/deviceLock";
import { useLocalSecurityStore } from "@/stores/localSecurity";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatShortDate } from "@/lib/math";
import { runLiveSecurityScan } from "@/lib/security/liveAnalyzer";
import { compareScans, getScoreLabel } from "@/lib/security/scoring";
import { buildSecurityReportHtml } from "@/lib/security/reportHtml";
import { parseImportedScanReport } from "@/lib/security/validation";
import type { SecurityFinding, SecurityScanReport, SecuritySeverity } from "@/lib/security/types";
import type { StaffCredential } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { SimpleBarChart } from "@/components/ui/SimpleBarChart";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { Icon } from "@/components/ui/Icon";

function severityTone(sev: SecuritySeverity): "danger" | "warning" | "neutral" | "accent" {
  if (sev === "critical" || sev === "high") return "danger";
  if (sev === "medium") return "warning";
  return "neutral";
}

function scoreDisplay(score: number | null): string {
  return score === null ? "—" : `${score}/100`;
}

function scoreTone(score: number | null): "default" | "success" | "danger" | "accent" {
  if (score === null) return "default";
  if (score >= 85) return "success";
  if (score < 60) return "danger";
  return "accent";
}

export default function SecurityAnalyzerScreen() {
  const { activeSalon, activeRole, isPlatformAdmin, showToast } = useAppStore();
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const hasLockFor = useDeviceLockStore((s) => s.hasLockFor);
  const { scans, schedules, addScan, addSchedule, toggleSchedule } = useLocalSecurityStore();
  const p = useTheme();

  const canAccess = isPlatformAdmin || activeRole === "salon_owner" || !activeSalon;

  const [tab, setTab] = useState<"overview" | "findings" | "history" | "schedule">("overview");
  const [targetUrl, setTargetUrl] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<SecuritySeverity | "all">("all");
  const [selectedFinding, setSelectedFinding] = useState<SecurityFinding | null>(null);
  const [schedUrl, setSchedUrl] = useState("");
  const [schedCadence, setSchedCadence] = useState<"daily" | "weekly" | "monthly">("weekly");

  const { data: staffCredentials = [] } = useQuery({
    queryKey: ["staff_credentials", activeSalon?.id, "security"],
    enabled: Boolean(activeSalon?.id && canAccess),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salon_staff_credentials")
        .select("*")
        .eq("salon_id", activeSalon!.id);
      if (error) return [] as StaffCredential[];
      return (data ?? []) as StaffCredential[];
    },
  });

  const activeScan: SecurityScanReport | null = useMemo(() => {
    if (selectedScanId) {
      return scans.find((s) => s.id === selectedScanId) ?? scans[0] ?? null;
    }
    return scans[0] ?? null;
  }, [scans, selectedScanId]);

  const previousScan: SecurityScanReport | null = useMemo(() => {
    if (!activeScan) return null;
    const idx = scans.findIndex((s) => s.id === activeScan.id);
    if (idx < 0 || idx + 1 >= scans.length) return null;
    return scans[idx + 1] ?? null;
  }, [scans, activeScan]);

  const comparison = useMemo(
    () => (activeScan ? compareScans(activeScan, previousScan) : null),
    [activeScan, previousScan],
  );

  const visibleFindings = useMemo(() => {
    if (!activeScan) return [];
    if (severityFilter === "all") return activeScan.findings;
    return activeScan.findings.filter((f) => f.severity === severityFilter);
  }, [activeScan, severityFilter]);

  async function runScan() {
    if (!authorized) {
      showToast("error", "Confirm authorization before starting a scan");
      return;
    }
    setScanning(true);
    try {
      const report = await runLiveSecurityScan({
        salon: activeSalon,
        staffCredentials,
        userId,
        hasDeviceLock: hasLockFor(userId),
        targetUrl: targetUrl.trim() || null,
        authorized: true,
      });
      addScan(report);
      setSelectedScanId(report.id);
      setTab("overview");

      // Best-effort persistence to Supabase if backend migration is applied
      if (activeSalon && userId) {
        void (async () => {
          const { data: scanRow, error } = await supabase
            .from("security_scans")
            .insert({
              salon_id: activeSalon.id,
              created_by: userId,
              target_label: report.targetLabel,
              target_url: report.targetUrl,
              authorized_by_user: true,
              authorized_at: report.authorizedAt,
              started_at: report.startedAt,
              completed_at: report.completedAt,
              source: report.source,
              overall_score: report.overallScore,
              network_score: report.networkScore,
              computer_score: report.computerScore,
              application_score: report.applicationScore,
              coverage_percent: report.coveragePercent,
              counts: report.counts,
              checks: report.checks,
              limitations: report.limitations,
              environment: report.environment,
            })
            .select("id")
            .single();

          if (!error && scanRow?.id && report.findings.length > 0) {
            await supabase.from("security_findings").insert(
              report.findings.map((f) => ({
                scan_id: scanRow.id,
                salon_id: activeSalon.id,
                check_id: f.checkId,
                title: f.title,
                domain: f.domain,
                component: f.component,
                severity: f.severity,
                confidence: f.confidence,
                description: f.description,
                impact: f.impact,
                evidence: f.evidence,
                remediation: f.remediation,
                references: f.references,
                source: f.source,
              })),
            );
          }
        })();
      }

      showToast("success", `Scan complete (${report.coveragePercent}% coverage)`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Security scan failed");
    } finally {
      setScanning(false);
    }
  }

  async function importCliReport() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/json"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      let text = "";
      if (Platform.OS === "web") {
        const res = await fetch(asset.uri);
        text = await res.text();
      } else {
        text = await new File(asset.uri).text();
      }
      const parsed = parseImportedScanReport(text);
      if (parsed.error || !parsed.report) {
        showToast("error", parsed.error ?? "Invalid report JSON");
        return;
      }
      addScan({ ...parsed.report, salonId: activeSalon?.id ?? parsed.report.salonId });
      setSelectedScanId(parsed.report.id);
      setTab("overview");
      showToast("success", `Imported report (${parsed.report.coveragePercent}% coverage)`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not import report");
    }
  }

  async function exportPdf() {
    if (!activeScan) return;
    const html = buildSecurityReportHtml(activeScan, comparison);
    if (Platform.OS === "web") {
      const win = window.open("", "_blank");
      if (win) {
        win.document.write(html);
        win.document.close();
        win.print();
      }
      return;
    }
    try {
      const Print = await import("expo-print");
      const Sharing = await import("expo-sharing");
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Security Report — ${activeScan.targetLabel}`,
        });
      } else {
        showToast("success", `PDF saved to ${uri}`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "PDF export failed");
    }
  }

  function saveSchedule() {
    const clean = schedUrl.trim();
    if (!clean) {
      showToast("error", "Enter an authorized target URL or host label");
      return;
    }
    addSchedule({
      salonId: activeSalon?.id ?? null,
      targetUrl: clean,
      cadence: schedCadence,
      enabled: true,
      executionMode: "host_cli_cron",
    });
    setSchedUrl("");
    showToast("success", "Schedule saved locally");
  }

  if (!canAccess) {
    return (
      <ScreenShell title="Security analyzer" showBack>
        <Card className="gap-2">
          <Text style={{ color: p.danger }} className="text-sm font-medium">
            Owner or admin access required
          </Text>
          <Text style={{ color: p.muted }} className="text-xs leading-5">
            Security scans and system audit reports are restricted to Salon Owners and VN Company Admins.
          </Text>
        </Card>
      </ScreenShell>
    );
  }

  const distData = activeScan
    ? [
      { label: "Critical", value: activeScan.counts.critical },
      { label: "High", value: activeScan.counts.high },
      { label: "Medium", value: activeScan.counts.medium },
      { label: "Low", value: activeScan.counts.low },
      { label: "Info", value: activeScan.counts.informational },
    ]
    : [];

  return (
    <ScreenShell
      title="Security analyzer"
      subtitle="Authorized network & computer audit"
      showBack
      rightSlot={
        activeScan ? (
          <Button title="Export PDF" size="sm" variant="outline" onPress={() => void exportPdf()} />
        ) : undefined
      }
    >
      <View className="gap-4">
        {/* Scan Launcher */}
        <Card className="gap-3">
          <Text style={{ color: p.ink }} className="text-sm font-medium">
            Start authorized scan
          </Text>
          <Input
            label="Optional public target URL (https://...)"
            value={targetUrl}
            onChangeText={setTargetUrl}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://your-salon-domain.com"
            helperText="Non-invasive header & protocol probe only. Private/internal IPs are blocked."
          />
          <Pressable
            onPress={() => setAuthorized((v) => !v)}
            style={{
              backgroundColor: authorized ? p.accentSoft : p.surfaceAlt,
              borderColor: authorized ? p.accent : p.border,
            }}
            className="flex-row items-center gap-3 rounded-lg border px-3 py-2.5 active:opacity-80"
          >
            <View
              style={{
                backgroundColor: authorized ? p.accent : "transparent",
                borderColor: authorized ? p.accent : p.border,
              }}
              className="h-5 w-5 items-center justify-center rounded-md border"
            >
              {authorized && <Icon name="check" size={12} color={p.onAccent} />}
            </View>
            <Text style={{ color: p.ink }} className="flex-1 text-xs leading-4">
              I confirm I own or am explicitly authorized to assess this app and target URL.
            </Text>
          </Pressable>
          <View className="flex-row gap-2">
            <Button
              title={scanning ? "Scanning…" : "Run live scan"}
              loading={scanning}
              disabled={!authorized}
              className="flex-1"
              onPress={() => void runScan()}
            />
            <Button
              title="Import CLI JSON"
              variant="outline"
              className="flex-1"
              onPress={() => void importCliReport()}
            />
          </View>
          <Text style={{ color: p.muted }} className="text-xs leading-4">
            For OS firewall, disk encryption, open ports, file permissions &amp; npm CVEs, run:{" "}
            node scripts/security-analyzer/cli.mjs --authorize --out security-report.json
          </Text>
        </Card>

        {/* Tabs */}
        <View className="flex-row gap-1.5">
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "findings", label: "Findings" },
              { id: "history", label: "History" },
              { id: "schedule", label: "Schedule" },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={{
                  backgroundColor: active ? p.accent : p.surface,
                  borderColor: active ? p.accent : p.border,
                }}
                className="flex-1 items-center rounded-lg border py-2 active:opacity-80"
              >
                <Text
                  style={{ color: active ? p.onAccent : p.ink }}
                  className="text-xs font-medium"
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!activeScan ? (
          <Card className="gap-2">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              No security scans yet
            </Text>
            <Text style={{ color: p.muted }} className="text-xs leading-5">
              Confirm authorization above to run a live check, or import a JSON report generated by the local host analyzer CLI.
            </Text>
          </Card>
        ) : tab === "overview" ? (
          <View className="gap-4">
            <View className="flex-row gap-3">
              <StatCard
                label="Overall score"
                value={scoreDisplay(activeScan.overallScore)}
                hint={getScoreLabel(activeScan.overallScore, activeScan.coveragePercent)}
                tone={scoreTone(activeScan.overallScore)}
              />
              <StatCard
                label="Coverage"
                value={`${activeScan.coveragePercent}%`}
                hint={`${activeScan.counts.passed + activeScan.counts.failed}/${activeScan.checks.length} checks ran`}
              />
            </View>
            <View className="flex-row gap-3">
              <StatCard
                label="Network"
                value={scoreDisplay(activeScan.networkScore)}
                tone={scoreTone(activeScan.networkScore)}
              />
              <StatCard
                label="Computer"
                value={scoreDisplay(activeScan.computerScore)}
                tone={scoreTone(activeScan.computerScore)}
              />
            </View>
            <View className="flex-row gap-3">
              <StatCard
                label="Application"
                value={scoreDisplay(activeScan.applicationScore)}
                tone={scoreTone(activeScan.applicationScore)}
              />
              <StatCard
                label="Critical / High"
                value={`${activeScan.counts.critical} / ${activeScan.counts.high}`}
                hint={`${activeScan.counts.confirmed} confirmed · ${activeScan.counts.needsReview} review`}
                tone={activeScan.counts.critical + activeScan.counts.high > 0 ? "danger" : "default"}
              />
            </View>

            {comparison && (
              <Card className="gap-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  Compared to previous scan
                </Text>
                <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                  {formatShortDate(comparison.previousCompletedAt)} · New: {comparison.newFindings.length} · Resolved: {comparison.resolvedFindings.length} · Persistent: {comparison.persistentCount}
                  {comparison.overallDelta !== null ? ` · Overall delta: ${comparison.overallDelta >= 0 ? "+" : ""}${comparison.overallDelta}` : ""}
                </Text>
              </Card>
            )}

            <Card className="gap-3">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Vulnerability distribution
              </Text>
              <SimpleBarChart data={distData} multiColor />
            </Card>

            <Card className="gap-2">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                System health &amp; limitations
              </Text>
              <Text style={{ color: p.secondary }} className="text-xs">
                Env: {activeScan.environment.platform} ({activeScan.environment.runtime}) · Privileges: {activeScan.environment.privilegedAccess} · Unavailable checks: {activeScan.counts.unavailable}
              </Text>
              {activeScan.limitations.map((lim, i) => (
                <Text key={i} style={{ color: p.muted }} className="text-xs leading-4">
                  • {lim}
                </Text>
              ))}
            </Card>

            {activeScan.findings.length > 0 && (
              <Card className="gap-2">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  Top recommended actions
                </Text>
                {activeScan.findings.slice(0, 4).map((f) => (
                  <Pressable
                    key={f.id}
                    onPress={() => setSelectedFinding(f)}
                    style={{ borderBottomColor: p.border }}
                    className="gap-1 border-b pb-2 last:border-b-0 last:pb-0 active:opacity-75"
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Text style={{ color: p.ink }} className="min-w-0 flex-1 text-xs font-medium" numberOfLines={1}>
                        {f.title}
                      </Text>
                      <Badge label={f.severity} tone={severityTone(f.severity)} />
                    </View>
                    <Text style={{ color: p.muted }} className="text-xs" numberOfLines={2}>
                      {f.remediation}
                    </Text>
                  </Pressable>
                ))}
              </Card>
            )}
          </View>
        ) : tab === "findings" ? (
          <View className="gap-3">
            <View className="flex-row flex-wrap gap-2">
              {(["all", "critical", "high", "medium", "low", "informational"] as const).map((sev) => {
                const active = severityFilter === sev;
                return (
                  <Pressable
                    key={sev}
                    onPress={() => setSeverityFilter(sev)}
                    style={{
                      backgroundColor: active ? p.accent : p.surface,
                      borderColor: active ? p.accent : p.border,
                    }}
                    className="rounded-lg border px-2.5 py-1.5 active:opacity-80"
                  >
                    <Text style={{ color: active ? p.onAccent : p.ink }} className="text-xs font-medium capitalize">
                      {sev}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {visibleFindings.length === 0 ? (
              <Card>
                <Text style={{ color: p.muted }} className="text-xs">
                  No findings match this filter within the executed checks ({activeScan.coveragePercent}% coverage).
                </Text>
              </Card>
            ) : (
              visibleFindings.map((f) => (
                <Pressable key={f.id} onPress={() => setSelectedFinding(f)} className="active:opacity-80">
                  <Card className="gap-2 p-3">
                    <View className="flex-row items-start justify-between gap-2">
                      <View className="min-w-0 flex-1">
                        <Text style={{ color: p.ink }} className="text-sm font-medium">
                          {f.title}
                        </Text>
                        <Text style={{ color: p.muted }} className="mt-0.5 text-xs">
                          {f.domain} · {f.component}
                        </Text>
                      </View>
                      <Badge label={f.severity} tone={severityTone(f.severity)} />
                    </View>
                    <View className="flex-row items-center gap-2">
                      <Badge
                        label={f.confidence === "confirmed" ? "Confirmed" : "Needs review"}
                        tone={f.confidence === "confirmed" ? "accent" : "neutral"}
                      />
                      <Text style={{ color: p.muted }} className="text-xs">
                        {f.source}
                      </Text>
                    </View>
                  </Card>
                </Pressable>
              ))
            )}
          </View>
        ) : tab === "history" ? (
          <View className="gap-2">
            {scans.map((s) => {
              const selected = s.id === activeScan.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setSelectedScanId(s.id);
                    setTab("overview");
                  }}
                  className="active:opacity-80"
                >
                  <Card
                    style={{ borderColor: selected ? p.accent : p.border }}
                    className="flex-row items-center justify-between gap-2 p-3"
                  >
                    <View className="min-w-0 flex-1">
                      <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                        {s.targetLabel}
                      </Text>
                      <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                        {formatShortDate(s.completedAt)} · {s.source} · {s.coveragePercent}% coverage
                      </Text>
                    </View>
                    <Badge
                      label={scoreDisplay(s.overallScore)}
                      tone={s.overallScore !== null && s.overallScore >= 85 ? "success" : "accent"}
                    />
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View className="gap-3">
            <Card className="gap-3">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Scheduled scans
              </Text>
              <Text style={{ color: p.muted }} className="text-xs leading-4">
                Mobile clients cannot run background OS scans. Saved schedules generate the cron entry for running the local CLI analyzer automatically on your computer.
              </Text>
              <Input
                label="Authorized target or host label"
                value={schedUrl}
                onChangeText={setSchedUrl}
                autoCapitalize="none"
                placeholder="https://your-salon-domain.com"
              />
              <View className="flex-row gap-2">
                {(["daily", "weekly", "monthly"] as const).map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setSchedCadence(c)}
                    style={{
                      backgroundColor: schedCadence === c ? p.accent : p.surfaceAlt,
                    }}
                    className="flex-1 rounded-lg py-2 active:opacity-80"
                  >
                    <Text
                      style={{ color: schedCadence === c ? p.onAccent : p.ink }}
                      className="text-center text-xs font-medium capitalize"
                    >
                      {c}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Button title="Save schedule" size="sm" onPress={saveSchedule} />
            </Card>
            {schedules.map((sc) => (
              <Card key={sc.id} className="gap-2 p-3">
                <View className="flex-row items-center justify-between gap-2">
                  <Text style={{ color: p.ink }} className="min-w-0 flex-1 text-sm font-medium" numberOfLines={1}>
                    {sc.targetUrl}
                  </Text>
                  <Badge label={sc.enabled ? sc.cadence : "Paused"} tone={sc.enabled ? "success" : "neutral"} />
                </View>
                <Text style={{ color: p.muted }} className="text-xs">
                  {sc.cadence === "daily" ? "0 3 * * *" : sc.cadence === "weekly" ? "0 3 * * 1" : "0 3 1 * *"} node scripts/security-analyzer/cli.mjs --authorize --target {sc.targetUrl} --out security-report.json
                </Text>
                <Button
                  title={sc.enabled ? "Pause" : "Resume"}
                  size="sm"
                  variant="outline"
                  onPress={() => toggleSchedule(sc.id)}
                />
              </Card>
            ))}
          </View>
        )}
      </View>

      <ModalSheet
        visible={Boolean(selectedFinding)}
        title={selectedFinding?.title ?? "Finding details"}
        onClose={() => setSelectedFinding(null)}
      >
        {selectedFinding && (
          <View className="gap-3 pb-4">
            <View className="flex-row flex-wrap gap-2">
              <Badge label={selectedFinding.severity} tone={severityTone(selectedFinding.severity)} />
              <Badge
                label={selectedFinding.confidence === "confirmed" ? "Confirmed" : "Needs review"}
                tone={selectedFinding.confidence === "confirmed" ? "accent" : "neutral"}
              />
              <Badge label={selectedFinding.domain} tone="neutral" />
            </View>
            <View className="gap-1">
              <Text style={{ color: p.muted }} className="text-xs font-medium">Affected component</Text>
              <Text style={{ color: p.ink }} className="text-sm">{selectedFinding.component}</Text>
            </View>
            <View className="gap-1">
              <Text style={{ color: p.muted }} className="text-xs font-medium">Technical explanation</Text>
              <Text style={{ color: p.secondary }} className="text-sm leading-5">{selectedFinding.description}</Text>
            </View>
            <View className="gap-1">
              <Text style={{ color: p.muted }} className="text-xs font-medium">Potential impact</Text>
              <Text style={{ color: p.secondary }} className="text-sm leading-5">{selectedFinding.impact}</Text>
            </View>
            <View className="gap-1">
              <Text style={{ color: p.muted }} className="text-xs font-medium">Evidence</Text>
              <Text style={{ color: p.ink, backgroundColor: p.surfaceAlt }} className="rounded-lg p-2.5 text-xs">
                {selectedFinding.evidence}
              </Text>
            </View>
            <View className="gap-1">
              <Text style={{ color: p.muted }} className="text-xs font-medium">Recommended solution</Text>
              <Text style={{ color: p.ink }} className="text-sm leading-5">{selectedFinding.remediation}</Text>
            </View>
            {selectedFinding.references.length > 0 && (
              <View className="gap-1">
                <Text style={{ color: p.muted }} className="text-xs font-medium">References</Text>
                {selectedFinding.references.map((ref) => (
                  <Pressable key={ref.url} onPress={() => void Linking.openURL(ref.url)} className="active:opacity-70">
                    <Text style={{ color: p.accentText }} className="text-xs font-medium">
                      {ref.label}: {ref.url}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
      </ModalSheet>
    </ScreenShell>
  );
}

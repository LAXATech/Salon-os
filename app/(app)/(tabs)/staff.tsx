import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { staffInviteSchema } from "@/lib/validation";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency, haversineMeters } from "@/lib/math";
import { AttendanceRecord, LeaveRequest, SalonRole, StaffProfile } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { ModalSheet } from "@/components/ui/ModalSheet";

async function getCurrentCoords(): Promise<{ lat: number; lng: number; accuracy: number }> {
  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.geolocation) {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 25,
          }),
        (err) => reject(new Error(err.message)),
        { enableHighAccuracy: true, timeout: 12000 },
      );
    });
  }
  const Location = await import("expo-location");
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") {
    throw new Error("Location permission is required for GPS attendance");
  }
  const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy: loc.coords.accuracy ?? 25,
  };
}

export default function StaffScreen() {
  const session = useAuthStore((s) => s.session);
  const activeSalon = useAppStore((s) => s.activeSalon);
  const activeRole = useAppStore((s) => s.activeRole);
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();
  const qc = useQueryClient();

  const canManageStaff = activeRole === "salon_owner";
  const canViewAllAttendance = activeRole === "salon_owner" || activeRole === "salon_manager";
  const canViewSalary = activeRole === "salon_owner";
  const currency = activeSalon?.currency ?? "INR";

  const [clockBusy, setClockBusy] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<SalonRole>("salon_staff");
  const [designation, setDesignation] = useState("Stylist");
  const [salary, setSalary] = useState("0");
  const [commission, setCommission] = useState("10");
  const [savingStaff, setSavingStaff] = useState(false);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState("");

  const { data: attendanceList = [] } = useQuery({
    queryKey: ["attendance", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("*, profiles(full_name)")
        .eq("salon_id", activeSalon!.id)
        .order("attendance_date", { ascending: false })
        .limit(40);
      if (error) throw error;
      return data as AttendanceRecord[];
    },
  });

  const { data: staffList = [] } = useQuery({
    queryKey: ["staff_profiles", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_profiles")
        .select("*, profiles(full_name, email, phone)")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as StaffProfile[];
    },
  });

  const { data: leaveRequests = [] } = useQuery({
    queryKey: ["leave_requests", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leave_requests")
        .select("*, profiles(full_name)")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data as LeaveRequest[];
    },
  });

  async function handleClock(action: "check_in" | "check_out") {
    if (!activeSalon) return;
    setClockBusy(true);
    try {
      const coords = await getCurrentCoords();
      if (activeSalon.latitude != null && activeSalon.longitude != null) {
        const previewDist = Math.round(
          haversineMeters(activeSalon.latitude, activeSalon.longitude, coords.lat, coords.lng),
        );
        if (previewDist > activeSalon.geofence_radius_m && action === "check_in") {
          showToast("error", `You are ${previewDist}m away (allowed ${activeSalon.geofence_radius_m}m)`);
        }
      }
      const { error } = await supabase.rpc("clock_attendance", {
        p_salon_id: activeSalon.id,
        p_action: action,
        p_lat: coords.lat,
        p_lng: coords.lng,
        p_accuracy_m: coords.accuracy,
      });
      if (error) throw error;
      showToast("success", action === "check_in" ? "Checked in" : "Checked out");
      await qc.invalidateQueries({ queryKey: ["attendance", activeSalon.id] });
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "GPS attendance failed");
    } finally {
      setClockBusy(false);
    }
  }

  async function addStaff() {
    if (!activeSalon) return;
    const parsed = staffInviteSchema.safeParse({
      email,
      role,
      designation,
      monthly_salary: salary,
      commission_percent: commission,
    });
    if (!parsed.success) {
      showToast("error", parsed.error.issues[0]?.message ?? "Invalid staff input");
      return;
    }
    setSavingStaff(true);
    const { error } = await supabase.rpc("add_salon_member_by_email", {
      p_salon_id: activeSalon.id,
      p_email: parsed.data.email,
      p_role: parsed.data.role,
      p_designation: parsed.data.designation,
      p_monthly_salary: parsed.data.monthly_salary,
      p_commission_percent: parsed.data.commission_percent,
    });
    setSavingStaff(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setInviteOpen(false);
    setEmail("");
    showToast("success", "Staff member added");
    await qc.invalidateQueries({ queryKey: ["staff_profiles", activeSalon.id] });
  }

  async function submitLeave() {
    if (!activeSalon || !session || !leaveReason.trim()) return;
    const { error } = await supabase.from("leave_requests").insert({
      salon_id: activeSalon.id,
      user_id: session.user.id,
      start_date: startDate,
      end_date: endDate,
      reason: leaveReason.trim(),
    });
    if (error) {
      showToast("error", error.message);
      return;
    }
    setLeaveOpen(false);
    setLeaveReason("");
    showToast("success", "Leave request submitted");
    await qc.invalidateQueries({ queryKey: ["leave_requests", activeSalon.id] });
  }

  async function reviewLeave(id: string, status: "approved" | "rejected") {
    const { error } = await supabase
      .from("leave_requests")
      .update({ status, reviewed_by: session?.user.id, reviewed_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      showToast("error", error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["leave_requests", activeSalon?.id] });
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const myToday = attendanceList.find((a) => a.user_id === session?.user.id && a.attendance_date === todayStr);
  const pendingLeaves = leaveRequests.filter((l) => l.status === "pending");

  return (
    <ScreenShell
      title="Staff & attendance"
      subtitle={activeSalon?.name}
      rightSlot={
        canManageStaff ? (
          <Button title="Add staff" variant="outline" size="sm" onPress={() => setInviteOpen(true)} />
        ) : undefined
      }
    >
      <View className="gap-4">
        {/* YOUR ATTENDANCE Card */}
        <Card className="gap-3">
          <Text style={{ color: p.muted }} className="text-xs font-medium">
            Your attendance
          </Text>
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1">
              <Text style={{ color: p.ink }} className="text-lg font-medium">
                {myToday?.check_out_at
                  ? "Checked out"
                  : myToday?.check_in_at
                    ? "Checked in"
                    : "Not checked in"}
              </Text>
              <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                {activeSalon?.name} · Within {activeSalon?.geofence_radius_m ?? 50} m geofence
              </Text>
              <View className="mt-2">
                <Badge
                  label={
                    activeSalon?.latitude != null
                      ? myToday?.is_outside_geofence
                        ? "Outside geofence"
                        : "Location verified"
                      : "Set GPS in Settings"
                  }
                  tone={
                    activeSalon?.latitude != null
                      ? myToday?.is_outside_geofence
                        ? "danger"
                        : "success"
                      : "warning"
                  }
                />
              </View>
            </View>

            <View className="shrink-0">
              <Button
                title={myToday?.check_in_at && !myToday?.check_out_at ? "Check out" : "Check in"}
                size="sm"
                loading={clockBusy}
                disabled={Boolean(myToday?.check_out_at)}
                onPress={() =>
                  void handleClock(myToday?.check_in_at && !myToday?.check_out_at ? "check_out" : "check_in")
                }
              />
            </View>
          </View>
        </Card>

        {/* TODAY'S TEAM */}
        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Today&apos;s team
            </Text>
            {canManageStaff && (
              <Pressable onPress={() => setInviteOpen(true)} className="active:opacity-70">
                <Text style={{ color: p.accentText }} className="text-xs font-medium">
                  + Add staff
                </Text>
              </Pressable>
            )}
          </View>

          {staffList.length === 0 ? (
            <Text style={{ color: p.muted }} className="text-xs">
              No staff profiles added yet
            </Text>
          ) : (
            staffList.map((st) => {
              const att = attendanceList.find((a) => a.user_id === st.user_id && a.attendance_date === todayStr);
              const name = st.profiles?.full_name || st.profiles?.email || "Staff";
              return (
                <View
                  key={st.id}
                  style={{ borderBottomColor: p.border }}
                  className="flex-row items-center justify-between border-b pb-3 last:border-b-0 last:pb-0"
                >
                  <View className="flex-1 flex-row items-center gap-3">
                    <AvatarBadge name={name} size="sm" tone="auto" />
                    <View className="flex-1">
                      <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                        {name}
                      </Text>
                      <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                        {st.designation}
                        {canViewSalary ? ` · ${formatCurrency(st.monthly_salary, currency)} · ${st.commission_percent}%` : ""}
                      </Text>
                    </View>
                  </View>
                  <View className="shrink-0 items-end gap-1">
                    {att?.check_in_at && (
                      <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                        {new Date(att.check_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </Text>
                    )}
                    <Badge
                      label={att?.check_in_at ? (att.is_late ? "Late" : "Present") : "Not in"}
                      tone={att?.check_in_at ? (att.is_late ? "warning" : "success") : "neutral"}
                    />
                  </View>
                </View>
              );
            })
          )}
        </Card>

        {/* LEAVE REQUESTS */}
        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Leave requests
            </Text>
            <Pressable onPress={() => setLeaveOpen(true)} className="active:opacity-70">
              <Text style={{ color: p.accentText }} className="text-xs font-medium">
                + Apply leave
              </Text>
            </Pressable>
          </View>

          {leaveRequests.length === 0 ? (
            <Text style={{ color: p.muted }} className="text-xs">
              No leave requests yet
            </Text>
          ) : (
            (pendingLeaves.length > 0 ? pendingLeaves : leaveRequests.slice(0, 5)).map((lr) => (
              <View key={lr.id} style={{ borderBottomColor: p.border }} className="gap-2 border-b pb-3 last:border-b-0 last:pb-0">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                      {lr.profiles?.full_name || "Staff"} · {lr.start_date}
                    </Text>
                    <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                      {lr.reason} ({lr.start_date} to {lr.end_date})
                    </Text>
                  </View>
                  <Badge
                    label={lr.status}
                    tone={lr.status === "approved" ? "success" : lr.status === "rejected" ? "danger" : "warning"}
                  />
                </View>
                {canViewAllAttendance && lr.status === "pending" && (
                  <View className="flex-row gap-2">
                    <Button title="Approve" size="sm" onPress={() => void reviewLeave(lr.id, "approved")} className="flex-1" />
                    <Button title="Decline" size="sm" variant="outline" onPress={() => void reviewLeave(lr.id, "rejected")} className="flex-1" />
                  </View>
                )}
              </View>
            ))
          )}
        </Card>
      </View>

      {/* Screen 24: Add Staff Modal */}
      <ModalSheet visible={inviteOpen} title="Add staff member" onClose={() => setInviteOpen(false)}>
        <View className="gap-3 pb-4">
          <Input label="Staff email (must be registered)" required value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="staff@salon.com" />
          <Input label="Designation" value={designation} onChangeText={setDesignation} placeholder="Stylist / Manager / Receptionist" />
          <View className="flex-row gap-2">
            {(["salon_staff", "salon_manager", "salon_owner"] as SalonRole[]).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRole(r)}
                style={{ backgroundColor: role === r ? p.accent : p.surfaceAlt }}
                className="flex-1 rounded-lg py-2 active:opacity-80"
              >
                <Text style={{ color: role === r ? p.onAccent : p.ink }} className="text-center text-xs font-medium capitalize">
                  {r.replace("salon_", "")}
                </Text>
              </Pressable>
            ))}
          </View>
          <View className="flex-row gap-3">
            <Input label={`Monthly salary (${currency})`} value={salary} onChangeText={setSalary} keyboardType="decimal-pad" containerClassName="flex-1" />
            <Input label="Commission (%)" value={commission} onChangeText={setCommission} keyboardType="decimal-pad" containerClassName="flex-1" />
          </View>
          <Button title="Add staff member" onPress={() => void addStaff()} loading={savingStaff} />
        </View>
      </ModalSheet>

      {/* Screen 24: Apply Leave Modal */}
      <ModalSheet visible={leaveOpen} title="Apply leave" onClose={() => setLeaveOpen(false)}>
        <View className="gap-3 pb-4">
          <Input label="Start date (YYYY-MM-DD)" required value={startDate} onChangeText={setStartDate} />
          <Input label="End date (YYYY-MM-DD)" required value={endDate} onChangeText={setEndDate} />
          <Input label="Reason" required value={leaveReason} onChangeText={setLeaveReason} multiline placeholder="Personal / medical / holiday" />
          <Button title="Submit request" onPress={() => void submitLeave()} disabled={!leaveReason.trim()} />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}

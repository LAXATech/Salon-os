import { useState } from "react";
import { Href, router } from "expo-router";
import { Linking, Pressable, ScrollView, Switch, Text, useWindowDimensions, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { customerSchema } from "@/lib/validation";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { Bill, Customer, CustomerCategory } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { EmptyState } from "@/components/ui/EmptyState";

export default function CustomersScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const inspectReadOnly = useAppStore((s) => s.inspectReadOnly);
  const showToast = useAppStore((s) => s.showToast);
  const localCustomers = useLocalCatalogStore((s) => s.customers);
  const localBills = useLocalCatalogStore((s) => s.bills);
  const addLocalCustomer = useLocalCatalogStore((s) => s.addCustomer);
  const updateLocalCustomer = useLocalCatalogStore((s) => s.updateCustomer);
  const p = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const qc = useQueryClient();
  const isLocal = !activeSalon;
  const currency = activeSalon?.currency ?? "INR";
  const fieldCfg = activeSalon?.customer_field_config;
  const showField = (key: "date_of_birth" | "address" | "gender" | "email" | "notes") =>
    !fieldCfg || fieldCfg[key] !== "off";
  const isFieldRequired = (key: "date_of_birth" | "address" | "gender" | "email" | "notes") =>
    fieldCfg?.[key] === "required";

  const [search, setSearch] = useState("");
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(true);
  const [optedOut, setOptedOut] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ["customer_categories", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customer_categories")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("name");
      if (error) throw error;
      return data as CustomerCategory[];
    },
  });

  const { data: categoryMembers = [] } = useQuery({
    queryKey: ["customer_category_members", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customer_category_members")
        .select("category_id, customer_id")
        .eq("salon_id", activeSalon!.id);
      if (error) throw error;
      return data as Array<{ category_id: string; customer_id: string }>;
    },
  });

  const { data: remoteCustomers = [], isLoading: remoteLoading } = useQuery({
    queryKey: ["customers", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Customer[];
    },
  });

  const { data: remoteCustomerBills = [] } = useQuery({
    queryKey: ["customer_bills", detailCustomer?.id],
    enabled: Boolean(activeSalon?.id && detailCustomer?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bills")
        .select("*, bill_items(item_name)")
        .eq("customer_id", detailCustomer!.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data as Array<Bill & { bill_items?: Array<{ item_name: string }> }>;
    },
  });

  const customers = isLocal ? localCustomers : remoteCustomers;
  const isLoading = isLocal ? false : remoteLoading;
  const customerBills = isLocal
    ? localBills.filter((b) => b.customer_id === detailCustomer?.id)
    : remoteCustomerBills;

  function openNew() {
    setEditing(null);
    setFullName("");
    setPhone("");
    setEmail("");
    setAddress("");
    setGender("");
    setDob("");
    setNotes("");
    setConsent(true);
    setOptedOut(false);
    setFormOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setFullName(c.full_name);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setGender(c.gender ?? "");
    setDob(c.date_of_birth ?? "");
    setNotes(c.notes);
    setConsent(c.marketing_consent);
    setOptedOut(c.opted_out);
    setDetailCustomer(null);
    setFormOpen(true);
  }

  async function saveCustomer() {
    if (inspectReadOnly) {
      showToast("info", "Read-only inspect mode — tap Allow edits to modify");
      return;
    }
    if (isFieldRequired("gender") && !gender.trim()) {
      showToast("error", "Gender is required");
      return;
    }
    if (isFieldRequired("date_of_birth") && !dob.trim()) {
      showToast("error", "Date of birth is required");
      return;
    }
    if (isFieldRequired("address") && !address.trim()) {
      showToast("error", "Address is required");
      return;
    }
    if (isFieldRequired("email") && !email.trim()) {
      showToast("error", "Email is required");
      return;
    }
    if (isFieldRequired("notes") && !notes.trim()) {
      showToast("error", "Notes are required");
      return;
    }
    const parsed = customerSchema.safeParse({
      full_name: fullName,
      phone,
      email,
      address,
      gender,
      date_of_birth: dob || undefined,
      notes,
      marketing_consent: consent,
    });
    if (!parsed.success) {
      showToast("error", parsed.error.issues[0]?.message ?? "Invalid customer data");
      return;
    }
    if (isLocal) {
      const localPayload = {
        ...parsed.data,
        date_of_birth: parsed.data.date_of_birth || null,
        opted_out: optedOut,
      };
      if (editing) {
        updateLocalCustomer(editing.id, localPayload);
      } else {
        addLocalCustomer(localPayload);
      }
      setFormOpen(false);
      showToast("success", editing ? "Customer updated" : "Customer added");
      return;
    }
    setSaving(true);
    const payload = {
      ...parsed.data,
      date_of_birth: parsed.data.date_of_birth || null,
      opted_out: optedOut,
      salon_id: activeSalon.id,
    };
    const { error } = editing
      ? await supabase.from("customers").update(payload).eq("id", editing.id)
      : await supabase.from("customers").insert(payload);
    setSaving(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setFormOpen(false);
    showToast("success", editing ? "Customer updated" : "Customer added");
    await qc.invalidateQueries({ queryKey: ["customers", activeSalon.id] });
  }

  const getCustomerCats = (customerId: string) => {
    const catIds = categoryMembers.filter((m) => m.customer_id === customerId).map((m) => m.category_id);
    return categories.filter((c) => catIds.includes(c.id));
  };

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || c.full_name.toLowerCase().includes(q) || c.phone.includes(search.trim());
    const matchesCat =
      !selectedCatId || categoryMembers.some((m) => m.category_id === selectedCatId && m.customer_id === c.id);
    return matchesSearch && matchesCat;
  });

  return (
    <ScreenShell
      title="Customers"
      subtitle={`${customers.length} customers`}
      rightSlot={
        <Pressable
          onPress={openNew}
          style={{
            backgroundColor: isDesktop ? p.accentSoft : p.surface,
            borderRadius: 999,
          }}
          className="h-9 w-9 items-center justify-center active:opacity-80"
        >
          <Icon name="plus" size={18} color={p.accent} />
        </Pressable>
      }
    >
      <View className="gap-4">
        <Input
          value={search}
          onChangeText={setSearch}
          placeholder="Search name or phone"
          leftIcon="search"
        />

        {/* Browse by service / auto-categories */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          <Pressable
            onPress={() => setSelectedCatId(null)}
            style={{
              backgroundColor: selectedCatId === null ? p.accent : p.surface,
              borderColor: selectedCatId === null ? p.accent : p.border,
            }}
            className="rounded-full border px-3.5 py-2 active:opacity-80"
          >
            <Text style={{ color: selectedCatId === null ? p.onAccent : p.ink, fontWeight: "500" }} className="text-xs">
              All customers
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const active = selectedCatId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCatId(active ? null : cat.id)}
                style={{
                  backgroundColor: active ? p.accent : p.surface,
                  borderColor: active ? p.accent : p.border,
                }}
                className="rounded-full border px-3.5 py-2 active:opacity-80"
              >
                <Text style={{ color: active ? p.onAccent : p.ink, fontWeight: "500" }} className="text-xs">
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View className="flex-row items-center justify-between px-1">
          <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
            Customer list ({filtered.length})
          </Text>
        </View>

        {isLoading ? (
          <View className="gap-3">
            <SkeletonCard lines={1} />
            <SkeletonCard lines={1} />
            <SkeletonCard lines={1} />
          </View>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No customers found"
            subtitle="Add a customer or adjust the category filter"
            actionLabel="Add customer"
            onAction={openNew}
          />
        ) : (
          <View className={isDesktop ? "flex-row flex-wrap gap-3" : "gap-2"}>
            {filtered.map((c) => {
              const cats = getCustomerCats(c.id);
              const badgeCat = cats[0];
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setDetailCustomer(c)}
                  style={isDesktop ? { width: "48.8%" } : undefined}
                  className="active:opacity-80"
                >
                  <Card className="p-4">
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-1 flex-row items-center gap-3">
                        <AvatarBadge name={c.full_name} size="md" tone="auto" />
                        <View className="flex-1">
                          <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                            {c.full_name}
                          </Text>
                          <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                            Last visit: {formatShortDate(c.last_visit_at)} · {c.total_visits} visits
                          </Text>
                        </View>
                      </View>
                      <View className="shrink-0 items-end gap-1">
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                          {formatCurrency(c.total_spent, currency)}
                        </Text>
                        {badgeCat ? (
                          <Badge
                            label={badgeCat.name}
                            tone={badgeCat.slug === "inactive" ? "warning" : badgeCat.slug === "regular" ? "success" : "accent"}
                          />
                        ) : (
                          <Badge label="New" tone="neutral" />
                        )}
                      </View>
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {/* Screen 21: Customer Categories & Add/Edit Form */}
      <ModalSheet
        visible={formOpen}
        title={editing ? "Edit customer" : "Add customer"}
        onClose={() => setFormOpen(false)}
      >
        <View className="gap-3 pb-4">
          {categories.length > 0 && (
            <View className="gap-2">
              <Text style={{ color: p.secondary }} className="text-xs font-medium">
                Auto-assigned categories
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {categories.map((cat) => (
                  <Badge key={cat.id} label={cat.name} tone="neutral" />
                ))}
              </View>
            </View>
          )}
          <Input label="Customer name" required value={fullName} onChangeText={setFullName} placeholder="e.g. Ananya Raj" />
          <Input label="Phone number" required value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+91 98765 43210" />
          {showField("gender") && (
            <Input
              label={isFieldRequired("gender") ? "Gender" : "Gender (optional)"}
              required={isFieldRequired("gender")}
              value={gender}
              onChangeText={setGender}
              placeholder="e.g. Female, Male, Other"
            />
          )}
          {showField("email") && (
            <Input
              label={isFieldRequired("email") ? "Email" : "Email (optional)"}
              required={isFieldRequired("email")}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          )}
          {showField("address") && (
            <Input
              label={isFieldRequired("address") ? "Address" : "Address (optional)"}
              required={isFieldRequired("address")}
              value={address}
              onChangeText={setAddress}
              placeholder="Street, City"
            />
          )}
          {showField("date_of_birth") && (
            <Input
              label={isFieldRequired("date_of_birth") ? "Date of birth" : "Date of birth (YYYY-MM-DD)"}
              required={isFieldRequired("date_of_birth")}
              value={dob}
              onChangeText={setDob}
              placeholder="1995-08-15"
            />
          )}
          {showField("notes") && (
            <Input
              label={isFieldRequired("notes") ? "Customer notes" : "Customer notes (optional)"}
              required={isFieldRequired("notes")}
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder="Preferences, allergies, notes"
            />
          )}

          <View className="flex-row items-center justify-between gap-3 py-1">
            <Text style={{ color: p.ink }} className="flex-1 text-sm">
              WhatsApp marketing consent
            </Text>
            <Switch value={consent} onValueChange={setConsent} trackColor={{ true: p.accent }} />
          </View>

          {editing && (
            <View className="flex-row items-center justify-between gap-3 py-1">
              <Text style={{ color: p.danger }} className="flex-1 text-sm">
                Opted out of promotions
              </Text>
              <Switch value={optedOut} onValueChange={setOptedOut} trackColor={{ true: p.danger }} />
            </View>
          )}

          <Button title="Save customer" onPress={() => void saveCustomer()} loading={saving} />
        </View>
      </ModalSheet>

      {/* Customer Profile Modal */}
      <ModalSheet
        visible={Boolean(detailCustomer)}
        title="Customer profile"
        onClose={() => setDetailCustomer(null)}
      >
        {detailCustomer && (
          <View className="gap-4 pb-4">
            <View className="flex-row items-center gap-3">
              <AvatarBadge name={detailCustomer.full_name} size="lg" tone="auto" />
              <View className="flex-1">
                <Text style={{ color: p.ink }} className="text-lg font-medium">
                  {detailCustomer.full_name}
                </Text>
                <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                  {detailCustomer.phone}
                </Text>
                <View className="mt-2 flex-row flex-wrap gap-2">
                  {getCustomerCats(detailCustomer.id).map((cat) => (
                    <Badge key={cat.id} label={cat.name} tone="warning" />
                  ))}
                </View>
              </View>
            </View>

            <View className="flex-row gap-2">
              <Card className="min-w-0 flex-1 p-3">
                <Text style={{ color: p.muted }} className="text-xs">Visits</Text>
                <Text style={[tabularStyle, { color: p.ink }]} className="mt-1 text-lg font-medium">{detailCustomer.total_visits}</Text>
              </Card>
              <Card className="min-w-0 flex-1 p-3">
                <Text style={{ color: p.muted }} className="text-xs">Spent</Text>
                <Text
                  style={[tabularStyle, { color: p.ink }]}
                  className="mt-1 text-lg font-medium"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.55}
                >
                  {formatCurrency(detailCustomer.total_spent, currency)}
                </Text>
              </Card>
              <Card className="min-w-0 flex-1 p-3">
                <Text style={{ color: p.muted }} className="text-xs">Last visit</Text>
                <Text style={[tabularStyle, { color: p.ink }]} className="mt-1 text-xs font-medium" numberOfLines={2}>
                  {formatShortDate(detailCustomer.last_visit_at)}
                </Text>
              </Card>
            </View>

            <Card className="gap-2">
              <View className="flex-row items-center justify-between">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Contact</Text>
                <Pressable onPress={() => openEdit(detailCustomer)} className="active:opacity-70">
                  <Text style={{ color: p.accentText }} className="text-xs font-medium">Edit</Text>
                </Pressable>
              </View>
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1 pr-1">
                  <Text style={{ color: p.muted }} className="text-xs">Phone</Text>
                  <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium" numberOfLines={1}>{detailCustomer.phone}</Text>
                </View>
                <Pressable
                  hitSlop={6}
                  className="flex-row items-center gap-1 active:opacity-70"
                  onPress={() => {
                    const digits = detailCustomer.phone.replace(/[^0-9]/g, "");
                    void Linking.openURL(`https://wa.me/${digits}`);
                  }}
                >
                  <Text style={{ color: p.accentText }} className="text-xs font-medium">WhatsApp</Text>
                  <Icon name="chevronRight" size={14} color={p.accentText} />
                </Pressable>
              </View>
              {!!detailCustomer.gender && (
                <Text style={{ color: p.secondary }} className="text-xs">Gender: {detailCustomer.gender}</Text>
              )}
              {!!detailCustomer.email && (
                <Text style={{ color: p.secondary }} className="text-xs">Email: {detailCustomer.email}</Text>
              )}
              {!!detailCustomer.address && (
                <Text style={{ color: p.secondary }} className="text-xs">Address: {detailCustomer.address}</Text>
              )}
            </Card>

            <Card className="gap-3">
              <Text style={{ color: p.ink }} className="text-sm font-medium">Visit history</Text>
              {customerBills.length === 0 ? (
                <Text style={{ color: p.muted }} className="text-xs">No completed bills yet</Text>
              ) : (
                customerBills.map((b) => {
                  const itemNames =
                    "bill_items" in b && Array.isArray(b.bill_items)
                      ? b.bill_items.map((it) => it.item_name).filter(Boolean)
                      : [];
                  return (
                    <Pressable
                      key={b.id}
                      onPress={() => {
                        setDetailCustomer(null);
                        router.push(`/(app)/invoice/${b.id}` as unknown as Href);
                      }}
                      style={{ borderBottomColor: p.border }}
                      className="flex-row items-center justify-between border-b pb-2 last:border-b-0 last:pb-0 active:opacity-75"
                    >
                      <View className="flex-1 pr-3">
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
                          {formatShortDate(b.created_at)} · {b.invoice_number}
                        </Text>
                        <Text style={{ color: p.secondary }} className="mt-0.5 text-xs" numberOfLines={2}>
                          {itemNames.length > 0 ? itemNames.join(", ") : "Tap to view services"}
                        </Text>
                      </View>
                      <View className="items-end gap-1">
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
                          {formatCurrency(b.total_amount, currency)}
                        </Text>
                        <Badge
                          label={b.payment_status}
                          tone={b.payment_status === "paid" ? "success" : "warning"}
                        />
                      </View>
                    </Pressable>
                  );
                })
              )}
            </Card>

            {!!detailCustomer.notes && (
              <Card>
                <Text style={{ color: p.ink }} className="text-xs font-medium">Customer notes</Text>
                <Text style={{ color: p.secondary }} className="mt-1 text-xs">{detailCustomer.notes}</Text>
              </Card>
            )}
          </View>
        )}
      </ModalSheet>
    </ScreenShell>
  );
}

import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { serviceSchema } from "@/lib/validation";
import { parseServicesFileContent, SAMPLE_SERVICES_CSV } from "@/lib/serviceImport";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency } from "@/lib/math";
import { Service, ServiceCategory } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { EmptyState } from "@/components/ui/EmptyState";

export default function ServicesScreen() {
  const { open } = useLocalSearchParams<{ open?: string }>();
  const activeSalon = useAppStore((s) => s.activeSalon);
  const activeRole = useAppStore((s) => s.activeRole);
  const allowedFeatures = useAppStore((s) => s.allowedFeatures);
  const inspectReadOnly = useAppStore((s) => s.inspectReadOnly);
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();
  const qc = useQueryClient();

  const localCategories = useLocalCatalogStore((s) => s.categories);
  const localServices = useLocalCatalogStore((s) => s.services);
  const addLocalCategory = useLocalCatalogStore((s) => s.addCategory);
  const addLocalService = useLocalCatalogStore((s) => s.addService);
  const updateLocalService = useLocalCatalogStore((s) => s.updateService);
  const toggleLocalServiceActive = useLocalCatalogStore((s) => s.toggleServiceActive);
  const importLocalServices = useLocalCatalogStore((s) => s.importServices);

  const isLocal = !activeSalon;
  const canManage =
    !inspectReadOnly &&
    (isLocal ||
      activeRole === "salon_owner" ||
      activeRole === "salon_manager" ||
      Boolean(allowedFeatures?.includes("services")));
  const currency = activeSalon?.currency ?? "INR";
  const defaultTaxRate = activeSalon?.default_tax_rate ?? 18;

  const [search, setSearch] = useState("");
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [comboOnly, setComboOnly] = useState(false);

  const [catModal, setCatModal] = useState(false);
  const [catName, setCatName] = useState("");

  const [uploadModal, setUploadModal] = useState(false);
  const [uploadText, setUploadText] = useState("");
  const [uploadFileName, setUploadFileName] = useState("");
  const [importing, setImporting] = useState(false);

  const [svcModal, setSvcModal] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [taxRate, setTaxRate] = useState(String(defaultTaxRate));
  const [duration, setDuration] = useState("30");
  const [description, setDescription] = useState("");
  const [isCombo, setIsCombo] = useState(false);
  const [comboIds, setComboIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open === "upload") setUploadModal(true);
    if (open === "add") setSvcModal(true);
  }, [open]);

  const { data: remoteCategories = [] } = useQuery({
    queryKey: ["service_categories", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_categories")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data as ServiceCategory[];
    },
  });

  const { data: remoteServices = [], isLoading: remoteLoading } = useQuery({
    queryKey: ["services", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("name", { ascending: true });
      if (error) throw error;
      return data as Service[];
    },
  });

  const categories = isLocal ? localCategories : remoteCategories;
  const services = isLocal ? localServices : remoteServices;
  const isLoading = isLocal ? false : remoteLoading;

  const uploadPreview = useMemo(
    () => (uploadText.trim() ? parseServicesFileContent(uploadText, defaultTaxRate) : null),
    [uploadText, defaultTaxRate],
  );

  function openNewService() {
    setEditing(null);
    setName("");
    setCategoryId(selectedCat);
    setPrice("");
    setTaxRate(String(activeSalon?.default_tax_rate ?? 18));
    setDuration("30");
    setDescription("");
    setIsCombo(false);
    setComboIds([]);
    setSvcModal(true);
  }

  function openEditService(svc: Service) {
    setEditing(svc);
    setName(svc.name);
    setCategoryId(svc.category_id);
    setPrice(String(svc.price));
    setTaxRate(String(svc.tax_rate));
    setDuration(String(svc.duration_minutes));
    setDescription(svc.description);
    setIsCombo(svc.is_combo);
    setComboIds(svc.combo_service_ids ?? []);
    setSvcModal(true);
  }

  async function saveCategory() {
    if (!catName.trim()) return;
    if (isLocal) {
      addLocalCategory(catName.trim());
      setCatName("");
      setCatModal(false);
      showToast("success", "Category added");
      return;
    }
    const { error } = await supabase
      .from("service_categories")
      .insert({ salon_id: activeSalon.id, name: catName.trim() });
    if (error) {
      showToast("error", error.message);
      return;
    }
    setCatName("");
    setCatModal(false);
    showToast("success", "Category added");
    await qc.invalidateQueries({ queryKey: ["service_categories", activeSalon.id] });
  }

  async function saveService() {
    const parsed = serviceSchema.safeParse({
      name,
      category_id: categoryId,
      description,
      price,
      tax_rate: taxRate,
      duration_minutes: duration,
      is_combo: isCombo,
    });
    if (!parsed.success) {
      showToast("error", parsed.error.issues[0]?.message ?? "Invalid service details");
      return;
    }
    if (isLocal) {
      const payload = {
        ...parsed.data,
        combo_service_ids: isCombo ? comboIds : [],
        is_active: editing ? editing.is_active : true,
      };
      if (editing) {
        updateLocalService(editing.id, payload);
      } else {
        addLocalService(payload);
      }
      setSvcModal(false);
      showToast("success", editing ? "Service updated" : "Service added");
      return;
    }
    setSaving(true);
    const payload = {
      ...parsed.data,
      combo_service_ids: isCombo ? comboIds : [],
      salon_id: activeSalon.id,
    };
    const { error } = editing
      ? await supabase.from("services").update(payload).eq("id", editing.id)
      : await supabase.from("services").insert(payload);
    setSaving(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setSvcModal(false);
    showToast("success", editing ? "Service updated" : "Service created");
    await qc.invalidateQueries({ queryKey: ["services", activeSalon.id] });
  }

  async function toggleActive(svc: Service) {
    if (isLocal) {
      toggleLocalServiceActive(svc.id);
      return;
    }
    const { error } = await supabase
      .from("services")
      .update({ is_active: !svc.is_active })
      .eq("id", svc.id);
    if (error) {
      showToast("error", error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["services", activeSalon?.id] });
  }

  function pickWebFile() {
    if (Platform.OS !== "web" || typeof document === "undefined") {
      showToast("info", "Paste CSV or JSON content below to import on mobile");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.tsv,.json,.txt,text/csv,application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        setUploadFileName(file.name);
        setUploadText(String(reader.result ?? ""));
      };
      reader.onerror = () => showToast("error", "Could not read selected file");
      reader.readAsText(file);
    };
    input.click();
  }

  function downloadSampleCsv() {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const blob = new Blob([SAMPLE_SERVICES_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "salon-services-sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportServices() {
    if (!uploadPreview || uploadPreview.error || uploadPreview.rows.length === 0) {
      showToast("error", uploadPreview?.error ?? "Upload a valid CSV or JSON file first");
      return;
    }
    setImporting(true);
    try {
      if (isLocal) {
        const res = importLocalServices(uploadPreview.rows);
        setUploadModal(false);
        setUploadText("");
        setUploadFileName("");
        showToast(
          "success",
          `Imported ${res.added} new, ${res.updated} updated services`,
        );
        return;
      }

      const categoryMap = new Map<string, string>();
      for (const c of categories) categoryMap.set(c.name.toLowerCase(), c.id);

      const uniqueCatNames = Array.from(
        new Set(uploadPreview.rows.map((r) => r.category.trim()).filter(Boolean)),
      ).filter((cat) => !categoryMap.has(cat.toLowerCase()));

      for (const cat of uniqueCatNames) {
        const { data: createdCat } = await supabase
          .from("service_categories")
          .insert({ salon_id: activeSalon.id, name: cat })
          .select("id, name")
          .single();
        if (createdCat) categoryMap.set(createdCat.name.toLowerCase(), createdCat.id);
      }

      const rowsToInsert = uploadPreview.rows.map((row) => ({
        salon_id: activeSalon.id,
        category_id: row.category ? (categoryMap.get(row.category.toLowerCase()) ?? null) : null,
        name: row.name,
        description: row.description,
        price: row.price,
        tax_rate: row.tax_rate,
        duration_minutes: row.duration_minutes,
        is_combo: row.is_combo,
        combo_service_ids: [],
        is_active: true,
      }));

      const { error } = await supabase.from("services").insert(rowsToInsert);
      if (error) {
        showToast("error", error.message);
        return;
      }
      setUploadModal(false);
      setUploadText("");
      setUploadFileName("");
      showToast("success", `Imported ${rowsToInsert.length} services`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["services", activeSalon.id] }),
        qc.invalidateQueries({ queryKey: ["service_categories", activeSalon.id] }),
      ]);
    } finally {
      setImporting(false);
    }
  }

  const filtered = services.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || s.name.toLowerCase().includes(q);
    const matchesCat = !selectedCat || s.category_id === selectedCat;
    const matchesCombo = !comboOnly || s.is_combo;
    return matchesSearch && matchesCat && matchesCombo;
  });

  const singleServices = services.filter((s) => !s.is_combo && s.id !== editing?.id);

  return (
    <ScreenShell
      title="Services & pricing"
      subtitle="Catalog & combo packages"
      showBack
      rightSlot={
        canManage ? (
          <View className="flex-row items-center gap-2">
            <Button title="Import" variant="outline" size="sm" onPress={() => setUploadModal(true)} />
            <Button title="Add" variant="outline" size="sm" onPress={openNewService} />
          </View>
        ) : undefined
      }
    >
      <View className="gap-4">
        <Input
          value={search}
          onChangeText={setSearch}
          placeholder="Search services"
          leftIcon="search"
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() => {
                setSelectedCat(null);
                setComboOnly(false);
              }}
              style={{
                backgroundColor: !selectedCat && !comboOnly ? p.accent : p.surface,
                borderColor: !selectedCat && !comboOnly ? p.accent : p.border,
              }}
              className="rounded-full border px-3.5 py-2 active:opacity-80"
            >
              <Text style={{ color: !selectedCat && !comboOnly ? p.onAccent : p.ink }} className="text-xs font-medium">
                All
              </Text>
            </Pressable>
            {categories.map((cat) => {
              const active = selectedCat === cat.id && !comboOnly;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    setComboOnly(false);
                    setSelectedCat(cat.id);
                  }}
                  style={{
                    backgroundColor: active ? p.accent : p.surface,
                    borderColor: active ? p.accent : p.border,
                  }}
                  className="rounded-full border px-3.5 py-2 active:opacity-80"
                >
                  <Text style={{ color: active ? p.onAccent : p.ink }} className="text-xs font-medium">
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => {
                setSelectedCat(null);
                setComboOnly((v) => !v);
              }}
              style={{
                backgroundColor: comboOnly ? p.accent : p.surface,
                borderColor: comboOnly ? p.accent : p.border,
              }}
              className="rounded-full border px-3.5 py-2 active:opacity-80"
            >
              <Text style={{ color: comboOnly ? p.onAccent : p.ink }} className="text-xs font-medium">
                Combos
              </Text>
            </Pressable>
            {canManage && (
              <Pressable
                onPress={() => setCatModal(true)}
                style={{ backgroundColor: p.accentSoft }}
                className="rounded-full px-3.5 py-2 active:opacity-80"
              >
                <Text style={{ color: p.accentText }} className="text-xs font-medium">
                  + Category
                </Text>
              </Pressable>
            )}
          </View>
        </ScrollView>

        <View className="flex-row items-center justify-between px-1">
          <Text style={{ color: p.ink }} className="text-sm font-medium">
            Active services
          </Text>
          <Text style={[tabularStyle, { color: p.muted }]} className="text-xs font-medium">
            {filtered.length} total
          </Text>
        </View>

        {isLoading ? (
          <View className="gap-3">
            <SkeletonCard lines={1} />
            <SkeletonCard lines={1} />
          </View>
        ) : filtered.length === 0 ? (
          <View className="gap-3">
            <EmptyState
              title="No services found"
              subtitle="Add services manually or import a CSV or JSON file"
              actionLabel={canManage ? "Add service" : undefined}
              onAction={canManage ? openNewService : undefined}
            />
            {canManage && (
              <Button
                title="Import CSV or JSON"
                variant="secondary"
                onPress={() => setUploadModal(true)}
              />
            )}
          </View>
        ) : (
          <View className="gap-2">
            {filtered.map((svc) => (
              <Card key={svc.id} className="p-4">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1 flex-row items-center gap-3">
                    <View
                      style={{ backgroundColor: p.surfaceAlt }}
                      className="h-9 w-9 items-center justify-center rounded-lg"
                    >
                      <Icon name="sparkles" size={16} color={p.secondary} />
                    </View>
                    <View className="flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text style={{ color: p.ink }} className="shrink text-sm font-medium" numberOfLines={1}>
                          {svc.name}
                        </Text>
                        {svc.is_combo && <Badge label="Combo" tone="accent" />}
                        {!svc.is_active && <Badge label="Off" tone="danger" />}
                      </View>
                      <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                        {svc.duration_minutes} min · Tax {svc.tax_rate}%
                      </Text>
                    </View>
                  </View>

                  <View className="shrink-0 items-end gap-1">
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                      {formatCurrency(svc.price, currency)}
                    </Text>
                    {canManage && (
                      <View className="flex-row gap-3">
                        <Pressable onPress={() => openEditService(svc)} className="active:opacity-70">
                          <Text style={{ color: p.accentText }} className="text-xs font-medium">
                            Edit
                          </Text>
                        </Pressable>
                        <Pressable onPress={() => void toggleActive(svc)} className="active:opacity-70">
                          <Text style={{ color: p.muted }} className="text-xs font-medium">
                            {svc.is_active ? "Disable" : "Enable"}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>

      <ModalSheet visible={catModal} title="New service category" onClose={() => setCatModal(false)}>
        <View className="gap-4 pb-4">
          <Input label="Category name" required value={catName} onChangeText={setCatName} placeholder="e.g. Hair, Skin" />
          <Button title="Save category" onPress={() => void saveCategory()} disabled={!catName.trim()} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={uploadModal}
        title="Import services"
        onClose={() => setUploadModal(false)}
      >
        <View className="gap-3 pb-4">
          <Text style={{ color: p.secondary }} className="text-xs leading-5">
            Import an existing CSV, TSV, or JSON list. Billing and dashboard update automatically
          </Text>

          <View className="flex-row gap-2">
            <Button
              title={uploadFileName ? `Selected: ${uploadFileName}` : "Choose CSV / JSON"}
              variant="secondary"
              onPress={pickWebFile}
              className="flex-1"
            />
            {Platform.OS === "web" && (
              <Button title="Sample" variant="ghost" onPress={downloadSampleCsv} />
            )}
          </View>

          <Input
            label="Or paste CSV / JSON rows"
            value={uploadText}
            onChangeText={setUploadText}
            placeholder={"name,category,price,duration_minutes,tax_rate\nClassic Haircut,Hair,350,30,18"}
            multiline
            numberOfLines={6}
            style={{ minHeight: 110, textAlignVertical: "top" }}
          />

          {uploadPreview && (
            <Card className="gap-1 p-3">
              {uploadPreview.error ? (
                <Text style={{ color: p.danger }} className="text-xs font-medium">
                  {uploadPreview.error}
                </Text>
              ) : (
                <>
                  <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
                    Ready to import {uploadPreview.rows.length} services
                    {uploadPreview.skipped > 0 ? ` (${uploadPreview.skipped} skipped)` : ""}
                  </Text>
                  <Text style={[tabularStyle, { color: p.muted }]} className="text-xs" numberOfLines={2}>
                    {uploadPreview.rows
                      .slice(0, 4)
                      .map((r) => `${r.name} (${formatCurrency(r.price, currency)})`)
                      .join(", ")}
                  </Text>
                </>
              )}
            </Card>
          )}

          <Button
            title={
              uploadPreview && !uploadPreview.error && uploadPreview.rows.length > 0
                ? `Import ${uploadPreview.rows.length} services`
                : "Import services"
            }
            onPress={() => void handleImportServices()}
            loading={importing}
            disabled={!uploadPreview || Boolean(uploadPreview.error) || uploadPreview.rows.length === 0}
          />
        </View>
      </ModalSheet>

      {/* Screen 23: Add Service & Combo */}
      <ModalSheet
        visible={svcModal}
        title={editing ? "Edit service" : "Add service"}
        onClose={() => setSvcModal(false)}
      >
        <View className="gap-3 pb-4">
          {/* Segmented Toggle: Single service | Combo package */}
          <View style={{ backgroundColor: p.surfaceAlt }} className="flex-row rounded-lg p-1">
            {[
              { label: "Single service", value: false },
              { label: "Combo package", value: true },
            ].map((opt) => (
              <Pressable
                key={opt.label}
                onPress={() => setIsCombo(opt.value)}
                style={{ backgroundColor: isCombo === opt.value ? p.surface : "transparent" }}
                className="flex-1 rounded-md py-2 active:opacity-80"
              >
                <Text
                  style={{ color: isCombo === opt.value ? p.ink : p.muted }}
                  className="text-center text-xs font-medium"
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Input
            label={isCombo ? "Combo name" : "Service name"}
            required
            value={name}
            onChangeText={setName}
            placeholder={isCombo ? "e.g. Premium Hair Spa Combo" : "e.g. Classic Haircut"}
          />

          {categories.length > 0 && (
            <View className="gap-2">
              <Text style={{ color: p.secondary }} className="text-xs font-medium">
                Category
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2">
                  {categories.map((cat) => {
                    const active = categoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setCategoryId(active ? null : cat.id)}
                        style={{
                          backgroundColor: active ? p.accentSoft : p.surface,
                          borderColor: active ? p.accent : p.border,
                        }}
                        className="rounded-lg border px-3 py-2 active:opacity-80"
                      >
                        <Text style={{ color: active ? p.accentText : p.ink }} className="text-xs font-medium">
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          )}

          <View className="flex-row gap-3">
            <Input
              label={`Price (${currency})`}
              required
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              placeholder="1200"
              containerClassName="flex-1"
            />
            <Input
              label="Duration (min)"
              value={duration}
              onChangeText={setDuration}
              keyboardType="number-pad"
              placeholder="30"
              containerClassName="flex-1"
            />
          </View>

          <Input
            label="Tax rate (%)"
            value={taxRate}
            onChangeText={setTaxRate}
            keyboardType="decimal-pad"
            placeholder="18"
          />

          {isCombo && singleServices.length > 0 && (
            <View className="gap-2">
              <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs font-medium">
                Combo includes ({comboIds.length})
              </Text>
              {singleServices.map((s) => {
                const checked = comboIds.includes(s.id);
                return (
                  <Pressable
                    key={s.id}
                    onPress={() =>
                      setComboIds((prev) =>
                        prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id],
                      )
                    }
                    style={{
                      backgroundColor: checked ? p.accentSoft : p.surface,
                      borderColor: checked ? p.accent : p.border,
                    }}
                    className="flex-row items-center justify-between gap-2 rounded-lg border px-3 py-2 active:opacity-80"
                  >
                    <Text style={[tabularStyle, { color: p.ink }]} className="flex-1 pr-1 text-xs font-medium">
                      {s.name} · {formatCurrency(s.price, currency)}
                    </Text>
                    <Switch
                      value={checked}
                      onValueChange={() =>
                        setComboIds((prev) =>
                          prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id],
                        )
                      }
                      trackColor={{ true: p.accent }}
                    />
                  </Pressable>
                );
              })}
            </View>
          )}

          <Input label="Description" value={description} onChangeText={setDescription} placeholder="Optional notes" multiline />

          <Button title="Save service" onPress={() => void saveService()} loading={saving} />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}

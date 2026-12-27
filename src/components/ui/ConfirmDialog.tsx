import { Modal, Pressable, Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { Button } from "./Button";

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const p = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel="Dismiss dialog"
        style={{ backgroundColor: p.overlay }}
        className="flex-1 items-center justify-center px-4"
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
          style={{
            backgroundColor: p.surface,
            borderColor: p.border,
            borderRadius: 26,
            shadowColor: p.ink,
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.12,
            shadowRadius: 24,
            elevation: 8,
          }}
          className="w-full max-w-sm border p-5"
        >
          <Text style={{ color: p.ink, fontWeight: "500" }} className="text-lg">
            {title}
          </Text>
          <Text style={{ color: p.secondary }} className="mt-2 text-sm leading-5">
            {message}
          </Text>
          <View className="mt-5 flex-row gap-3">
            <Button
              title={cancelLabel}
              variant="outline"
              onPress={onCancel}
              disabled={loading}
              className="flex-1"
            />
            <Button
              title={confirmLabel}
              variant={tone === "danger" ? "danger" : "primary"}
              onPress={onConfirm}
              loading={loading}
              className="flex-1"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

import { PropsWithChildren } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/useTheme";
import { Icon } from "./Icon";

interface ModalSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
}

export function ModalSheet({ visible, title, onClose, children }: PropsWithChildren<ModalSheetProps>) {
  const p = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ backgroundColor: p.overlay }}
        className="flex-1 justify-end sm:items-center sm:justify-center sm:p-6"
      >
        <View
          style={{
            backgroundColor: p.bg,
            borderColor: p.border,
            maxHeight: "90%",
            paddingBottom: Math.max(insets.bottom, 20),
          }}
          className="w-full rounded-t-2xl border px-5 pt-5 sm:max-w-lg sm:rounded-2xl"
        >
          <View className="mb-4 flex-row items-center justify-between gap-3">
            <Text style={{ color: p.ink, fontWeight: "500" }} className="flex-1 text-lg" numberOfLines={2}>
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={{ backgroundColor: p.surfaceAlt, borderColor: p.border, borderWidth: 1 }}
              className="h-8 w-8 items-center justify-center rounded-lg active:opacity-75"
            >
              <Icon name="close" size={16} color={p.secondary} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

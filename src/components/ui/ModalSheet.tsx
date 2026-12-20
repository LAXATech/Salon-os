import { PropsWithChildren } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/useTheme";

interface ModalSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
}

export function ModalSheet({ visible, title, onClose, children }: PropsWithChildren<ModalSheetProps>) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1 justify-end bg-black/50 sm:items-center sm:justify-center sm:p-6"
      >
        <View
          style={{
            backgroundColor: p.bg,
            borderColor: p.border,
            paddingBottom: Math.max(24, insets.bottom + 12),
          }}
          className="max-h-[90%] w-full rounded-t-3xl border px-5 pt-5 sm:max-w-lg sm:rounded-3xl"
        >
          <View className="mb-4 flex-row items-start justify-between gap-3">
            <Text style={{ color: p.ink }} className="flex-1 text-xl font-bold" numberOfLines={2}>
              {title}
            </Text>
            <Pressable onPress={onClose} hitSlop={8} className="shrink-0 rounded-lg px-2 py-1">
              <Text style={{ color: p.muted }} className="text-sm font-semibold">
                Close
              </Text>
            </Pressable>
          </View>
          <ScrollView
            style={{ flexShrink: 1 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

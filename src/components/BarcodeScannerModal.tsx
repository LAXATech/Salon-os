import { useCallback, useEffect, useRef } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { BarcodeScanningResult, CameraView, useCameraPermissions } from "expo-camera";
import { useTheme } from "@/theme/useTheme";

interface BarcodeScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScanned: (value: string) => void;
}

export function BarcodeScannerModal({ visible, onClose, onScanned }: BarcodeScannerModalProps) {
  const p = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  useEffect(() => {
    if (!visible) {
      handled.current = false;
      return;
    }
    if (!permission?.granted) void requestPermission();
  }, [visible, permission?.granted, requestPermission]);

  const onBarcodeScanned = useCallback(
    ({ data }: BarcodeScanningResult) => {
      if (handled.current) return;
      handled.current = true;
      onScanned(data);
    },
    [onScanned],
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {permission?.granted ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "qr"],
            }}
            onBarcodeScanned={onBarcodeScanned}
          />
        ) : (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-center text-base font-medium text-white">
              Camera access is needed to scan product barcodes
            </Text>
            <Pressable
              onPress={() => void requestPermission()}
              className="mt-4 rounded-lg bg-white px-5 py-3 active:opacity-85"
            >
              <Text style={{ color: p.ink }} className="font-medium">Allow camera</Text>
            </Pressable>
          </View>
        )}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close barcode scanner"
          className="absolute left-5 right-5 top-14 items-center rounded-lg bg-black/70 px-4 py-3 active:opacity-85"
        >
          <Text className="font-medium text-white">Close scanner</Text>
        </Pressable>
        {permission?.granted && (
          <View pointerEvents="none" className="absolute left-10 right-10 top-1/2 h-40 -translate-y-20 rounded-xl border-2 border-white/80" />
        )}
      </View>
    </Modal>
  );
}

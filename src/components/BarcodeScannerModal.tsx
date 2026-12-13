import { Ionicons } from '@expo/vector-icons';
import { BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { COLORS, RADII } from '../theme';

interface BarcodeScannerModalProps {
  visible: boolean;
  title?: string;
  onClose: () => void;
  onScanned: (barcode: string) => void;
}

export function BarcodeScannerModal(props: BarcodeScannerModalProps) {
  return props.visible ? <BarcodeScannerModalContent {...props} /> : null;
}

function BarcodeScannerModalContent({
  visible,
  title = 'Escanear código de barras',
  onClose,
  onScanned,
}: BarcodeScannerModalProps) {
  const { height } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  const requested = useRef(false);
  useEffect(() => {
    if (!requested.current && Platform.OS !== 'web' && permission?.canAskAgain && !permission.granted) {
      requested.current = true;
      void requestPermission();
    }
  }, [permission, requestPermission]);

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    const code = result.data?.trim();
    if (!code) return;
    const now = Date.now();
    if (lastScanRef.current.code === code && now - lastScanRef.current.time < 1500) {
      return;
    }
    lastScanRef.current = { code, time: now };
    onScanned(code);
  };

  const handleManualSubmit = () => {
    const clean = manualCode.trim();
    if (!clean) return;
    onScanned(clean);
    setManualCode('');
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView
          style={styles.card}
          contentContainerStyle={styles.cardContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="barcode-outline" size={24} color={COLORS.primary} />
              <Text style={styles.title}>{title}</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </Pressable>
          </View>

          <View style={[styles.cameraWrapper, permission?.granted && { height: Math.max(200, Math.min(300, height * 0.55)) }]}>
            {!permission ? (
              <View style={styles.centerBox}>
                <Text style={styles.infoText}>Verificando permiso de cámara...</Text>
              </View>
            ) : !permission.granted ? (
              <View style={styles.centerBox}>
                <Ionicons name="camera-outline" size={48} color={COLORS.textMuted} />
                <Text style={styles.infoText}>
                  Se necesita permiso de cámara para escanear códigos de barras.
                </Text>
                <Pressable onPress={() => void requestPermission()} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Permitir cámara</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <CameraView
                  style={styles.camera}
                  facing="back"
                  enableTorch={torch}
                  barcodeScannerSettings={{
                    barcodeTypes: [
                      'ean13',
                      'ean8',
                      'upc_a',
                      'upc_e',
                      'code128',
                      'code39',
                      'code93',
                      'itf14',
                      'qr',
                    ],
                  }}
                  onBarcodeScanned={handleBarcodeScanned}
                />
                <View pointerEvents="none" style={styles.scanFrameOverlay}>
                  <View style={styles.scanFrame} />
                  <Text style={styles.scanHint}>Apunta el código dentro del recuadro</Text>
                </View>
                <Pressable onPress={() => setTorch((t) => !t)} style={styles.torchBtn}>
                  <Ionicons
                    name={torch ? 'flash' : 'flash-outline'}
                    size={22}
                    color={COLORS.white}
                  />
                  <Text style={styles.torchText}>{torch ? 'Linterna ON' : 'Linterna'}</Text>
                </Pressable>
              </>
            )}
          </View>

          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="O escribe el código..."
              placeholderTextColor={COLORS.textMuted}
              value={manualCode}
              onChangeText={setManualCode}
              onSubmitEditing={handleManualSubmit}
              returnKeyType="done"
            />
            <Pressable onPress={handleManualSubmit} style={styles.manualBtn}>
              <Text style={styles.manualBtnText}>Usar código</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  card: {
    width: '100%',
    maxWidth: 560,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    flexGrow: 0,
    maxHeight: '100%',
  },
  cardContent: {
    padding: 20,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  closeBtn: {
    padding: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceAlt,
  },
  cameraWrapper: {
    minHeight: 200,
    borderRadius: RADII.lg,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  centerBox: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  infoText: {
    color: COLORS.white,
    textAlign: 'center',
    fontSize: 15,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
  },
  scanFrameOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanFrame: {
    width: '72%',
    height: 120,
    borderWidth: 3,
    borderColor: '#38BDF8',
    borderRadius: RADII.md,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  scanHint: {
    marginTop: 12,
    color: COLORS.white,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.sm,
    fontSize: 13,
    fontWeight: '600',
  },
  torchBtn: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.md,
  },
  torchText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '600',
  },
  manualRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  manualInput: {
    minWidth: 150,
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  manualBtn: {
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: RADII.md,
  },
  manualBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
});

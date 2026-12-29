import { CategoryManager } from '../components/CategoryManager';
import { CategoryChange } from '../utils/categories';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { UpdateCard } from '../components/UpdateCard';
import { COLORS, RADII } from '../theme';
import { BackupPayload, CashMovement, CreditPayment, Product, Sale, StoreSettings } from '../types/pos';
import { exportTextFile, pickJsonBackupFile } from '../utils/deviceExport';
import { parseBackupPayload } from '../utils/exportFormats';
import { createStoreBackup } from '../db/posRepository';

interface SettingsScreenProps {
  onCategoryChange: (change: CategoryChange) => Promise<void>;
  settings: StoreSettings;
  products: Product[];
  sales: Sale[];
  cashMovements: CashMovement[];
  creditPayments: CreditPayment[];
  onSaveSettings: (next: StoreSettings) => Promise<void>;
  onRestoreBackup: (payload: BackupPayload) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
}

const CURRENCIES = ['$', 'S/', 'Q', '€', 'Bs.', '₡'];

export function SettingsScreen({
  onCategoryChange,
  settings,
  products,
  onSaveSettings,
  onRestoreBackup,
  onResetDemo,
  onClearAll,
}: SettingsScreenProps) {
  const [storeName, setStoreName] = useState(settings.storeName);
  const [storeAddress, setStoreAddress] = useState(settings.storeAddress);
  const [storePhone, setStorePhone] = useState(settings.storePhone);
  const [taxId, setTaxId] = useState(settings.taxId);
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol);
  const [taxRateText, setTaxRateText] = useState(String(settings.taxRatePercent));
  const [taxIncluded, setTaxIncluded] = useState(settings.taxIncluded);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter);
  const [saving, setSaving] = useState(false);
  const restoreLock = useRef(false);

  const handleSave = async () => {
    const parsedTax = parseFloat(taxRateText.replace(',', '.')) || 0;
    try {
      setSaving(true);
      await onSaveSettings({
        ...settings,
        storeName: storeName.trim() || 'Mi Tienda',
        storeAddress: storeAddress.trim(),
        storePhone: storePhone.trim(),
        taxId: taxId.trim(),
        currencySymbol: currencySymbol.trim() || '$',
        taxRatePercent: Math.max(0, Math.min(50, parsedTax)),
        taxIncluded,
        receiptFooter: receiptFooter.trim(),
      });
      Alert.alert('Guardado', 'Los ajustes de la tienda se actualizaron correctamente.');
    } catch (error) {
      Alert.alert('No se pudieron guardar los ajustes', error instanceof Error ? error.message : 'Intenta nuevamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const payload = await createStoreBackup();
      const dateTag = new Date().toISOString().slice(0, 10);
      await exportTextFile(
        `respaldo_tienda_${dateTag}.json`,
        JSON.stringify(payload, null, 2),
        'application/json',
        'Guardar respaldo JSON'
      );
    } catch (err) {
      Alert.alert(
        'Error al respaldar',
        err instanceof Error ? err.message : 'No se pudo exportar el respaldo.'
      );
    }
  };

  const handleImportBackup = async () => {
    try {
      const raw = await pickJsonBackupFile();
      if (!raw) return;
      const payload = parseBackupPayload(raw);
      Alert.alert(
        'Confirmar restauración',
        `Se restaurarán ${payload.products.length} productos, ${payload.sales.length} ventas, ${payload.creditPayments?.length ?? 0} abonos y ${payload.stockMovements?.length ?? 0} movimientos de inventario. Esto reemplazará los datos actuales.${payload.version === 1 ? " Este respaldo antiguo puede no incluir el historial de inventario." : ""}`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Restaurar',
            onPress: () => {
              if (restoreLock.current) return;
              restoreLock.current = true;
              void onRestoreBackup(payload).catch(error => {
                Alert.alert('No se pudo restaurar', error instanceof Error ? error.message : 'Verifica el archivo e intenta nuevamente.');
              }).finally(() => { restoreLock.current = false; });
            },
          },
        ]
      );
    } catch (err) {
      Alert.alert(
        'Respaldo inválido',
        err instanceof Error ? err.message : 'No se pudo leer el archivo JSON.'
      );
    }
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Ajustes y Respaldo</Text>
      <Text style={styles.subtitle}>
        Configura los datos del ticket, moneda, impuestos y respaldos locales
      </Text>

      {Platform.OS === 'android' && <UpdateCard />}
      <CategoryManager products={products} saved={settings.categories} onChange={onCategoryChange} />

      <View style={styles.grid}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Datos de la tienda (Ticket)</Text>

          <Text style={styles.label}>Nombre de la tienda</Text>
          <TextInput style={styles.input} value={storeName} onChangeText={setStoreName} />

          <Text style={styles.label}>Dirección</Text>
          <TextInput style={styles.input} value={storeAddress} onChangeText={setStoreAddress} />

          <View style={styles.twoCol}>
            <View style={styles.contactField}>
              <Text style={styles.label}>Teléfono</Text>
              <TextInput style={styles.input} value={storePhone} onChangeText={setStorePhone} />
            </View>
            <View style={styles.contactField}>
              <Text style={styles.label}>RFC / NIT / RUC (opcional)</Text>
              <TextInput style={styles.input} value={taxId} onChangeText={setTaxId} />
            </View>
          </View>

          <Text style={styles.label}>Mensaje al pie del ticket</Text>
          <TextInput
            style={styles.input}
            value={receiptFooter}
            onChangeText={setReceiptFooter}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Moneda e impuestos</Text>

          <Text style={styles.label}>Símbolo de moneda</Text>
          <View style={styles.currencyRow}>
            {CURRENCIES.map((sym) => (
              <Pressable
                key={sym}
                onPress={() => setCurrencySymbol(sym)}
                style={[
                  styles.currencyChip,
                  currencySymbol === sym && styles.currencyChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.currencyText,
                    currencySymbol === sym && { color: COLORS.white },
                  ]}
                >
                  {sym}
                </Text>
              </Pressable>
            ))}
            <TextInput
              style={[styles.input, { width: 80, textAlign: 'center' }]}
              value={currencySymbol}
              onChangeText={setCurrencySymbol}
              maxLength={5}
            />
          </View>

          <Text style={styles.label}>Impuesto / IVA (%)</Text>
          <TextInput
            style={styles.input}
            value={taxRateText}
            onChangeText={setTaxRateText}
            keyboardType="decimal-pad"
            placeholder="0"
          />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Impuesto incluido en precios</Text>
              <Text style={styles.switchSub}>
                Actívalo si tus precios de venta ya incluyen IVA
              </Text>
            </View>
            <Switch
              value={taxIncluded}
              onValueChange={setTaxIncluded}
              trackColor={{ false: '#CBD5E1', true: COLORS.primaryLight }}
              thumbColor={taxIncluded ? COLORS.primary : '#94A3B8'}
            />
          </View>

          <Pressable
            onPress={() => void handleSave()}
            disabled={saving}
            style={styles.saveBtn}
          >
            <Ionicons name="save-outline" size={20} color={COLORS.white} />
            <Text style={styles.saveBtnText}>
              {saving ? 'Guardando...' : 'Guardar configuración'}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Respaldos y base de datos local (Sin internet)</Text>
        <Text style={styles.backupDesc}>
          Todos tus datos se guardan en este dispositivo. Exporta un archivo JSON periódico para
          resguardar tu inventario y ventas en Drive, USB o WhatsApp.
        </Text>

        <View style={styles.backupActions}>
          <Pressable onPress={() => void handleExportBackup()} style={styles.backupBtn}>
            <Ionicons name="cloud-upload-outline" size={20} color={COLORS.white} />
            <Text style={styles.backupBtnText}>Exportar respaldo JSON</Text>
          </Pressable>

          <Pressable onPress={() => void handleImportBackup()} style={styles.restoreBtn}>
            <Ionicons name="cloud-download-outline" size={20} color={COLORS.text} />
            <Text style={styles.restoreBtnText}>Restaurar respaldo JSON</Text>
          </Pressable>

          <Pressable
            onPress={() =>
              Alert.alert(
                'Cargar productos demo',
                'Esto reemplazará tus datos actuales con el catálogo de ejemplo.',
                [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Cargar demo', onPress: () => void onResetDemo() },
                ]
              )
            }
            style={styles.restoreBtn}
          >
            <Ionicons name="refresh-outline" size={20} color={COLORS.primary} />
            <Text style={[styles.restoreBtnText, { color: COLORS.primary }]}>
              Restablecer catálogo demo
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              Alert.alert(
                'Vaciar todo',
                'Se eliminarán todos los productos, ventas y movimientos de caja.',
                [
                  { text: 'Cancelar', style: 'cancel' },
                  {
                    text: 'Vaciar todo',
                    style: 'destructive',
                    onPress: () => void onClearAll(),
                  },
                ]
              )
            }
            style={[styles.restoreBtn, { borderColor: COLORS.dangerLight }]}
          >
            <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
            <Text style={[styles.restoreBtnText, { color: COLORS.danger }]}>
              Vaciar datos
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: 16,
    gap: 12,
    paddingBottom: 28,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  grid: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  card: {
    flex: 1,
    minWidth: 260,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  contactField: {
    gap: 4,
  },
  twoCol: {
    gap: 10,
  },
  currencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  currencyChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  currencyChipActive: {
    backgroundColor: COLORS.primary,
  },
  currencyText: {
    fontWeight: '800',
    color: COLORS.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bg,
    padding: 12,
    borderRadius: RADII.md,
    gap: 10,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  switchSub: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: RADII.md,
    marginTop: 6,
  },
  saveBtnText: {
    color: COLORS.white,
    fontWeight: '800',
    fontSize: 15,
  },
  backupDesc: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  backupActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  backupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  backupBtnText: {
    flexShrink: 1,
    color: COLORS.white,
    fontWeight: '700',
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  restoreBtnText: {
    flexShrink: 1,
    color: COLORS.text,
    fontWeight: '700',
  },
});

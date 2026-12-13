import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { COLORS, RADII } from '../theme';
import { Product, ProductInput } from '../types/pos';
import { fitsFieldPair } from '../utils/layout';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface ProductFormModalProps {
  visible: boolean;
  initialProduct: Product | null;
  currencySymbol: string;
  categories: string[];
  onClose: () => void;
  onSave: (input: ProductInput) => Promise<void>;
}

const DEFAULT_UNITS = ['pza', 'kg', 'lt', 'paq', 'caja'];

export function ProductFormModal(props: ProductFormModalProps) {
  return props.visible ? <ProductFormModalContent key={props.initialProduct?.id} {...props} /> : null;
}

function ProductFormModalContent({
  visible,
  initialProduct,
  currencySymbol,
  categories,
  onClose,
  onSave,
}: ProductFormModalProps) {
  const { fontScale } = useWindowDimensions();
  const [formWidth, setFormWidth] = useState(0);
  const wide = fitsFieldPair(formWidth, fontScale);
  const groupStyle = [styles.group, wide && styles.row];
  const fieldStyle = wide ? styles.half : undefined;

  const [name, setName] = useState(initialProduct?.name ?? '');
  const [barcode, setBarcode] = useState(initialProduct?.barcode ?? '');
  const [category, setCategory] = useState(initialProduct?.category ?? 'Abarrotes');
  const [unit, setUnit] = useState(initialProduct?.unit ?? 'pza');
  const [costPrice, setCostPrice] = useState(String(initialProduct?.costPrice ?? ''));
  const [salePrice, setSalePrice] = useState(String(initialProduct?.salePrice ?? ''));
  const [stock, setStock] = useState(String(initialProduct?.stock ?? '0'));
  const [minStock, setMinStock] = useState(String(initialProduct?.minStock ?? '5'));
  const [active, setActive] = useState(initialProduct?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const parsedCost = parseFloat(costPrice.replace(',', '.')) || 0;
  const parsedSale = parseFloat(salePrice.replace(',', '.')) || 0;
  const marginPct =
    parsedCost > 0 ? (((parsedSale - parsedCost) / parsedCost) * 100).toFixed(1) : null;

  const suggestedCategories = Array.from(
    new Set(['Abarrotes', 'Bebidas', 'Lácteos', 'Snacks', 'Limpieza', 'Panadería', ...categories])
  );

  const handleSubmit = async () => {
    if (!name.trim()) {
      Alert.alert('Dato requerido', 'Ingresa el nombre del producto.');
      return;
    }
    if (parsedSale <= 0) {
      Alert.alert('Precio inválido', 'Ingresa un precio de venta mayor a 0.');
      return;
    }

    try {
      setSaving(true);
      await onSave({
        id: initialProduct?.id,
        name: name.trim(),
        barcode: barcode.trim(),
        category: category.trim() || 'General',
        unit: unit.trim() || 'pza',
        costPrice: Math.max(0, parsedCost),
        salePrice: Math.max(0, parsedSale),
        stock: Math.max(0, parseInt(stock, 10) || 0),
        minStock: Math.max(0, parseInt(minStock, 10) || 0),
        active,
      });
      onClose();
    } catch (err) {
      Alert.alert(
        'No se pudo guardar',
        err instanceof Error ? err.message : 'Error al guardar el producto.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.card}
          contentContainerStyle={styles.cardContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.title}>
              {initialProduct ? 'Editar producto' : 'Nuevo producto'}
            </Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>

          <View
            style={styles.form}
            onLayout={({ nativeEvent }) => setFormWidth(nativeEvent.layout.width)}
          >
            <Text style={styles.label}>Nombre del producto *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Ej. Refresco Cola 600 ml"
              placeholderTextColor={COLORS.textMuted}
            />

            <Text style={styles.label}>Código de barras (EAN / UPC / SKU)</Text>
            <View style={groupStyle}>
              <TextInput
                style={[styles.input, fieldStyle]}
                value={barcode}
                onChangeText={setBarcode}
                placeholder="Escribe el código"
                placeholderTextColor={COLORS.textMuted}
              />
              <Pressable onPress={() => setScannerOpen(true)} style={styles.scanBtn}>
                <Ionicons name="barcode-outline" size={22} color={COLORS.white} />
                <Text style={styles.scanBtnText}>Escanear</Text>
              </Pressable>
            </View>

            <View style={groupStyle}>
              <View style={fieldStyle}>
                <Text style={styles.label}>Categoría</Text>
                <TextInput
                  style={styles.input}
                  value={category}
                  onChangeText={setCategory}
                  placeholder="Categoría"
                />
                <View style={styles.chipsRow}>
                  {suggestedCategories.map((cat) => (
                    <Pressable
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={[
                        styles.chip,
                        category === cat && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          category === cat && styles.chipTextActive,
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={fieldStyle}>
                <Text style={styles.label}>Unidad</Text>
                <View style={styles.chipsRow}>
                  {DEFAULT_UNITS.map((u) => (
                    <Pressable
                      key={u}
                      onPress={() => setUnit(u)}
                      style={[styles.chip, unit === u && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, unit === u && styles.chipTextActive]}>
                        {u}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <View style={groupStyle}>
              <View style={fieldStyle}>
                <Text style={styles.label}>Precio de costo ({currencySymbol})</Text>
                <TextInput
                  style={styles.input}
                  value={costPrice}
                  onChangeText={setCostPrice}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                />
              </View>
              <View style={fieldStyle}>
                <Text style={styles.label}>
                  Precio de venta ({currencySymbol}) *
                  {marginPct !== null ? `  · Margen ${marginPct}%` : ''}
                </Text>
                <TextInput
                  style={styles.input}
                  value={salePrice}
                  onChangeText={setSalePrice}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                />
              </View>
            </View>

            <View style={groupStyle}>
              <View style={fieldStyle}>
                <Text style={styles.label}>Stock actual</Text>
                <TextInput
                  style={styles.input}
                  value={stock}
                  onChangeText={setStock}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              </View>
              <View style={fieldStyle}>
                <Text style={styles.label}>Stock mínimo (alerta)</Text>
                <TextInput
                  style={styles.input}
                  value={minStock}
                  onChangeText={setMinStock}
                  keyboardType="number-pad"
                  placeholder="5"
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>Producto activo para venta</Text>
                <Text style={styles.switchSub}>
                  Si lo desactivas no aparecerá en el punto de venta
                </Text>
              </View>
              <Switch
                value={active}
                onValueChange={setActive}
                trackColor={{ false: '#CBD5E1', true: COLORS.primaryLight }}
                thumbColor={active ? COLORS.primary : '#94A3B8'}
              />
            </View>
          </View>

          <View style={[styles.footer, wide && styles.row]}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleSubmit()}
              disabled={saving}
              style={styles.saveBtn}
            >
              <Ionicons name="save-outline" size={20} color={COLORS.white} />
              <Text style={styles.saveText}>{saving ? 'Guardando...' : 'Guardar producto'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Capturar código de barras"
        onClose={() => setScannerOpen(false)}
        onScanned={(code) => {
          setBarcode(code);
          setScannerOpen(false);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  card: {
    width: '100%',
    maxWidth: 660,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    flexGrow: 0,
    maxHeight: '100%',
  },
  cardContent: {
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    flexShrink: 1,
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.text,
  },
  closeBtn: {
    padding: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceAlt,
  },
  form: {
    gap: 12,
    paddingBottom: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  group: {
    gap: 14,
  },
  row: {
    flexDirection: 'row',
  },
  half: {
    flex: 1,
  },
  scanBtn: {
    minHeight: 48,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
  },
  scanBtnText: {
    flexShrink: 1,
    textAlign: 'center',
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },

  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  chip: {
    maxWidth: '100%',
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  chipTextActive: {
    color: COLORS.primaryDark,
  },
  switchRow: {
    gap: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    padding: 12,
    borderRadius: RADII.md,
    marginTop: 4,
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
  footer: {
    justifyContent: 'flex-end',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 14,
  },
  cancelBtn: {
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  cancelText: {
    fontWeight: '700',
    color: COLORS.text,
  },
  saveBtn: {
    minHeight: 48,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  saveText: {
    flexShrink: 1,
    textAlign: 'center',
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 15,
  },
});

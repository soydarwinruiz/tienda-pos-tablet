import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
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
  View,
} from 'react-native';
import { COLORS, RADII } from '../theme';
import { Product, ProductInput } from '../types/pos';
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

export function ProductFormModal({
  visible,
  initialProduct,
  currencySymbol,
  categories,
  onClose,
  onSave,
}: ProductFormModalProps) {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('Abarrotes');
  const [unit, setUnit] = useState('pza');
  const [costPrice, setCostPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState('5');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initialProduct) {
      setName(initialProduct.name);
      setBarcode(initialProduct.barcode);
      setCategory(initialProduct.category);
      setUnit(initialProduct.unit);
      setCostPrice(String(initialProduct.costPrice));
      setSalePrice(String(initialProduct.salePrice));
      setStock(String(initialProduct.stock));
      setMinStock(String(initialProduct.minStock));
      setActive(initialProduct.active);
    } else {
      setName('');
      setBarcode('');
      setCategory('Abarrotes');
      setUnit('pza');
      setCostPrice('');
      setSalePrice('');
      setStock('0');
      setMinStock('5');
      setActive(true);
    }
  }, [visible, initialProduct]);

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
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {initialProduct ? 'Editar producto' : 'Nuevo producto'}
            </Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.form}>
            <Text style={styles.label}>Nombre del producto *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Ej. Refresco Cola 600 ml"
              placeholderTextColor={COLORS.textMuted}
            />

            <Text style={styles.label}>Código de barras (EAN / UPC / SKU)</Text>
            <View style={styles.barcodeRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={barcode}
                onChangeText={setBarcode}
                placeholder="Escanea o escribe el código"
                placeholderTextColor={COLORS.textMuted}
              />
              <Pressable onPress={() => setScannerOpen(true)} style={styles.scanBtn}>
                <Ionicons name="barcode-outline" size={22} color={COLORS.white} />
                <Text style={styles.scanBtnText}>Escanear</Text>
              </Pressable>
            </View>

            <View style={styles.twoCol}>
              <View style={{ minWidth: 180, flex: 1 }}>
                <Text style={styles.label}>Categoría</Text>
                <TextInput
                  style={styles.input}
                  value={category}
                  onChangeText={setCategory}
                  placeholder="Categoría"
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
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
                </ScrollView>
              </View>

              <View style={{ minWidth: 160, flex: 1 }}>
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

            <View style={styles.twoCol}>
              <View style={{ minWidth: 135, flex: 1 }}>
                <Text style={styles.label}>Precio de costo ({currencySymbol})</Text>
                <TextInput
                  style={styles.input}
                  value={costPrice}
                  onChangeText={setCostPrice}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                />
              </View>
              <View style={{ minWidth: 135, flex: 1 }}>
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

            <View style={styles.twoCol}>
              <View style={{ minWidth: 135, flex: 1 }}>
                <Text style={styles.label}>Stock actual</Text>
                <TextInput
                  style={styles.input}
                  value={stock}
                  onChangeText={setStock}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              </View>
              <View style={{ minWidth: 135, flex: 1 }}>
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
              <View>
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
          </ScrollView>

          <View style={styles.footer}>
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
        </View>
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
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 660,
    maxHeight: '92%',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 22,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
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
  barcodeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
  },
  scanBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 14,
    flexWrap: 'wrap',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  chip: {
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
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 14,
  },
  cancelBtn: {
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  saveText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 15,
  },
});

import { categoryList } from '../utils/categories';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { loadStockMovements, StockMovement } from '../db/posRepository';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ProductFormModal } from '../components/ProductFormModal';
import { COLORS, RADII } from '../theme';
import { Product, ProductInput, StoreSettings } from '../types/pos';
import { exportTextFile, pickInventoryCsvFile } from '../utils/deviceExport';
import { importProductsCsv } from '../utils/importProductsCsv';
import { productsToCsv } from '../utils/exportFormats';
import { formatCurrency, isLowStock } from '../utils/posCalculations';

interface InventoryScreenProps {
  products: Product[];
  settings: StoreSettings;
  onSaveProduct: (input: ProductInput) => Promise<void>;
  onAdjustStock: (productId: string, value: number, mode: 'delta' | 'set') => Promise<void>;
  onReceiveSupplierStock: (productId: string, quantity: number, supplier: string, unitCost: number) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
}

type StockFilter = 'all' | 'low' | 'out' | 'inactive';

export function InventoryScreen({
  products,
  settings,
  onSaveProduct,
  onAdjustStock,
  onReceiveSupplierStock,
  onDeleteProduct,
}: InventoryScreenProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');
  const [requestedCategory, setCategoryFilter] = useState('Todas');
  const [formVisible, setFormVisible] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [stockInputValue, setStockInputValue] = useState('');
  const [historyVisible, setHistoryVisible] = useState(false);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [receivingProduct, setReceivingProduct] = useState<Product | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [receivedQuantity, setReceivedQuantity] = useState('');
  const [receivedCost, setReceivedCost] = useState('');
  const [receiving, setReceiving] = useState(false);
  const submitReceiving = async () => {
    if (!receivingProduct || receiving) return;
    const qty = Number(receivedQuantity.trim().replace(',', '.'));
    const cost = Number(receivedCost.trim().replace(',', '.'));
    if (!supplierName.trim() || !receivedQuantity.trim() || !receivedCost.trim() ||
        !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) {
      Alert.alert('Datos inválidos', 'Indica proveedor, cantidad positiva y costo válido.');
      return;
    }
    try {
      setReceiving(true);
      await onReceiveSupplierStock(receivingProduct.id, qty, supplierName, cost);
      setReceivingProduct(null);
      setSupplierName('');
      setReceivedQuantity('');
      setReceivedCost('');
    } catch (error) {
      Alert.alert('No se pudo registrar la entrada', error instanceof Error ? error.message : 'Error desconocido.');
    } finally { setReceiving(false); }
  };
  const showHistory = async () => {
    setHistoryBusy(true);
    try {
      setMovements(await loadStockMovements(200));
      setHistoryVisible(true);
    } catch (error) {
      Alert.alert('Error de historial', error instanceof Error ? error.message : 'No se pudo cargar.');
    } finally { setHistoryBusy(false); }
  };

  const c = settings.currencySymbol;

  const stats = useMemo(() => {
    let totalUnits = 0;
    let lowCount = 0;
    let outCount = 0;
    let totalSaleValue = 0;
    let totalCostValue = 0;

    for (const p of products) {
      if (p.active) {
        totalUnits += p.stock;
        totalSaleValue += p.stock * p.salePrice;
        totalCostValue += p.stock * p.costPrice;
        if (p.stock <= 0) outCount += 1;
        if (isLowStock(p)) lowCount += 1;
      }
    }

    return {
      totalProducts: products.length,
      totalUnits,
      lowCount,
      outCount,
      totalSaleValue,
      totalCostValue,
    };
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) set.add(p.category);
    return ['Todas', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [products]);

  const categoryFilter = categories.includes(requestedCategory) ? requestedCategory : 'Todas';

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'low' && !isLowStock(p)) return false;
      if (filter === 'out' && !(p.active && p.stock <= 0)) return false;
      if (filter === 'inactive' && p.active) return false;
      if (categoryFilter !== 'Todas' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, filter, categoryFilter, search]);

  const handleExportCsv = async () => {
    try {
      const csv = productsToCsv(products);
      const dateTag = new Date().toISOString().slice(0, 10);
      await exportTextFile(
        `inventario_${dateTag}.csv`,
        csv,
        'text/csv',
        'Exportar inventario CSV'
      );
    } catch (err) {
      Alert.alert(
        'Error al exportar',
        err instanceof Error ? err.message : 'No se pudo exportar el inventario.'
      );
    }
  };

  const handleImportCsv = async () => {
    try {
      const raw = await pickInventoryCsvFile();
      if (raw === null) return;
      const imported = importProductsCsv(raw);
      const duplicateCodes = new Set<string>();
      for (const product of imported) {
        if (product.barcode && duplicateCodes.has(product.barcode)) {
          Alert.alert('CSV inválido', `Código repetido en el archivo: ${product.barcode}`);
          return;
        }
        if (product.barcode) duplicateCodes.add(product.barcode);
      }
      Alert.alert('Importar inventario', `Se procesarán ${imported.length} productos. Si el código de barras ya existe se actualizará ese producto. Los demás se crearán. ¿Continuar?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Importar', onPress: () => { void (async () => {
          let completed = 0;
          try {
            for (const product of imported) {
              const current = products.find(p => !!product.barcode && p.barcode === product.barcode);
              await onSaveProduct({ ...product, id: current?.id });
              completed++;
            }
            Alert.alert('Importación completa', `${completed} productos procesados.`);
          } catch (error) {
            Alert.alert('Importación parcial', `Se procesaron ${completed} productos. ${error instanceof Error ? error.message : 'Error desconocido'}`);
          }
        })(); } },
      ]);
    } catch (error) {
      Alert.alert('Error de CSV', error instanceof Error ? error.message : 'No se pudo leer el archivo.');
    }
  };

  const confirmDelete = (product: Product) => {
    Alert.alert(
      'Eliminar producto',
      `¿Seguro que quieres eliminar "${product.name}" del catálogo?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => void onDeleteProduct(product.id),
        },
      ]
    );
  };

  const handleApplyExactStock = async () => {
    if (!stockModalProduct) return;
    const parsed = parseFloat(stockInputValue.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed < 0) {
      Alert.alert('Cantidad inválida', 'Ingresa un número mayor o igual a 0.');
      return;
    }
    await onAdjustStock(stockModalProduct.id, parsed, 'set');
    setStockModalProduct(null);
  };

  const header = (
    <View style={{ gap: 12 }}>
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.title}>Inventario</Text>
          <Text style={styles.subtitle}>
            Control de existencias, precios y alertas de reposición
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={() => void showHistory()} disabled={historyBusy} style={styles.secondaryBtn}>
            <Ionicons name="time-outline" size={18} color={COLORS.text} />
            <Text style={styles.secondaryBtnText}>Movimientos</Text>
          </Pressable>
          <Pressable onPress={() => void handleImportCsv()} style={styles.secondaryBtn}>
            <Ionicons name="cloud-upload-outline" size={18} color={COLORS.text} />
            <Text style={styles.secondaryBtnText}>Importar CSV</Text>
          </Pressable>
          <Pressable onPress={() => void handleExportCsv()} style={styles.secondaryBtn}>
            <Ionicons name="download-outline" size={18} color={COLORS.text} />
            <Text style={styles.secondaryBtnText}>Exportar CSV</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setEditingProduct(null);
              setFormVisible(true);
            }}
            style={styles.primaryBtn}
          >
            <Ionicons name="add-circle-outline" size={20} color={COLORS.white} />
            <Text style={styles.primaryBtnText}>Nuevo producto</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.kpiRow}>
        <Pressable onPress={() => setFilter('all')} style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Productos</Text>
          <Text style={styles.kpiValue}>{stats.totalProducts}</Text>
          <Text style={styles.kpiSub}>{stats.totalUnits} unidades totales</Text>
        </Pressable>

        <Pressable
          onPress={() => setFilter(filter === 'low' ? 'all' : 'low')}
          style={[
            styles.kpiCard,
            stats.lowCount > 0 && { borderColor: COLORS.warning, backgroundColor: '#FFFBEB' },
          ]}
        >
          <Text style={styles.kpiLabel}>Stock bajo</Text>
          <Text
            style={[
              styles.kpiValue,
              stats.lowCount > 0 ? { color: COLORS.warning } : null,
            ]}
          >
            {stats.lowCount}
          </Text>
          <Text style={styles.kpiSub}>{stats.outCount} agotados</Text>
        </Pressable>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Valor en costo</Text>
          <Text style={styles.kpiValue}>{formatCurrency(stats.totalCostValue, c)}</Text>
          <Text style={styles.kpiSub}>Capital invertido</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Valor en venta</Text>
          <Text style={[styles.kpiValue, { color: COLORS.primary }]}>
            {formatCurrency(stats.totalSaleValue, c)}
          </Text>
          <Text style={styles.kpiSub}>Ingreso potencial</Text>
        </View>
      </View>

      <View style={styles.filterToolbar}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={19} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar producto..."
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={19} color={COLORS.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <Pressable onPress={() => setScannerOpen(true)} style={styles.scanLookupBtn}>
          <Ionicons name="barcode-outline" size={20} color={COLORS.white} />
          <Text style={styles.scanLookupText}>Escanear</Text>
        </Pressable>
      </View>

      <View style={styles.filtersRow}>
        {(
          [
            { id: 'all', label: 'Todos' },
            { id: 'low', label: `Stock bajo (${stats.lowCount})` },
            { id: 'out', label: `Agotados (${stats.outCount})` },
            { id: 'inactive', label: 'Inactivos' },
          ] as const
        ).map((f) => (
          <Pressable
            key={f.id}
            onPress={() => setFilter(f.id)}
            style={[styles.filterPill, filter === f.id && styles.filterPillActive]}
          >
            <Text
              style={[
                styles.filterPillText,
                filter === f.id && styles.filterPillTextActive,
              ]}
            >
              {f.label}
            </Text>
          </Pressable>
        ))}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6, paddingLeft: 8 }}
        >
          {categories
            .filter((cat) => cat !== 'Todas')
            .map((cat) => (
              <Pressable
                key={cat}
                onPress={() =>
                  setCategoryFilter(categoryFilter === cat ? 'Todas' : cat)
                }
                style={[
                  styles.filterPill,
                  categoryFilter === cat && styles.catPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    categoryFilter === cat && { color: COLORS.primaryDark },
                  ]}
                >
                  {cat}
                </Text>
              </Pressable>
            ))}
        </ScrollView>
      </View>

    </View>
  );

  return (
    <View style={styles.root}>
      <FlatList
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        data={filteredProducts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="cube-outline" size={44} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>No se encontraron productos</Text>
          </View>
        }
        renderItem={({ item }) => {
          const low = isLowStock(item);
          const out = item.active && item.stock <= 0;
          return (
            <View style={styles.productRow}>
              <View style={styles.rowMain}>
                <View style={styles.rowTitleLine}>
                  <Text style={styles.rowName}>{item.name}</Text>
                  {!item.active ? (
                    <View style={styles.inactiveTag}>
                      <Text style={styles.inactiveTagText}>Inactivo</Text>
                    </View>
                  ) : out ? (
                    <View style={[styles.statusTag, { backgroundColor: COLORS.dangerLight }]}>
                      <Text style={[styles.statusTagText, { color: COLORS.danger }]}>
                        Agotado
                      </Text>
                    </View>
                  ) : low ? (
                    <View style={[styles.statusTag, { backgroundColor: COLORS.warningLight }]}>
                      <Text style={[styles.statusTagText, { color: COLORS.warning }]}>
                        Stock bajo
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.rowMeta}>
                  {item.category} · {item.barcode ? `Cód: ${item.barcode}` : 'Sin código'} · Mín:{' '}
                  {item.minStock} {item.unit}
                </Text>
                <Text style={styles.rowPrices}>
                  Costo: {formatCurrency(item.costPrice, c)}  |  Venta:{' '}
                  <Text style={{ fontWeight: '800', color: COLORS.primary }}>
                    {formatCurrency(item.salePrice, c)}
                  </Text>
                </Text>
              </View>

              <View style={styles.rowControls}>
                <View style={styles.stockControlBox}>
                  <Pressable
                    onPress={() => void onAdjustStock(item.id, -1, 'delta')}
                    style={styles.stockStepBtn}
                  >
                    <Ionicons name="remove" size={18} color={COLORS.text} />
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setStockModalProduct(item);
                      setStockInputValue(String(item.stock));
                    }}
                    style={styles.stockNumberBtn}
                  >
                    <Text style={styles.stockNumberText}>
                      {item.stock} {item.unit}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => void onAdjustStock(item.id, 1, 'delta')}
                    style={styles.stockStepBtn}
                  >
                    <Ionicons name="add" size={18} color={COLORS.text} />
                  </Pressable>
                </View>

                <Pressable onPress={() => {
                  setReceivingProduct(item);
                  setReceivedCost(String(item.costPrice));
                  setReceivedQuantity('');
                }} style={styles.iconBtn} accessibilityLabel={`Entrada de proveedor para ${item.name}`}>
                  <Ionicons name="download-outline" size={20} color={COLORS.success} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    setEditingProduct(item);
                    setFormVisible(true);
                  }}
                  style={styles.iconBtn}
                >
                  <Ionicons name="create-outline" size={20} color={COLORS.primary} />
                </Pressable>

                <Pressable onPress={() => confirmDelete(item)} style={styles.iconBtn}>
                  <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <ProductFormModal
        visible={formVisible}
        initialProduct={editingProduct}
        currencySymbol={c}
        categories={categoryList(settings.categories, products)}
        onClose={() => setFormVisible(false)}
        onSave={onSaveProduct}
      />

      <Modal visible={receivingProduct !== null} transparent animationType="fade" onRequestClose={() => setReceivingProduct(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.stockModalCard, { padding: 18, gap: 12 }]}>
            <Text style={styles.modalTitle}>Entrada de mercancía</Text>
            <Text style={styles.modalSub}>{receivingProduct?.name}</Text>
            <TextInput style={styles.modalInput} placeholder="Nombre del proveedor" value={supplierName} onChangeText={setSupplierName} />
            <TextInput style={styles.modalInput} placeholder="Cantidad recibida" keyboardType="decimal-pad" value={receivedQuantity} onChangeText={setReceivedQuantity} />
            <TextInput style={styles.modalInput} placeholder="Costo unitario" keyboardType="decimal-pad" value={receivedCost} onChangeText={setReceivedCost} />
            <Text style={styles.modalSub}>La entrada aumenta existencias y actualiza el costo del producto. El proveedor queda en el historial.</Text>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setReceivingProduct(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Cancelar</Text>
              </Pressable>
              <Pressable disabled={receiving} onPress={() => void submitReceiving()} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>{receiving ? 'Guardando...' : 'Registrar entrada'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={historyVisible} transparent animationType="fade" onRequestClose={() => setHistoryVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.stockModalCard, { maxHeight: '85%', padding: 18, gap: 10 }]}>
            <Text style={styles.modalTitle}>Movimientos de inventario</Text>
            <Text style={styles.modalSub}>Últimos 200 movimientos desde la instalación de esta versión.</Text>
            <ScrollView>
              {movements.length === 0 ? <Text style={styles.modalSub}>Sin movimientos registrados.</Text> :
                movements.map(m => (
                  <View key={m.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
                    <Text style={{ fontWeight: '700', color: COLORS.text }}>{m.productName}</Text>
                    <Text style={{ color: COLORS.textMuted }}>
                      {m.delta > 0 ? '+' : ''}{m.delta} · Quedan {m.stockAfter} · {m.type === 'sale' ? 'Venta' : m.type === 'void' ? 'Anulación' : m.type === 'purchase' ? 'Proveedor' : 'Ajuste'}
                    </Text>
                    <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>
                      {new Date(m.createdAt).toLocaleString('es-CO')} {m.reference ? `· ${m.reference}` : ''}
                    </Text>
                  </View>
                ))}
            </ScrollView>
            <Pressable onPress={() => setHistoryVisible(false)} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Cerrar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <BarcodeScannerModal
        visible={scannerOpen}
        title="Buscar producto por código"
        onClose={() => setScannerOpen(false)}
        onScanned={(code) => {
          setSearch(code);
          setScannerOpen(false);
        }}
      />

      <Modal
        visible={Boolean(stockModalProduct)}
        transparent
        animationType="fade"
        onRequestClose={() => setStockModalProduct(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.stockModalCard}
            contentContainerStyle={styles.cardContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.modalTitle}>Ajustar stock</Text>
            <Text style={styles.modalSub}>{stockModalProduct?.name}</Text>
            <TextInput
              style={styles.modalInput}
              value={stockInputValue}
              onChangeText={setStockInputValue}
              keyboardType="decimal-pad"
              autoFocus
            />
            <View style={styles.quickAddRow}>
              {[5, 10, 24, 50].map((add) => (
                <Pressable
                  key={add}
                  onPress={() => {
                    const current = parseFloat(stockInputValue.replace(',', '.')) || 0;
                    setStockInputValue(String(current + add));
                  }}
                  style={styles.quickAddChip}
                >
                  <Text style={styles.quickAddText}>+{add}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setStockModalProduct(null)}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Cancelar</Text>
              </Pressable>
              <Pressable onPress={() => void handleApplyExactStock()} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Guardar stock</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    padding: 16,
    gap: 12,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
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
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 14,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  kpiCard: {
    flex: 1,
    minWidth: 140,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 2,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  kpiSub: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  filterToolbar: {
    flexDirection: 'row',
    gap: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    height: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: COLORS.text,
  },
  scanLookupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    height: 46,
  },
  scanLookupText: {
    color: COLORS.white,
    fontWeight: '700',
  },
  filtersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterPillActive: {
    backgroundColor: COLORS.sidebar,
    borderColor: COLORS.sidebar,
  },
  catPillActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  filterPillTextActive: {
    color: COLORS.white,
  },
  listContent: {
    gap: 8,
    paddingBottom: 24,
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 12,
    flexWrap: 'wrap',
  },
  rowMain: {
    flex: 1,
    minWidth: 200,
    gap: 3,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  rowName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  statusTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  inactiveTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceAlt,
  },
  inactiveTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  rowMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  rowPrices: {
    fontSize: 13,
    color: COLORS.text,
  },
  rowControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  stockControlBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 4,
  },
  stockStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stockNumberBtn: {
    minWidth: 74,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  stockNumberText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    padding: 48,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  stockModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    flexGrow: 0,
    maxHeight: '100%',
  },
  cardContent: {
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  modalSub: {
    fontSize: 14,
    color: COLORS.textMuted,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 12,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  quickAddRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  quickAddChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
  },
  quickAddText: {
    color: COLORS.primaryDark,
    fontWeight: '800',
  },
  modalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
});

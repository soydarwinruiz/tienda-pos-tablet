import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { TicketModal } from './src/components/TicketModal';
import {
  addCashMovement,
  addCreditPayment,
  loadCreditPayments,
  receiveSupplierStock,
  adjustProductStock,
  clearAllData,
  deleteProduct,
  editCategories,
  loadStoreSnapshot,
  recordSale,
  resetWithDemoCatalog,
  restoreBackup,
  saveProduct,
  saveSettings,
  voidSale,
} from './src/db/posRepository';
import { InventoryScreen } from './src/screens/InventoryScreen';
import { CreditsScreen } from './src/screens/CreditsScreen';
import { PosScreen } from './src/screens/PosScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { COLORS, RADII } from './src/theme';
import {
  BackupPayload,
  CashMovement,
  CashMovementType,
  CreditPayment,
  PaymentMethod,
  Product,
  ProductInput,
  Sale,
  StoreSettings,
} from './src/types/pos';
import { DEFAULT_SETTINGS, isLowStock } from './src/utils/posCalculations';

type TabId = 'pos' | 'inventory' | 'credits' | 'reports' | 'settings';

export default function App() {
  const { width, fontScale } = useWindowDimensions();
  const showSidebar = width >= 960 * Math.max(1, fontScale);

  const [loading, setLoading] = useState(true);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('pos');
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [creditPayments, setCreditPayments] = useState<CreditPayment[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [ticketModalSale, setTicketModalSale] = useState<Sale | null>(null);

  const refreshStore = useCallback(async () => {
    const [snap, credit] = await Promise.all([loadStoreSnapshot(), loadCreditPayments()]);
    setCreditPayments(credit);
    setProducts(snap.products);
    setSales(snap.sales);
    setCashMovements(snap.cashMovements);
    setSettings(snap.settings);
    setRefreshError(null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await refreshStore();
      } catch (err) {
        setRefreshError('No se pudo leer el almacenamiento local. Intenta cargarlo nuevamente.');
        Alert.alert(
          'Error de base de datos',
          err instanceof Error ? err.message : 'No se pudo cargar el almacenamiento local.'
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshStore]);

  const lowStockCount = useMemo(
    () => products.filter((p) => isLowStock(p)).length,
    [products]
  );

  // A refresh failure after a committed operation must never invite a duplicate payment.
  const refreshAfterWrite = async () => {
    try { await refreshStore(); }
    catch {
      setRefreshError('La operación se guardó, pero no se pudo actualizar la pantalla. Recarga los datos para continuar.');
    }
  };

  const handleSaveProduct = async (input: ProductInput) => {
    await saveProduct(input);
    await refreshAfterWrite();
  };

  const handleAdjustStock = async (
    productId: string,
    value: number,
    mode: 'delta' | 'set'
  ) => {
    await adjustProductStock(productId, value, mode);
    await refreshAfterWrite();
  };

  const handleReceiveSupplierStock = async (productId: string, quantity: number, supplier: string, unitCost: number) => {
    await receiveSupplierStock(productId, quantity, supplier, unitCost);
    await refreshAfterWrite();
  };

  const handleDeleteProduct = async (productId: string) => {
    await deleteProduct(productId);
    await refreshAfterWrite();
  };

  const handleCompleteSale = async (params: {
    items: Parameters<typeof recordSale>[0]['items'];
    globalDiscountPercent: number;
    paymentMethod: PaymentMethod;
    amountPaid: number;
    customerName: string;
    notes: string;
  }) => {
    const { sale } = await recordSale(params, settings);
    await refreshAfterWrite();
    setTicketModalSale(sale);
  };

  const handleVoidSale = async (saleId: string) => {
    await voidSale(saleId);
    await refreshAfterWrite();
  };

  const handleAddCreditPayment = async (saleId: string, amount: number, note: string) => {
    await addCreditPayment(saleId, amount, note);
    await refreshAfterWrite();
  };

  const handleAddCashMovement = async (
    type: CashMovementType,
    amount: number,
    reason: string
  ) => {
    await addCashMovement(type, amount, reason);
    await refreshAfterWrite();
  };

  const handleSaveSettings = async (next: StoreSettings) => {
    await saveSettings(next);
    await refreshAfterWrite();
  };

  const handleRestoreBackup = async (payload: BackupPayload) => {
    await restoreBackup(payload);
    await refreshAfterWrite();
    Alert.alert('Restauración completa', 'Se restauraron todos los datos del respaldo.');
  };

  const handleResetDemo = async () => {
    await resetWithDemoCatalog();
    await refreshAfterWrite();
  };

  const handleClearAll = async () => {
    await clearAllData();
    await refreshAfterWrite();
  };

  const navItems: {
    id: TabId;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    badge?: number;
  }[] = [
    { id: 'pos', label: 'Vender', icon: 'storefront-outline' },
    { id: 'credits', label: 'Fiados', icon: 'people-outline' },
    {
      id: 'inventory',
      label: 'Inventario',
      icon: 'cube-outline',
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    { id: 'reports', label: showSidebar ? 'Caja y Reportes' : 'Reportes', icon: 'bar-chart-outline' },
    { id: 'settings', label: 'Ajustes', icon: 'settings-outline' },
  ];

  if (refreshError && !loading) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.loadingScreen, { padding: 24, gap: 16 }]}>
          <Text style={styles.loadingText}>{refreshError}</Text>
          <Pressable accessibilityRole="button" style={{ padding: 16, backgroundColor: COLORS.primary, borderRadius: 12 }}
            onPress={() => {
              setLoading(true);
              void refreshStore().catch(() => {
                setRefreshError('Todavía no se pudieron cargar los datos. Cierra y abre la aplicación e intenta nuevamente.');
              }).finally(() => setLoading(false));
            }}>
            <Text style={{ color: COLORS.white, fontWeight: '700' }}>Recargar datos</Text>
          </Pressable>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (loading) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.loadingScreen}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Cargando base de datos local...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.appShell} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar style="dark" />
        <View style={[styles.container, !showSidebar && { flexDirection: 'column' }]}>
          {showSidebar ? (
            <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
              <View style={styles.brandBox}>
                <View style={styles.brandIcon}>
                  <Ionicons name="bag-handle" size={22} color={COLORS.white} />
                </View>
                <Text style={styles.brandName} numberOfLines={2}>
                  {settings.storeName}
                </Text>
                <Text style={styles.offlineBadge}>Modo Offline</Text>
              </View>

              <View style={styles.navList}>
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setActiveTab(item.id)}
                      style={[styles.sideNavItem, active && styles.sideNavItemActive]}
                    >
                      <Ionicons
                        name={item.icon}
                        size={22}
                        color={active ? COLORS.white : '#94A3B8'}
                      />
                      <Text
                        style={[
                          styles.sideNavLabel,
                          active && styles.sideNavLabelActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                      {item.badge ? (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{item.badge}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}

          <View style={styles.mainContent}>
            {activeTab === 'pos' ? (
              <PosScreen
                products={products}
                settings={settings}
                onCompleteSale={handleCompleteSale}
              />
            ) : activeTab === 'inventory' ? (
              <InventoryScreen
                products={products}
                settings={settings}
                onSaveProduct={handleSaveProduct}
                onAdjustStock={handleAdjustStock}
                onReceiveSupplierStock={handleReceiveSupplierStock}
                onDeleteProduct={handleDeleteProduct}
              />
            ) : activeTab === 'credits' ? (
              <CreditsScreen
                sales={sales}
                payments={creditPayments}
                settings={settings}
                onAddPayment={handleAddCreditPayment}
              />
            ) : activeTab === 'reports' ? (
              <ReportsScreen
                sales={sales}
                cashMovements={cashMovements}
                settings={settings}
                onAddCashMovement={handleAddCashMovement}
                onVoidSale={handleVoidSale}
                onSelectTicket={setTicketModalSale}
              />
            ) : (
              <SettingsScreen
                key={JSON.stringify([settings.storeName, settings.storeAddress, settings.storePhone,
                  settings.taxId, settings.currencySymbol, settings.taxRatePercent,
                  settings.taxIncluded, settings.receiptFooter])}
                onCategoryChange={async change => {
                  await editCategories(change);
                  await refreshAfterWrite();
                }}
                settings={settings}
                products={products}
                sales={sales}
                cashMovements={cashMovements}
                creditPayments={creditPayments}
                onSaveSettings={handleSaveSettings}
                onRestoreBackup={handleRestoreBackup}
                onResetDemo={handleResetDemo}
                onClearAll={handleClearAll}
              />
            )}
          </View>

          {!showSidebar ? (
            <View style={styles.bottomBar}>
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setActiveTab(item.id)}
                    style={styles.bottomNavItem}
                  >
                    <View style={{ position: 'relative' }}>
                      <Ionicons
                        name={item.icon}
                        size={22}
                        color={active ? COLORS.primary : COLORS.textMuted}
                      />
                      {item.badge ? (
                        <View style={styles.bottomBadge}>
                          <Text style={styles.badgeText}>{item.badge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.bottomNavLabel,
                        active && { color: COLORS.primary, fontWeight: '800' },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        <TicketModal
          sale={ticketModalSale}
          settings={settings}
          onClose={() => setTicketModalSale(null)}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  appShell: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  container: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 190,
    flexGrow: 0,
    backgroundColor: COLORS.sidebar,
  },
  sidebarContent: {
    padding: 14,
    gap: 20,
  },
  brandBox: {
    gap: 6,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  brandIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '800',
  },
  offlineBadge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '700',
    color: '#86EFAC',
    backgroundColor: 'rgba(22, 163, 74, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  navList: {
    gap: 6,
  },
  sideNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderRadius: RADII.md,
  },
  sideNavItemActive: {
    backgroundColor: COLORS.primary,
  },
  sideNavLabel: {
    flex: 1,
    color: '#CBD5E1',
    fontWeight: '700',
    fontSize: 14,
  },
  sideNavLabelActive: {
    color: COLORS.white,
  },
  badge: {
    backgroundColor: COLORS.warning,
    borderRadius: 999,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '800',
  },
  mainContent: {
    flex: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 8,
  },
  bottomNavItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  bottomNavLabel: {
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  bottomBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: COLORS.warning,
    borderRadius: 999,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

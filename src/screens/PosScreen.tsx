import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  useWindowDimensions,
  View,
} from 'react-native';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { COLORS, RADII } from '../theme';
import { CartItem, PaymentMethod, Product, StoreSettings } from '../types/pos';
import {
  calculateCartTotals,
  calculateChange,
  calculateLineSubtotal,
  formatCurrency,
  isLowStock,
} from '../utils/posCalculations';
import { salesLayout } from '../utils/layout';

interface PosScreenProps {
  products: Product[];
  settings: StoreSettings;
  onCompleteSale: (params: {
    items: CartItem[];
    globalDiscountPercent: number;
    paymentMethod: PaymentMethod;
    amountPaid: number;
    customerName: string;
    notes: string;
  }) => Promise<void>;
}

const DISCOUNT_PRESETS = [0, 5, 10, 15, 20];
const CART_DRAFT_KEY = 'tiendapos.cart.v2';
const FAVORITES_KEY = 'tiendapos.favorites.v1';
const SAVED_CARTS_KEY = 'tiendapos.saved_carts.v1';
type PendingCart = { id: string; name: string; createdAt: string; items: CartItem[] };


export function PosScreen({
  products,
  settings,
  onCompleteSale,
}: PosScreenProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [pendingCarts, setPendingCarts] = useState<PendingCart[]>([]);
  const [pendingName, setPendingName] = useState('');
  const [pendingVisible, setPendingVisible] = useState(false);
  const [quantityEditor, setQuantityEditor] = useState<{ productId: string; name: string; availableStock: number; mode: 'add' | 'set' } | null>(null);
  const [quantityText, setQuantityText] = useState('1');
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashReceivedText, setCashReceivedText] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [mobilePane, setMobilePane] = useState<'catalog' | 'cart'>('catalog');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const c = settings.currencySymbol;

  const showFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setFeedbackMsg(null), 2400);
  };

  useEffect(() => {
    let live = true;
    void Promise.all([
      AsyncStorage.getItem(CART_DRAFT_KEY),
      AsyncStorage.getItem(FAVORITES_KEY),
      AsyncStorage.getItem(SAVED_CARTS_KEY),
    ]).then(([draft, fav, saved]) => {
      if (!live) return;
      try {
        if (draft) {
          const restored = JSON.parse(draft) as CartItem[];
          if (Array.isArray(restored)) setCart(restored.filter(i => i && typeof i.productId === 'string' && Number.isFinite(i.quantity) && i.quantity > 0));
        }
        if (fav) {
          const parsed = JSON.parse(fav) as string[];
          if (Array.isArray(parsed)) setFavorites(parsed.filter(x => typeof x === 'string'));
        }
        if (saved) {
          const parsed = JSON.parse(saved) as PendingCart[];
          if (Array.isArray(parsed)) setPendingCarts(parsed.filter(x => x && Array.isArray(x.items) && typeof x.id === 'string'));
        }
      } catch {
        Alert.alert('Aviso', 'No se pudo recuperar una venta pendiente; revisa los respaldos.');
      }
    }).catch(() => Alert.alert('Almacenamiento', 'No se pudo cargar el carrito guardado.')).finally(() => {
      if (live) setDraftReady(true);
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    void AsyncStorage.setItem(CART_DRAFT_KEY, JSON.stringify(cart)).catch(() =>
      Alert.alert('Almacenamiento', 'No se pudo guardar el carrito pendiente.')
    );
  }, [cart, draftReady]);

  useEffect(() => {
    if (!draftReady) return;
    void AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)).catch(() => {});
  }, [favorites, draftReady]);

  useEffect(() => {
    if (!draftReady) return;
    void AsyncStorage.setItem(SAVED_CARTS_KEY, JSON.stringify(pendingCarts)).catch(() => {});
  }, [pendingCarts, draftReady]);

  const toggleFavorite = (id: string) => setFavorites(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const savePending = () => {
    if (!cart.length) return;
    const saved: PendingCart = {
      id: String(Date.now()),
      name: pendingName.trim() || `Venta pendiente ${new Date().toLocaleString('es-CO')}`,
      createdAt: new Date().toISOString(),
      items: cart,
    };
    setPendingCarts(prev => [saved, ...prev]);
    setCart([]);
    setPendingName('');
    setPendingVisible(false);
    showFeedback('Venta guardada como pendiente');
  };

  const restorePending = (saved: PendingCart) => {
    if (cart.length) {
      Alert.alert('Carrito actual', 'Vacía o guarda el carrito actual antes de recuperar otra venta.');
      return;
    }
    const validItems = saved.items.flatMap(item => {
      const p = products.find(x => x.id === item.productId && x.active);
      if (!p || p.stock <= 0) return [];
      return [{ ...item, quantity: Math.min(item.quantity, p.stock), availableStock: p.stock }];
    });
    setCart(validItems);
    setPendingCarts(prev => prev.filter(x => x.id !== saved.id));
    setPendingVisible(false);
    setMobilePane('cart');
    if (validItems.length < saved.items.length) Alert.alert('Stock actualizado', 'Algunos artículos ya no están disponibles.');
  };

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProducts) set.add(p.category);
    return ['Todos', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'Todos' && p.category !== selectedCategory) return false;
      if (favoritesOnly && !favorites.includes(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCategory, search, favoritesOnly, favorites]);

  const totals = useMemo(
    () =>
      calculateCartTotals(
        cart,
        globalDiscount,
        settings.taxRatePercent,
        settings.taxIncluded
      ),
    [cart, globalDiscount, settings.taxRatePercent, settings.taxIncluded]
  );

  const parsedCash = parseFloat(cashReceivedText.replace(',', '.')) || 0;
  const changeInfo = useMemo(
    () =>
      paymentMethod === 'cash'
        ? calculateChange(totals.total, parsedCash)
        : { change: 0, isSufficient: totals.total > 0, missing: 0 },
    [paymentMethod, totals.total, parsedCash]
  );

  const totalUnitsInCart = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  const addProductToCart = (product: Product, amount = 1) => {
    if (product.stock <= 0) {
      Alert.alert('Sin existencias', `"${product.name}" tiene stock 0.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.quantity + amount > product.stock) {
          Alert.alert(
            'Stock máximo alcanzado',
            `Solo hay ${product.stock} ${product.unit} disponibles de "${product.name}".`
          );
          return prev;
        }
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, quantity: i.quantity + amount, availableStock: product.stock }
            : i
        );
      }

      return [
        ...prev,
        {
          productId: product.id,
          barcode: product.barcode,
          name: product.name,
          unit: product.unit,
          unitPrice: product.salePrice,
          costPrice: product.costPrice,
          quantity: amount,
          discountPercent: 0,
          availableStock: product.stock,
        },
      ];
    });
    showFeedback(`+${amount} ${product.name}`);
  };

  const handleBarcodeLookup = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    const match = activeProducts.find((p) => p.barcode === code);
    if (match) {
      addProductToCart(match);
      setSearch('');
      setScannerOpen(false);
    } else {
      Alert.alert(
        'Código no encontrado',
        `No hay ningún producto activo con el código "${code}". Puedes darlo de alta en Inventario.`
      );
    }
  };

  const updateCartQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (nextQty > item.availableStock) {
            Alert.alert(
              'Stock insuficiente',
              `Disponible máximo: ${item.availableStock} ${item.unit}.`
            );
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const openQuantityEditor = (productId: string, name: string, availableStock: number, mode: 'add' | 'set', currentQuantity = 1) => {
    setQuantityEditor({ productId, name, availableStock, mode });
    setQuantityText(String(mode === 'set' ? currentQuantity : 1));
  };

  const confirmQuantity = () => {
    if (!quantityEditor) return;
    const raw = quantityText.trim();
    const amount = Number(raw.replace(',', '.'));
    if (!/^\d+([.,]\d{1,3})?$/.test(raw) || !Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Cantidad inválida', 'Escribe una cantidad mayor que cero, con máximo tres decimales.');
      return;
    }
    if (quantityEditor.mode === 'add') {
      const product = products.find((p) => p.id === quantityEditor.productId);
      if (!product) {
        Alert.alert('Producto no disponible', 'Este producto ya no aparece en el catálogo.');
        return;
      }
      const alreadyInCart = cart.find((i) => i.productId === product.id)?.quantity ?? 0;
      if (amount + alreadyInCart > product.stock) {
        Alert.alert('Stock insuficiente', `Puedes agregar máximo ${Math.max(0, product.stock - alreadyInCart)} unidades más.`);
        return;
      }
      addProductToCart(product, amount);
    } else {
      if (amount > quantityEditor.availableStock) {
        Alert.alert('Stock insuficiente', `Disponible máximo: ${quantityEditor.availableStock}.`);
        return;
      }
      setCart((prev) => prev.map((item) => item.productId === quantityEditor.productId ? { ...item, quantity: amount } : item));
    }
    setQuantityEditor(null);
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const cycleLineDiscount = (productId: string) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const idx = DISCOUNT_PRESETS.indexOf(item.discountPercent);
        const nextDiscount = DISCOUNT_PRESETS[(idx + 1) % DISCOUNT_PRESETS.length];
        return { ...item, discountPercent: nextDiscount };
      })
    );
  };

  const handleClearCart = () => {
    if (cart.length === 0) return;
    setCart([]);
    setGlobalDiscount(0);
    setCashReceivedText('');
    setCustomerName('');
    setNotes('');
  };

  const checkoutLockedRef = useRef(false);
  const handleCheckout = async () => {
    if (checkoutLockedRef.current) return;
    if (cart.length === 0) {
      Alert.alert('Carrito vacío', 'Agrega productos antes de cobrar.');
      return;
    }
    if (paymentMethod === 'credit' && !customerName.trim()) {
      Alert.alert('Cliente requerido', 'Escribe el nombre del cliente para registrar un fiado.');
      return;
    }
    if (paymentMethod === 'cash' && !changeInfo.isSufficient) {
      Alert.alert(
        'Efectivo insuficiente',
        `Faltan ${formatCurrency(changeInfo.missing, c)} para cubrir el total.`
      );
      return;
    }

    checkoutLockedRef.current = true;
    try {
      setProcessing(true);
      await onCompleteSale({
        items: cart,
        globalDiscountPercent: globalDiscount,
        paymentMethod,
        amountPaid: paymentMethod === 'cash' ? parsedCash : paymentMethod === 'credit' ? 0 : totals.total,
        customerName,
        notes,
      });
      setCart([]);
      setGlobalDiscount(0);
      setCashReceivedText('');
      setCustomerName('');
      setNotes('');
      setMobilePane('catalog');
    } catch (err) {
      Alert.alert(
        'Error al cobrar',
        err instanceof Error ? err.message : 'No se pudo registrar la venta.'
      );
    } finally {
      checkoutLockedRef.current = false;
      setProcessing(false);
    }
  };

  const { fontScale } = useWindowDimensions();
  const [area, setArea] = useState({ width: 0, height: 0 });
  const { split, cartWidth, columns: numColumns } = salesLayout(area.width, fontScale);
  const short = area.height < 400 * fontScale;

  const filters = (
    <View style={{ gap: 10 }}>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={split ? 'Buscar producto o escanear código (USB/BT)...' : 'Buscar o código...'}
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => {
              const exact = activeProducts.find((p) => p.barcode === search.trim());
              if (exact) {
                addProductToCart(exact);
                setSearch('');
              }
            }}
            returnKeyType="search"
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <Pressable onPress={() => setScannerOpen(true)} style={styles.cameraScanBtn}>
          <Ionicons name="barcode-outline" size={22} color={COLORS.white} />
          {split ? <Text style={styles.cameraScanText}>Cámara</Text> : null}
        </Pressable>
      </View>

      {feedbackMsg ? (
        <View style={styles.feedbackToast}>
          <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
          <Text style={styles.feedbackText}>{feedbackMsg}</Text>
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoryScroll}
        contentContainerStyle={styles.categoryRow}
      >
        {categories.map((cat) => {
          const selected = selectedCategory === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setSelectedCategory(cat)}
              style={[styles.catChip, selected && styles.catChipActive]}
            >
              <Text style={[styles.catChipText, selected && styles.catChipTextActive]}>
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const catalogPane = (
    <View style={styles.catalogPane}>
      <FlatList
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<View><Pressable onPress={() => setFavoritesOnly(v => !v)} style={styles.favoritesFilter}><Ionicons name={favoritesOnly ? 'star' : 'star-outline'} size={18} color={COLORS.primary}/><Text style={styles.favoriteFilterText}>{favoritesOnly ? 'Ver todo el catálogo' : 'Solo favoritos'}</Text></Pressable>{filters}</View>}
        key={`grid-${numColumns}`}
        data={filteredProducts}
        keyExtractor={(item) => item.id}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? styles.gridRow : undefined}
        contentContainerStyle={styles.gridContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="cube-outline" size={44} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>No hay productos que coincidan</Text>
          </View>
        }
        renderItem={({ item }) => {
          const outOfStock = item.stock <= 0;
          const low = isLowStock(item);
          return (
            <Pressable
              onPress={() => addProductToCart(item)}
              onLongPress={() => openQuantityEditor(item.id, item.name, item.stock, 'add')}
              disabled={outOfStock}
              style={({ pressed }) => [
                styles.productCard,
                outOfStock && styles.productCardDisabled,
                pressed && styles.productCardPressed,
              ]}
            >
              <View style={styles.productTopRow}>
                <Pressable
                  onPress={(event) => { event.stopPropagation(); toggleFavorite(item.id); }}
                  accessibilityLabel={favorites.includes(item.id) ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                  style={styles.favoriteBtn}
                >
                  <Ionicons name={favorites.includes(item.id) ? 'star' : 'star-outline'} size={21} color={favorites.includes(item.id) ? COLORS.warning : COLORS.textMuted} />
                </Pressable>
                <Text style={styles.productCat} numberOfLines={1}>
                  {item.category}
                </Text>
                <View
                  style={[
                    styles.stockBadge,
                    outOfStock
                      ? styles.stockBadgeDanger
                      : low
                      ? styles.stockBadgeWarn
                      : styles.stockBadgeOk,
                  ]}
                >
                  <Text
                    style={[
                      styles.stockBadgeText,
                      outOfStock
                        ? { color: COLORS.danger }
                        : low
                        ? { color: COLORS.warning }
                        : { color: COLORS.success },
                    ]}
                  >
                    {item.stock} {item.unit}
                  </Text>
                </View>
              </View>

              <Text style={styles.productName} numberOfLines={2}>
                {item.name}
              </Text>

              <View style={styles.productBottomRow}>
                <Text style={styles.productPrice}>{formatCurrency(item.salePrice, c)}</Text>
                <Pressable
                  onPress={(event) => { event.stopPropagation(); openQuantityEditor(item.id, item.name, item.stock, 'add'); }}
                  disabled={outOfStock}
                  style={styles.catalogQuantityBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Elegir cantidad de ${item.name}`}
                >
                  <Ionicons name="keypad-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.catalogQuantityText}>Cantidad</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );

  const cartItemsContent =
    cart.length === 0 ? (
      <View style={styles.cartEmpty}>
        <Ionicons name="basket-outline" size={44} color={COLORS.textMuted} />
        <Text style={styles.emptyText}>Toca productos o escanea para agregar al cobro</Text>
      </View>
    ) : (
      cart.map((item) => {
        const line = calculateLineSubtotal(item);
        return (
          <View key={item.productId} style={styles.cartItem}>
            <View style={{ width: '100%' }}>
              <Text style={styles.cartItemName} numberOfLines={1}>
                {item.name}
              </Text>
              <View style={styles.cartItemSubRow}>
                <Text style={styles.cartItemPrice}>
                  {formatCurrency(item.unitPrice, c)} c/u
                </Text>
                <Pressable
                  onPress={() => cycleLineDiscount(item.productId)}
                  style={[
                    styles.lineDiscBadge,
                    item.discountPercent > 0 && styles.lineDiscBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.lineDiscText,
                      item.discountPercent > 0 && { color: COLORS.primaryDark },
                    ]}
                  >
                    {item.discountPercent > 0 ? `-${item.discountPercent}%` : '% desc'}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.cartControlsRow}>
              <View style={styles.qtyStepper}>
                <Pressable
                  onPress={() => updateCartQuantity(item.productId, -1)}
                  style={styles.qtyBtn}
                  accessibilityLabel={`Reducir cantidad de ${item.name}`}
                >
                  <Ionicons name="remove" size={18} color={COLORS.text} />
                </Pressable>
                <Pressable
                  onPress={() => openQuantityEditor(item.productId, item.name, item.availableStock, 'set', item.quantity)}
                  style={styles.qtyEditable}
                  accessibilityRole="button"
                  accessibilityLabel={`Editar cantidad de ${item.name}`}
                >
                  <Text style={styles.qtyText}>{item.quantity}</Text>
                  <Ionicons name="pencil-outline" size={12} color={COLORS.primary} />
                </Pressable>
                <Pressable
                  onPress={() => updateCartQuantity(item.productId, 1)}
                  style={styles.qtyBtn}
                  accessibilityLabel={`Aumentar cantidad de ${item.name}`}
                >
                  <Ionicons name="add" size={18} color={COLORS.text} />
                </Pressable>
              </View>
              <Text style={styles.cartLineTotal}>{formatCurrency(line.net, c)}</Text>
              <Pressable
                onPress={() => removeCartItem(item.productId)}
                style={styles.removeItemBtn}
                accessibilityRole="button"
                accessibilityLabel={`Eliminar ${item.name} del carrito`}
              >
                <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
              </Pressable>
            </View>
          </View>
        );
      })
    );

  const checkoutDetailsContent = (
    <View style={styles.checkoutBox}>
      <View style={styles.discountRow}>
        <Text style={styles.smallLabel}>Desc. global:</Text>
        <View style={styles.discPills}>
          {DISCOUNT_PRESETS.map((pct) => (
            <Pressable
              key={pct}
              onPress={() => setGlobalDiscount(pct)}
              style={[styles.discPill, globalDiscount === pct && styles.discPillActive]}
            >
              <Text
                style={[
                  styles.discPillText,
                  globalDiscount === pct && styles.discPillTextActive,
                ]}
              >
                {pct === 0 ? '0%' : `-${pct}%`}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.summaryRows}>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Subtotal</Text>
          <Text style={styles.summaryValue}>{formatCurrency(totals.netSubtotal, c)}</Text>
        </View>
        {totals.discountTotal > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Descuento</Text>
            <Text style={[styles.summaryValue, { color: COLORS.success }]}>
              -{formatCurrency(totals.discountTotal, c)}
            </Text>
          </View>
        ) : null}
        {settings.taxRatePercent > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              Impuesto ({settings.taxRatePercent}%{settings.taxIncluded ? ' incl.' : ''})
            </Text>
            <Text style={styles.summaryValue}>{formatCurrency(totals.taxAmount, c)}</Text>
          </View>
        ) : null}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>TOTAL</Text>
          <Text style={styles.totalValue}>{formatCurrency(totals.total, c)}</Text>
        </View>
      </View>

      <View style={styles.paymentMethods}>
        {(
          [
            { id: 'cash', label: 'Efectivo', icon: 'cash-outline' },
            { id: 'card', label: 'Tarjeta', icon: 'card-outline' },
            { id: 'transfer', label: 'Transf.', icon: 'phone-portrait-outline' },
            { id: 'credit', label: 'Fiado', icon: 'person-outline' },
          ] as const
        ).map((m) => {
          const active = paymentMethod === m.id;
          return (
            <Pressable
              key={m.id}
              onPress={() => setPaymentMethod(m.id)}
              style={[styles.payChip, active && styles.payChipActive]}
            >
              <Ionicons
                name={m.icon}
                size={17}
                color={active ? COLORS.white : COLORS.text}
              />
              <Text style={[styles.payChipText, active && styles.payChipTextActive]}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {paymentMethod === 'cash' ? (
        <View style={styles.cashBox}>
          <View style={styles.cashInputRow}>
            <TextInput
              style={styles.cashInput}
              value={cashReceivedText}
              onChangeText={setCashReceivedText}
              keyboardType="decimal-pad"
              placeholder={`Recibido (${c})`}
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={styles.changeDisplay}>
              <Text style={styles.changeLabel}>
                {changeInfo.isSufficient ? 'Cambio' : 'Falta'}
              </Text>
              <Text
                style={[
                  styles.changeValue,
                  !changeInfo.isSufficient && totals.total > 0
                    ? { color: COLORS.danger }
                    : { color: COLORS.success },
                ]}
              >
                {formatCurrency(
                  changeInfo.isSufficient ? changeInfo.change : changeInfo.missing,
                  c
                )}
              </Text>
            </View>
          </View>

          <View style={styles.quickCashRow}>
            <Pressable
              onPress={() => setCashReceivedText(totals.total.toFixed(2))}
              style={styles.quickCashBtn}
            >
              <Text style={styles.quickCashText}>Exacto</Text>
            </Pressable>
            {[20, 50, 100, 200, 500].map((bill) => (
              <Pressable
                key={bill}
                onPress={() => setCashReceivedText(String(bill))}
                style={styles.quickCashBtn}
              >
                <Text style={styles.quickCashText}>
                  {c}
                  {bill}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <TextInput
        style={styles.customerInput}
        value={customerName}
        onChangeText={setCustomerName}
        placeholder={paymentMethod === 'credit' ? 'Nombre del cliente (obligatorio)' : 'Cliente o nota (opcional)'}
        placeholderTextColor={COLORS.textMuted}
      />
    </View>
  );

  const chargeButton = (
    <Pressable
      onPress={() => void handleCheckout()}
      disabled={processing || cart.length === 0}
      style={[
        styles.chargeBtn,
        (processing || cart.length === 0) && styles.chargeBtnDisabled,
      ]}
    >
      <Ionicons name="checkmark-circle-outline" size={24} color={COLORS.white} />
      <Text style={styles.chargeBtnText}>
        {processing ? 'Registrando...' : `Cobrar ${formatCurrency(totals.total, c)}`}
      </Text>
    </Pressable>
  );

  const cartPane = (
    <KeyboardAvoidingView
      style={[styles.cartPane, split && { flex: 0, width: cartWidth }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.cartList}
        contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.cartHeader}>
          <View style={styles.cartTitleRow}>
            <Ionicons name="cart-outline" size={22} color={COLORS.primary} />
            <Text style={styles.cartTitle}>Ticket actual ({totalUnitsInCart})</Text>
          </View>
          {cart.length > 0 ? (
            <Pressable onPress={() => setPendingVisible(true)} style={styles.clearBtn}>
              <Ionicons name="bookmark-outline" size={16} color={COLORS.primary} />
              <Text style={styles.favoriteFilterText}>Guardar</Text>
            </Pressable>
          ) : null}
          {pendingCarts.length > 0 ? (
            <Pressable onPress={() => setPendingVisible(true)} style={styles.clearBtn}>
              <Text style={styles.favoriteFilterText}>Pendientes ({pendingCarts.length})</Text>
            </Pressable>
          ) : null}
          {cart.length > 0 ? (
            <Pressable onPress={handleClearCart} style={styles.clearBtn}>
              <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
              <Text style={styles.clearBtnText}>Vaciar</Text>
            </Pressable>
          ) : null}
        </View>
        {cartItemsContent}
        {checkoutDetailsContent}
        {short && chargeButton}
      </ScrollView>
      {!short && chargeButton}
    </KeyboardAvoidingView>
  );

  return (
    <View
      style={styles.root}
      onLayout={({ nativeEvent: { layout } }) =>
        setArea({ width: layout.width, height: layout.height })
      }
    >
      {!split ? (
        <View style={styles.mobileSwitchBar}>
          <Pressable
            onPress={() => setMobilePane('catalog')}
            style={[
              styles.mobileSwitchBtn,
              mobilePane === 'catalog' && styles.mobileSwitchBtnActive,
            ]}
          >
            <Text
              style={[
                styles.mobileSwitchText,
                mobilePane === 'catalog' && styles.mobileSwitchTextActive,
              ]}
            >
              Catálogo
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMobilePane('cart')}
            style={[
              styles.mobileSwitchBtn,
              mobilePane === 'cart' && styles.mobileSwitchBtnActive,
            ]}
          >
            <Text
              style={[
                styles.mobileSwitchText,
                mobilePane === 'cart' && styles.mobileSwitchTextActive,
              ]}
            >
              Carrito ({totalUnitsInCart}) · {formatCurrency(totals.total, c)}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.body, !split && { padding: 10 }]}>
        {split ? (
          <>
            {catalogPane}
            {cartPane}
          </>
        ) : mobilePane === 'catalog' ? (
          catalogPane
        ) : (
          cartPane
        )}
      </View>

      <Modal
        visible={quantityEditor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setQuantityEditor(null)}
      >
        <View style={styles.quantityOverlay}>
          <View style={styles.quantityDialog}>
            <Text style={styles.quantityDialogTitle}>
              {quantityEditor?.mode === 'add' ? 'Agregar cantidad' : 'Modificar cantidad'}
            </Text>
            <Text style={styles.quantityDialogProduct}>{quantityEditor?.name}</Text>
            <Text style={styles.quantityDialogHint}>
              {quantityEditor?.mode === 'add'
                ? `Existencias totales: ${quantityEditor?.availableStock ?? 0}`
                : `Máximo disponible: ${quantityEditor?.availableStock ?? 0}`}
            </Text>
            <TextInput
              style={styles.quantityInput}
              value={quantityText}
              onChangeText={setQuantityText}
              keyboardType="decimal-pad"
              selectTextOnFocus
              maxLength={8}
              accessibilityLabel="Cantidad de unidades"
            />
            <View style={styles.quantityDialogActions}>
              <Pressable onPress={() => setQuantityEditor(null)} style={styles.quantityCancelBtn}>
                <Text style={styles.quantityCancelText}>Cancelar</Text>
              </Pressable>
              <Pressable onPress={confirmQuantity} style={styles.quantityConfirmBtn}>
                <Text style={styles.quantityConfirmText}>Confirmar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={pendingVisible} transparent animationType="fade" onRequestClose={() => setPendingVisible(false)}>
        <View style={styles.quantityOverlay}>
          <View style={styles.quantityDialog}>
            <Text style={styles.quantityDialogTitle}>Ventas pendientes</Text>
            {cart.length > 0 ? (
              <>
                <TextInput style={styles.quantityInput} placeholder="Nombre o referencia (opcional)" value={pendingName} onChangeText={setPendingName}/>
                <Pressable style={styles.quantityConfirmBtn} onPress={savePending}><Text style={styles.quantityConfirmText}>Guardar carrito actual</Text></Pressable>
              </>
            ) : null}
            <ScrollView style={{ maxHeight: 300 }}>
              {pendingCarts.map(p => (
                <View key={p.id} style={styles.pendingRow}>
                  <Pressable style={{ flex: 1, paddingVertical: 10 }} onPress={() => restorePending(p)}>
                    <Text style={{ color: COLORS.text, fontWeight: '700' }}>{p.name}</Text>
                    <Text style={{ color: COLORS.textMuted }}>{p.items.length} artículos · Recuperar</Text>
                  </Pressable>
                  <Pressable accessibilityLabel="Eliminar venta pendiente" onPress={() => Alert.alert('Eliminar pendiente', p.name, [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Eliminar', style: 'destructive', onPress: () => setPendingCarts(prev => prev.filter(x => x.id !== p.id)) },
                  ])} style={styles.removeItemBtn}><Ionicons name="trash-outline" size={18} color={COLORS.danger}/></Pressable>
                </View>
              ))}
            </ScrollView>
            <Pressable onPress={() => setPendingVisible(false)} style={styles.quantityCancelBtn}><Text style={styles.quantityCancelText}>Cerrar</Text></Pressable>
          </View>
        </View>
      </Modal>
      <BarcodeScannerModal
        visible={scannerOpen}
        title="Escanear producto para venta"
        onClose={() => setScannerOpen(false)}
        onScanned={handleBarcodeLookup}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    gap: 14,
    padding: 14,
  },
  mobileSwitchBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  mobileSwitchBtn: {
    justifyContent: 'center',
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  mobileSwitchBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  mobileSwitchText: {
    textAlign: 'center',
    fontWeight: '700',
    color: COLORS.text,
  },
  mobileSwitchTextActive: {
    color: COLORS.white,
  },
  catalogPane: {
    flex: 1,
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: COLORS.text,
  },
  cameraScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    height: 48,
    borderRadius: RADII.md,
  },
  cameraScanText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  feedbackToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  feedbackText: {
    flexShrink: 1,
    color: COLORS.success,
    fontWeight: '700',
    fontSize: 13,
  },
  categoryScroll: {
    flexGrow: 0,
  },
  categoryRow: {
    gap: 8,
    alignItems: 'center',
  },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  catChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  catChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  catChipTextActive: {
    color: COLORS.white,
  },
  gridContent: {
    gap: 10,
    paddingBottom: 16,
  },
  gridRow: {
    gap: 10,
  },
  productCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    minHeight: 118,
    justifyContent: 'space-between',
    gap: 8,
  },
  productCardDisabled: {
    opacity: 0.55,
    backgroundColor: '#F8FAFC',
  },
  productCardPressed: {
    transform: [{ scale: 0.98 }],
    borderColor: COLORS.primary,
  },
  productTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  productCat: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
  },
  stockBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stockBadgeOk: {
    backgroundColor: COLORS.successLight,
  },
  stockBadgeWarn: {
    backgroundColor: COLORS.warningLight,
  },
  stockBadgeDanger: {
    backgroundColor: COLORS.dangerLight,
  },
  stockBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  productName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  productBottomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  productPrice: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.primary,
  },
  productBarcode: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  emptyBox: {
    padding: 40,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    color: COLORS.textMuted,
    textAlign: 'center',
    fontSize: 14,
  },
  cartPane: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  cartHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cartTitleRow: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cartTitle: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.dangerLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  clearBtnText: {
    color: COLORS.danger,
    fontWeight: '700',
    fontSize: 12,
  },
  cartList: {
    flex: 1,
  },
  cartEmpty: {
    paddingVertical: 36,
    alignItems: 'center',
    gap: 8,
  },
  cartItem: {
    justifyContent: 'space-between',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.bg,
    padding: 10,
    borderRadius: RADII.md,
  },
  cartItemName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  cartItemSubRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  cartItemPrice: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  lineDiscBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  lineDiscBadgeActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  lineDiscText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  cartControlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 8,
  },
  qtyEditable: {
    minWidth: 50,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
  },
  removeItemBtn: {
    width: 44,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dangerLight,
  },
  catalogQuantityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
  },
  catalogQuantityText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  quantityOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  quantityDialog: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: 20,
    gap: 12,
  },
  quantityDialogTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.text,
  },
  quantityDialogProduct: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  quantityDialogHint: {
    color: COLORS.textMuted,
  },
  quantityInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 22,
    color: COLORS.text,
    textAlign: 'center',
  },
  quantityDialogActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
  },
  quantityCancelBtn: {
    padding: 12,
  },
  quantityCancelText: {
    color: COLORS.textMuted,
    fontWeight: '700',
  },
  quantityConfirmBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
  },
  quantityConfirmText: {
    color: COLORS.white,
    fontWeight: '800',
  },
  favoriteBtn: {
    minWidth: 32,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  favoritesFilter: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  favoriteFilterText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  qtyStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyBtn: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    minWidth: 22,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 14,
    color: COLORS.text,
  },
  cartLineTotal: {
    minWidth: 68,
    textAlign: 'right',
    fontWeight: '800',
    fontSize: 14,
    color: COLORS.text,
  },
  checkoutBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    gap: 8,
  },
  discountRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  smallLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  discPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  discPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
  },
  discPillActive: {
    backgroundColor: COLORS.primary,
  },
  discPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  discPillTextActive: {
    color: COLORS.white,
  },
  summaryRows: {
    gap: 3,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  summaryLabel: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  totalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  totalLabel: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  totalValue: {
    fontSize: 24,
    fontWeight: '900',
    color: COLORS.primary,
  },
  paymentMethods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  payChip: {
    minWidth: 105,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  payChipActive: {
    backgroundColor: COLORS.sidebar,
  },
  payChipText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  payChipTextActive: {
    color: COLORS.white,
  },
  cashBox: {
    gap: 6,
  },
  cashInputRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  cashInput: {
    minWidth: 120,
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  changeDisplay: {
    minWidth: 105,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.md,
    alignItems: 'flex-end',
  },
  changeLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '700',
  },
  changeValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  quickCashRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickCashBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickCashText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  customerInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  chargeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.success,
    paddingVertical: 14,
    borderRadius: RADII.lg,
  },
  chargeBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  chargeBtnText: {
    flexShrink: 1,
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '800',
  },
});

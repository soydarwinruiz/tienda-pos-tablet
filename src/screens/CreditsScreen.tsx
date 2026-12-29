import React, { useMemo, useRef, useState } from 'react';
import {
  Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { CreditPayment, Sale, StoreSettings } from '../types/pos';
import { COLORS, RADII } from '../theme';
import { formatCurrency, formatDateTime, roundMoney } from '../utils/posCalculations';
import {
  calculateCreditBalances, creditBalancesByCustomer, CreditFilter, filterCreditBalances,
} from '../utils/creditCalculations';
import { creditBalancesToCsv } from '../utils/exportFormats';
import { exportTextFile } from '../utils/deviceExport';

interface CreditsScreenProps {
  sales: Sale[];
  payments: CreditPayment[];
  settings: StoreSettings;
  onAddPayment: (saleId: string, amount: number, note: string) => Promise<void>;
}

const FILTERS: { id: CreditFilter; label: string }[] = [
  { id: 'pending', label: 'Pendientes' }, { id: 'paid', label: 'Pagados' }, { id: 'all', label: 'Todos' },
];

export function CreditsScreen({ sales, payments, settings, onAddPayment }: CreditsScreenProps) {
  const [selected, setSelected] = useState<Sale | null>(null);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CreditFilter>('pending');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showCustomers, setShowCustomers] = useState(false);
  const submitLock = useRef(false);
  const c = settings.currencySymbol;

  const creditSales = useMemo(() => calculateCreditBalances(sales, payments), [sales, payments]);
  const visible = useMemo(() => filterCreditBalances(creditSales, query, filter), [creditSales, query, filter]);
  const balances = useMemo(() => creditBalancesByCustomer(creditSales), [creditSales]);
  const debtTotal = roundMoney(creditSales.reduce((sum, x) => sum + x.due, 0));
  const outstanding = creditSales.filter(x => x.due > 0).length;
  const selectedDue = creditSales.find(x => x.sale.id === selected?.id)?.due ?? 0;
  const history = useMemo(() => {
    const bySale = new Map<string, CreditPayment[]>();
    for (const payment of payments) {
      const entries = bySale.get(payment.saleId) ?? [];
      entries.push(payment);
      bySale.set(payment.saleId, entries);
    }
    for (const entries of bySale.values()) entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return bySale;
  }, [payments]);

  const closePayment = () => { if (!submitLock.current) setSelected(null); };
  const openPayment = (sale: Sale) => {
    if (submitLock.current) return;
    setSelected(sale); setAmountText(''); setNote('');
  };
  const submit = async () => {
    if (!selected || submitLock.current) return;
    const normalized = amountText.trim().replace(',', '.');
    const amount = roundMoney(Number(normalized));
    if (!normalized || !Number.isFinite(amount) || amount <= 0 || amount > selectedDue) {
      Alert.alert('Abono inválido', `El abono debe ser mayor que cero y no superar ${formatCurrency(selectedDue, c)}.`);
      return;
    }
    submitLock.current = true;
    setBusy(true);
    try {
      await onAddPayment(selected.id, amount, note);
      setExpanded(selected.id);
      setSelected(null);
      setAmountText(''); setNote('');
    } catch (error) {
      Alert.alert('No se pudo registrar el abono', error instanceof Error ? error.message : 'Error desconocido.');
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  };
  const exportCredits = async () => {
    try {
      await exportTextFile(`cartera_${new Date().toISOString().slice(0, 10)}.csv`,
        creditBalancesToCsv(visible), 'text/csv', 'Exportar cartera');
    } catch (error) {
      Alert.alert('No se pudo exportar', error instanceof Error ? error.message : 'Intenta nuevamente.');
    }
  };

  const header = (
    <View style={styles.header}>
      <Text style={styles.title}>Fiados y abonos</Text>
      <Text style={styles.subtitle}>Consulta saldos e historial por ticket. Los abonos en efectivo se registran también en caja.</Text>
      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>Total por cobrar</Text>
        <Text style={styles.summaryValue}>{formatCurrency(debtTotal, c)}</Text>
        <Text style={styles.subtitle}>{balances.length} nombres de cliente con saldo · {outstanding} ventas pendientes</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => setShowCustomers(value => !value)} style={styles.buttonSecondary}>
        <Text style={styles.name}>{showCustomers ? 'Ocultar saldos por cliente' : 'Ver saldos por cliente'}</Text>
      </Pressable>
      {showCustomers && (
        <View style={{ gap: 8 }}>
          <Text style={styles.subtitle}>Agrupados por el nombre exacto registrado. Toca un nombre para buscar sus tickets.</Text>
          {balances.length === 0 && <Text style={styles.subtitle}>No hay saldos pendientes.</Text>}
          {balances.map(([name, amount]) => (
            <Pressable key={name} style={styles.row} onPress={() => { setQuery(name); setFilter('pending'); setShowCustomers(false); }}>
              <Text style={styles.name}>{name || 'Sin nombre'}</Text>
              <Text style={styles.value}>{formatCurrency(amount, c)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <TextInput accessibilityLabel="Buscar fiados por cliente o ticket" value={query} onChangeText={setQuery}
        placeholder="Buscar cliente o número de ticket" style={styles.input} autoCorrect={false} />
      <View style={styles.filters}>
        {FILTERS.map(option => (
          <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: filter === option.id }}
            onPress={() => setFilter(option.id)} style={[styles.filter, filter === option.id && styles.filterActive]}>
            <Text style={[styles.name, filter === option.id && { color: COLORS.white }]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <Text style={styles.subtitle}>{visible.length} tickets encontrados</Text>
        <Pressable accessibilityRole="button" onPress={() => void exportCredits()}>
          <Text style={styles.value}>Exportar CSV</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <FlatList data={visible} keyExtractor={item => item.sale.id} contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled" ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>{creditSales.length === 0
          ? 'Para registrar un fiado, ve a Vender, selecciona Fiado y escribe el nombre del cliente.'
          : 'No hay tickets que coincidan con esta búsqueda y filtro.'}</Text>}
        renderItem={({ item: { sale, paid, due } }) => (
          <View style={styles.entry}>
            <View style={styles.entryTop}>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={styles.name}>{sale.customerName || 'Sin nombre'}</Text>
                <Text style={styles.subtitle}>{sale.ticketNumber} · {formatDateTime(sale.createdAt)}</Text>
                <Text style={styles.subtitle}>Total: {formatCurrency(sale.total, c)} · Abonado: {formatCurrency(paid, c)}</Text>
              </View>
              <View style={styles.amount}>
                <Text style={styles.subtitle}>{due > 0 ? 'Pendiente' : 'Pagado'}</Text>
                <Text style={[styles.value, due === 0 && { color: COLORS.success }]}>{formatCurrency(due, c)}</Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === sale.id }}
                onPress={() => setExpanded(expanded === sale.id ? null : sale.id)} style={styles.buttonSecondary}>
                <Text style={styles.name}>{expanded === sale.id ? 'Ocultar historial' : `Ver abonos (${history.get(sale.id)?.length ?? 0})`}</Text>
              </Pressable>
              {due > 0 && <Pressable accessibilityRole="button" onPress={() => openPayment(sale)} style={styles.button}>
                <Text style={styles.buttonText}>Abonar</Text>
              </Pressable>}
            </View>
            {expanded === sale.id && (
              <View style={styles.history}>
                {(history.get(sale.id) ?? []).map(payment => (
                  <View key={payment.id} style={styles.payment}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.subtitle}>{formatDateTime(payment.createdAt)} · Efectivo</Text>
                      {payment.note ? <Text style={styles.name}>{payment.note}</Text> : null}
                    </View>
                    <Text style={styles.value}>{formatCurrency(payment.amount, c)}</Text>
                  </View>
                ))}
                {!history.get(sale.id)?.length && <Text style={styles.subtitle}>Este ticket todavía no tiene abonos.</Text>}
              </View>
            )}
          </View>
        )} />
      <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={closePayment}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.dialog}>
            <ScrollView contentContainerStyle={styles.dialogContent} keyboardShouldPersistTaps="handled">
              <Text style={styles.heading}>Registrar abono</Text>
              <Text style={styles.name}>{selected?.customerName} · {selected?.ticketNumber}</Text>
              <Text style={styles.subtitle}>En efectivo. Saldo pendiente: {formatCurrency(selectedDue, c)}</Text>
              <TextInput value={amountText} onChangeText={setAmountText} style={styles.input} editable={!busy}
                accessibilityLabel="Monto del abono" keyboardType="decimal-pad" placeholder="Monto del abono" />
              <Pressable disabled={busy} onPress={() => setAmountText(String(selectedDue))}>
                <Text style={styles.value}>Abonar todo el saldo</Text>
              </Pressable>
              <TextInput value={note} onChangeText={setNote} style={styles.input} editable={!busy}
                accessibilityLabel="Nota del abono" maxLength={500} placeholder="Nota opcional" />
              <View style={styles.actions}>
                <Pressable disabled={busy} onPress={closePayment} style={styles.buttonSecondary}>
                  <Text style={styles.name}>Cancelar</Text>
                </Pressable>
                <Pressable disabled={busy} onPress={() => void submit()} style={[styles.button, busy && { opacity: 0.6 }]}>
                  <Text style={styles.buttonText}>{busy ? 'Guardando...' : 'Guardar abono'}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 50 },
  header: { gap: 12, marginBottom: 12 },
  title: { color: COLORS.text, fontWeight: '800', fontSize: 24 },
  heading: { color: COLORS.text, fontWeight: '800', fontSize: 19 },
  subtitle: { color: COLORS.textMuted, fontSize: 13, flexShrink: 1 },
  summary: { backgroundColor: COLORS.surface, borderRadius: RADII.lg, padding: 16, gap: 6 },
  summaryLabel: { color: COLORS.textMuted, fontSize: 14 },
  summaryValue: { color: COLORS.primary, fontSize: 27, fontWeight: '800' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, backgroundColor: COLORS.surface, borderRadius: RADII.md, gap: 12 },
  entry: { gap: 12, padding: 14, marginBottom: 10, backgroundColor: COLORS.surface, borderRadius: RADII.md },
  entryTop: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  amount: { alignItems: 'flex-end', gap: 4 },
  name: { color: COLORS.text, fontWeight: '700', flexShrink: 1 },
  value: { color: COLORS.primary, fontWeight: '800', flexShrink: 1 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { borderRadius: RADII.md, backgroundColor: COLORS.surfaceAlt, padding: 12 },
  filterActive: { backgroundColor: COLORS.primary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10 },
  button: { backgroundColor: COLORS.primary, borderRadius: RADII.md, padding: 12, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: COLORS.white, fontWeight: '800' },
  buttonSecondary: { backgroundColor: COLORS.surfaceAlt, borderRadius: RADII.md, padding: 12, minHeight: 44, justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 480, maxHeight: '90%', backgroundColor: COLORS.surface, borderRadius: RADII.lg },
  dialogContent: { padding: 18, gap: 14 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: 12, color: COLORS.text, fontSize: 16 },
  history: { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 8, gap: 8 },
  payment: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 10 },
  empty: { color: COLORS.textMuted, padding: 20, textAlign: 'center' },
});

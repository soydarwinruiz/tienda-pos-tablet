import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CreditPayment, Sale, StoreSettings } from '../types/pos';
import { COLORS, RADII } from '../theme';
import { formatCurrency, formatDateTime, roundMoney } from '../utils/posCalculations';

interface CreditsScreenProps {
  sales: Sale[];
  payments: CreditPayment[];
  settings: StoreSettings;
  onAddPayment: (saleId: string, amount: number, note: string) => Promise<void>;
}

export function CreditsScreen({ sales, payments, settings, onAddPayment }: CreditsScreenProps) {
  const [selected, setSelected] = useState<Sale | null>(null);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const creditSales = useMemo(() => sales.filter(s =>
    s.paymentMethod === 'credit' && s.status === 'completed'
  ).map(s => {
    const paid = payments.filter(p => p.saleId === s.id).reduce((sum, p) => sum + p.amount, 0);
    return { sale: s, paid: roundMoney(paid), due: Math.max(0, roundMoney(s.total - paid)) };
  }), [sales, payments]);
  const debtTotal = creditSales.reduce((sum, x) => sum + x.due, 0);
  const outstanding = creditSales.filter(x => x.due > 0);

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of outstanding) {
      const key = row.sale.customerName.trim();
      map.set(key, roundMoney((map.get(key) ?? 0) + row.due));
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [outstanding]);

  const submit = async () => {
    if (!selected || busy) return;
    const normalized = amountText.trim().replace(',', '.');
    const amount = Number(normalized);
    const due = outstanding.find(x => x.sale.id === selected.id)?.due ?? 0;
    if (!normalized || !Number.isFinite(amount) || amount <= 0 || roundMoney(amount) > due) {
      Alert.alert('Abono inválido', `El abono debe ser mayor que cero y no superar ${formatCurrency(due, settings.currencySymbol)}.`);
      return;
    }
    try {
      setBusy(true);
      await onAddPayment(selected.id, amount, note);
      setSelected(null);
      setAmountText('');
      setNote('');
    } catch (error) {
      Alert.alert('No se pudo registrar el abono', error instanceof Error ? error.message : 'Error desconocido.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Fiados y abonos</Text>
      <Text style={styles.subtitle}>Cartera de ventas registradas como Fiado. Los abonos en efectivo se incluyen en caja.</Text>
      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>Total por cobrar</Text>
        <Text style={styles.summaryValue}>{formatCurrency(debtTotal, settings.currencySymbol)}</Text>
        <Text style={styles.subtitle}>{balances.length} clientes con saldo · {outstanding.length} ventas pendientes</Text>
      </View>
      <Text style={styles.heading}>Saldos por cliente</Text>
      {balances.length === 0 ? <Text style={styles.subtitle}>No hay clientes con deuda pendiente.</Text> :
        balances.map(([name, amount]) => (
          <View key={name} style={styles.row}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.value}>{formatCurrency(amount, settings.currencySymbol)}</Text>
          </View>
        ))}
      <Text style={styles.heading}>Ventas fiadas</Text>
      {creditSales.length === 0 ? <Text style={styles.subtitle}>Para registrar un fiado, ve a Vender, selecciona Fiado y escribe el nombre del cliente.</Text> :
        creditSales.map(({sale,paid,due}) => (
          <View key={sale.id} style={styles.entry}>
            <View style={{flex: 1, gap: 3}}>
              <Text style={styles.name}>{sale.customerName} · {sale.ticketNumber}</Text>
              <Text style={styles.subtitle}>{formatDateTime(sale.createdAt)}</Text>
              <Text style={styles.subtitle}>
                Total: {formatCurrency(sale.total, settings.currencySymbol)} · Abonado: {formatCurrency(paid, settings.currencySymbol)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 8 }}>
              <Text style={styles.value}>{formatCurrency(due, settings.currencySymbol)}</Text>
              {due > 0 ? <Pressable style={styles.button} onPress={() => {
                setSelected(sale); setAmountText(''); setNote('');
              }}><Text style={styles.buttonText}>Abonar</Text></Pressable> :
              <Text style={{color: COLORS.success, fontWeight: '700'}}>Pagado</Text>}
            </View>
          </View>
        ))}
      <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.heading}>Registrar abono</Text>
            <Text style={styles.name}>{selected?.customerName}</Text>
            <Text style={styles.subtitle}>Solo abonos en efectivo. Saldo disponible: {formatCurrency(outstanding.find(x => x.sale.id === selected?.id)?.due ?? 0, settings.currencySymbol)}</Text>
            <TextInput value={amountText} onChangeText={setAmountText} style={styles.input} keyboardType="decimal-pad" placeholder="Monto del abono"/>
            <TextInput value={note} onChangeText={setNote} style={styles.input} placeholder="Nota opcional"/>
            <View style={{flexDirection:'row', justifyContent:'flex-end', gap: 10}}>
              <Pressable onPress={() => setSelected(null)} style={styles.buttonSecondary}><Text style={styles.name}>Cancelar</Text></Pressable>
              <Pressable disabled={busy} onPress={() => void submit()} style={styles.button}><Text style={styles.buttonText}>{busy ? 'Guardando...' : 'Guardar abono'}</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 50, gap: 12 },
  title: { color: COLORS.text, fontWeight: '800', fontSize: 24 },
  heading: { color: COLORS.text, fontWeight: '800', fontSize: 17, marginTop: 8 },
  subtitle: { color: COLORS.textMuted, fontSize: 13 },
  summary: { backgroundColor: COLORS.surface, borderRadius: RADII.lg, padding: 16, gap: 6 },
  summaryLabel: { color: COLORS.textMuted, fontSize: 14 },
  summaryValue: { color: COLORS.primary, fontSize: 27, fontWeight: '800' },
  row: { flexDirection:'row', justifyContent:'space-between', alignItems:'center', padding:12, backgroundColor: COLORS.surface, borderRadius:RADII.md, gap:12 },
  entry: { flexDirection:'row', gap:12, alignItems:'center', padding:12, backgroundColor: COLORS.surface, borderRadius:RADII.md },
  name: { color: COLORS.text, fontWeight:'700', flexShrink: 1 },
  value: { color: COLORS.primary, fontWeight:'800' },
  button: { backgroundColor: COLORS.primary, borderRadius: RADII.md, padding: 12, alignItems:'center' },
  buttonText: { color: COLORS.white, fontWeight:'800' },
  buttonSecondary: { backgroundColor: COLORS.surfaceAlt, borderRadius: RADII.md, padding: 12 },
  overlay: { flex:1, backgroundColor:'rgba(0,0,0,0.55)', alignItems:'center', justifyContent:'center', padding:16 },
  dialog: { width:'100%', maxWidth:420, backgroundColor: COLORS.surface, borderRadius:RADII.lg, padding:18, gap:12 },
  input: { borderWidth:1, borderColor:COLORS.border, borderRadius:RADII.md, padding:12, color:COLORS.text, fontSize:16 },
});

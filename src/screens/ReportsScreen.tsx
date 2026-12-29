import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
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
import { COLORS, RADII } from '../theme';
import {
  CashMovement,
  CashMovementType,
  ReportPeriod,
  Sale,
  StoreSettings,
} from '../types/pos';
import { exportTextFile } from '../utils/deviceExport';
import { salesToCsv } from '../utils/exportFormats';
import {
  buildPeriodReport,
  formatCurrency,
  formatDateTime,
  isInPeriod,
  paymentMethodLabel,
} from '../utils/posCalculations';

interface ReportsScreenProps {
  sales: Sale[];
  cashMovements: CashMovement[];
  settings: StoreSettings;
  onAddCashMovement: (
    type: CashMovementType,
    amount: number,
    reason: string
  ) => Promise<void>;
  onVoidSale: (saleId: string) => Promise<void>;
  onSelectTicket: (sale: Sale) => void;
}

const PERIOD_OPTIONS: { id: ReportPeriod; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: '7 días' },
  { id: 'month', label: 'Este mes' },
  { id: 'all', label: 'Todo' },
];

export function ReportsScreen({
  sales,
  cashMovements,
  settings,
  onAddCashMovement,
  onVoidSale,
  onSelectTicket,
}: ReportsScreenProps) {
  const [period, setPeriod] = useState<ReportPeriod>('today');
  const [cashModalType, setCashModalType] = useState<CashMovementType | null>(null);
  const [cashAmount, setCashAmount] = useState('');
  const [cashReason, setCashReason] = useState('');
  const cashLock = useRef(false);
  const voidLock = useRef(false);
  const [cashSaving, setCashSaving] = useState(false);

  const c = settings.currencySymbol;

  const report = useMemo(
    () => buildPeriodReport(sales, cashMovements, period),
    [sales, cashMovements, period]
  );

  const periodSales = useMemo(
    () => sales.filter((s) => isInPeriod(s.createdAt, period)),
    [sales, period]
  );

  const dailyTotals = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const sale of periodSales) {
      if (sale.status !== 'completed') continue;
      const day = sale.createdAt.slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + sale.total);
    }
    return [...byDay].sort(([a], [b]) => a.localeCompare(b)).slice(-14);
  }, [periodSales]);
  const maxDaily = Math.max(1, ...dailyTotals.map(([, total]) => total));
  const lastClose = useMemo(() =>
    cashMovements.filter(m => m.type === 'close' && isInPeriod(m.createdAt, 'today'))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0],
    [cashMovements]
  );

  const handleExportSalesCsv = async () => {
    try {
      const csv = salesToCsv(periodSales);
      const dateTag = new Date().toISOString().slice(0, 10);
      await exportTextFile(
        `ventas_${period}_${dateTag}.csv`,
        csv,
        'text/csv',
        'Exportar ventas CSV'
      );
    } catch (err) {
      Alert.alert(
        'Error al exportar',
        err instanceof Error ? err.message : 'No se pudieron exportar las ventas.'
      );
    }
  };

  const handleSaveCashMovement = async () => {
    if (!cashModalType || cashLock.current) return;
    const parsed = Number(cashAmount.trim().replace(',', '.'));
    if (!cashAmount.trim() || !Number.isFinite(parsed) || parsed < 0 || (cashModalType !== 'close' && parsed === 0)) {
      Alert.alert('Monto inválido', 'Ingresa una cantidad mayor a 0.');
      return;
    }

    const defaultReasons: Record<CashMovementType, string> = {
      open: 'Fondo inicial de caja',
      in: 'Ingreso de efectivo',
      out: 'Retiro / pago a proveedor',
      close: 'Cierre de caja',
    };

    cashLock.current = true;
    setCashSaving(true);
    try {
      await onAddCashMovement(cashModalType, parsed, cashReason.trim() || defaultReasons[cashModalType]);
      setCashModalType(null); setCashAmount(''); setCashReason('');
    } catch (error) {
      Alert.alert('No se pudo guardar el movimiento', error instanceof Error ? error.message : 'Intenta nuevamente.');
    } finally { cashLock.current = false; setCashSaving(false); }
  };

  const confirmVoid = (sale: Sale) => {
    Alert.alert(
      `Anular ${sale.ticketNumber}`,
      'Se marcará la venta como anulada y el stock de sus productos regresará al inventario.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Anular venta',
          style: 'destructive',
          onPress: () => {
            if (voidLock.current) return;
            voidLock.current = true;
            void onVoidSale(sale.id).catch(error => {
              Alert.alert('No se pudo anular la venta', error instanceof Error ? error.message : 'Intenta nuevamente.');
            }).finally(() => { voidLock.current = false; });
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.title}>Caja y Reportes</Text>
          <Text style={styles.subtitle}>
            Resumen de ventas, ganancias, control de efectivo y tickets
          </Text>
        </View>
        <Pressable onPress={() => void handleExportSalesCsv()} style={styles.exportBtn}>
          <Ionicons name="download-outline" size={18} color={COLORS.white} />
          <Text style={styles.exportBtnText}>Exportar Ventas CSV</Text>
        </Pressable>
      </View>

      <View style={styles.periodRow}>
        {PERIOD_OPTIONS.map((opt) => {
          const active = period === opt.id;
          return (
            <Pressable
              key={opt.id}
              onPress={() => setPeriod(opt.id)}
              style={[styles.periodPill, active && styles.periodPillActive]}
            >
              <Text style={[styles.periodText, active && styles.periodTextActive]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Ventas totales</Text>
          <Text style={[styles.kpiValue, { color: COLORS.primary }]}>
            {formatCurrency(report.grossSales, c)}
          </Text>
          <Text style={styles.kpiSub}>{report.salesCount} ventas completadas</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Ganancia estimada</Text>
          <Text style={[styles.kpiValue, { color: COLORS.success }]}>
            {formatCurrency(report.estimatedProfit, c)}
          </Text>
          <Text style={styles.kpiSub}>Costo: {formatCurrency(report.totalCost, c)}</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Ticket promedio</Text>
          <Text style={styles.kpiValue}>{formatCurrency(report.averageTicket, c)}</Text>
          <Text style={styles.kpiSub}>{report.voidedCount} anuladas</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Descuentos e Imp.</Text>
          <Text style={styles.kpiValue}>-{formatCurrency(report.discountsGiven, c)}</Text>
          <Text style={styles.kpiSub}>
            Impuestos: {formatCurrency(report.taxCollected, c)}
          </Text>
        </View>
      </View>

      <View style={styles.twoColRow}>
        <View style={styles.panelCard}>
          <View style={styles.panelHeader}>
            <View style={styles.panelTitleRow}>
              <Ionicons name="cash-outline" size={20} color={COLORS.success} />
              <Text style={styles.panelTitle}>Caja del día (Efectivo)</Text>
            </View>
            <View style={styles.cashButtons}>
              <Pressable
                onPress={() => setCashModalType('open')}
                style={[styles.miniBtn, { backgroundColor: COLORS.primaryLight }]}
              >
                <Text style={[styles.miniBtnText, { color: COLORS.primaryDark }]}>
                  + Fondo/Ingreso
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setCashModalType('out')}
                style={[styles.miniBtn, { backgroundColor: COLORS.dangerLight }]}
              >
                <Text style={[styles.miniBtnText, { color: COLORS.danger }]}>- Retiro</Text>
              </Pressable>
              <Pressable
                onPress={() => setCashModalType('close')}
                style={[styles.miniBtn, { backgroundColor: COLORS.dangerLight }]}
              >
                <Text style={[styles.miniBtnText, { color: COLORS.danger }]}>Arqueo / Contar</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.cashRow}>
            <Text style={styles.cashLabel}>Fondo / apertura hoy</Text>
            <Text style={styles.cashVal}>{formatCurrency(report.cashBalance.openedAmount, c)}</Text>
          </View>
          <View style={styles.cashRow}>
            <Text style={styles.cashLabel}>Ventas en efectivo hoy</Text>
            <Text style={[styles.cashVal, { color: COLORS.success }]}>
              +{formatCurrency(report.cashBalance.cashSales, c)}
            </Text>
          </View>
          <View style={styles.cashRow}>
            <Text style={styles.cashLabel}>Otros ingresos</Text>
            <Text style={styles.cashVal}>+{formatCurrency(report.cashBalance.cashIn, c)}</Text>
          </View>
          <View style={styles.cashRow}>
            <Text style={styles.cashLabel}>Retiros de caja</Text>
            <Text style={[styles.cashVal, { color: COLORS.danger }]}>
              -{formatCurrency(report.cashBalance.cashOut, c)}
            </Text>
          </View>
          <View style={styles.cashExpectedRow}>
            <Text style={styles.cashExpectedLabel}>Efectivo esperado en caja</Text>
            <Text style={styles.cashExpectedVal}>
              {formatCurrency(report.cashBalance.expectedCash, c)}
            </Text>
          </View>
        </View>

        <View style={styles.panelCard}>
          <View style={styles.panelTitleRow}>
            <Ionicons name="wallet-outline" size={20} color={COLORS.primary} />
            <Text style={styles.panelTitle}>Por método de pago</Text>
          </View>
          {(['cash', 'card', 'transfer', 'credit'] as const).map((method) => {
            const info = report.byPaymentMethod[method];
            return (
              <View key={method} style={styles.cashRow}>
                <Text style={styles.cashLabel}>
                  {paymentMethodLabel(method)} ({info.count})
                </Text>
                <Text style={styles.cashVal}>{formatCurrency(info.total, c)}</Text>
              </View>
            );
          })}

          <View style={[styles.panelTitleRow, { marginTop: 10 }]}>
            <Ionicons name="trending-up-outline" size={20} color={COLORS.warning} />
            <Text style={styles.panelTitle}>Más vendidos</Text>
          </View>
          {report.topProducts.length === 0 ? (
            <Text style={styles.emptySmall}>Sin ventas en este periodo</Text>
          ) : (
            report.topProducts.slice(0, 5).map((tp) => (
              <View key={tp.productId} style={styles.cashRow}>
                <Text style={styles.cashLabel} numberOfLines={1}>
                  {tp.quantitySold}x {tp.productName}
                </Text>
                <Text style={styles.cashVal}>{formatCurrency(tp.revenue, c)}</Text>
              </View>
            ))
          )}
        </View>
      </View>

      <View style={styles.panelCard}>
        <Text style={styles.panelTitle}>Ventas diarias</Text>
        {dailyTotals.map(([day, total]) => (
          <View key={day} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <Text style={{ color: COLORS.textMuted, width: 55 }}>{day.slice(5)}</Text>
            <View style={{ flex: 1, height: 14, backgroundColor: COLORS.surfaceAlt, borderRadius: 4 }}>
              <View style={{ height: 14, width: `${100 * total / maxDaily}%`, backgroundColor: COLORS.primary, borderRadius: 4 }} />
            </View>
            <Text style={{ color: COLORS.text }}>{formatCurrency(total, c)}</Text>
          </View>
        ))}
        {lastClose ? <Text style={styles.emptySmall}>Último arqueo de hoy: {formatCurrency(lastClose.amount, c)} · diferencia frente al esperado actual: {formatCurrency(lastClose.amount - report.cashBalance.expectedCash, c)}</Text> : null}
        <Text style={styles.panelTitle}>Historial de tickets ({periodSales.length})</Text>
        {periodSales.length === 0 ? (
          <Text style={styles.emptySmall}>Aún no hay ventas registradas en este periodo.</Text>
        ) : (
          periodSales.map((sale) => (
            <View key={sale.id} style={styles.saleRow}>
              <Pressable onPress={() => onSelectTicket(sale)} style={{ flex: 1, minWidth: 150, gap: 2 }}>
                <View style={styles.saleTop}>
                  <Text style={styles.saleTicket}>{sale.ticketNumber}</Text>
                  <View
                    style={[
                      styles.statusPill,
                      sale.status === 'voided'
                        ? { backgroundColor: COLORS.dangerLight }
                        : { backgroundColor: COLORS.successLight },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        sale.status === 'voided'
                          ? { color: COLORS.danger }
                          : { color: COLORS.success },
                      ]}
                    >
                      {sale.status === 'voided' ? 'Anulada' : paymentMethodLabel(sale.paymentMethod)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.saleMeta}>
                  {formatDateTime(sale.createdAt)} · {sale.items.length} prod.
                  {sale.customerName ? ` · ${sale.customerName}` : ''}
                </Text>
              </Pressable>

              <Text style={styles.saleTotal}>{formatCurrency(sale.total, c)}</Text>

              <Pressable onPress={() => onSelectTicket(sale)} style={styles.ticketBtn}>
                <Ionicons name="receipt-outline" size={18} color={COLORS.primary} />
              </Pressable>

              {sale.status === 'completed' ? (
                <Pressable onPress={() => confirmVoid(sale)} style={styles.ticketBtn}>
                  <Ionicons name="ban-outline" size={18} color={COLORS.danger} />
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </View>

      <Modal
        visible={Boolean(cashModalType)}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!cashLock.current) setCashModalType(null); }}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.modalCard}
            contentContainerStyle={styles.cardContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.modalTitle}>
              {cashModalType === 'out'
                ? 'Registrar retiro de caja'
                : cashModalType === 'close'
                ? 'Arqueo: efectivo contado'
                : 'Registrar fondo / ingreso de efectivo'}
            </Text>

            {cashModalType !== 'out' && cashModalType !== 'close' ? (
              <View style={styles.typeToggleRow}>
                <Pressable
                  onPress={() => setCashModalType('open')}
                  style={[
                    styles.typeChip,
                    cashModalType === 'open' && styles.typeChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      cashModalType === 'open' && { color: COLORS.white },
                    ]}
                  >
                    Apertura de caja
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setCashModalType('in')}
                  style={[
                    styles.typeChip,
                    cashModalType === 'in' && styles.typeChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      cashModalType === 'in' && { color: COLORS.white },
                    ]}
                  >
                    Ingreso extra
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <TextInput
              style={styles.modalInput}
              value={cashAmount}
              onChangeText={setCashAmount}
              keyboardType="decimal-pad"
              placeholder={cashModalType === 'close' ? `Efectivo contado (${c})` : `Monto (${c})`}
              autoFocus
            />
            <TextInput
              style={styles.modalInput}
              value={cashReason}
              onChangeText={setCashReason}
              placeholder="Motivo (ej. Cambio inicial, pago proveedor)"
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setCashModalType(null)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </Pressable>
              <Pressable disabled={cashSaving} onPress={() => void handleSaveCashMovement()} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>Guardar</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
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
    gap: 14,
    paddingBottom: 28,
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
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sidebar,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  exportBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  periodRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  periodPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  periodPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  periodText: {
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  periodTextActive: {
    color: COLORS.white,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  kpiCard: {
    flex: 1,
    minWidth: 145,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 3,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.text,
  },
  kpiSub: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  panelCard: {
    flex: 1,
    minWidth: 260,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
  },
  panelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  panelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  cashButtons: {
    flexDirection: 'row',
    gap: 6,
  },
  miniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  miniBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  cashRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  cashLabel: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textMuted,
  },
  cashVal: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  cashExpectedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    marginTop: 4,
  },
  cashExpectedLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  cashExpectedVal: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.primary,
  },
  emptySmall: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  saleRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  saleTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  saleTicket: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  saleMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  saleTotal: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  ticketBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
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
  typeToggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typeChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
  },
  typeChipActive: {
    backgroundColor: COLORS.primary,
  },
  typeChipText: {
    fontWeight: '700',
    color: COLORS.text,
    fontSize: 13,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  modalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  cancelBtnText: {
    fontWeight: '700',
    color: COLORS.text,
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
  },
  saveBtnText: {
    fontWeight: '700',
    color: COLORS.white,
  },
});

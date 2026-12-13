import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS, RADII } from '../theme';
import { Sale, StoreSettings } from '../types/pos';
import { printHtmlReceipt, shareReceiptPdf } from '../utils/deviceExport';
import { buildReceiptHtml } from '../utils/exportFormats';
import { formatCurrency, formatDateTime, paymentMethodLabel } from '../utils/posCalculations';

interface TicketModalProps {
  sale: Sale | null;
  settings: StoreSettings;
  onClose: () => void;
}

export function TicketModal({ sale, settings, onClose }: TicketModalProps) {
  const [busy, setBusy] = useState(false);

  if (!sale) return null;

  const c = settings.currencySymbol;
  const html = buildReceiptHtml(sale, settings);

  const handlePrint = async () => {
    try {
      setBusy(true);
      await printHtmlReceipt(html);
    } catch (err) {
      Alert.alert(
        'Error al imprimir',
        err instanceof Error ? err.message : 'No se pudo abrir la impresión.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSharePdf = async () => {
    try {
      setBusy(true);
      await shareReceiptPdf(html, sale.ticketNumber);
    } catch (err) {
      Alert.alert(
        'Error al compartir',
        err instanceof Error ? err.message : 'No se pudo generar el PDF del ticket.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={Boolean(sale)} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView
          style={styles.card}
          contentContainerStyle={styles.cardContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="receipt-outline" size={24} color={COLORS.primary} />
              <Text style={styles.title}>Ticket {sale.ticketNumber}</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>

          <View style={[styles.paperScroll, styles.paper]}>
            <Text style={styles.storeName}>{settings.storeName}</Text>
            {settings.storeAddress ? (
              <Text style={styles.storeMeta}>{settings.storeAddress}</Text>
            ) : null}
            {settings.storePhone ? (
              <Text style={styles.storeMeta}>Tel: {settings.storePhone}</Text>
            ) : null}
            {settings.taxId ? (
              <Text style={styles.storeMeta}>ID Fiscal: {settings.taxId}</Text>
            ) : null}

            <View style={styles.dashedLine} />

            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Ticket:</Text>
              <Text style={styles.metaValue}>{sale.ticketNumber}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Fecha:</Text>
              <Text style={styles.metaValue}>{formatDateTime(sale.createdAt)}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Pago:</Text>
              <Text style={styles.metaValue}>{paymentMethodLabel(sale.paymentMethod)}</Text>
            </View>
            {sale.customerName ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Cliente:</Text>
                <Text style={styles.metaValue}>{sale.customerName}</Text>
              </View>
            ) : null}

            {sale.status === 'voided' ? (
              <View style={styles.voidBanner}>
                <Text style={styles.voidText}>VENTA ANULADA</Text>
              </View>
            ) : null}

            <View style={styles.dashedLine} />

            {sale.items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{item.productName}</Text>
                  <Text style={styles.itemSub}>
                    {item.quantity} x {formatCurrency(item.unitPrice, c)}
                    {item.discountPercent > 0 ? ` (-${item.discountPercent}%)` : ''}
                  </Text>
                </View>
                <Text style={styles.itemTotal}>{formatCurrency(item.subtotal, c)}</Text>
              </View>
            ))}

            <View style={styles.dashedLine} />

            <View style={styles.totalRow}>
              <Text style={styles.metaLabel}>Subtotal</Text>
              <Text style={styles.metaValue}>{formatCurrency(sale.subtotal, c)}</Text>
            </View>
            {sale.discountTotal > 0 ? (
              <View style={styles.totalRow}>
                <Text style={styles.metaLabel}>Descuento</Text>
                <Text style={[styles.metaValue, { color: COLORS.success }]}>
                  -{formatCurrency(sale.discountTotal, c)}
                </Text>
              </View>
            ) : null}
            {sale.taxAmount > 0 ? (
              <View style={styles.totalRow}>
                <Text style={styles.metaLabel}>Impuesto ({sale.taxRate}%)</Text>
                <Text style={styles.metaValue}>{formatCurrency(sale.taxAmount, c)}</Text>
              </View>
            ) : null}

            <View style={[styles.totalRow, { marginTop: 6 }]}>
              <Text style={styles.grandLabel}>TOTAL</Text>
              <Text style={styles.grandValue}>{formatCurrency(sale.total, c)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.metaLabel}>Pagado</Text>
              <Text style={styles.metaValue}>{formatCurrency(sale.amountPaid, c)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.metaLabel}>Cambio</Text>
              <Text style={styles.metaValue}>{formatCurrency(sale.changeGiven, c)}</Text>
            </View>

            {sale.notes ? <Text style={styles.notesText}>Nota: {sale.notes}</Text> : null}

            <View style={styles.dashedLine} />
            <Text style={styles.footerText}>{settings.receiptFooter}</Text>
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => void handlePrint()}
              disabled={busy}
              style={[styles.actionBtn, styles.printBtn]}
            >
              <Ionicons name="print-outline" size={20} color={COLORS.white} />
              <Text style={styles.actionText}>Imprimir</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleSharePdf()}
              disabled={busy}
              style={[styles.actionBtn, styles.shareBtn]}
            >
              <Ionicons name="share-social-outline" size={20} color={COLORS.text} />
              <Text style={[styles.actionText, { color: COLORS.text }]}>PDF</Text>
            </Pressable>
            <Pressable onPress={onClose} style={[styles.actionBtn, styles.doneBtn]}>
              <Ionicons name="checkmark-circle-outline" size={20} color={COLORS.white} />
              <Text style={styles.actionText}>Listo</Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    flexGrow: 0,
    maxHeight: '100%',
  },
  cardContent: {
    padding: 20,
    gap: 14,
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
  paperScroll: {
    backgroundColor: '#FFFDF7',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  paper: {
    padding: 18,
    gap: 4,
  },
  storeName: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    color: COLORS.text,
  },
  storeMeta: {
    fontSize: 12,
    textAlign: 'center',
    color: COLORS.textMuted,
  },
  dashedLine: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    marginVertical: 8,
  },
  metaRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaLabel: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  metaValue: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  voidBanner: {
    borderWidth: 2,
    borderColor: COLORS.danger,
    paddingVertical: 4,
    marginTop: 6,
    borderRadius: 6,
  },
  voidText: {
    textAlign: 'center',
    color: COLORS.danger,
    fontWeight: '800',
    fontSize: 13,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 8,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
  },
  itemSub: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  itemTotal: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  grandLabel: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },
  grandValue: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primary,
  },
  notesText: {
    marginTop: 6,
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minWidth: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: RADII.md,
  },
  printBtn: {
    backgroundColor: COLORS.primary,
  },
  shareBtn: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  doneBtn: {
    backgroundColor: COLORS.success,
  },
  actionText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
});

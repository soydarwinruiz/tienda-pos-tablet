import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, RADII } from '../theme';
import { Product } from '../types/pos';
import { categoryList, CategoryChange } from '../utils/categories';

interface Props {
  products: Product[];
  saved?: string[];
  onChange: (change: CategoryChange) => Promise<void>;
}

export function CategoryManager({ products, saved, onChange }: Props) {
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const names = categoryList(saved, products);
  const counts = new Map<string, number>();
  for (const product of products) {
    counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
  }
  const count = counts.get(selected) ?? 0;

  function select(value: string) {
    setSelected(value);
    setName(value);
    setDestination('');
    setRemoving(false);
  }

  async function apply(change: CategoryChange) {
    setBusy(true);
    try {
      await onChange(change);
      select('');
    } catch (error) {
      Alert.alert('No se pudo guardar', error instanceof Error ? error.message : 'Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (count && !removing) {
      setRemoving(true);
      return;
    }
    Alert.alert('¿Eliminar «' + selected + '»?', count
      ? `Se moverán ${count} productos a «${destination}». No se borrará ningún producto.`
      : 'Esta categoría está vacía.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () =>
        void apply({ type: 'remove', from: selected, destination }) },
    ]);
  }

  function chips(options: string[], value: string, choose: (item: string) => void) {
    return (
      <View style={styles.row}>
        {options.map(item => (
          <Pressable key={item} disabled={busy} accessibilityRole="button"
            accessibilityState={{ selected: value === item }}
            onPress={() => choose(item)} style={[styles.button, item === value && styles.active]}>
            <Text style={[styles.text, item === value && styles.white]}>{item} · {counts.get(item) ?? 0}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Categorías</Text>
      <Text style={styles.text}>El número indica cuántos productos tiene cada categoría. Toca una para editarla.</Text>
      {chips(names, selected, item => select(item === selected ? '' : item))}
      {removing ? (
        <>
          <Text style={styles.text}>{names.length > 1
            ? `Elige dónde mover los productos de «${selected}» (${count}).`
            : 'Primero crea otra categoría para recibir los productos.'}</Text>
          {chips(names.filter(n => n !== selected), destination, setDestination)}
        </>
      ) : (
        <TextInput style={styles.input} value={name} onChangeText={setName} editable={!busy}
          accessibilityLabel="Nombre de la categoría" placeholder="Nueva categoría" />
      )}
      <View style={styles.row}>
        {!removing && (
          <Pressable disabled={busy} style={[styles.button, styles.active]}
            onPress={() => apply(selected ? { type: 'rename', from: selected, name } : { type: 'add', name })}>
            <Text style={[styles.text, styles.white]}>{selected ? 'Renombrar' : 'Añadir categoría'}</Text>
          </Pressable>
        )}
        {!!selected && (
          <>
            {(!removing || !!destination) && (
              <Pressable disabled={busy} style={styles.button} onPress={remove}>
                <Text style={{ color: COLORS.danger }}>{removing ? 'Mover y eliminar' : 'Eliminar'}</Text>
              </Pressable>
            )}
            <Pressable disabled={busy} style={styles.button} onPress={() => select('')}>
              <Text style={styles.text}>Cancelar</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, padding: 16, gap: 12, borderRadius: RADII.lg },
  heading: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { padding: 12, minHeight: 44, maxWidth: '100%', borderRadius: RADII.md, backgroundColor: COLORS.surfaceAlt },
  active: { backgroundColor: COLORS.primary },
  text: { color: COLORS.text },
  white: { color: COLORS.white, fontWeight: '700' },
  input: { color: COLORS.text, padding: 12, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md },
});

import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';
import { expo } from '../../app.json';
import { COLORS, RADII } from '../theme';
import { AndroidUpdate, latestRelease, parseRelease, verifyApk } from '../utils/androidUpdates';

export function UpdateCard() {
  const [update, setUpdate] = useState<AndroidUpdate | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('Conéctate a internet para buscar nuevas versiones.');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const timeout = setTimeout(() => controller.abort(), update ? 300000 : 15000);
    setBusy(update ? 'Descargando…' : 'Buscando…');
    setMessage('');
    let failure = 'No se pudo consultar GitHub. Comprueba tu conexión e inténtalo de nuevo.';
    try {
      if (!update) {
        const response = await fetch(latestRelease, { signal, headers: { Accept: 'application/vnd.github+json' } });
        if (response.status === 404) {
          setMessage('Todavía no hay una publicación disponible en GitHub.');
          return;
        }
        if (!response.ok) throw new Error();
        failure = 'La publicación no es válida. No se instalará ningún archivo.';
        const next = parseRelease(await response.json(), expo.android.versionCode);
        setUpdate(next);
        setMessage(next ? 'Exporta un respaldo antes de instalar. Android te pedirá confirmación.' :
          'Tienes la versión más reciente.');
        return;
      }

      failure = 'No se pudo descargar el APK. Comprueba tu conexión y el espacio disponible.';
      const file = new File(Paths.cache, 'TiendaPOS.apk');
      await File.downloadFileAsync(update.url, file, { idempotent: true, signal });
      setBusy('Verificando…');
      failure = 'No se pudo verificar el APK. Vuelve a descargarlo.';
      await verifyApk(update, file);
      if (signal.aborted) return;
      clearTimeout(timeout);
      setBusy('Abriendo instalador…');
      failure = 'Android no pudo abrir el instalador. Revisa el permiso para instalar aplicaciones.';
      await startActivityAsync('android.intent.action.VIEW', {
        data: file.contentUri,
        type: 'application/vnd.android.package-archive',
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
      });
      setMessage('Si Android solicita permiso, permite instalar desde TiendaPOS y vuelve a intentarlo.');
    } catch {
      setMessage(signal.aborted ? 'La operación se interrumpió. Inténtalo de nuevo.' : failure);
    } finally {
      clearTimeout(timeout);
      active.current = null;
      setBusy('');
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Actualizaciones</Text>
      <Text style={styles.text}>TiendaPOS {expo.version} · Compilación {expo.android.versionCode}</Text>
      {update && <Text style={styles.title}>Disponible · Compilación {update.code} ({(update.size / 1e6).toFixed(1)} MB)</Text>}
      {!!message && <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>}
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={run}
        style={[styles.button, !!busy && { opacity: 0.65 }]}>
        <Text style={styles.label}>{busy || (update ? 'Descargar e instalar' : 'Buscar actualizaciones')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, padding: 16, gap: 10, borderRadius: RADII.lg },
  title: { fontWeight: '800', fontSize: 16, color: COLORS.text },
  text: { color: COLORS.textMuted, fontSize: 14 },
  button: { backgroundColor: COLORS.primary, borderRadius: RADII.md, padding: 14, minHeight: 48 },
  label: { fontWeight: '700', color: COLORS.white, textAlign: 'center' },
});

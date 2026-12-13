# TiendaPOS Tablet — Sistema de Inventario y Ventas (Android)

Sistema de Punto de Venta (POS) e Inventario **100% offline** construido con **React Native + Expo + TypeScript + SQLite** y adaptado a **celulares y tablets Android** en horizontal y vertical.

## Funcionalidades incluidas

- **Punto de Venta táctil (POS)**:
  - Catálogo y carrito juntos cuando hay espacio. En pantallas estrechas, toca **Carrito** para revisar el total y cobrar, o **Catálogo** para seguir agregando productos.
  - Búsqueda rápida, filtros por categoría y descuentos por artículo o globales.
  - Cobro con **Efectivo** (botones rápidos y cálculo automático de cambio), **Tarjeta** y **Transferencia**.
- **Escáner de códigos de barras**:
  - **Cámara del dispositivo** (`expo-camera`) con linterna y soporte para EAN-13, EAN-8, UPC, Code128, QR, etc.
  - **Lector USB / Bluetooth** en modo teclado HID: escanea en el buscador del POS y presiona Enter para agregar al carrito al instante.
- **Control de Inventario**:
  - Alta, edición y eliminación de productos con margen de ganancia calculado.
  - Ajuste rápido de stock (`-1`, `+1` o captura exacta), stock mínimo y alertas visuales de stock bajo / agotado.
- **Tickets y Recibos**:
  - Vista previa tipo ticket térmico después de cada venta.
  - Impresión mediante el diálogo de impresión de Android (`expo-print`) o exportación/envío en PDF (`expo-sharing`).
- **Caja, Reportes y Exportación**:
  - Control de caja del día (fondo inicial, ventas en efectivo, ingresos, retiros y efectivo esperado).
  - Reportes por periodo (`Hoy`, `7 días`, `Este mes`, `Todo`), ganancia estimada, productos más vendidos y anulación de ventas (devuelve el stock automáticamente).
  - Exportación de **Inventario** y **Ventas** a **CSV** compatible con Excel.
- **Respaldo local JSON**:
  - Exporta e importa un respaldo completo en JSON para guardar en Google Drive, memoria USB o compartir.

## Cómo probarlo en tu celular o tablet Android

1. Instala la app **Expo Go** desde Google Play Store en tu celular o tablet Android (asegúrate de estar en la misma red Wi-Fi que tu PC).
2. En la carpeta del proyecto ejecuta:
   ```bash
   pnpm start
   ```
3. Escanea el código QR con Expo Go en tu dispositivo.

## Cómo compilar el APK automáticamente en GitHub (Gratis)

El proyecto ya incluye el workflow [`.github/workflows/build-android-apk.yml`](.github/workflows/build-android-apk.yml) listo para compilar el APK en la nube de GitHub Actions:

1. Crea un repositorio nuevo en GitHub (por ejemplo `tienda-pos-tablet`).
2. Sube esta carpeta al repositorio (con GitHub Desktop, `git push`, o subiendo los archivos desde la web de GitHub; **no subas `node_modules/`**).
3. En GitHub, abre la pestaña **Actions** → **Compilar APK Android** (se ejecuta automáticamente al hacer `push` a `main`/`master` o manualmente con **Run workflow**).
4. Al terminar el workflow, descarga el archivo **TiendaPOS-Tablet-APK** (`app-release.apk`) desde la sección **Artifacts** e instálalo en tu celular o tablet Android.

## Cómo generar un APK instalable con EAS (opcional)

1. Instala EAS CLI y autentícate con tu cuenta gratuita de Expo:
   ```bash
   pnpm add -g eas-cli
   eas login
   ```
2. Configura y compila el APK de Android:
   ```bash
   eas build -p android --profile preview
   ```
3. Descarga el `.apk` generado e instálalo directamente en tu celular o tablet Android.

## Comandos de verificación

```bash
pnpm run typecheck
pnpm test
```

## Actualizaciones Android

Instala una vez el APK que incluye **Ajustes → Buscar actualizaciones**. Para las siguientes versiones, pulsa ese botón y luego **Descargar e instalar**. Android puede pedir permiso para instalar desde TiendaPOS. Confirma la actualización sin desinstalar la aplicación. Exporta un respaldo antes de actualizar. Si Android rechaza la firma, conserva la instalación y revisa la clave de firma.

La consulta es manual y requiere internet. La app valida el origen, número de compilación, tamaño y SHA-256 del APK publicado en GitHub Releases. Las ventas y el inventario siguen funcionando sin conexión.

### Configuración de publicación

1. Inicializa el repositorio público `soydarwinruiz/tiendapos-actualizaciones` con un README. Mantén privado el código fuente.
2. Guarda en los secretos de Actions del repositorio privado `APK_RELEASE_TOKEN`, un token de acceso específico para el repositorio público con permiso de lectura y escritura de contenidos. Nunca lo incluyas en la app.
3. Ejecuta **Compilar APK Android** desde main. Cada ejecución nueva usa el número de ejecución más uno como versionCode. Mantén el mismo flujo y la misma clave de firma. La plantilla de Expo usa una clave de depuración por defecto, que no es adecuada como firma de producción. Migrar a una clave privada requiere planificar la migración de datos de instalaciones anteriores.
4. Verifica que la publicación `android-N` contenga `TiendaPOS-N.apk`. Sin el secreto solo se genera el artefacto privado. Para probar el actualizador, instala una compilación y publica otra con número mayor.

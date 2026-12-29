# TiendaPOS Tablet — Sistema de Inventario y Ventas (Android)

Sistema de Punto de Venta (POS) e Inventario **100% offline** construido con **React Native + Expo + TypeScript + SQLite** y adaptado a **celulares y tablets Android** en horizontal y vertical.

## Funcionalidades incluidas

- **Punto de Venta táctil (POS)**:
  - Catálogo y carrito juntos cuando hay espacio. En pantallas estrechas, toca **Carrito** para revisar el total y cobrar, o **Catálogo** para seguir agregando productos.
  - Búsqueda rápida, filtros por categoría y descuentos por artículo o globales.
  - Cobro con **Efectivo** (botones rápidos y cálculo automático de cambio), **Tarjeta**, **Transferencia** y **Fiado** (requiere nombre de cliente).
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
pnpm run lint
pnpm run typecheck
pnpm test
```

## Actualizaciones Android

Instala una vez el APK que incluye **Ajustes → Buscar actualizaciones**. Para las siguientes versiones, pulsa ese botón y luego **Descargar e instalar**. Android puede pedir permiso para instalar desde TiendaPOS. Confirma la actualización sin desinstalar la aplicación. Exporta un respaldo antes de actualizar. Si Android rechaza la firma, conserva la instalación y revisa la clave de firma.

La consulta es manual y requiere internet. La app valida el origen, número de compilación, tamaño y SHA-256 del APK publicado en GitHub Releases. Las ventas y el inventario siguen funcionando sin conexión.

Cada compilación de main publica el APK en GitHub Releases mediante el token temporal de Actions. La app consulta la publicación estable más reciente del repositorio público. Mantén el flujo de compilación y la clave de firma. La plantilla de Expo utiliza una clave de depuración por defecto, inadecuada para producción. Planifica la migración de datos antes de cambiarla.

## Categorías

En Ajustes puedes añadir, renombrar o eliminar categorías. Si tienen productos, selecciona otra categoría antes de eliminarlas. Los respaldos JSON incluyen la lista personalizada, incluso las categorías vacías.


## Novedades 1.3.0: cartera y conservación de datos

- **Fiados**: buscar por cliente o ticket, filtrar pendientes/pagados, ver cada abono con fecha y nota, abonar el saldo completo y exportar la consulta a CSV. Los abonos siguen siendo en efectivo y se registran también en caja.
- **Inventario**: se registran existencias iniciales, cambios de stock al editar/importar CSV y eliminación del catálogo, además de ventas, anulaciones y entradas de proveedor. La consulta permite buscar dentro de los 1.000 movimientos más recientes y exportar todo el historial conservado.
- **Respaldo versión 2**: incluye ajustes, productos, ventas, caja, abonos y todos los movimientos de inventario. Sigue aceptando respaldos versión 1. Un respaldo antiguo no puede recuperar movimientos que nunca guardó.
- **Restauración validada**: antes de modificar datos se revisan estructura, identificadores, cantidades, importes, fechas y relaciones de los abonos. En Android, datos y ajustes se reemplazan en una misma transacción SQLite.
- **Integridad**: escrituras serializadas en una instancia de la app, consecutivo de ticket guardado junto a la venta, stock a tres decimales y controles inmediatos contra dobles toques en abonos, entradas y caja. Un fallo al refrescar después de guardar bloquea nuevas operaciones hasta recargar los datos.
- **Web**: la primera escritura válida integra los antiguos registros separados en un único estado local para guardar abono y caja de forma conjunta. Esta serialización cubre una pestaña; no añade sincronización entre pestañas o dispositivos.

Los ajustes de Android se migran desde el almacenamiento anterior sin cambiar el nombre de la base de datos. No desinstales la app para actualizar. Los respaldos no incluyen borradores de carrito ni favoritos de la interfaz.

La entrada de proveedor aplica el último costo unitario e incrementa las existencias; el pago al proveedor se registra aparte en Caja. Los nombres de clientes se agrupan por coincidencia exacta, por lo que dos personas con el mismo nombre deben distinguirse al registrarlas.

Las pruebas de repositorio ejecutan SQL real con `node:sqlite`; requieren Node.js 22.13 o posterior. Cubren rollback, migración, concurrencia, abonos, numeración y restauración completa. El workflow comprueba lint, TypeScript y pruebas antes de compilar el APK.

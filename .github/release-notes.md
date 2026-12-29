## TiendaPOS 1.3.0 — Cartera e inventario

- Busca fiados por cliente o ticket y filtra pendientes, pagados o todos.
- Consulta el historial de abonos con fecha y nota, registra el saldo completo y exporta la cartera a CSV.
- Busca movimientos recientes de inventario y exporta el historial completo.
- Los cambios de stock desde edición, CSV y eliminación también quedan registrados.
- El respaldo JSON ahora incluye todo el historial de inventario y conserva compatibilidad con respaldos anteriores.
- Se validan los datos antes de restaurar; en Android, ajustes y datos se restauran juntos.
- Se refuerzan los controles de dobles toques y la integridad de abonos, stock y consecutivos de tickets.

### Actualizar

Exporta un respaldo en Ajustes. Después usa **Buscar actualizaciones → Descargar e instalar**, o descarga el APK de esta publicación. Confirma la actualización de Android sobre la instalación existente, sin desinstalarla.

Los abonos son en efectivo. Las entradas de proveedor actualizan existencias y último costo unitario; el pago al proveedor se registra aparte en Caja.

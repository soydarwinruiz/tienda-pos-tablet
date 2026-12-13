// Medidas en dp del área de ventas, sin la navegación ni las zonas seguras.
export function salesLayout(width: number, fontScale: number) {
  const scale = Math.max(1, fontScale);
  const cartWidth = Math.round(366 * scale);
  const split = width >= cartWidth + 42 + 320 * scale;
  const catalogWidth = split ? width - cartWidth - 42 : width - 20;
  const columns = Math.max(1, Math.min(5, Math.floor((catalogWidth + 10) / (155 * scale))));
  return { split, cartWidth, columns };
}

// Ancho interior medido después de descontar los márgenes del formulario.
export function fitsFieldPair(width: number, fontScale: number) {
  return width >= 2 * 200 * Math.max(1, fontScale) + 14;
}

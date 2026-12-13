const defaults = ['Abarrotes', 'Bebidas', 'Lácteos', 'Snacks', 'Limpieza', 'Panadería'];

export function categoryList(saved: string[] | undefined, products: { category: string }[]) {
  const names = Array.isArray(saved) ? saved : defaults;
  return [...new Set([...names, ...products.map(p => p.category)])]
    .filter(name => typeof name === 'string' && name.trim().length > 0);
}

export function cleanCategory(value: string) {
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || /^(todos|todas)$/i.test(name)) throw new Error('Escribe un nombre distinto de Todos o Todas.');
  return name;
}

export function categoryName(value: string, names: string[]) {
  const name = cleanCategory(value);
  return names.find(item => item.toLowerCase() === name.toLowerCase()) ?? name;
}

export type CategoryChange =
  | { type: 'add'; name: string }
  | { type: 'rename'; from: string; name: string }
  | { type: 'remove'; from: string; destination: string };

export function changeCategories(names: string[], change: CategoryChange, used: boolean) {
  if (change.type !== 'add' && !names.includes(change.from)) throw new Error('Categoría inexistente.');
  if (change.type === 'remove') {
    const remaining = names.filter(n => n !== change.from);
    if (used && !remaining.includes(change.destination)) throw new Error('Elige otra categoría para los productos.');
    return { names: remaining, destination: change.destination };
  }
  const name = cleanCategory(change.name);
  if (names.some(n => (change.type === 'add' || n !== change.from) && n.toLowerCase() === name.toLowerCase())) {
    throw new Error('Esa categoría ya existe.');
  }
  return {
    names: change.type === 'add' ? [...names, name] : names.map(n => n === change.from ? name : n),
    destination: name,
  };
}

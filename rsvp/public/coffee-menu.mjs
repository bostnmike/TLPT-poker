export const coffeeDrinks = {
  americano: 'Americano',
  cappuccino: 'Cappuccino',
  coffee: 'Coffee',
  doppio: 'Doppio',
  'double-espresso': 'Double Espresso',
  espresso: 'Espresso',
  'flat-white': 'Flat White',
  latte: 'Latte',
  macchiato: 'Macchiato'
};
export const includesOatMilk = drink => ['cappuccino', 'flat-white', 'latte', 'macchiato'].includes(drink);
export const coffeeCaffeine = {decaf: 'DeCaf', 'high-octane': 'Regular'};
export const steviaPacketCount = order => order?.steviaPackets ?? (order?.stevia ? 1 : 0);
export const espressoShotCount = order => order?.extraShots ?? (order?.extraShot ? 1 : 0);

export function coffeeDescription(order) {
  const parts = [order.temperature === 'iced' ? 'Iced' : 'Hot', coffeeDrinks[order.drink], coffeeCaffeine[order.caffeine || 'high-octane']];
  if (order.milk) parts.push('Oat Milk');
  else parts.push('Black');
  const packets = steviaPacketCount(order);
  if (packets) parts.push(`Stevia in the Raw: ${packets} ${packets === 1 ? 'packet' : 'packets'}`);
  const shots = espressoShotCount(order);
  if (shots) parts.push(`+${shots} espresso ${shots === 1 ? 'shot' : 'shots'}`);
  return parts.join(' · ');
}

export const coffeeDrinks = {
  americano: 'Americano',
  cappuccino: 'Cappuccino',
  coffee: 'Coffee',
  'double-espresso': 'Double Espresso (Doppio)',
  espresso: 'Espresso',
  'flat-white': 'Flat White',
  latte: 'Latte',
  macchiato: 'Macchiato'
};
export const canonicalDrink = drink => drink === 'doppio' ? 'double-espresso' : drink;
export const includesOatMilk = drink => ['cappuccino', 'flat-white', 'latte', 'macchiato'].includes(drink);
export const creamers = {none: 'None', splash: 'Splash of oat milk', foam: 'Oat milk foam'};
export const creamerFor = order => order.creamer ?? (order.milk && !includesOatMilk(order.drink) ? 'splash' : 'none');
export const coffeeCaffeine = {decaf: 'DeCaf', 'high-octane': 'Regular'};
export const steviaPacketCount = order => order?.steviaPackets ?? (order?.stevia ? 1 : 0);
export const espressoShotCount = order => order?.extraShots ?? (order?.extraShot ? 1 : 0);

export function coffeeDescription(order) {
  const parts = [order.temperature === 'iced' ? 'Iced' : 'Hot', coffeeDrinks[canonicalDrink(order.drink)], coffeeCaffeine[order.caffeine || 'high-octane']];
  const creamer = creamerFor(order);
  if (includesOatMilk(order.drink)) parts.push('Oat Milk');
  else if (creamer === 'none') parts.push('Black');
  if (creamer !== 'none') parts.push(creamers[creamer]);
  const packets = steviaPacketCount(order);
  if (packets) parts.push(`Stevia in the Raw: ${packets} ${packets === 1 ? 'packet' : 'packets'}`);
  const shots = espressoShotCount(order);
  if (shots) parts.push(`+${shots} espresso ${shots === 1 ? 'shot' : 'shots'}`);
  return parts.join(' · ');
}

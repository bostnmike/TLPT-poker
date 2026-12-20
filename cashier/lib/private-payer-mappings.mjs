import {payerKey} from './venmo-aliases.mjs';

const handle = /^@[a-zA-Z0-9_-]{2,40}$/;
const privateName = /^[^\u0000-\u001f\u007f<>@]{2,100}$/;

export function parsePayerMappings(text, players) {
  if (typeof text !== 'string' || !text.trim() || text.length > 6000) {
    throw Error('Enter a provider, payer identifier, and TLPT player on each line.');
  }
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim());
  if (lines.length > 30) throw Error('Save up to 30 payer mappings at a time.');
  const keys = new Set();
  const replacedKeys = new Set();
  const rows = lines.map((line, index) => {
    const parts = line.split(line.includes('\t') ? '\t' : ',').map(part => part.trim());
    const provider = parts[0]?.toLowerCase();
    const [, payerName, slug, replaces] = parts;
    const fail = message => { throw Error('Line ' + (index + 1) + ': ' + message); };
    if (parts.length < 3 || parts.length > 4 || !['venmo', 'paypal'].includes(provider)) fail('enter Venmo or PayPal, the payer identifier, and the player ID.');
    const player = players.find(profile => profile.slug === slug);
    if (!player) fail('choose an exact TLPT player ID shown below.');
    if (provider === 'venmo' ? !handle.test(payerName) : !privateName.test(payerName)) {
      fail(provider === 'venmo' ? 'enter the exact Venmo handle with @.' : 'enter the exact PayPal sender display name.');
    }
    const normalized = payerKey(payerName);
    const key = provider === 'venmo' ? normalized.slice(1) : normalized;
    let replacedKey = null;
    if (replaces) {
      if (provider !== 'venmo' || !handle.test(replaces)) fail('only a Venmo handle can replace an older handle.');
      replacedKey = payerKey(replaces).replace(/^@/, '');
      const oldKey = payerKey(player.venmoUsername).replace(/^@/, '');
      if (replacedKey === key || replacedKey !== oldKey) fail('the old handle must match the handle currently listed for that player.');
    }
    const id = provider + ':' + key;
    if (keys.has(id)) fail('this identifier appears more than once.');
    keys.add(id);
    if (replacedKey) replacedKeys.add('venmo:' + replacedKey);
    return {provider,payer_key:key,payer_name:payerName,player_slug:slug,player_name:player.name,replaced_key:replacedKey};
  });
  for (const key of replacedKeys) {
    if (keys.has(key)) throw Error('A replaced handle cannot also be an active mapping.');
  }
  return rows;
}

export const savePrivatePayerMappingSql = [
  'INSERT INTO private_payer_mappings (provider,payer_key,payer_name,player_slug,player_name,replaced_key,updated_at,actor)',
  'VALUES (?,?,?,?,?,?,?,?)',
  'ON CONFLICT(provider,payer_key) DO UPDATE SET',
  'player_slug=CASE WHEN player_slug=excluded.player_slug AND replaced_key IS excluded.replaced_key THEN player_slug ELSE NULL END,',
  'payer_name=excluded.payer_name,player_name=excluded.player_name,updated_at=excluded.updated_at,actor=excluded.actor',
  'WHERE player_slug<>excluded.player_slug OR replaced_key IS NOT excluded.replaced_key OR payer_name<>excluded.payer_name OR player_name<>excluded.player_name',
].join(' ');

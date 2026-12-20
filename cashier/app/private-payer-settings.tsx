import {useState} from 'react';
import type {PlayerProfile} from '@/lib/player-directory';
import type {PrivatePayerMapping} from '@/lib/register-types';

type Props = {players: PlayerProfile[]; mappings: PrivatePayerMapping[]; busy: boolean; onSaved: () => Promise<unknown>};

export default function PrivatePayerSettings({players, mappings, busy, onSaved}: Props) {
  const [lines, setLines] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function save() {
    if (saving || busy || !lines.trim()) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action:'save-private-payer-mappings', lines}),
      });
      const result = await response.json() as {error?: string; count?: number};
      if (!response.ok) throw Error(result.error || 'The payer mappings could not be saved.');
      setLines('');
      setNotice((result.count || 0) + ' payer mappings saved.');
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The payer mappings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="remembered-names" aria-label="Private payer mappings">
    <h2>Private payer mappings</h2>
    <p>Saved Venmo handles and PayPal names help Cashier suggest the right player. Payments still require review.</p>
    {mappings.map(mapping => <div className="remembered-name" key={mapping.provider + ':' + mapping.payer_key}>
      <span><b>{mapping.provider==='venmo'?'Venmo':'PayPal'} · {mapping.payer_name}</b>
        <small>→ {players.find(player => player.slug === mapping.player_slug)?.name || mapping.player_name}
          {mapping.replaced_key && <> · Replaces @{mapping.replaced_key}</>}</small>
      </span>
    </div>)}
    {!mappings.length && <p>No private handle or PayPal mappings yet.</p>}
    <details>
      <summary>Add approved payer mappings</summary>
      <p>Enter one mapping per line, separated by tabs or commas. Enter the provider, exact payer identifier, and TLPT player ID. A Venmo correction can include the old handle as a fourth field.</p>
      <form className="private-payer-form" onSubmit={event => {event.preventDefault(); void save();}}>
        <label>Approved payer mappings<textarea value={lines} onChange={event => setLines(event.target.value)} rows={5}
          maxLength={6000} autoComplete="off" spellCheck={false} placeholder="Provider, payer identifier, player ID"/></label>
        <button type="submit" disabled={busy || saving || !lines.trim()}>{saving ? 'Saving mappings…' : 'Save payer mappings'}</button>
      </form>
      <details>
        <summary>TLPT player IDs</summary>
        <ul>{players.map(player => <li key={player.slug}>{player.name} · <code>{player.slug}</code></li>)}</ul>
      </details>
    </details>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

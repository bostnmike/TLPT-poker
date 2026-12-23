import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Retired public URLs stay immutable, but must never mask an active orphan.
export function verifyRetainedMedia(retained, inventory, active, read) {
  for (const [relative, expected] of Object.entries(retained)) {
    assert.match(relative, /^images\/(?:pucks|marchand-games)\/[a-zA-Z0-9_./-]+\.(?:png|webp|jpe?g)$/);
    assert.ok(!relative.split('/').includes('..'), `Unsafe retained path: ${relative}`);
    assert.ok(!active.has(relative), `Retained image is still active: ${relative}`);
    assert.deepEqual(expected, inventory[relative], `Retained registration changed: ${relative}`);
    const bytes = read(relative);
    assert.equal(bytes.length, expected.bytes, `Retained size changed: ${relative}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256, `Retained bytes changed: ${relative}`);
  }
}

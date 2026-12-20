import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {parsePayerMappings,savePrivatePayerMappingSql} from '../lib/private-payer-mappings.mjs';
import {resolvePaymentPlayer} from '../lib/venmo-aliases.mjs';

const players=[
  {slug:'one',name:'Player One',aliases:[],venmoUsername:'old-fixture'},
  {slug:'two',name:'Player Two',aliases:[]},
];
const rows=parsePayerMappings([
  'venmo, @New-Fixture, one, @Old-Fixture',
  'paypal\tSample Sender\ttwo',
].join('\n'),players);

test('private payer matching is provider-specific, suppresses a retired handle, and preserves existing assignments',()=>{
  assert.equal(resolvePaymentPlayer({method:'venmo',payer:'@NEW-Fixture'},players,rows)?.slug,'one');
  assert.equal(resolvePaymentPlayer({method:'venmo',payer:'@old-fixture'},players,rows),null);
  assert.equal(resolvePaymentPlayer({method:'paypal',payer:' Sample  Sender '},players,rows)?.slug,'two');
  assert.equal(resolvePaymentPlayer({method:'venmo',payer:'Sample Sender'},players,rows),null);
  assert.equal(resolvePaymentPlayer({method:'venmo',payer:'@new-fixture',player:'Player Two'},players,rows)?.slug,'two');
  assert.throws(()=>parsePayerMappings('venmo, @fixture, one, @wrong-old',players),/old handle must match/);
  assert.throws(()=>parsePayerMappings('venmo, @fixture, one\nvenmo, @FIXTURE, two',players),/appears more than once/);
});

test('mapping writes are idempotent and a collision rolls back the submission',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('CREATE TABLE register_revision (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL); INSERT INTO register_revision VALUES (1,0);');
    db.exec(readFileSync(new URL('../drizzle/0016_private_payer_mappings.sql',import.meta.url),'utf8'));
    const save=db.prepare(savePrivatePayerMappingSql);
    const add=(row,at='time')=>save.run(row.provider,row.payer_key,row.payer_name,row.player_slug,row.player_name,row.replaced_key,at,'test-owner');
    const revision=()=>db.prepare('SELECT revision FROM register_revision').get().revision;
    rows.forEach(row=>add(row)); assert.equal(revision(),2);
    rows.forEach(row=>add(row,'later')); assert.equal(revision(),2);
    db.exec('BEGIN');
    add(parsePayerMappings('paypal, Another Sender, one',players)[0]);
    assert.throws(()=>add({...rows[0],player_slug:'two'}),/NOT NULL/);
    db.exec('ROLLBACK');
    assert.equal(revision(),2);
    assert.deepEqual(db.prepare('SELECT payer_key FROM private_payer_mappings ORDER BY payer_key').all().map(row=>row.payer_key),['new-fixture','sample sender']);
  }finally{db.close();}
});

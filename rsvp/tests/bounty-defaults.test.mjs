import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {applyOperation} from '../model.mjs';
import {database} from './sqlite.mjs';
import {livePaymentSchedule} from '../../cashier/lib/live-payment-schedule.mjs';
import {applyPaymentFormat, paymentSelection} from '../../cashier/lib/events.mjs';
import {publicFeed} from '../model.mjs';

const slots = ['friday', 'saturday', 'sunday', 'mtt'];
const metadata = slot => ({
  slot, day:slot, date:'2030-01-04', title:slot, format:'Fixture',
  structure:'Fixture', time:'7:00 PM', endTime:'11:30 PM', location:'Room', address:'Cary'
});
const state = () => ({revision:1, sequence:0, players:[], events:[], audit:[]});

test('new 9-max games default to $40 entry and $30 rebuy in Cashier', () => {
  for (const slot of ['friday', 'saturday', 'sunday']) {
    const saved = state();
    applyOperation(saved, {role:'admin'}, {
      type:'event', newId:slot, metadata:metadata(slot), capacity:9, open:true
    });
    const event = saved.events[0];
    assert.equal(event.metadata.rsvpBountyCents,1000);
    assert.equal(event.metadata.rsvpBountyOnRebuy,false);
    const feed = publicFeed(saved, new Date('2030-01-01'));
    const priced = applyPaymentFormat(livePaymentSchedule(feed,{events:{}},[],[],Date.parse('2030-01-01'))[0]);
    const entry = paymentSelection(priced,['entry']);
    const rebuy = paymentSelection(priced,['rebuy']);
    assert.deepEqual([entry.cents,entry.prize,entry.bounty],[4000,3000,1000]);
    assert.deepEqual([rebuy.cents,rebuy.prize,rebuy.bounty],[3000,3000,0]);
  }
});

test('new MTTs and other multi-table games keep the bounty on both transactions', () => {
  for (const [slot, base] of [['mtt',4000], ['saturday',3000]]) {
    const saved = state();
    applyOperation(saved, {role:'admin'}, {
      type:'event', newId:slot, metadata:metadata(slot), capacity:18, open:true
    });
    assert.equal(saved.events[0].metadata.rsvpBountyOnRebuy,true);
    const feed = publicFeed(saved, new Date('2030-01-01'));
    const priced = applyPaymentFormat(livePaymentSchedule(feed,{events:{}},[],[],Date.parse('2030-01-01'))[0]);
    for (const kind of ['entry','rebuy']) {
      const total = paymentSelection(priced,[kind]);
      assert.deepEqual([total.cents,total.prize,total.bounty],[base+1000,base,1000]);
    }
  }
});

test('a 9-max event can explicitly include the bounty on rebuys and preserve it on edit', () => {
  const saved = state();
  const game = {type:'event', capacity:9, open:false};
  applyOperation(saved,{role:'admin'},{
    ...game, newId:'friday', metadata:{
      ...metadata('friday'), rsvpBountyCents:1000, rsvpBountyOnRebuy:true
    }
  });
  assert.equal(saved.events[0].metadata.rsvpBountyOnRebuy,true);
  applyOperation(saved,{role:'admin'},{
    ...game, eventId:'friday', metadata:{...metadata('friday'), title:'Updated title'}
  });
  assert.equal(saved.events[0].metadata.rsvpBountyOnRebuy,true);
});

test('an explicit event exception remains editable after default creation', () => {
  const saved = state();
  applyOperation(saved,{role:'admin'},{
    type:'event', newId:'custom', capacity:9, open:false,
    metadata:{...metadata('friday'),rsvpBuyInCents:3500,rsvpRebuyCents:2500,rsvpBountyCents:0}
  });
  const event = saved.events[0];
  assert.deepEqual([event.metadata.rsvpBuyInCents,event.metadata.rsvpRebuyCents,event.metadata.rsvpBountyCents,event.metadata.rsvpBountyOnRebuy],[3500,2500,0,false]);
});

test('existing and new bounty offers expose opt-in pricing without rewriting stored events', () => {
  const saved = state();
  const topStack = {
    id:'top-stack', capacity:9, open:true, responses:{red:{answer:'yes',order:1}},
    metadata:{...metadata('saturday'),rsvpBuyInCents:3000,rsvpRebuyCents:3000,rsvpBountyCents:1000,rsvpBountyOnRebuy:false}
  };
  saved.events.push(topStack);
  applyOperation(saved, {role:'admin'}, {type:'event',newId:'mtt',metadata:metadata('mtt'),capacity:18,open:true});
  applyOperation(saved, {role:'admin'}, {
    type:'event',newId:'standard',metadata:{...metadata('friday'),rsvpBountyCents:0},capacity:9,open:true
  });
  const before = structuredClone(saved);
  const feed = publicFeed(saved, new Date('2030-01-01'));
  assert.deepEqual(saved,before);
  const top = feed.events.find(event => event.id==='top-stack');
  assert.deepEqual([top.rsvpBuyInCents,top.rsvpBountyCents,top.rsvpBountyOptional,top.rsvpRebuyCents,top.rsvpBountyOnRebuy],[3000,1000,true,3000,false]);
  const mtt = feed.events.find(event => event.id==='mtt');
  assert.equal(mtt.rsvpBountyOptional,true);
  assert.equal(mtt.rsvpBountyOnRebuy,true);
  assert.equal(feed.events.find(event => event.id==='standard').rsvpBountyOptional,false);
  const app = readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const source = app.match(/^function paymentDetails\(event\) \{[\s\S]*?^\}/m)[0];
  const details = runInNewContext(source+';paymentDetails',{money:cents=>'$'+cents/100});
  assert.match(details(top),/Buy-in \$30 \+ optional \$10 bounty · Rebuy \$30<\/strong>/);
  assert.match(details(top),/Only players who buy a bounty can collect one/);
  assert.match(details(mtt),/Rebuy \$40 \+ optional \$10 bounty/);
  assert.doesNotMatch(details(feed.events.find(event => event.id==='standard')),/optional|collect/);
});

test('existing-event migration preserves everything except payment defaults and state audit revision', () => {
  const saved = state();
  saved.events = slots.map((slot,index) => ({
    id:slot, metadata:{...metadata(slot),rsvpBountyCents:0,rsvpBountyOnRebuy:false}, open:index===0,
    responses:{red:{answer:'yes',order:1}}, capacity:9,
    coffeeOrders:{red:{fixture:{status:'completed'}}},
    ...(index===1?{cancelled:true}:index===2?{deletedAt:'2029-12-01'}:{})
  }));
  const db = database();
  try {
    db.sql.prepare('INSERT INTO rsvp_state VALUES(1,1,?)').run(JSON.stringify(saved));
    db.sql.exec(readFileSync(new URL('../migrations/0006_default_bounty_rebuys.sql',import.meta.url),'utf8'));
    const row = db.sql.prepare('SELECT revision,body FROM rsvp_state').get();
    const migrated = JSON.parse(row.body);
    assert.equal(row.revision,2);
    assert.equal(migrated.revision,2);
    assert.equal(migrated.audit.at(-1).type,'default-bounty-rebuys');
    for (const [index,event] of migrated.events.entries()) {
      const base = event.metadata.slot==='mtt'?4000:3000;
      const expected = structuredClone(saved.events[index]);
      Object.assign(expected.metadata,{rsvpBuyInCents:base,rsvpRebuyCents:base,rsvpBountyCents:1000,rsvpBountyOnRebuy:true});
      assert.deepEqual(event,expected);
    }
  } finally { db.sql.close(); }
});

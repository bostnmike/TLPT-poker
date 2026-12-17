import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = name => JSON.parse(fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const context = vm.createContext({console, window:{}});
vm.runInContext(fs.readFileSync(new URL('../roster-display.js', import.meta.url),'utf8'), context);
vm.runInContext(fs.readFileSync(new URL('../player-movement.js', import.meta.url), 'utf8')
  .replace(/\ninit\(\);\s*$/, ''), context);
const get = name => vm.runInContext(name, context);
const build = get('buildAnalytics'), snapshots = get('buildRankingSnapshots');
const rank = get('applyRanking'), sort = get('sortPlayersByMode');
const plain = value => JSON.parse(JSON.stringify(value));

const players = ['steady', 'rebound', 'swing', 'grinder'].map(slug => ({name:slug, slug}));
function fixture(index, positions, cashOverrides = {}) {
  return {eventId:`2099-01-${String(index + 1).padStart(2, '0')}`, summary:{entries:10},
    players: players.map(p => ({...p, entries:1, buyIns:1, rebuys:0, hits:0, bubbles:0,
      timesPlaced:cashOverrides[p.slug] ?? Number(positions[p.slug] <= 3)})),
    winners:players.map(p => ({...p, rank:positions[p.slug]})), actions:[]};
}
const events = Array.from({length:6}, (_, index) => fixture(index, {
  steady:1, rebound:index === 5 ? 1 : 5, swing:index % 2 ? 10 : 1, grinder:2
}));
const before = JSON.stringify({players, events});
const rows = build(players, events), bySlug = Object.fromEntries(rows.map(p => [p.slug,p]));
assert.equal(bySlug.steady.momentum, 0, 'Flat excellence must not require improving finish depth');
assert.equal(sort(rows, 'momentum')[0].slug, 'steady', 'Sustained winners outrank a single rebound');
assert.equal(sort(rows, 'consistent')[0].slug, 'steady');
assert.equal(bySlug.steady.formScore, 110);
assert.equal(bySlug.steady.heatScore, 140);
assert.equal(bySlug.steady.consistentScore, 110);
assert.equal(bySlug.grinder.formVolatility, 0);
assert.ok(bySlug.swing.formVolatility > 50, 'Variation must be meaningful in Form Score points');
assert.ok(bySlug.grinder.consistentScore > bySlug.swing.consistentScore);
assert.equal(sort(rows, 'cold')[0].slug, sort(rows, 'momentum').at(-1).slug);
assert.equal(get('weightedAverage')([10,20,30]), 23.33);
assert.equal(get('weightedStdDev')([10,20,30]), 7.45, 'Use the exact weighted mean in variance');

const longRun = [...events, fixture(6, {steady:1,rebound:5,swing:10,grinder:2})];
const longSteady = build(players, longRun).find(p => p.slug === 'steady');
assert.equal(longSteady.cashStreak, 7);
assert.equal(longSteady.heatScore, 140, 'Bonus is capped at six cashes');
const bountyOnly = events.map((e,i) => i === 5
  ? fixture(i, {steady:1,rebound:5,swing:10,grinder:2}, {steady:0}) : e);
const bountyPlayer = build(players, bountyOnly).find(p => p.slug === 'steady');
assert.equal(bountyPlayer.cashStreak, 0, 'Cash comes from tournament cash status, never take-home or finish alone');
assert.equal(bountyPlayer.heatScore, bountyPlayer.formScore);
assert.equal(build(players, events.slice(0,3)).length, 0, 'Keep four-appearance qualification');
assert.equal(longSteady.recentEvents.length, 6);

const snapshot = snapshots(players, [...events].reverse());
assert.equal(snapshot.comparisonEventId, '2099-01-06');
for (const mode of ['momentum','consistent','cold','volatile']) {
  const first = plain(rank(snapshot.current, mode, snapshot.previous, snapshot.comparisonEventId));
  rank(snapshot.current, 'cold', snapshot.previous, snapshot.comparisonEventId);
  const again = plain(rank(snapshot.current, mode, snapshot.previous, snapshot.comparisonEventId));
  assert.deepEqual(again, first, 'Switching modes cannot manufacture movement');
  const previous = sort(snapshot.previous, mode).map(p => p.slug);
  for (const p of first) assert.equal(p.rankChange, previous.indexOf(p.slug) + 1 - p.rank);
}
assert.equal(JSON.stringify({players,events}), before, 'Analytics and ranking leave source/career records untouched');
const newBoard = snapshots(players, events.slice(0,4));
for (const p of rank(newBoard.current,'momentum',newBoard.previous)) {
  assert.equal(p.rankChange,null);
  assert.match(get('rankArrowMarkup')(p), /No previous qualifying ranking/);
}
const partialBaseline = snapshot.previous.filter(p => p.slug !== 'steady');
const newlyQualified = rank(snapshot.current,'momentum',partialBaseline).find(p => p.slug === 'steady');
assert.match(get('rankArrowMarkup')(newlyQualified), /Newly qualified/);
assert.equal(newlyQualified.rankChange,null);

// Exercise every public scope and independently recompute scores and movement.
const featured = get('featuredActivePlayers');
const mixed = Array.from({length:8}, (_, i) => ({
  rank:i+1, rosterStatus:[1,5].includes(i+1) ? 'alumni' : 'active'
}));
assert.deepEqual(featured(mixed).map(p=>p.rank), [2,3,4,6,7]);
assert.deepEqual(featured(mixed.slice(0,3)).map(p=>p.rank), [2,3]);
assert.deepEqual(featured(mixed.slice(0,1)), []);
assert.deepEqual(featured([]), []);
const career = read('data/generated/site-data.json');
const history = read('data/generated/event-history.json').events;
const compact = read('data/generated/stat-events.json').events;
const frozen = JSON.stringify(career);
for (const format of ['all','single','mtt']) for (const bounty of ['all','with','without']) {
  const ids = new Set(compact.filter(e => (format === 'all' || e.format === format)
    && (bounty === 'all' || e.bounty === (bounty === 'with'))).map(e => e.eventId));
  const selected = history.filter(e => ids.has(e.eventId));
  const view = snapshots(career.players, selected);
  for (const p of view.current) {
    const values = p.recentEvents.map(e => e.score), weights = values.map((_,i)=>i+1);
    const total = weights.reduce((s,x)=>s+x,0);
    const mean = values.reduce((s,x,i)=>s+x*weights[i],0)/total;
    const deviation = Math.sqrt(values.reduce((s,x,i)=>s+(x-mean)**2*weights[i],0)/total);
    assert.equal(p.formScore, Number(mean.toFixed(2)));
    assert.equal(p.formVolatility, Number(deviation.toFixed(2)));
    let cashStreak=0;
    const appearances=selected.filter(e=>e.players.some(r=>r.slug===p.slug&&r.entries>0));
    for (const e of appearances.reverse()) {
      if (!(e.players.find(r=>r.slug===p.slug).timesPlaced>0)) break;
      cashStreak++;
    }
    assert.equal(p.cashStreak,cashStreak);
    assert.equal(p.heatScore,Number((p.formScore+5*Math.min(cashStreak,6)).toFixed(2)));
    assert.equal(p.consistentScore,Number((p.formScore-p.formVolatility).toFixed(2)));
  }
  for (const mode of ['momentum','consistent','cold','volatile']) {
    const prior = sort(view.previous,mode).map(p=>p.slug);
    const ranked = rank(view.current,mode,view.previous,view.comparisonEventId);
    const expected = ranked.filter(p => career.players.find(row => row.slug === p.slug).rosterStatus !== 'alumni').slice(0,5);
    assert.deepEqual(plain(featured(ranked)), plain(expected), mode+' active leaders retain league rank and movement');
    for (const p of ranked) {
      const oldRank=prior.indexOf(p.slug)+1;
      assert.equal(p.previousRank,oldRank||null);
      assert.equal(p.rankChange,oldRank?oldRank-p.rank:null);
    }
  }
}
assert.equal(JSON.stringify(career),frozen);
console.log('PASS: sustained heat, score-unit stability, cash-only capped bonus, prior-event movement, mode/filter independence, qualification and career preservation across all nine scopes.');

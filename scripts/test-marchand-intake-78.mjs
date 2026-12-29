import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url)));
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const proof=read('docs/marchand-intake-78-20261224.json'),pucks=read('data/marchand-pucks.json'),photos=read('data/marchand-game-photos.json'),stats=read('data/marchand-game-stats.json');
for(const [name,expected]of Object.entries(proof.baselineObjects)){
 const d=read('data/'+name+'.json');let previous;
 if(name==='marchand-pucks')previous=d.records.filter(r=>r.inventoryId!==78);
 else if(name.startsWith('marchand-public-'))previous=d.records.filter(r=>(r.id??r.inventoryId)!==78);
 else if(name==='marchand-game-photos')previous={artifacts:Object.fromEntries(Object.entries(d.artifacts).filter(([k])=>k!=='goal-78')),assets:Object.fromEntries(Object.entries(d.assets).filter(([k])=>k!=='2016021034-a78-game-photo'))};
 else if(name==='marchand-game-stats')previous=Object.fromEntries(Object.entries(d.games).filter(([k])=>k!=='2016021034'));
 else previous=Object.fromEntries(Object.entries(d.artifacts).filter(([k])=>k!=='goal-78'));
 assert.equal(hash(stable(previous)),expected,`All previous174 ${name} objects must stay exact`);
}
const r=pucks.records.find(r=>r.inventoryId===78);
assert.deepEqual([r.key,r.date,r.sourceSheet,r.nhlGameId,r.nhlGoalEventId,r.careerStat,r.seasonStat,r.time,r.period,r.videoId],['goal-78','2017-03-15','Goals & Games','2016021034','335',189,36,'06:04','2','k1ywIS9seLY']);
assert.equal(r.authenticationSerial,'CF-1734');assert.match(r.authenticationNotes,/2–1/);assert.match(r.authenticationNotes,/Boston 5, Calgary 2/);
assert.equal(r.imageDisplay,false);assert.deepEqual(read('data/marchand-photos.json').artifacts[78].map(p=>p.label),['Front','Back','Edge 1','Edge 2','Edge 3','Edge 4','Edge 5','COA'],'Approved physical images and associated COA displayed');
const m=photos.artifacts[r.key],a=photos.assets[m.assetId];assert.equal(m.galleryPosition,'last');assert.equal(a.credit,'Gerry Thomas/Getty Images via NHL.com');assert.equal(a.sha256,'1976caed7d7fafd894a89a117ec4f87632021ef18ed65a8ba15158225024b67b');assert.deepEqual([a.width,a.height],[2496,1404]);assert.equal(a.selectedImageProcessing,undefined);assert.equal(a.exactScoringInstantAsserted,false);assert.equal(a.context,'Same-game photograph; not identified as the represented scoring instant.');
const g=stats.games['2016021034'];assert.equal(Object.keys(g.stats).length+Object.keys(g.extraStats).length,31);assert.deepEqual([g.stats.goals,g.stats.assists,g.stats.points,g.stats.shots,g.stats.totalToi],[1,1,2,5,'21:09']);assert.equal(g.extraStats.faceoff_percentage,null);assert.equal(g.extraStats.faceoff_attempts,0);assert.equal(g.extraStats.total_shot_attempts,8);
assert.deepEqual([pucks.meta.records,pucks.meta.goalsAndGames,pucks.meta.videos],[175,78,175]);assert.deepEqual(pucks.meta.normalizedStatistics.physical_counts,{goal_scored:84,game_used:48,warm_up:43});
const external=read('scripts/marchand-external-media.json');assert.equal(Object.keys(external).length,895);assert.deepEqual(external[a.url.split('?')[0]],{sha256:a.sha256,bytes:a.bytes});
console.log('PASS: Calgary78 only; all174 previous records/projections/stories/stats/media exact;31stats/nullfaceoffs; approved full-size photo last; exact goal binding; no invented physical image.');

for(const [path,expected] of Object.entries(proof.currentFileHashes))assert.equal(hash(fs.readFileSync(new URL('../'+path,import.meta.url))),expected,path);
const priorGoalies=read('data/marchand-goalies.json');assert.equal(priorGoalies.goalies['Chad Johnson'].id,8473434);delete priorGoalies.goalies['Chad Johnson'];assert.equal(hash(JSON.stringify(priorGoalies,null,2)+'\n'),proof.priorGoaliesSha256,'Every existing goalie identity/portrait must stay exact');

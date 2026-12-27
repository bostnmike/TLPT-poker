import {HEADS_UP} from '../public/heads-up.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const presetSource=source.match(/^function dayPreset\(slot\)\{[^\n]+/m)[0];
const applySource=source.match(/^function applyDayPreset\(\)\{[\s\S]*?^\}/m)[0];
function preset(slot,allEvents=[]){const ctx={HEADS_UP,me:{allEvents}};vm.createContext(ctx);return vm.runInContext(presetSource+`;dayPreset(${JSON.stringify(slot)})`,ctx);}
function applyPreset(controls){return vm.runInNewContext(presetSource+';'+applySource+';applyDayPreset()', {HEADS_UP,me:{allEvents:[]},$:()=>({elements:controls})});}
test('Friday defaults start at 50/100, matching the canonical 40K first level',()=>{
 const config=readFileSync(new URL('../../site-src/app/03-blind-format-configuration.js',import.meta.url),'utf8');
 const levels=vm.runInNewContext(config+';RULES_FORMATS["40k"].levels');
 const first=levels.find(l=>l.type==='level');assert.equal(first.sb,'50');assert.equal(first.bb,'100');
 assert.match(preset('friday').structure,new RegExp(`Blinds start ${first.sb}/${first.bb} • 20 min levels`));
});
test('saved Friday descriptions cannot restore obsolete or abbreviated starting blinds',()=>{
 for(const structure of ['Blinds start 100/200 • 20 min levels • ~4.5 hour event','40K']){
  const result=preset('friday',[{metadata:{slot:'friday',structure,format:'40K Format',time:'7:00 PM'},capacity:9}]);
  assert.match(result.structure,/^Blinds start 50\/100 •/);assert.equal(result.format,'40K Format');assert.equal(result.time,'7:00 PM');assert.equal(result.capacity,9);
 }
});
test('Saturday and MTT keep their own presets',()=>{
 assert.match(preset('saturday').structure,/^Blinds start 500\/1000/);
 assert.match(preset('mtt').structure,/^50K starting stack/);
 const saved={slot:'saturday',structure:'Saved Saturday detail'};assert.equal(preset('saturday',[{metadata:saved,capacity:8}]).structure,saved.structure);
});

test('Sunday uses 50K with Friday blinds and nine seats even if a saved Sunday has custom details',()=>{
 for(const events of [[],[{metadata:{slot:'sunday',format:'Wrong stack',structure:'Wrong blinds'},capacity:18}]]){
  const sunday=preset('sunday',events);assert.equal(sunday.format,'50K Format');assert.match(sunday.structure,/50K starting stack/);assert.match(sunday.structure,/Friday blinds start 50\/100/);assert.match(sunday.structure,/20 min levels/);assert.equal(sunday.capacity,9);
 }
});
test('switching to Sunday resets its open switch without changing title, date or poster',()=>{
 const controls=Object.fromEntries(['format','structure','time','endTime','capacity','location','address','day'].map(k=>[k,{value:''}]));
 Object.assign(controls,{slot:{value:'sunday'},open:{checked:true},title:{value:'Keep my title'},date:{value:'2030-11-03'},poster:{value:'none'}});
 applyPreset(controls);
 assert.equal(controls.open.checked,false);assert.equal(controls.day.value,'Sunday');assert.equal(controls.capacity.value,9);assert.equal(controls.title.value,'Keep my title');assert.equal(controls.date.value,'2030-11-03');assert.equal(controls.poster.value,'none');
});
test('the event form selects first-entry-only bounty for 9-max and keeps MTT pricing',()=>{
 const controls=Object.fromEntries(['format','structure','time','endTime','capacity','location','address','day','buyInAmount','rebuyAmount','bountyMode','bountyAmount','rebuyBounty'].map(key=>[key,{value:''}]));
 controls.open={checked:true};
 controls.slot={value:'friday'};
 for(const [slot,base,rebuyBounty] of [['friday','30','off'],['saturday','30','off'],['sunday','30','off'],['mtt','40','on']]){
  controls.slot.value=slot;
  applyPreset(controls);
  assert.deepEqual(
   ['buyInAmount','rebuyAmount','bountyMode','bountyAmount','rebuyBounty'].map(key=>controls[key].value),
   [base,base,'on','10',rebuyBounty]
  );
 }
});

test('Heads-Up starts as an undated, closed championship without inherited prices',()=>{
 const controls=Object.fromEntries(['title','date','format','structure','time','endTime','capacity','location','address','day','buyInAmount','rebuyAmount','bountyMode','bountyAmount','rebuyBounty'].map(key=>[key,{value:'old'}]));
 Object.assign(controls,{slot:{value:'heads-up'},open:{checked:true},_pending:{checked:false}});
 applyPreset(controls);
 assert.equal(controls.title.value,'TLPT Heads-Up Championship');
 assert.equal(controls.capacity.value,16);
 assert.equal(controls.open.checked,false);
 assert.equal(controls._pending.checked,true);
 assert.deepEqual(['date','time','endTime','buyInAmount','rebuyAmount','bountyAmount'].map(key=>controls[key].value),Array(6).fill(''));
 assert.equal(controls.bountyMode.value,'off');
 assert.equal(controls.rebuyBounty.value,'off');
 assert.equal(controls.format.value,'16-player double elimination · Best of three');
 assert.equal(controls.structure.value,'25K per game · 150/300 opening blinds · 15-minute levels · no antes · no rebuys');
 controls.slot.value='mtt';
 applyPreset(controls);
 assert.equal(controls.capacity.value,18);
 assert.equal(controls.buyInAmount.value,'40');
 assert.equal(controls.rebuyBounty.value,'on');
});

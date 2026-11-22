import {test} from 'node:test';
import assert from 'node:assert/strict';
import {widgets, denialReports, dragOff, jumpTracks, detectJumps, quizRound, dashboard, raimModel, clockImpacts, constellationAvailability, spaceWeather, receiverComparison} from '../web/slides/part-f.js';

const context = () => new Proxy({}, {get:(t,k)=>k in t?t[k]:(k==='measureText'?()=>({width:10}):()=>({addColorStop(){},width:10})), set:(t,k,v)=>(t[k]=v,true)});
function setup(widget) {
  const state=Object.fromEntries(widget.controls.filter(c=>c.type!=='button').map(c=>[c.id,c.value]));
  const api={width:widget.canvas.width,height:widget.canvas.height,t:1,dt:0.016,state,canvas:{},set(id,v){state[id]=v;},redraw(){},restart(){}};
  widget.init?.(state,api);
  return {state,api,ctx:context()};
}
function draw(widget,ctx,state,api) {const result=widget.draw(ctx,state,api);assert.ok(typeof result==='string'||typeof result?.text==='string',`slide ${widget.slide} readout`);}

test('all assigned slides have unique definitions and controls',()=>{
  assert.deepEqual(widgets.map(w=>w.slide),[139,140,141,143,144,145,146,147,148,149]);
  for(const w of widgets) {
    assert.ok(w.title && w.objective && w.notes && w.prompts.length>=2 && typeof w.draw==='function');
    assert.equal(new Set(w.controls.map(c=>c.id)).size,w.controls.length);
  }
});
test('all widgets draw defaults, every option, range boundary and buttons',()=>{
  for(const w of widgets) {
    const {ctx,state,api}=setup(w); draw(w,ctx,state,api);
    for(const c of w.controls) {
      if(c.type==='select') for(const [v] of c.options){state[c.id]=v;c.onChange?.(state,api);draw(w,ctx,state,api);}
      if(c.type==='range') for(const v of [c.min,c.max]){state[c.id]=v;c.onChange?.(state,api);draw(w,ctx,state,api);}
      if(c.type==='checkbox'){state[c.id]=!state[c.id];c.onChange?.(state,api);draw(w,ctx,state,api);}
      if(c.type==='button'){c.action(state,api);draw(w,ctx,state,api);}
      if(c.type!=='button')state[c.id]=c.value;
    }
  }
});
test('denial reports and moving circle differ under stationary check',()=>{
  const point=denialReports('point',40,0), circle=denialReports('circle',40,0), moved=denialReports('circle',40,1);
  const affected=point.filter(x=>x.affected);assert.ok(affected.length>0);
  assert.ok(affected.every(x=>x.flagged && x.reported[0]===350 && x.reported[1]===205));
  assert.ok(circle.filter(x=>x.affected).every(x=>!x.flagged));
  const idx=point.findIndex(x=>x.affected);assert.notDeepEqual(circle[idx].reported,moved[idx].reported);
  assert.deepEqual(point.filter(x=>!x.affected).map(x=>x.reported),point.filter(x=>!x.affected).map(x=>x.truth));
});
test('drift monitoring expresses detection time and no-detection cases',()=>{
  assert.equal(dragOff(1,30).detectionTime,30);assert.equal(dragOff(0.5,30).detectionTime,60);
  assert.equal(dragOff(0.5,30).offsetAtDetection,30);
  assert.equal(dragOff(0,30).detected,false);assert.equal(dragOff(0.1,30).offsetAtDetection,null);
});
test('jump threshold trades false alarms against missed synthetic jumps',()=>{
  const tracks=jumpTracks(); assert.deepEqual(jumpTracks(),tracks);
  const low=detectJumps(tracks,100), high=detectJumps(tracks,5000);
  assert.ok(low.fp>high.fp);assert.ok(high.fn>low.fn);assert.equal(high.precision,null);assert.equal(high.recall,0);
});
test('quiz scores only one answer per round and round changes',()=>{
  const w=widgets.find(x=>x.slide===143), {state,api}=setup(w);const answer=quizRound(0).answer;
  assert.equal(w.onPointer({type:'down',x:200,y:45+answer*82+35},state,api),true);
  assert.equal(state.score,1);assert.equal(state.attempts,1);
  assert.equal(w.onPointer({type:'down',x:200,y:80},state,api),false);assert.equal(state.attempts,1);
  w.controls.find(x=>x.id==='next').action(state,api);assert.equal(state.choice,null);assert.equal(state.round,1);assert.notDeepEqual(quizRound(0).tracks,quizRound(1).tracks);
});
test('dashboard onset changes indicators',()=>{const before=dashboard(39),after=dashboard(40);assert.equal(before.active,false);assert.equal(after.active,true);assert.ok(after.clock>before.clock);assert.ok(Math.max(...after.cn0)-Math.min(...after.cn0)<1);assert.ok(dashboard(80).position>after.position);});
test('RAIM detects and excludes one fault but not a consistent shift',()=>{
  const one=raimModel('one',2,50,10);assert.equal(one.detected,true);assert.equal(one.excluded,2);assert.ok(one.candidates[2].statistic<1e-8);
  const two=raimModel('two',2,50,10);assert.equal(two.detected,true);assert.equal(two.excluded,null);
  const common=raimModel('common',2,50,10);assert.equal(common.detected,false);assert.ok(common.full.statistic<1e-8);assert.ok(Math.hypot(...common.full.solution.slice(0,2))>49);
});
test('timing boundaries and idealised constellation degradation',()=>{
  assert.equal(clockImpacts(0.0001).filter(x=>x.affected).length,0);
  assert.equal(clockImpacts(300).find(x=>x.name==='Kerberos').affected,true);
  assert.equal(clockImpacts(1024*7*86400).at(-1).affected,true);
  const intact=constellationAvailability(0,45), degraded=constellationAvailability(25,45);
  assert.ok(intact.availability>degraded.availability);assert.equal(degraded.worstPdop,Infinity);
});
test('weather and receiver models vary appropriately',()=>{
  assert.ok(spaceWeather(12,'high',0).tec>spaceWeather(0,'high',0).tec);
  assert.ok(spaceWeather(21,'high',0).s4>spaceWeather(21,'low',0).s4);
  assert.ok(spaceWeather(21,'high',0).s4>spaceWeather(21,'high',45).s4);
  assert.ok(spaceWeather(12,'high',0).singleError>spaceWeather(12,'high',0).dualError);
  assert.ok(receiverComparison(2,2).score>receiverComparison(0,2).score);
});

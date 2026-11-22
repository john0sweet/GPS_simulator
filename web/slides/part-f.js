// NAVWAR awareness: synthetic, defensive teaching models.
import {COLORS, clear, text, line, circle, rect, polyline, chart, skyPlot, seeded, walkerPositions, lookAngles} from './kit.js';

const fmt = (n, d = 1) => Number(n).toLocaleString('en-GB', {maximumFractionDigits: d});
const range = (id, label, min, max, step, value, format) => ({id, type:'range', label, min, max, step, value, format});
const select = (id, label, options, value) => ({id, type:'select', label, options, value});
const dot = (ctx, x, y, colour, radius = 4) => circle(ctx, x, y, radius, {fill: colour});
const heading = (ctx, s, x = 20, y = 27) => text(ctx, s, x, y, {size:15, weight:'600', color:COLORS.white});
const note = (ctx, s, x, y, color = COLORS.muted) => text(ctx, s, x, y, {size:12, color});

export function denialReports(mode, radius, time = 0) {
  const r = seeded(139), centre = [350, 205], influence = 145;
  return Array.from({length: 55}, (_, i) => {
    const truth = [55 + r() * 600, 60 + r() * 300];
    const affected = Math.hypot(truth[0]-centre[0], truth[1]-centre[1]) < influence;
    const angle = time * 0.8 + i * 0.7;
    return {truth, affected, reported: affected ? [centre[0] + (mode === 'circle' ? radius * Math.cos(angle) : 0), centre[1] + (mode === 'circle' ? radius * Math.sin(angle) : 0)] : truth, flagged: affected && mode === 'point'};
  });
}

export function dragOff(rate, threshold, duration = 120) {
  const detectionTime = rate > 0 ? threshold / rate : Infinity;
  const detected = detectionTime <= duration;
  return {detectionTime, detected, offsetAtDetection: detected ? rate * detectionTime : null, finalOffset: rate * duration};
}

export function jumpTracks() {
  const r = seeded(141);
  return Array.from({length: 24}, (_, i) => {
    const start = [50 + r()*400, 70 + r()*250];
    const jump = i < 8, fast = i >= 8 && i < 11;
    const end = jump ? [530 + r()*12, 210 + r()*12] : [start[0] + (fast ? 95 : 20) + r()*20, start[1] + (r()-.5)*25];
    // The local-map distance scale is 5 km/pixel; reports are 30 minutes apart.
    return {start, end, jump, speed: Math.hypot(end[0]-start[0], end[1]-start[1])*10};
  });
}
export function detectJumps(tracks, threshold) {
  let tp=0, fp=0, fn=0;
  const marked = tracks.map(track => {
    const flagged = track.speed > threshold;
    if (flagged && track.jump) tp++; else if (flagged) fp++; else if (track.jump) fn++;
    return {...track, flagged};
  });
  return {tracks:marked, tp, fp, fn, precision:tp+fp ? tp/(tp+fp) : null, recall:tp+fn ? tp/(tp+fn) : null};
}

export function quizRound(round) {
  const r = seeded((0x9e3779b9 ^ Math.imul(Math.floor(round / 4) + 1, 0x85ebca6b)) >>> 0), answer = (round + Math.floor(r()*4)) % 4;
  return {answer, tracks:Array.from({length:4}, (_, i) => {
    const y = 81 + i*82, points = Array.from({length:9}, (_, j) => [110+j*57, y + 9*Math.sin(j/2+i)]);
    if (i === answer) points[5] = [points[5][0]+70, y-31];
    return points;
  })};
}

export function dashboard(time) {
  const active = time >= 40, after = Math.max(0, time-40);
  return {active, cn0:[32,38,44,35,41,30,46,36].map((n,i) => active ? 49 + (i%3)*0.25 : n), clock: active ? 35 + after*0.1 : 2, position: active ? after*2 : 0, agc: active ? -12 : -3, azimuths: active ? [43,45,46,47,48,49,50,51] : [10,55,100,145,190,235,280,325]};
}

// Pivoted normal-equation inverse, also used to estimate geometry-only PDOP.
function inverse(matrix) {
  const n = matrix.length, a = matrix.map((row,i) => [...row, ...Array.from({length:n}, (_,j) => +(i===j))]);
  for (let i=0;i<n;i++) {
    let pivot=i; for (let k=i+1;k<n;k++) if (Math.abs(a[k][i])>Math.abs(a[pivot][i])) pivot=k;
    if (Math.abs(a[pivot][i]) < 1e-10) return null;
    [a[i],a[pivot]]=[a[pivot],a[i]];
    const v=a[i][i]; for (let j=0;j<2*n;j++) a[i][j]/=v;
    for (let k=0;k<n;k++) if (k!==i) { const f=a[k][i]; for (let j=0;j<2*n;j++) a[k][j]-=f*a[i][j]; }
  }
  return a.map(row=>row.slice(n));
}
function leastSquares(h, y) {
  const n=h[0].length, normal=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>h.reduce((s,row)=>s+row[i]*row[j],0)));
  const inv=inverse(normal); if (!inv) return null;
  const rhs=Array.from({length:n},(_,i)=>h.reduce((s,row,k)=>s+row[i]*y[k],0));
  const solution=inv.map(row=>row.reduce((s,v,j)=>s+v*rhs[j],0));
  const residuals=h.map((row,k)=>y[k]-row.reduce((s,v,j)=>s+v*solution[j],0));
  return {solution, residuals, statistic:Math.sqrt(residuals.reduce((s,v)=>s+v*v,0))};
}
export function raimModel(mode, satellite, bias, threshold) {
  const h=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4),1]);
  const errors=h.map((row,i)=>mode==='common' ? bias*(row[0]*0.6+row[1]*0.8) : (i===satellite || (mode==='two' && i===(satellite+3)%8) ? bias : 0));
  const full=leastSquares(h,errors), candidates=h.map((_,i)=>leastSquares(h.filter((_,j)=>j!==i),errors.filter((_,j)=>j!==i)));
  const passing=candidates.map((fit,i)=>({i,fit})).filter(c=>c.fit && c.fit.statistic<=threshold);
  const detected=full.statistic>threshold;
  return {full, candidates, detected, excluded:detected && passing.length===1 ? passing[0].i : null, passing:passing.length};
}

export function clockImpacts(seconds) {
  return [
    {name:'Financial timestamps', limit:0.001, detail:'illustrative 1 ms budget'},
    {name:'Log correlation', limit:1, detail:'illustrative 1 s budget'},
    {name:'One-time codes', limit:30, detail:'~30 s step; acceptance varies'},
    {name:'Kerberos', limit:300, detail:'~5 min default skew'},
    {name:'Certificate validity', limit:86400, detail:'illustrative 1 day boundary'},
    {name:'Week-number rollover', limit:1024*7*86400, detail:'1024-week epoch ambiguity'},
  ].map(item=>({...item, affected:seconds >= item.limit}));
}

export function constellationAvailability(removed, latitude) {
  const rng=seeded(147), indices=Array.from({length:31},(_,i)=>i);
  for (let i=indices.length-1;i>0;i--) { const j=Math.floor(rng()*(i+1)); [indices[i],indices[j]]=[indices[j],indices[i]]; }
  const missing=new Set(indices.slice(0,removed)), pdops=[];
  for (let step=0;step<48;step++) {
    const h=step/2, positions=walkerPositions({planes:6,perPlane:5,inclinationDeg:55,altitudeKm:20180,phaseDeg:12},h).concat(walkerPositions({planes:1,perPlane:1,inclinationDeg:55,altitudeKm:20180,phaseDeg:0,raanOffsetDeg:30},h));
    const rows=[];
    positions.forEach((p,i)=>{ if (missing.has(i)) return; const {azimuth,elevation}=lookAngles(latitude,0,p); if (elevation<10) return; const a=azimuth*Math.PI/180,e=elevation*Math.PI/180; rows.push([Math.cos(e)*Math.sin(a),Math.cos(e)*Math.cos(a),Math.sin(e),1]); });
    if (rows.length<4) { pdops.push(null); continue; }
    const m=Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>rows.reduce((s,r)=>s+r[i]*r[j],0)));
    const inv=inverse(m); pdops.push(inv ? Math.sqrt(Math.max(0,inv[0][0]+inv[1][1]+inv[2][2])) : null);
  }
  const valid=pdops.filter(p=>p!==null && p<=6);
  return {availability:valid.length/pdops.length, worstPdop:pdops.includes(null) ? Infinity : Math.max(...pdops), pdops};
}

export function spaceWeather(hour, activity, latitude) {
  const strength=activity==='high' ? 1 : 0.45, day=Math.max(0,Math.sin(Math.PI*(hour-6)/12));
  const tec=8+strength*(10+45*day), equatorial=Math.abs(latitude)<25, polar=Math.abs(latitude)>60;
  const s4=Math.min(0.95, 0.04+strength*(equatorial ? 0.15+0.55*Math.exp(-(((hour-21)/3)**2)) : polar ? 0.22+0.12*day : 0.05));
  return {tec,s4,lossProbability:Math.min(0.8,Math.max(0,(s4-0.1)*0.8)),singleError:tec*0.16,dualError:0.8+tec*0.015};
}

const receiverData = [
  ['Small civil module',[4,2,1,1,2], 'Low cost; limited redundancy and interference resilience.'],
  ['Multi-GNSS, multi-frequency',[5,3,2,2,4], 'More signals and frequencies improve redundancy and ionospheric correction.'],
  ['High-grade CRPA + INS',[5,4,4,4,4], 'Antenna processing and inertial cross-checks add resilience; neither guarantees integrity.'],
  ['Authorised military PPS-style',[5,3,4,4,4], 'Authorised services and protected equipment can add resilience; availability depends on equipment and authorisation.'],
];
export function receiverComparison(receiver, scenario) { return {score:receiverData[receiver][1][scenario], explanation:receiverData[receiver][2]}; }

const slide139={slide:139,title:'Spoofing: denial',objective:'Recognise why a moving false position can evade a simple zero-velocity check.',prompts:['Compare point and circle reports.','Enable the check; change the circle radius.'],notes:'Synthetic local map and influence area, not propagation or a real event. The check is deliberately simplistic: a stationary true receiver can also trigger it.',canvas:{width:720,height:420},controls:[select('mode','False report pattern',[['point','Point'],['circle','Circle']],'point'),range('radius','Circle radius (illustrative pixels)',10,75,5,40),{id:'check',type:'checkbox',label:'Zero-velocity sanity check',value:true}],animate:true,
 draw(ctx,s,api){clear(ctx,api.width,api.height); heading(ctx,'Synthetic receiver reports · illustrative'); rect(ctx,35,45,650,320,{fill:COLORS.panel}); circle(ctx,350,205,145,{stroke:COLORS.gold,dash:[5,5]}); if(s.mode==='circle') circle(ctx,350,205,s.radius,{stroke:COLORS.blue}); const reports=denialReports(s.mode,s.radius,api.t); for(const r of reports){dot(ctx,...r.truth,COLORS.green,3); if(r.affected) dot(ctx,...r.reported,s.check&&r.flagged?COLORS.orange:COLORS.blue,3);} note(ctx,'Green: true positions   Blue: false reports   Gold: influence area',40,390); const count=reports.filter(r=>r.affected).length; return `${count} receivers inside the illustrative area; ${s.check?reports.filter(r=>r.flagged).length:0} flagged. A circle moves and escapes this simple check; it is not proof of authenticity.`;}};

const slide140={slide:140,title:'Spoofing: deception',objective:'Explore the delay and accumulated position error of a simple INS/GNSS consistency monitor.',prompts:['Change the drag rate and compare detection times.','Raise the threshold; what offset is tolerated?'],notes:'Idealised linear offset and perfect inertial reference. A real monitor has noise, drift, sample intervals and calibration; threshold choice trades false alarms against missed detections.',canvas:{width:720,height:420},controls:[range('rate','Offset growth (m/s)',0,2,0.05,0.5,v=>`${fmt(v,2)} m/s`),range('threshold','Innovation threshold (m)',5,100,5,30,v=>`${v} m`)],draw(ctx,s,api){clear(ctx,api.width,api.height); heading(ctx,'True and reported position along track'); const c=chart(ctx,{x:85,y:65,w:580,h:250,xMin:0,xMax:120,yMin:0,yMax:360,xLabel:'Time (s)',yLabel:'Position (m)'}); const trueP=[], falseP=[]; for(let t=0;t<=120;t+=5){trueP.push([c.px(t),c.py(t)]);falseP.push([c.px(t),c.py(t*(1+s.rate))]);} polyline(ctx,trueP,{color:COLORS.green,width:3});polyline(ctx,falseP,{color:COLORS.blue,width:3}); const result=dragOff(s.rate,s.threshold); if(result.detected){const x=c.px(result.detectionTime);line(ctx,x,65,x,315,{color:COLORS.orange,dash:[4,4]});} note(ctx,'Green: true track   Blue: GNSS track   Orange: detection',90,378); return result.detected ? `Detected after ${fmt(result.detectionTime,1)} s; offset at detection ≈ ${fmt(result.offsetAtDetection,1)} m. Lower drag rates take longer.` : `No detection within 120 s; offset at end ${fmt(result.finalOffset,1)} m. A slower drift takes longer to detect.`;}};

const slide141={slide:141,title:'Spoofing maps',objective:'Use implausible reported motion to identify clustered anomalies and explore threshold trade-offs.',prompts:['Lower the speed threshold and inspect the false alarms.','Raise it and observe missed jumps.'],notes:'Synthetic regional map: positions are 5 km per pixel, reports 30 minutes apart. Labels indicate known synthetic truth, not a real-world attribution; high speed alone is not proof of spoofing.',canvas:{width:720,height:420},controls:[range('threshold','Implied-speed threshold (km/h)',100,5000,100,900,v=>`${fmt(v,0)} km/h`)],draw(ctx,s,api){clear(ctx,api.width,api.height);heading(ctx,'Synthetic aircraft reports · local map');rect(ctx,25,45,670,320,{fill:COLORS.panel}); const d=detectJumps(jumpTracks(),s.threshold); for(const t of d.tracks){line(ctx,...t.start,...t.end,{color:t.flagged?COLORS.orange:COLORS.blue,width:t.flagged?2:1});dot(ctx,...t.end,t.flagged?COLORS.orange:COLORS.blue,3);}circle(ctx,536,216,25,{stroke:COLORS.gold,dash:[4,4]});note(ctx,'Orange: flagged segments   Gold: common-location cluster',35,390);return `Flagged true jumps: ${d.tp}; false alarms: ${d.fp}; missed jumps: ${d.fn}. Precision ${d.precision===null?'undefined':fmt(d.precision*100,0)+'%'}; recall ${fmt(d.recall*100,0)}%.`;}};

const slide143={slide:143,title:'Civilian spoofing',objective:'Practise recognising a suspicious discontinuity in a synthetic track.',prompts:['Click the suspicious track.','Start another round and compare the patterns.'],notes:'One seeded synthetic track has a large abrupt jump. Other causes include reporting errors; a jump alone does not establish spoofing.',canvas:{width:720,height:420},controls:[{id:'next',type:'button',label:'Next round',action(s){s.round++;s.choice=null;}}],init(s){s.round=0;s.score=0;s.attempts=0;s.choice=null;},onPointer(p,s){if(p.type!=='down'||s.choice!==null||p.x<65||p.x>680||p.y<45||p.y>373)return false;const i=Math.floor((p.y-45)/82);if(i<0||i>3)return false;s.choice=i;s.attempts++;if(i===quizRound(s.round).answer)s.score++;return true;},draw(ctx,s,api){clear(ctx,api.width,api.height);heading(ctx,'Spot the suspicious synthetic track');const q=quizRound(s.round);q.tracks.forEach((points,i)=>{const y=45+i*82;rect(ctx,65,y,615,72,{fill:COLORS.panel,stroke:s.choice===i?COLORS.orange:COLORS.faint});text(ctx,`${i+1}`,78,y+37,{size:14});polyline(ctx,points,{color:s.choice!==null&&i===q.answer?COLORS.orange:COLORS.blue,width:2});});note(ctx,`Score ${s.score} / ${s.attempts} · Click a row to choose`,65,400);return s.choice===null?'Choose the track with an abrupt displacement.':s.choice===q.answer?'Correct: the abrupt jump is inconsistent with neighbouring reports.':'Look again: the highlighted track has an abrupt jump; verify against independent evidence.';}};

const slide144={slide:144,title:'What deception spoofing looks like',objective:'Recognise a combination of receiver anomalies rather than relying on one indicator.',prompts:['Move time past the marked onset.','Play through the change and compare the indicators.'],notes:'Idealised synthetic indicators; actual attacks need not produce these signatures and benign conditions may. Clock bias is in metres; AGC is a relative illustrative level.',canvas:{width:720,height:440},controls:[range('time','Time (s)',0,100,1,20,v=>`${v} s`),{id:'play',type:'button',label:'Play / pause',action(s){s.playing=!s.playing;}}],init(s){s.playing=false;},animate:true,draw(ctx,s,api){if(s.playing){const t=s.time+api.dt*10;api.set('time',Math.min(100,t));if(t>=100)s.playing=false;}clear(ctx,api.width,api.height);const d=dashboard(s.time);heading(ctx,`Receiver snapshot · ${fmt(s.time,0)} s (onset: 40 s)`);note(ctx,'C/N₀ (dB-Hz)',30,60);d.cn0.forEach((v,i)=>{rect(ctx,40+i*28,200-v*2.5,18,v*2.5,{fill:d.active?COLORS.orange:COLORS.blue});text(ctx,`${i+1}`,49+i*28,218,{size:11,align:'center'});});note(ctx,'Satellite azimuths',410,60);const project=skyPlot(ctx,510,150,78);d.azimuths.forEach((a,i)=>dot(ctx,...project(a,25+(i%3)*20),d.active?COLORS.orange:COLORS.blue,4));note(ctx,`Clock bias: ${fmt(d.clock,1)} m`,30,258);note(ctx,`Position walk: ${fmt(d.position,0)} m`,30,285);note(ctx,`AGC relative level: ${d.agc} dB`,30,312);text(ctx,'Indicator checklist',370,260,{size:14,weight:'600'});['Uniform, elevated C/N₀','Clock / position discontinuity','AGC level changes','Azimuths cluster'].forEach((v,i)=>text(ctx,`${d.active?'●':'○'} ${v}`,370,287+i*25,{size:13,color:d.active?COLORS.orange:COLORS.muted}));note(ctx,'Multiple indicators warrant independent checks; none alone proves spoofing.',30,414);return d.active?'Indicators changed after onset in this example. Cross-check with independent sources.':'Before onset: signals and directions are varied in this illustration.';}};

const slide145={slide:145,title:'Counter-spoofing (RAIM)',objective:'Explore how redundant range measurements expose inconsistent faults, and where residual checks fail.',prompts:['Inject one biased satellite and observe exclusion.','Try two faults, then a consistent position shift across all satellites.'],notes:'Linearised 2D least squares with eight evenly spaced directions and a clock term. The statistic is an unweighted residual norm in metres, not certified RAIM; exclusion requires a unique passing subset. Consistent position or clock shifts lie in the model space and are invisible to this test.',canvas:{width:720,height:440},controls:[select('mode','Fault scenario',[['one','One satellite'],['two','Two satellites'],['common','Consistent position shift']],'one'),range('satellite','First faulty satellite',1,8,1,1,v=>`SV ${v}`),range('bias','Bias magnitude (m)',0,100,5,50,v=>`${v} m`),range('threshold','Residual threshold (m)',1,50,1,10,v=>`${v} m`)],draw(ctx,s,api){clear(ctx,api.width,api.height);const m=raimModel(s.mode,s.satellite-1,s.bias,s.threshold);heading(ctx,'Measurement residuals after 2D + clock fit');line(ctx,60,205,345,205);m.full.residuals.forEach((v,i)=>{const x=75+i*33, top=205-v*2;line(ctx,x,205,x,top,{color:i===m.excluded?COLORS.pink:COLORS.red,width:10});text(ctx,`${i+1}`,x,230,{size:11,align:'center'});});note(ctx,'Residuals (m), by satellite',65,255);text(ctx,`All-in-view norm: ${fmt(m.full.statistic,1)} m`,390,75,{size:14});text(ctx,`Threshold: ${fmt(s.threshold,0)} m`,390,105,{size:14});text(ctx,m.detected?'DETECTED':'NOT DETECTED',390,145,{size:16,weight:'600',color:m.detected?COLORS.orange:COLORS.green});text(ctx,m.excluded===null?'No unique exclusion':`Exclude SV ${m.excluded+1}`,390,177,{size:14,color:m.excluded===null?COLORS.muted:COLORS.pink});note(ctx,'Leave-one-out residual norms (m)',60,295);m.candidates.forEach((c,i)=>{const x=62+i*79;rect(ctx,x,315,65,58,{fill:COLORS.panel,stroke:i===m.excluded?COLORS.pink:COLORS.faint});text(ctx,`−SV ${i+1}`,x+32,336,{size:12,align:'center'});text(ctx,fmt(c.statistic,1),x+32,358,{size:13,align:'center',color:c.statistic<=s.threshold?COLORS.green:COLORS.orange});});note(ctx,'A passing subset is not proof of authenticity.',60,408);return m.detected?(m.excluded===null?`Inconsistency detected, but ${m.passing} subsets pass: no unique exclusion. Multiple faults can defeat isolation.`:`Inconsistency detected; uniquely passing subset excludes SV ${m.excluded+1}. Multiple faults can still mislead this simple method.`):'No residual alarm. Consistent shifts and small faults can remain invisible; a pass does not prove a correct position.';}};

function durationLabel(seconds){if(seconds<1)return `${fmt(seconds*1000,1)} ms`;if(seconds<3600)return `${fmt(seconds,1)} s`;if(seconds<86400)return `${fmt(seconds/3600,1)} h`;return `${fmt(seconds/86400,1)} days`;}
const slide146={slide:146,title:'Cyber',objective:'Understand how a corrupted time reference can affect systems with very different timing tolerances.',prompts:['Increase the clock offset from milliseconds to hours.','Compare the 1024-week ambiguity with ordinary time-skew limits.'],notes:'Conceptual absolute clock offset, not a cyber-attack procedure. Thresholds are illustrative: one-time-code acceptance windows, log requirements, financial precision and certificate dates vary; rollover is an epoch ambiguity, not an outage threshold.',canvas:{width:720,height:420},controls:[range('logSeconds','Absolute time offset (logarithmic)',-3,9,0.1,0,v=>durationLabel(10**v))],draw(ctx,s,api){clear(ctx,api.width,api.height);const seconds=10**s.logSeconds;heading(ctx,`GNSS-disciplined clock offset: ${durationLabel(seconds)}`);text(ctx,'System / concept',35,70,{size:13,weight:'600'});text(ctx,'Example tolerance or boundary',260,70,{size:13,weight:'600'});text(ctx,'Status',590,70,{size:13,weight:'600'});clockImpacts(seconds).forEach((item,i)=>{const y=95+i*48;rect(ctx,25,y-18,670,40,{fill:i%2?COLORS.bg:COLORS.panel});text(ctx,item.name,35,y+7,{size:13});text(ctx,item.detail,260,y+7,{size:12});text(ctx,item.affected?'At risk':'Within example',590,y+7,{size:12,color:item.affected?COLORS.orange:COLORS.green});});note(ctx,'A boundary is a warning, not a prediction that every system fails.',35,405);return `${clockImpacts(seconds).filter(x=>x.affected).length} example boundaries reached. Check system-specific tolerances and use independent time monitoring.`;}};

const slide147={slide:147,title:'Kinetic action',objective:'Compare orbital altitudes and explore how losing spacecraft affects idealised local availability.',prompts:['Remove satellites and compare 24-hour availability.','Change latitude and inspect the worst geometry.'],notes:'Altitude diagram is linear from Earth surface, not orbital radius. A seeded subset of an ideal 31-satellite Walker-like constellation is removed. Availability means at least four satellites above 10° and PDOP ≤ 6 at half-hour samples over 24 h at longitude 0°. No terrain, failures, recovery, or global coverage model.',canvas:{width:720,height:440},controls:[range('removed','Random satellites unavailable',0,25,1,0),range('latitude','Observer latitude',-80,80,5,45,v=>`${v}°`)],draw(ctx,s,api){clear(ctx,api.width,api.height);heading(ctx,'Altitude above Earth surface · linear scale');line(ctx,75,95,665,95,{color:COLORS.grid,width:3});const scale=590/35786;for(const [label,alt,color] of [['LEO',500,COLORS.green],['GPS MEO',20180,COLORS.blue],['GEO',35786,COLORS.gold]]){const x=75+alt*scale;line(ctx,x,80,x,110,{color,width:2});text(ctx,`${label} ${fmt(alt,0)} km`,x,70,{size:12,align:label==='LEO'?'left':label==='GEO'?'right':'center',color});}note(ctx,'Earth surface',75,125);const result=constellationAvailability(s.removed,s.latitude);const c=chart(ctx,{x:85,y:180,w:580,h:165,xMin:0,xMax:24,yMin:0,yMax:12,xLabel:'Time (hours)',yLabel:'PDOP (capped at 12)',xTicks:4,yTicks:3});line(ctx,85,c.py(6),665,c.py(6),{color:COLORS.gold,dash:[4,4]});let segment=[];result.pdops.forEach((v,i)=>{if(v===null){if(segment.length>1)polyline(ctx,segment,{color:COLORS.blue,width:2});segment=[];dot(ctx,c.px(i/2),c.py(12),COLORS.orange,3);}else segment.push([c.px(i/2),c.py(Math.min(v,12))]);});if(segment.length>1)polyline(ctx,segment,{color:COLORS.blue,width:2});note(ctx,'Gold: availability limit   Orange: fewer than four / singular',85,410);return `Availability ${fmt(result.availability*100,1)}% of sampled times; worst PDOP ${Number.isFinite(result.worstPdop)?fmt(result.worstPdop,1):'undefined (no solution at some times)'}.`;}};

const slide148={slide:148,title:'Space weather',objective:'Compare illustrative ionospheric delay and scintillation across local time, activity and latitude.',prompts:['Compare day and night TEC.','Choose high activity and move to equatorial or polar latitude.','Compare single- and dual-frequency residuals.'],notes:'Illustrative empirical-shaped curves, not a forecast. TEC in TECU and residuals in metres are simplified; scintillation may affect dual-frequency tracking too. Loss probability is per-satellite and not an independent constellation availability prediction.',canvas:{width:720,height:440},controls:[range('hour','Local solar time',0,24,0.5,14,v=>`${fmt(v,1)} h`),select('activity','Solar activity',[['low','Low'],['high','High']],'high'),range('latitude','Latitude',-90,90,5,0,v=>`${v}°`)],draw(ctx,s,api){clear(ctx,api.width,api.height);heading(ctx,'Ionospheric conditions · illustrative');const m=spaceWeather(s.hour,s.activity,s.latitude);const c=chart(ctx,{x:75,y:90,w:360,h:190,xMin:0,xMax:24,yMin:0,yMax:70,xLabel:'Local time (h)',yLabel:'TEC (TECU)',xTicks:4});polyline(ctx,Array.from({length:49},(_,i)=>[c.px(i/2),c.py(spaceWeather(i/2,s.activity,s.latitude).tec)]),{color:COLORS.blue,width:3});dot(ctx,c.px(s.hour),c.py(m.tec),COLORS.orange,5);text(ctx,`TEC ${fmt(m.tec,1)} TECU`,475,95,{size:14});text(ctx,`S4 ${fmt(m.s4,2)}`,475,127,{size:14});text(ctx,`Loss-of-lock risk`,475,159,{size:13});text(ctx,`${fmt(m.lossProbability*100,0)}% per satellite`,475,180,{size:13,color:COLORS.orange});note(ctx,'Residual range error (m)',75,350);const max=15;for(const [i,label,v,color] of [[0,'Single',m.singleError,COLORS.orange],[1,'Dual',m.dualError,COLORS.green]]){text(ctx,label,75,380+i*25,{size:13});rect(ctx,140,369+i*25,Math.min(v/max,1)*330,14,{fill:color});text(ctx,`${fmt(v,1)} m`,480,381+i*25,{size:12});}return `At ${fmt(s.hour,1)} h: TEC ${fmt(m.tec,1)} TECU, S4 ${fmt(m.s4,2)}, illustrative loss-of-lock probability ${fmt(m.lossProbability*100,0)}% per satellite.`;}};

const slide149={slide:149,title:'Receiver choices',objective:'Compare the strengths and limits of receiver architectures across operating conditions.',prompts:['Select a receiver and scenario.','Compare urban and interference conditions; why is no score a guarantee?'],notes:'Scores 1–5 are qualitative teaching judgements, not measured performance or procurement advice. CRPA means controlled reception pattern antenna; INS means inertial navigation system. PPS-style equipment requires authorisation. Performance depends on implementation, environment and validation.',canvas:{width:720,height:420},controls:[select('receiver','Receiver',receiverData.map((r,i)=>[String(i),r[0]]),'0'),select('scenario','Scenario',[['0','Open sky'],['1','Urban canyon'],['2','Light jamming'],['3','Spoofing'],['4','Ionospheric storm']],'0')],draw(ctx,s,api){clear(ctx,api.width,api.height);heading(ctx,'Illustrative resilience matrix · 1 low to 5 high');const labels=['Open','Urban','Jamming','Spoofing','Storm'];labels.forEach((label,i)=>text(ctx,label,360+i*70,83,{size:12,align:'center'}));receiverData.forEach((r,i)=>{const y=110+i*58;text(ctx,r[0],25,y+15,{size:12,color:Number(s.receiver)===i?COLORS.white:COLORS.text});r[1].forEach((v,j)=>{const x=330+j*70;rect(ctx,x,y-6,60,37,{fill:Number(s.receiver)===i&&Number(s.scenario)===j?COLORS.blue:COLORS.panel,stroke:COLORS.grid});text(ctx,String(v),x+30,y+18,{size:15,align:'center',color:Number(s.receiver)===i&&Number(s.scenario)===j?COLORS.bg:COLORS.text});});});const result=receiverComparison(Number(s.receiver),Number(s.scenario));note(ctx,'Selected cell is highlighted. Scores describe relative resilience, not accuracy.',25,380);return `Score ${result.score} / 5. ${result.explanation}`;}};

export const widgets=[slide139,slide140,slide141,slide143,slide144,slide145,slide146,slide147,slide148,slide149];



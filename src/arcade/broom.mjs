// Fixed 30 Hz simulation shared by the client and the ranked replay verifier.
const GATE_COUNT = 12;
const GATE_RADIUS = 0.34;
const STONE_RADIUS = 0.22;
const TICKS_PER_SECOND = 30;
const HORIZON = 141;
const W = 800;
const H = 480;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function seededRandom(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
}

function buildCourse(seed) {
  const rand = seededRandom(seed);
  const gates = [];
  const stones = [];
  let distance = 55;
  let previousLane = 2;
  for (let i = 0; i < GATE_COUNT; i++) {
    // At least one lane of movement. Limit the first turn and leave room for steering.
    const options = [0, 1, 2, 3, 4].filter(lane =>
      lane !== previousLane && Math.abs(lane - previousLane) <= (i === 0 ? 1 : 3)
    );
    const lane = options[Math.floor(rand() * options.length)];
    const x = (lane - 2) * 0.51;
    if (i > 0 && (i % 3 === 1 || i % 3 === 2)) {
      // A broken ward at the midpoint rewards picking a line between the gates.
      const last = gates[i - 1];
      const side = rand() < 0.5 ? -1 : 1;
      stones.push({
        z: (last.z + distance) / 2,
        x: clamp((last.x + x) / 2 + side * (0.25 + rand() * 0.34), -1.08, 1.08),
        phase: rand() * Math.PI * 2
      });
    }
    gates.push({ x, z: distance, index: i });
    distance += 56 + Math.floor(rand() * 15);
    previousLane = lane;
  }
  return { gates, stones, finish: gates[GATE_COUNT - 1].z + 16 };
}

export function create(seed) {
  return {
    ...buildCourse(seed), x: 0, vx: 0, z: 0, speed: 15, ticks: 0, done: false,
    gate: 0, stone: 0, misses: 0, hits: 0, passed: 0, penalty: 0, flash: 0, notice: ''
  };
}

export function step(s, mask, tick) {
  if (s.done) return;
  s.ticks = tick + 1;
  if (s.flash > 0) s.flash--;
  const steering = ((mask & 2) ? 1 : 0) - ((mask & 8) ? 1 : 0);
  const targetSpeed = (mask & 4) ? 11 : ((mask & 1) ? 28 : 20);
  s.speed += (targetSpeed - s.speed) * 0.063;
  const targetSideSpeed = steering * (2.12 - 0.025 * s.speed);
  s.vx += (targetSideSpeed - s.vx) * 0.29;
  const nextX = clamp(s.x + s.vx / TICKS_PER_SECOND, -1.42, 1.42);
  const nextZ = s.z + s.speed / TICKS_PER_SECOND;
  const crossingX = z => s.x + (nextX - s.x) * ((z - s.z) / (nextZ - s.z));
  const stone = s.stones[s.stone];
  if (stone && nextZ >= stone.z) {
    s.stone++;
    if (Math.abs(crossingX(stone.z) - stone.x) < STONE_RADIUS) {
      s.hits++;
      s.penalty += 2500;
      s.notice = 'Broken ward · +2.5 s';
      s.flash = 34;
    }
  }
  const gate = s.gates[s.gate];
  if (gate && nextZ >= gate.z) {
    s.gate++;
    if (Math.abs(crossingX(gate.z) - gate.x) <= GATE_RADIUS) {
      s.passed++;
      s.notice = 'Through the ring';
    } else {
      s.misses++;
      s.penalty += 2000;
      s.notice = 'Missed ring · +2 s';
    }
    s.flash = 30;
  }
  s.x = nextX;
  s.z = Math.min(nextZ, s.finish);
  s.done = s.z >= s.finish;
}

export function result(s) {
  if (!s.done) return null;
  const metric = s.misses + s.hits;
  return { score: Math.round(s.ticks * 1000 / TICKS_PER_SECOND) + s.penalty, metric, clean: metric === 0 };
}

export function hud(s) {
  return (s.done ? 'Finished' : 'Ring ' + Math.min(s.gate + 1, GATE_COUNT) + ' of ' + GATE_COUNT) +
    ' · ' + s.passed + ' cleared · ' + (s.penalty / 1000) + ' s penalty';
}

// The artwork is painted in logical pixels; the host handles device pixel ratio.
function shape(c, points, fill, stroke, weight = 1) {
  c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  if (fill) {
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = weight;
    c.stroke();
  }
}

function ellipse(c, x, y, rx, ry, fill, stroke, width = 1) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
}

function path(c, points, colour, weight) {
  shape(c, points, null, colour, weight);
}

function gradient(c, x0, y0, x1, y1, stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([n, colour]) => g.addColorStop(n, colour));
  return g;
}

function skyCastle(c, x, y, scale) {
  c.save();
  c.translate(x, y); c.scale(scale, scale);
  const ink = '#253d48';
  function tower(tx, base, height, w, pointed = true) {
    c.fillStyle = ink;
    c.fillRect(tx - w / 2, base - height, w, height + 1);
    if (pointed) {
      shape(c, [[tx-w*.67,base-height],[tx-2,base-height-w*1.25],[tx,base-height-w*2],
        [tx+2,base-height-w*1.25],[tx+w*.67,base-height]],ink);
      path(c, [[tx,base-height-w*2],[tx,base-height-w*2-5]], ink, 1);
    } else {
      for (let i = 0; i < w; i += 5) c.fillRect(tx-w/2+i,base-height-3,3,4);
    }
    for (let i = 0; i < Math.floor(height / 16); i++) {
      c.fillStyle = i % 2 ? '#abb18b' : '#cfbb86';
      c.fillRect(tx-1,base-height+7+13*i,1.8,3.8);
    }
  }
  shape(c,[[-65,0],[-45,-13],[-24,-17],[5,-16],[26,-20],[48,-14],[76,0]],ink);
  tower(-42,-4,30,9); tower(-30,-9,24,17,false); tower(-16,-11,47,12);
  tower(1,-12,32,25,false); tower(9,-15,63,12); tower(26,-9,34,10);
  tower(39,-7,26,15,false); tower(51,-3,26,8);
  shape(c,[[-27,-26],[-11,-43],[3,-24]],ink);
  c.restore();
}

function landscape(c, s) {
  const shift = s.x * 8;
  c.fillStyle = gradient(c,0,0,0,HORIZON+20,[[0,'#14283d'],[.56,'#465f71'],[1,'#b3b4a1']]);
  c.fillRect(0,0,W,HORIZON+20);
  const mx = 611-shift;
  const halo = c.createRadialGradient(mx,60,8,mx,60,65);
  halo.addColorStop(0,'rgba(249,231,175,.42)');halo.addColorStop(1,'rgba(249,231,175,0)');
  c.fillStyle=halo;c.fillRect(mx-65,0,130,130);
  ellipse(c,mx,56,17,17,'#e7dcb8');
  for(let i=0;i<34;i++){
    const x=(i*89.4+46)%804-shift*.24, y=(i*i*11.7+17)%85;
    ellipse(c,x,y,i%4===0?1:.6,i%4===0?1:.6,'rgba(232,239,215,.54)');
  }
  const cloudLayer = gradient(c,0,45,0,118,[[0,'rgba(169,188,190,.05)'],[1,'rgba(201,198,181,.21)']]);
  for(let i=0;i<5;i++){
    const x=(i*213-50)-shift*.42, y=54+(i*19)%47;
    shape(c,[[x-72,y],[x-24,y-3],[x-5,y-7],[x+19,y-6],[x+41,y-3],[x+73,y-2],[x+91,y],[x+12,y+1]],cloudLayer);
  }
  for(let i=0;i<5;i++){
    const x=466+i*13+Math.sin(s.z*.002+i)*9-shift*.5, y=85+Math.sin(i*1.6)*6;
    const flap=Math.sin(s.ticks*.095+i*1.7)*1.3;
    path(c,[[x-3,y-1-flap],[x,y],[x+3.3,y-1.6-flap]],'#344955',.9);
  }
  // Three far ridgelines and an old castle on the distant left shore.
  for(let layer=0;layer<3;layer++){
    const edge=[];
    for(let i=-1;i<=35;i++){
      const x=i*25-shift*(.35+layer*.25);
      const relief=Math.sin(i*.48+layer*2)*9 + Math.cos(i*.93-layer*.8)*5;
      edge.push([x,109+layer*13+relief]);
    }
    shape(c,[...edge,[850,164],[-50,164]],['#667d83','#49636c','#344e58'][layer]);
    if(layer===1)skyCastle(c,178-shift*.8,142,.87);
  }
  c.fillStyle=gradient(c,0,HORIZON,0,H,[[0,'#9baba2'],[.13,'#6b8c89'],[.48,'#39616b'],[1,'#142e43']]);
  c.fillRect(0,HORIZON,W,H-HORIZON);
  // Shallow mist and broken glints on the water make the forward movement visible.
  for(let i=1;i<=55;i++){
    const travel=(i/56+(s.z*.0013))%1;
    const k=travel*travel;
    const y=HORIZON+2+k*(H-HORIZON);
    const x=(i*173.7)%815-shift*(.1+k*.8);
    const length=3+30*k;
    path(c,[[x-length,y],[x,y-.45],[x+length*.6,y]],i%4===0?'rgba(234,216,168,.36)':'rgba(172,211,197,.21)',.6+k);
  }
  // A fragmented reflection under the moon and the tall window lights on the shore.
  for(let i=0;i<17;i++){
    const d=(i/17+s.z*.00074)%1;
    const w=2+7*d;
    const x=mx + Math.sin(i*4.2+s.z*.015)*d*24;
    const y=HORIZON+4+108*d*d;
    path(c,[[x-w,y],[x+w,y]],'rgba(245,221,166,.31)',1+d*.7);
  }
  c.save();
  c.translate(686-shift*.8,HORIZON+3);
  c.fillStyle='#334a50';
  // A string of aqueduct arches on the far bank, drawn between open arches.
  c.beginPath();c.moveTo(-44,-11);c.lineTo(69,-10);c.lineTo(69,6);
  for(let i=4;i>=0;i--){
    const left=-39+22*i;
    c.lineTo(left+17,5);c.lineTo(left+17,0);
    c.bezierCurveTo(left+17,-9,left,-9,left,0);c.lineTo(left,5);
  }
  c.lineTo(-44,5);c.closePath();c.fill();
  path(c,[[-45,-11],[69,-10]],'#738784',1.5);
  c.restore();
  function shore(right){
    c.save();
    if(right){c.translate(W,0);c.scale(-1,1)}
    const coast=right?91:123;
    shape(c,[[-20,HORIZON-6],[coast,HORIZON-4],[coast+18,HORIZON],[coast-16,HORIZON+4],[coast-29,HORIZON+9],
      [coast+3,HORIZON+15],[coast-31,HORIZON+23],[coast-72,HORIZON+46],[-20,HORIZON+71]],'#253f45');
    for(let i=0;i<36;i++){
      const x=i*(coast/38)+Math.sin(i*12+.6)*4;
      const ht=5+(1-i/38)*17+Math.sin(i*4.5)*3;
      const y=HORIZON-1+(1-i/38)*13;
      shape(c,[[x-ht*.26,y],[x-ht*.1,y-ht*.52],[x-ht*.19,y-ht*.48],[x,y-ht],[x+ht*.17,y-ht*.47],[x+ht*.09,y-ht*.49],[x+ht*.26,y]],'#264249');
    }
    c.restore();
  }
  shore(false);shore(true);
  // Mark the edges of the racing channel with weathered moorings.
  for(let i=4;i>=0;i--){
    const offset=((i*42-s.z%42)+42)%210;
    const perspective=32/(32+offset);
    for(const side of [-1,1]){
      const x=400+side*(115+perspective*445)-shift*(1+perspective);
      const y=HORIZON+8+220*perspective;
      const h=7+22*perspective;
      shape(c,[[x-2*perspective-1,y],[x-1.4*perspective-1,y-h],[x+2.5*perspective,y-h*1.04],[x+3.2*perspective,y]],'#355653');
      path(c,[[x-6*perspective,y+1],[x+10*perspective,y+1]],'#9bb0a1',.7+perspective);
      ellipse(c,x,y-h-1,1.3+2*perspective,1.3+2*perspective,'#e1cda2');
    }
  }
}

function project(s, x, z) {
  const scale=27/(27+Math.max(-12,z-s.z));
  return { x:W/2+(x-s.x*.62)*278*scale, y:HORIZON+174*scale, scale };
}

function ring(c, s, g, active) {
  const { x,y,scale:p }=project(s,g.x,g.z);
  const w=GATE_RADIUS*278*p, h=93*p;
  c.save();
  c.translate(x,y);
  c.globalAlpha=g.z < s.z ? clamp(1-(s.z-g.z)/4,0,1)*.27 : (active ? 1 : .68);
  const gold=active?'#ffde87':'#9eb6a1', dark=active?'#7b5835':'#3e6269';
  ellipse(c,0,0,w,h,null,'#233c41',Math.max(1.7,8*p));
  ellipse(c,0,0,w,h,null,dark,Math.max(1.2,5.6*p));
  ellipse(c,0,0,w-1.6*p,h-1.6*p,null,gold,Math.max(.9,2.4*p));
  for (const side of [-1,1]) {
    shape(c,[[side*w,-9*p],[side*(w+6*p),0],[side*w,9*p],[side*(w-5*p),0]],gold);
    const sway=Math.sin(s.ticks*.09+g.index)*2*p;
    shape(c,[[side*(w*.72),h*.67],[side*(w*.84),h*.58],[side*w*.91+sway,h*1.08],[side*(w*.78)+sway,h*.98]],active?'#67b69d':'#668d89');
  }
  if (active) {
    shape(c,[[0,-h-10*p],[5*p,-h-5*p],[0,-h],[-5*p,-h-5*p]],'#fff3bd');
  }
  c.restore();
}

function ward(c,s,stone) {
  const { x,y,scale:p }=project(s,stone.x,stone.z);
  c.save();c.translate(x,y);c.scale(p,p);
  // Broken basalt waymarker outlined by a red midair ward. The cross reads without colour.
  ellipse(c,0,3,STONE_RADIUS*278,58,null,'rgba(249,188,153,.74)',2.4);
  const f=Math.sin(s.ticks*.045+stone.phase)*2;
  shape(c,[[-37,40],[-24,22],[-22,-24],[-11,-54+f],[0,-37],[10,-20],[16,8],[37,46],[9,58],[-15,53]],'#263d48','#df9c83',2);
  shape(c,[[-11,-53+f],[0,-37],[10,-20],[16,8],[7,34],[-2,11],[-8,-17]],'#66808a');
  path(c,[[-18,23],[-4,9],[-8,1],[9,-14]],'#e4ae92',2);
  path(c,[[-8,-76],[8,-61]],'#ffba99',4);
  path(c,[[8,-76],[-8,-61]],'#ffba99',4);
  c.restore();
}

function rider(c,x,y,size,lean,tick,ghost=false){
  c.save();c.translate(x,y);c.scale(size,size);c.rotate(lean*.16);
  if(ghost)c.globalAlpha=.52;
  const ink=ghost?'#a0f4e3':'#182e36';
  // Several split twigs and two brass lashings on the broom, visible below the cloak.
  path(c,[[-36,31],[-14,20],[10,10],[35,0]],ghost?'#9ae6d9':'#b68b53',4.2);
  const broom=ghost?'#72d7ca':'#826243';
  shape(c,[[-14,17],[-31,18],[-48,27],[-37,24],[-57,35],[-38,30],[-60,43],[-32,36],[-48,45],[-20,32],[-12,23]],broom,ink,1.2);
  path(c,[[-44,33],[-27,25],[-15,21]],ghost?'#baf4e5':'#d0a771',1.2);
  path(c,[[-42,38],[-24,30],[-16,22]],ghost?'#baf4e5':'#b99261',1.2);
  path(c,[[-19,18],[-15,26]],'#d2b579',2.2);
  // Boots, angled shoulder and narrow silver-lined travelling cloak.
  shape(c,[[-2,2],[5,4],[12,17],[9,23],[0,20],[-4,13],[-11,14],[-13,11]],ghost?'#83cfc5':'#252b37',ink,1.5);
  const wind=Math.sin(tick*.14)*2.1;
  shape(c,[[-8,-31],[2,-34],[12,-28],[19,-16],[26,-7],[20,-3],[10,-15],[6,-8],[13,13],
    [0,12],[-12,18],[-22,16],[-34+wind,20],[-27,9],[-31,9],[-23,-3],[-19,-19]],ghost?'#58c0b5':'#23645e',ink,1.9);
  shape(c,[[-13,-22],[-12,2],[-24,12],[-33+wind,20],[-20,1]],ghost?'#93e4d7':'#4a8f7f');
  path(c,[[7,-25],[14,-14],[21,-7]],ghost?'#b9fff0':'#b5c9b0',2);
  ellipse(c,1,-38,9,10,ghost?'#b6ece0':'#b89768',ink,1.3);
  shape(c,[[-8,-40],[-6,-46],[0,-49],[8,-46],[11,-39],[8,-30],[3,-28],[1,-19],[-5,-15],[-2,-28],[-11,-23],[-16,-25],[-6,-32]],ghost?'#b7fff0':'#dfc792',ink,1);
  path(c,[[4,-45],[2,-35],[-5,-29]],ghost?'#d9fff6':'#f3d9a3',1.3);
  c.restore();
}

function traceSlipstream(c,s) {
  if(s.speed<23)return;
  c.save();
  c.globalAlpha=(s.speed-23)/16;
  for(let i=0;i<14;i++){
    const p=(s.ticks*0.015+i*.137)%1;
    const angle=(i*2.399)+.07;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const radius=165+p*370;
    path(c,[[400+dx*radius,235+dy*radius*.75],[400+dx*(radius+13+30*p),235+dy*(radius+13+30*p)*.75]],'#c4e7de',1.6);
  }
  c.restore();
}

function instrument(c,s,ghost) {
  c.save();
  // Next ring bearing shows which direction to steer even on a narrow phone.
  c.font='600 23px system-ui, sans-serif';
  const tally=s.passed+' / '+GATE_COUNT+' rings';
  c.fillStyle='rgba(12,32,41,.86)';c.fillRect(16,16,c.measureText(tally).width+22,37);
  c.fillStyle='#fff0c7';c.fillText(tally,27,42);
  const target=s.gates[s.gate];
  if(target){
    const axisX=400, trackWidth=194, top=420;
    c.fillStyle='rgba(12,32,41,.79)';c.fillRect(axisX-trackWidth/2-9,top-5,trackWidth+18,20);
    const laneX=x=>axisX+x*trackWidth/3;
    c.fillStyle='#81988d';c.fillRect(axisX-trackWidth/2,top+4,trackWidth,2);
    const gateX=laneX(target.x),gateW=GATE_RADIUS*trackWidth/3;
    c.fillStyle='#e7c47b';c.fillRect(gateX-gateW,top+4,gateW*2,3);
    for(const x of [gateX-gateW,gateX+gateW])c.fillRect(x-1,top+1,2,8);
    const pos=laneX(s.x);
    shape(c,[[pos,top-1],[pos+4,top-5],[pos-4,top-5]],'#fff9e6');
    path(c,[[pos,top-1],[pos,top+9]],'#fff9e6',2);
  }
  if (s.flash>0) {
    c.font='600 22px system-ui, sans-serif';
    const width=c.measureText(s.notice).width+30;
    c.fillStyle='rgba(12,32,41,.86)';c.fillRect(400-width/2,16,width,37);
    c.textAlign='center';c.fillStyle=s.notice.includes('+')?'#ffd4ad':'#d0f8e6';c.fillText(s.notice,400,42);c.textAlign='left';
  }
  const progress=s.z/s.finish;
  c.fillStyle='rgba(12,32,41,.85)';c.fillRect(16,448,768,17);
  c.fillStyle='#375750';c.fillRect(26,455,748,3);
  c.fillStyle='#e3c47e';c.fillRect(26,455,748*progress,3);
  for(const g of s.gates)c.fillRect(26+(g.z/s.finish)*748,453,1.5,7);
  if(ghost){
    const progressGhost=clamp(ghost.z/ghost.finish,0,1);
    const gx=26+progressGhost*748;
    shape(c,[[gx-4,449],[gx+4,449],[gx,454]],'#87ece3');
    const delta=Math.round(ghost.z-s.z);
    const label=delta===0?'Ghost alongside':('Ghost '+Math.abs(delta)+' m '+(delta>0?'ahead':'behind'));
    c.font='600 21px system-ui, sans-serif';c.textAlign='right';
    const tw=c.measureText(label).width+20;
    c.fillStyle='rgba(12,32,41,.86)';c.fillRect(784-tw,16,tw,37);
    c.fillStyle='#b8f5ed';c.fillText(label,774,42);
  }
  c.restore();
}

export function draw(c,s,options={}) {
  c.save();
  landscape(c,s);
  const objects=[];
  for(const g of s.gates) if(g.z-s.z>-4&&g.z-s.z<172) objects.push({z:g.z,paint:()=>ring(c,s,g,g.index===s.gate)});
  for(const rock of s.stones) if(rock.z-s.z>-8&&rock.z-s.z<145) objects.push({z:rock.z,paint:()=>ward(c,s,rock)});
  const ghost=options.ghost;
  if(ghost&&ghost.z-s.z>=-6&&ghost.z-s.z<140){
    const lead=ghost.z-s.z;
    const p=project(s,ghost.x,ghost.z);
    objects.push({z:ghost.z,paint:()=>rider(c,p.x+(Math.abs(lead)<2?6:0),p.y+10*p.scale,p.scale*1.22,ghost.vx,ghost.ticks,true)});
  }
  const own=project(s,s.x,s.z);
  objects.push({z:s.z,paint:()=>rider(c,own.x,own.y+10+Math.sin(s.ticks*.11)*1.5,1.22,s.vx,s.ticks)});
  objects.sort((a,b)=>b.z-a.z);
  objects.forEach(o=>o.paint());
  traceSlipstream(c,s);
  if(s.flash>19&&s.notice.includes('+')){
    c.strokeStyle='rgba(237,156,111,'+((s.flash-19)/37)+')';c.lineWidth=7;c.strokeRect(3.5,3.5,W-7,H-7);
  }
  instrument(c,s,ghost);
  c.restore();
}

/* Simulation uses integers and an input bitmask, shared with ranked replay validation. */
const LIMIT = 60 * 30;
const LEAD = 14;
const KEYS = [1, 2, 4, 8];
const RUNE = [
  { x: 400, y: 112, name: 'Crown', key: '↑', hue: '#c4e6a5' },
  { x: 544, y: 235, name: 'Tide', key: '→', hue: '#9de3ed' },
  { x: 400, y: 358, name: 'Flame', key: '↓', hue: '#ffcb8f' },
  { x: 256, y: 235, name: 'Thorn', key: '←', hue: '#d8b8ef' },
];

function hash(seed) {
  let n = 2166136261;
  for (const c of String(seed)) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}

function pattern(seed, cleared) {
  let n = (seed ^ Math.imul(cleared + 1, 0x9e3779b9)) >>> 0;
  const length = Math.min(6, 2 + Math.floor((cleared + 1) / 3));
  const seq = [];
  for (let i = 0; i < length; i++) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    let rune = n >>> 30;
    // Keep repeated taps in the game but avoid three visually identical flashes.
    if (i > 1 && rune === seq[i - 1] && rune === seq[i - 2]) rune = (rune + 1 + ((n >>> 12) % 3)) % 4;
    seq.push(rune);
  }
  return seq;
}

function tempo(s) { return Math.max(15, 21 - Math.floor(s.cleared / 3)); }

export function create(seed) {
  const numericSeed = hash(seed);
  return {
    seed: numericSeed, sequence: pattern(numericSeed, 0), phase: 'watch',
    phaseStart: 0, tick: 0, cursor: 0, cleared: 0, streak: 0,
    best: 0, errors: 0, score: 0, delta: 0, previousMask: 0,
    lastRune: -1, lastTap: -60,
  };
}

function watch(s, next) {
  s.phase = 'watch';
  s.phaseStart = next;
  s.cursor = 0;
  s.lastRune = -1;
}

export function step(s, mask, tick) {
  if (s.phase === 'done') return;
  s.tick = tick + 1;
  const taps = (mask & 15) & ~s.previousMask;
  s.previousMask = mask & 15;
  if (s.phase === 'watch') {
    if (tick - s.phaseStart >= LEAD + s.sequence.length * tempo(s)) {
      s.phase = 'repeat';
      s.phaseStart = tick;
    }
  } else if (s.phase === 'correct' || s.phase === 'wrong') {
    if (tick - s.phaseStart >= (s.phase === 'correct' ? 13 : 24)) {
      if (s.phase === 'correct') s.sequence = pattern(s.seed, s.cleared);
      watch(s, tick);
    }
  } else if (s.phase === 'repeat' && taps) {
    const rune = KEYS.indexOf(taps);
    s.lastRune = rune;
    s.lastTap = tick;
    if (rune !== s.sequence[s.cursor]) {
      s.errors++;
      s.streak = 0;
      s.phase = 'wrong';
      s.phaseStart = tick;
    } else if (++s.cursor === s.sequence.length) {
      s.cleared++;
      s.streak++;
      s.best = Math.max(s.streak, s.best);
      const responseTicks = tick - s.phaseStart;
      const fluency = Math.max(0, s.sequence.length * 20 - responseTicks);
      s.delta = s.sequence.length * 100 + 25 * Math.min(12, s.streak - 1) + fluency;
      s.score += s.delta;
      s.phase = 'correct';
      s.phaseStart = tick;
    }
  }
  if (s.tick >= LIMIT) s.phase = 'done';
}

export function result(s) {
  return s.phase === 'done' ? { score: s.score, metric: s.best, clean: s.cleared > 0 && !s.errors } : null;
}

function litRune(s) {
  if (s.phase === 'repeat') return s.tick - 1 - s.lastTap < 5 ? s.lastRune : -1;
  if (s.phase !== 'watch') return -1;
  const t = Math.max(0, s.tick - 1) - s.phaseStart - LEAD;
  return t >= 0 && t % tempo(s) < tempo(s) - 6 ? s.sequence[Math.floor(t / tempo(s))] ?? -1 : -1;
}

export function hud(s) {
  let cue;
  if (s.phase === 'watch') {
    const current = litRune(s);
    cue = current < 0 ? 'Watch the pattern' : 'Watch · ' + RUNE[current].name + ' ' + RUNE[current].key + ' ' + (current + 1);
  }
  if (s.phase === 'repeat') cue = 'Your turn · ' + s.cursor + '/' + s.sequence.length;
  if (s.phase === 'correct') cue = 'Pattern complete · +' + s.delta;
  if (s.phase === 'wrong') cue = 'Try again · watch the replay';
  if (s.phase === 'done') cue = 'Time up · best streak ' + s.best;
  return cue + ' · ' + Math.ceil(Math.max(0, LIMIT - s.tick) / 30) + 's · ' + s.score + ' pts';
}

export function hit(x, y) {
  const i = RUNE.findIndex(r => Math.abs(x - r.x) <= 68 && Math.abs(y - r.y) <= 53);
  return i < 0 ? 0 : KEYS[i];
}

const TAU = Math.PI * 2;
const PI = Math.PI;
function path(c, points, stroke, fill, width=1, close=false) {
  c.beginPath(); c.moveTo(points[0][0], points[0][1]);
  for (let i=1;i<points.length;i++) c.lineTo(points[i][0],points[i][1]);
  if (close) c.closePath();
  if (fill) { c.fillStyle=fill; c.fill(); }
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke(); }
}
function ring(c,x,y,r,color,w=1) {
  c.beginPath(); c.arc(x,y,r,0,TAU); c.strokeStyle=color; c.lineWidth=w; c.stroke();
}
function oval(c,x,y,rx,ry,fill) {
  c.beginPath(); c.ellipse(x,y,rx,ry,0,0,TAU); c.fillStyle=fill; c.fill();
}
function glow(c,x,y,r,inner,outer='rgba(0,0,0,0)') {
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,inner);g.addColorStop(1,outer);
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function label(c,txt,x,y,size,color,serif=false) {
  c.textAlign='center';c.textBaseline='middle';
  c.font=(serif?'500 ':'600 ')+size+'px '+(serif?'Georgia, serif':'system-ui, sans-serif');
  c.fillStyle=color;c.fillText(txt,x,y);
}
function seal(c,x,y,r,color) {
  ring(c,x,y,r,color,1);
  for(let i=0;i<8;i++){
    const a=TAU*i/8;
    path(c,[[x+r*Math.cos(a),y+r*Math.sin(a)],[x+r*.48*Math.cos(a+.48),y+r*.48*Math.sin(a+.48)],[x+r*Math.cos(a+PI/4),y+r*Math.sin(a+PI/4)]],color);
  }
}
function candle(c,x,y,k) {
  c.save();c.translate(x,y);c.scale(k,k);
  oval(c,0,41,45,12,'#201810');oval(c,0,36,39,10,'#6d502e');oval(c,0,33,33,7,'#332c20');
  const g=c.createLinearGradient(-18,0,19,0);g.addColorStop(0,'#705a3f');g.addColorStop(.24,'#c7ab79');g.addColorStop(.62,'#dbc59c');g.addColorStop(1,'#886d4d');
  c.fillStyle=g;c.fillRect(-18,-31,36,63);oval(c,0,32,18,4,g);
  c.beginPath();c.moveTo(-18,-30);c.bezierCurveTo(-16,-19,-13,-33,-12,-12);c.bezierCurveTo(-9,-7,-7,-13,-7,-24);c.bezierCurveTo(-5,-33,1,-17,4,-28);c.lineTo(17,-30);c.lineTo(17,-34);c.closePath();c.fillStyle='#ddc49a';c.fill();
  oval(c,0,-32,18,5,'#bd9b67');oval(c,0,-32,10,2.4,'#54402f');path(c,[[0,-31],[1,-40]],'#33271b',null,2);c.restore();
}
function flame(c,x,y,k,t) {
  c.save();c.translate(x,y);c.scale(k,k);
  const a=Math.sin(t*.12+x)*2.1;
  glow(c,0,-52,65,'rgba(239,160,63,.23)');glow(c,0,-48,23,'rgba(255,172,65,.4)');
  c.beginPath();c.moveTo(1,-38);c.bezierCurveTo(-11,-43,-3,-56,3+a,-65);c.bezierCurveTo(2+a,-50,13,-46,1,-38);c.fillStyle='#ffc674';c.fill();
  oval(c,1,-44,3.8,7,'#fff0c1');c.restore();
}
function parchment(c) {
  c.save();c.translate(756,340);c.rotate(-.16);
  path(c,[[-85,-4],[42,-5],[57,169],[-87,171]],'#4e4232','#5a5138',1,true);
  path(c,[[-87,-6],[43,-8],[52,162],[-91,165]],'#645942','#8b7956',1,true);
  c.strokeStyle='#5e543e';c.lineWidth=1;
  for(let j=0;j<12;j++){c.beginPath();c.moveTo(-72,10+j*10);for(let i=0;i<9;i++)c.lineTo(-72+i*8,10+j*10+Math.sin(j*.7+i*2.7)*1.8);c.stroke();}
  seal(c,11,101,15,'#65563f');c.restore();
  c.save();c.translate(692,381);c.rotate(.52);
  path(c,[[0,2],[5,-42],[0,-110],[-9,-88],[-6,-83],[-12,-77],[-13,-62],[-9,-63],[-13,-51],[-10,-33],[-5,-38],[-5,-19]],'#776f52','#b2ac82',1,true);
  path(c,[[0,23],[0,-33],[-1,-95]],'#574f3b',null,1.8);
  for(let j=0;j<6;j++)path(c,[[0,-22-j*10],[-8,-31-j*10]],'#776f52',null,1);
  c.restore();
}
function desk(c) {
  const table=c.createLinearGradient(0,0,800,400);table.addColorStop(0,'#292a21');table.addColorStop(.42,'#102721');table.addColorStop(1,'#11231f');c.fillStyle=table;c.fillRect(0,0,800,480);
  let p=239113;
  const rand=()=>{p=(Math.imul(p,1664525)+1013904223)>>>0;return p/4294967296};
  for(let j=0;j<110;j++){
    const y=rand()*520-20;c.beginPath();c.moveTo(-30,y);
    c.bezierCurveTo(280,y+rand()*12-2,430,y-2,820,y+6);c.strokeStyle=j%3?'rgba(181,151,108,.045)':'rgba(0,0,0,.13)';c.lineWidth=1+rand()*1.5;c.stroke();
  }
  glow(c,76,108,208,'rgba(201,147,73,.21)');glow(c,718,56,114,'rgba(176,122,55,.15)');
  parchment(c);candle(c,73,125,1);candle(c,118,147,.67);candle(c,730,89,.75);
  const g=c.createRadialGradient(376,161,10,420,244,241);g.addColorStop(0,'#28463b');g.addColorStop(.72,'#18342d');g.addColorStop(1,'#102820');
  oval(c,400,240,203,203,'#0e201a');oval(c,400,235,201,201,g);
  for(const [r,col,w] of [[201,'#675d44',3],[197,'#967f52',1],[189,'#456050',1],[176,'#314e41',2],[103,'#4e6352',1],[95,'#374f43',1]]) ring(c,400,235,r,col,w);
  for(let i=0;i<120;i++){
    const a=i/120*TAU,r=i%5?192:186;
    path(c,[[400+Math.cos(a)*r,235+Math.sin(a)*r],[400+Math.cos(a)*196,235+Math.sin(a)*196]],i%5?'#5c6551':'#a48e62',null,i%5?1:1.6);
  }
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    path(c,[[400+Math.cos(a)*53,235+Math.sin(a)*53],[400+Math.cos(a)*184,235+Math.sin(a)*184]],'#3e5749',null,1);
  }
  for(const [x,y] of [[121,323],[651,144],[166,361],[670,258]])seal(c,x,y,6,'#757051');
  for(let i=0;i<95;i++){let x=rand()*800,y=rand()*480;c.fillStyle='rgba(222,212,162,.15)';c.fillRect(x,y,1,1);}
  c.strokeStyle='#52604d';c.lineWidth=1;c.strokeRect(12.5,12.5,775,455);
  for(const [x,y,dx,dy] of [[12,12,1,1],[788,12,-1,1],[12,468,1,-1],[788,468,-1,-1]])
    path(c,[[x,y+dy*25],[x+dx*5,y+dy*6],[x+dx*25,y]],'#a59a69',null,1.4);
}
let deskCanvas;
function drawDesk(c) {
  if(!deskCanvas){
    if(typeof OffscreenCanvas!=='undefined') deskCanvas=new OffscreenCanvas(800,480);
    else if(typeof document!=='undefined') {deskCanvas=document.createElement('canvas');deskCanvas.width=800;deskCanvas.height=480;}
    if(deskCanvas){const cache=deskCanvas.getContext('2d');if(cache)desk(cache);else deskCanvas=null;}
  }
  if(deskCanvas)c.drawImage(deskCanvas,0,0);else desk(c);
}
function sigil(c,i,color) {
  c.strokeStyle=color;c.fillStyle=color;c.lineWidth=3.1;c.lineCap='round';c.lineJoin='round';
  if(i===0){
    path(c,[[-20,-10],[-11,14],[12,14],[20,-10],[8,-1],[0,-18],[-8,-1],[-20,-10]],color,null,3);
    path(c,[[-10,19],[11,19]],color,null,2);oval(c,0,5,2,2,color);
  } else if(i===1){
    for(let j=0;j<3;j++){c.beginPath();c.moveTo(-19,12-j*10);c.bezierCurveTo(-5,22-j*10,3,-4-j*10,18,5-j*10);c.stroke();}
  } else if(i===2){
    c.beginPath();c.moveTo(1,-21);c.bezierCurveTo(3,-9,24,-2,14,12);c.bezierCurveTo(6,24,-13,22,-16,10);c.bezierCurveTo(-20,-2,-4,-10,1,-21);c.stroke();
    c.beginPath();c.moveTo(-3,13);c.bezierCurveTo(-6,7,1,3,2,-1);c.bezierCurveTo(5,4,10,12,3,15);c.stroke();
  } else {
    path(c,[[-12,19],[-6,8],[-1,0],[6,-10],[16,-20]],color,null,3);
    path(c,[[-7,10],[-17,3],[-9,2]],color,null,3);
    path(c,[[0,-1],[13,1],[17,-7]],color,null,3);
    path(c,[[6,-10],[3,-19],[-4,-20]],color,null,3);
  }
}
function tile(c,i,active,wrong) {
  const r=RUNE[i];c.save();c.translate(r.x,r.y);const bright=active?'#fff5ce':r.hue;
  if(active) glow(c,0,-1,100,'rgba(226,223,150,.30)');
  const pts=[[-49,-47],[48,-47],[65,-30],[65,29],[48,46],[-48,46],[-65,29],[-65,-30]];
  c.save();c.translate(0,4);path(c,pts,'#111a17','#0b1c17',2,true);c.restore();
  const g=c.createLinearGradient(0,-46,0,46);
  g.addColorStop(0,active?'#72876a':'#3e5348');g.addColorStop(.4,active?'#526f55':'#273d34');g.addColorStop(1,active?'#2f5446':'#182c25');
  path(c,pts,wrong?'#e69b8a':active?'#ffe9a8':'#827f61',g,active?3:1.7,true);
  c.save();c.scale(.93,.90);path(c,pts,active?'#f0d99f':'#697564',null,1,true);c.restore();
  if(active){for(const x of [-53,53])path(c,[[x,-7],[x+Math.sign(x)*4,0],[x,7]],'#fbe5a0',null,2);}
  for(const x of [-55,55])for(const y of [-27,27]){
    path(c,[[x,y-2],[x+2,y],[x,y+2],[x-2,y]],null,active?'#e1cf8b':'#7a8069',1,true);
  }
  c.save();c.translate(0,-7);c.scale(1.13,1.13);sigil(c,i,bright);c.restore();
  label(c,r.key+' '+(i+1),0,29,20,active?'#fffde5':'#e2e4cf');c.restore();
}

export function draw(c,s,options={}) {
  c.save();drawDesk(c);
  const time=options.reducedMotion?0:s.tick;
  flame(c,73,125,1,time);flame(c,118,147,.67,time);flame(c,730,89,.75,time);
  const active=litRune(s);
  for(let i=0;i<4;i++)tile(c,i,i===active,s.phase==='wrong' && s.lastRune===i);
  const mode=s.phase;
  const word=mode==='watch'?'Watch':mode==='repeat'?'Repeat':mode==='wrong'?'Again':mode==='correct'?'Sealed':'Time up';
  const col=mode==='wrong'?'#f5b5a4':mode==='correct'?'#e2d190':'#e4e6cf';
  if(mode==='correct' && !options.reducedMotion){
    const t=Math.max(0, s.tick-s.phaseStart-1)/13;
    for(let i=0;i<12;i++){
      const angle=i*TAU/12+PI/12,r=43+18*t;
      oval(c,400+Math.cos(angle)*r,235+Math.sin(angle)*r,1.5,1.5,'rgba(246,219,141,'+(1-t)+')');
    }
  }
  label(c,word,400,222,28,col,true);
  if(mode==='watch'||mode==='repeat') {
    const count=s.sequence.length,gap=13;
    const watchIndex=Math.floor((s.tick-1-s.phaseStart-LEAD)/tempo(s));
    for(let j=0;j<count;j++){
      const x=400+gap*(j-(count-1)/2);const filled=mode==='repeat'?j<s.cursor:j===watchIndex;
      path(c,[[x,242],[x+3.5,246],[x,250],[x-3.5,246]],'#9aa58d',filled?'#eae8b9':null,1.2,true);
    }
  }else label(c,mode==='correct'?'+'+s.delta:mode==='wrong'?'Replay':String(s.score),400,246,15,col);
  label(c,mode==='watch'&&active>=0?RUNE[active].name:'',400,267,16,'#e7e8d1');
  c.restore();
}

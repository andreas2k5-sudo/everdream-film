// The map and all movement use integer tile units. Drawing is the only browser-specific part.
const COLS = 23, ROWS = 13, UNIT = 1200, TILE = 32, LEFT = 32, TOP = 32;
const HALF = UNIT / 2, PLAYER_RADIUS = 212;
const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const VIEW = Math.PI * .48, REACH = UNIT * 3.35;
const ART = new WeakMap();
const index = (x, y) => y * COLS + x;
const cellX = id => id % COLS;
const cellY = id => Math.floor(id / COLS);
const centre = id => ({x: cellX(id) * UNIT + HALF, y: cellY(id) * UNIT + HALF});
const toX = x => LEFT + x * TILE / UNIT;
const toY = y => TOP + y * TILE / UNIT;
const length = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

function seedNumber(value) {
  let hash = 2166136261;
  for (const char of String(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}
function randomGenerator(seed) {
  let n = seed;
  return () => { n = (Math.imul(n,1664525) + 1013904223) >>> 0; return n / 4294967296; };
}
function walkable(map,x,y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS && map[index(x,y)] === 1;
}
function passages(map,from) {
  return STEPS.map(([dx,dy])=>[cellX(from)+dx,cellY(from)+dy]).filter(([x,y])=>walkable(map,x,y)).map(([x,y])=>index(x,y));
}
function reachability(map,from) {
  const previous = new Int16Array(map.length).fill(-1), distance = new Int16Array(map.length).fill(-1);
  const queue = [from]; distance[from]=0;
  for (let k=0;k<queue.length;k++) for (const next of passages(map,queue[k])) {
    if (distance[next]!==-1) continue;
    previous[next]=queue[k]; distance[next]=distance[queue[k]]+1; queue.push(next);
  }
  return {queue,distance,previous};
}
function cloister(x,y) {return x===1 || x===COLS-2 || y===1 || y===ROWS-2;}
function castle(random) {
  const map = new Uint8Array(COLS*ROWS);
  const stack = [index(1,1)]; map[stack[0]]=1;
  while (stack.length) {
    const here=stack[stack.length-1], x=cellX(here), y=cellY(here);
    const choices=STEPS.filter(([dx,dy])=>{
      const nx=x+2*dx, ny=y+2*dy;
      return nx>0 && nx<COLS-1 && ny>0 && ny<ROWS-1 && !map[index(nx,ny)];
    });
    if (!choices.length) {stack.pop();continue;}
    const [dx,dy]=choices[Math.floor(random()*choices.length)];
    const next=index(x+2*dx,y+2*dy); map[next]=1;map[index(x+dx,y+dy)]=1;stack.push(next);
  }
  // Open three galleries, with a choice of cover or a more exposed shortcut.
  for (const col of [3,9,15]) {
    const col0=col+(random()<.5?0:2), row0=1+2*Math.floor(random()*5);
    for (let x=col0;x<col0+3;x++) for (let y=row0;y<row0+3;y++) map[index(x,y)]=1;
  }
  const doors=[];
  for (let x=2;x<COLS-2;x++) for (let y=2;y<ROWS-2;y++) {
    if (!map[index(x,y)] && (x+y)%2===1) doors.push(index(x,y));
  }
  for (let j=0;j<Math.min(11,doors.length);j++) {
    const k=j+Math.floor(random()*(doors.length-j));[doors[j],doors[k]]=[doors[k],doors[j]];map[doors[j]]=1;
  }
  // The sheltered cloisters offer a longer, guaranteed route around the risky interior.
  for(let col=1;col<COLS-1;col++){map[index(col,1)]=1;map[index(col,ROWS-2)]=1;}
  for(let row=1;row<ROWS-1;row++){map[index(1,row)]=1;map[index(COLS-2,row)]=1;}
  return map;
}
function makeGuard(map,start,random,phase) {
  let routes=reachability(map,start);
  if(routes.queue.length<7) {
    // A disconnected interior nook is too small to patrol; use the nearest open gallery.
    const candidates=Array.from(map.keys()).filter(id=>map[id]).sort((a,b)=>length(centre(a),centre(start))-length(centre(b),centre(start)));
    for (const id of candidates) {routes=reachability(map,id);if(routes.queue.length>=7) break;}
  }
  const {queue,distance,previous}=routes;
  const ends=queue.filter(id=>distance[id]>=6 && distance[id]<=9 && cellX(id)>1 && cellX(id)<COLS-2);
  const last=ends[Math.floor(random()*ends.length)] ?? queue[queue.length-1];
  const path=[];
  for (let id=last;id!==-1;id=previous[id]) path.push(centre(id));
  path.reverse();
  const legTicks=21+Math.floor(random()*7);
  const guard={path,legTicks,offset:Math.floor(random()*2*(path.length-1)*legTicks),phase,x:0,y:0,angle:0};
  positionGuard(guard,0,true);return guard;
}
function positionGuard(guard,tick,initial=false) {
  const span=guard.path.length-1, count=span*2;
  const elapsed=tick+guard.offset, leg=Math.floor(elapsed/guard.legTicks)%count;
  const a=leg<span?leg:count-leg, b=leg<span?a+1:a-1;
  const p=guard.path[a],q=guard.path[b],alpha=(elapsed%guard.legTicks)/guard.legTicks;
  guard.x=Math.round(p.x+(q.x-p.x)*alpha);guard.y=Math.round(p.y+(q.y-p.y)*alpha);
  const target=Math.atan2(q.y-p.y,q.x-p.x);
  const change=Math.atan2(Math.sin(target-guard.angle),Math.cos(target-guard.angle));
  guard.angle=initial?target:guard.angle+Math.max(-.13,Math.min(.13,change));
}
export function create(seed) {
  const number=seedNumber(seed), random=randomGenerator(number), map=castle(random);
  const upper=random()<.5;
  const start=index(1,upper?1:11), exit=index(21,upper?11:1);
  const seals=[index(5+2*Math.floor(random()*2),upper?11:1),index(15+2*Math.floor(random()*2),upper?1:11)];
  const lanternMap=map.map((value,id)=>cloister(cellX(id),cellY(id))?0:value);
  const patrols=[index(5,5),index(11,7),index(17,5)].map((id,i)=>makeGuard(lanternMap,id,random,i));
  return {seed:number,map,lanternMap,start,exit,seals,found:0,guards:patrols,player:{...centre(start),face:0,moving:false},
    sightings:0,clearTicks:24,alertTick:-100,sealTick:-100,tick:0,finished:false};
}
function openForPlayer(s,x,y) {
  const loX=Math.floor((x-PLAYER_RADIUS)/UNIT), hiX=Math.floor((x+PLAYER_RADIUS)/UNIT);
  const loY=Math.floor((y-PLAYER_RADIUS)/UNIT), hiY=Math.floor((y+PLAYER_RADIUS)/UNIT);
  return walkable(s.map,loX,loY)&&walkable(s.map,hiX,loY)&&walkable(s.map,loX,hiY)&&walkable(s.map,hiX,hiY);
}
// Clip a ray on the first solid tile; identical boundaries for stealth decisions and lantern artwork.
function rayDistance(map,x,y,dx,dy,max) {
  let col=Math.floor(x/UNIT),row=Math.floor(y/UNIT);
  const sx=Math.sign(dx),sy=Math.sign(dy);
  const strideX=dx===0?Infinity:UNIT/Math.abs(dx),strideY=dy===0?Infinity:UNIT/Math.abs(dy);
  let crossX=dx===0?Infinity:((sx>0?(col+1)*UNIT:col*UNIT)-x)/dx;
  let crossY=dy===0?Infinity:((sy>0?(row+1)*UNIT:row*UNIT)-y)/dy;
  while (Math.min(crossX,crossY)<max) {
    const d=Math.min(crossX,crossY);
    if (crossX===crossY) {
      if (!walkable(map,col+sx,row)||!walkable(map,col,row+sy)) return d;
      col+=sx;row+=sy;crossX+=strideX;crossY+=strideY;
    } else if (crossX<crossY) {col+=sx;crossX+=strideX;} else {row+=sy;crossY+=strideY;}
    if (!walkable(map,col,row)) return d;
  }
  return max;
}
function spotted(s,guard) {
  const dx=s.player.x-guard.x,dy=s.player.y-guard.y,dist=Math.hypot(dx,dy);
  if (dist<1) return true;
  if (dist>REACH || (dist>UNIT*.43 && (dx*Math.cos(guard.angle)+dy*Math.sin(guard.angle))/dist<Math.cos(VIEW/2))) return false;
  return rayDistance(s.lanternMap,guard.x,guard.y,dx/dist,dy/dist,dist)>=dist;
}
export function step(s,mask,tick) {
  if (s.finished) return;
  s.tick=tick+1;
  const dx=Number(Boolean(mask&2))-Number(Boolean(mask&8)),dy=Number(Boolean(mask&4))-Number(Boolean(mask&1));
  const speed=dx&&dy?71:100,p=s.player;
  const beforeX=p.x,beforeY=p.y;
  if (dx&&openForPlayer(s,p.x+dx*speed,p.y)) p.x+=dx*speed;
  if (dy&&openForPlayer(s,p.x,p.y+dy*speed)) p.y+=dy*speed;
  p.moving=p.x!==beforeX||p.y!==beforeY;
  if (p.moving) p.face=Math.atan2(p.y-beforeY,p.x-beforeX);
  for (const guard of s.guards) positionGuard(guard,s.tick);
  const inShadow=cloister(Math.floor(p.x/UNIT),Math.floor(p.y/UNIT));
  if (!inShadow && s.guards.some(g=>spotted(s,g))) {
    if (s.clearTicks>=24) {s.sightings++;s.alertTick=s.tick;}
    s.clearTicks=0;
  } else s.clearTicks=Math.min(24,s.clearTicks+1);
  for (let i=0;i<s.seals.length;i++) if (!(s.found&(1<<i)) && length(p,centre(s.seals[i]))<UNIT*.53) {
    s.found|=1<<i;s.sealTick=s.tick;
  }
  if (s.found===3&&length(p,centre(s.exit))<UNIT*.48) s.finished=true;
}
export function result(s) {
  return s.finished?{score:Math.round(s.tick*1000/30)+s.sightings*5000,metric:s.sightings,clean:s.sightings===0}:null;
}
export function hud(s) {
  const count=Number(Boolean(s.found&1))+Number(Boolean(s.found&2));
  return `${count===2?'Owlery door open':`${count}/2 silver seals`} · ${s.sightings} ${s.sightings===1?'sighting':'sightings'}${s.tick-s.alertTick<36?' · Spotted! +5 s':''}`;
}

function path(c,points,fill,stroke,width=1) {
  c.beginPath();c.moveTo(...points[0]);for (let i=1;i<points.length;i++) c.lineTo(...points[i]);c.closePath();
  if (fill) {c.fillStyle=fill;c.fill();}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
}
function oval(c,x,y,rx,ry,fill) {
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=fill;c.fill();
}
function glow(c,x,y,r,colour) {
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,colour);g.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function pointArch(c,x,y) {
  c.beginPath();c.moveTo(x-6,y+8);c.lineTo(x-6,y-1);c.quadraticCurveTo(x-6,y-4,x,y-10);
  c.quadraticCurveTo(x+6,y-4,x+6,y-1);c.lineTo(x+6,y+8);c.closePath();c.fillStyle='#192e36';c.fill();c.strokeStyle='#77939a';c.lineWidth=.9;c.stroke();
  c.beginPath();c.moveTo(x,y-8);c.lineTo(x,y+7);c.moveTo(x-5,y+1);c.lineTo(x+5,y+1);c.strokeStyle='#536978';c.stroke();
}
function castlePainting(c,s,atlas) {
  const random=randomGenerator(s.seed^0xadec);
  const paper=c.createLinearGradient(0,0,800,480);paper.addColorStop(0,'#1b2b30');paper.addColorStop(.52,'#0c191e');paper.addColorStop(1,'#193231');
  c.fillStyle=paper;c.fillRect(0,0,800,480);
  for(let i=0;i<1200;i++){const x=random()*800,y=random()*480;c.fillStyle=i%2?'#ffffff0d':'#060d1290';c.fillRect(x,y,random()*2+.4,1);}
  c.strokeStyle='#516a62';c.lineWidth=1;c.strokeRect(LEFT-6.5,TOP-6.5,COLS*TILE+13,ROWS*TILE+13);
  const floors=['#415b5a','#435a59','#3c5454','#405958','#40595a'];
  const slabs=['#182a31','#192c32','#1c2d33','#1d3035'];
  for(let row=0;row<ROWS;row++) for(let col=0;col<COLS;col++) {
    const x=LEFT+col*TILE,y=TOP+row*TILE,id=index(col,row);
    if(s.map[id]){
      c.fillStyle=floors[Math.floor(random()*floors.length)];c.fillRect(x,y,TILE,TILE);
      if(atlas)c.drawImage(atlas,0,cloister(col,row)?256:0,256,256,x,y,TILE,TILE);
      if(cloister(col,row)){
        c.fillStyle='#192d5363';c.fillRect(x,y,TILE,TILE);
        c.strokeStyle='#b4cbe84a';c.lineWidth=1;c.beginPath();
        if(col===1||col===COLS-2){const bx=x+(col===1?4:28);c.moveTo(bx,y+3);c.lineTo(bx,y+29);}
        if(row===1||row===ROWS-2){const by=y+(row===1?4:28);c.moveTo(x+3,by);c.lineTo(x+29,by);}
        c.stroke();
      }
      c.strokeStyle='#12262d70';c.lineWidth=1;c.strokeRect(x+.5,y+.5,TILE-1,TILE-1);
      c.beginPath();c.moveTo(x,y+15);c.lineTo(x+TILE,y+15);const crack=x+7+random()*17;
      c.moveTo(crack,y+15);c.lineTo(crack+(random()-.5)*8,y+TILE);c.stroke();
      c.fillStyle='#c1d5c51a';c.fillRect(x+2,y+2,TILE-4,.7);
      for(let k=0;k<5;k++) {c.fillStyle=k%2?'#dce4ca13':'#0b161b25';c.fillRect(x+random()*30,y+random()*30,1+random()*2,1);}
      if(!walkable(s.map,col,row-1)){const sh=c.createLinearGradient(0,y,0,y+11);sh.addColorStop(0,'#0610169c');sh.addColorStop(1,'#06101600');c.fillStyle=sh;c.fillRect(x,y,TILE,11);}
      if(!walkable(s.map,col-1,row)){c.fillStyle='#08191b40';c.fillRect(x,y,4,TILE);}
      if((col*3+row)%23===2){c.strokeStyle='#9bb49a37';c.lineWidth=.8;c.beginPath();c.arc(x+16,y+16,8,0,Math.PI*2);c.stroke();path(c,[[x+16,y+6],[x+23,y+16],[x+16,y+26],[x+9,y+16]],null,'#9bb49a37',.8);}
    }else{
      c.fillStyle=slabs[Math.floor(random()*slabs.length)];c.fillRect(x,y,TILE,TILE);
      if(atlas){c.save();c.globalAlpha=.73;c.drawImage(atlas,256,0,256,256,x,y,TILE,TILE);c.restore()}
      c.strokeStyle='#101e23';c.lineWidth=1;c.strokeRect(x+.5,y+.5,TILE-1,TILE-1);
      c.fillStyle='#9eb3a018';c.fillRect(x+2,y+2,TILE-4,1);
      if(walkable(s.map,col,row+1)){
        c.fillStyle='#0a1a1e';c.fillRect(x,y+23,TILE,9);c.fillStyle='#657875';c.fillRect(x,y+21,TILE,2);c.fillStyle='#2e4547';c.fillRect(x,y+25,TILE,2);
      }
      if(walkable(s.map,col,row-1)){c.fillStyle='#657572';c.fillRect(x,y,TILE,2);}
      if(walkable(s.map,col+1,row)){c.fillStyle='#485d60';c.fillRect(x+29,y,3,TILE);}
      if(walkable(s.map,col-1,row)){c.fillStyle='#374d51';c.fillRect(x,y,2,TILE);}
      if(row===0&&col%4===2){pointArch(c,x+16,y+15);}
      else if (col%6===3 && row%3===0 && walkable(s.map,col,row+1)) {
        c.fillStyle='#19282d';c.fillRect(x+4,y+2,24,17);
        c.strokeStyle='#756f62';c.lineWidth=1;c.strokeRect(x+4.5,y+2.5,23,16);
        for (let b=0;b<8;b++) {
          const h=7+Math.floor(random()*7);c.fillStyle=['#7b6762','#5a7167','#70674f','#65575c'][Math.floor(random()*4)];
          c.fillRect(x+6+2.5*b,y+17-h,2,h);
        }
        c.fillStyle='#938575';c.fillRect(x+4,y+17,24,2);
      }
      else if((col*5+row)%13===0 && walkable(s.map,col,row+1)){
        c.fillStyle='#57484c';c.fillRect(x+11,y+3,10,3);path(c,[[x+12,y+5],[x+20,y+5],[x+20,y+16],[x+16,y+19],[x+12,y+16]],'#42635a','#6e8070',.7);
      }else if(random()<.18){c.strokeStyle='#53636657';c.beginPath();c.moveTo(x+4,y+1);c.lineTo(x+14,y+12);c.lineTo(x+12,y+15);c.stroke();}
    }
  }
  // Moonlight from the clerestory falls across walkable stone, stopping at masonry.
  c.save();c.beginPath();
  for(let id=0;id<s.map.length;id++) if(s.map[id]) c.rect(LEFT+cellX(id)*TILE,TOP+cellY(id)*TILE,TILE,TILE);
  c.clip();
  for(let col=2;col<COLS;col+=4) {
    const x=LEFT+col*TILE+16,y=TOP+24;
    const beam=c.createLinearGradient(x,y,x+64,y+178);beam.addColorStop(0,'#c7e9ef45');beam.addColorStop(.58,'#b3cbd212');beam.addColorStop(1,'#93b7c300');
    path(c,[[x-5,y],[x+5,y],[x+83,y+178],[x+39,y+178]],beam);
  }
  c.restore();
  for(let col=3;col<COLS-2;col+=5) {
    const eligible=[];
    for (let row=2;row<ROWS-2;row++) if(!walkable(s.map,col,row)&&walkable(s.map,col,row+1)) eligible.push(row);
    if(!eligible.length)continue;
    const row=eligible[Math.floor(random()*eligible.length)],x=LEFT+col*TILE+16,y=TOP+row*TILE+24;
    glow(c,x,y,29,'#dd9e4b45');
    c.fillStyle='#845e43';c.fillRect(x-4,y,8,2);c.fillRect(x-1,y,2,4);
    for(let candle=0;candle<3;candle++) {const xx=x-3+candle*3,yy=y-2-(candle===1?2:0);c.fillStyle='#cbb88a';c.fillRect(xx-1,yy,2,y-yy);oval(c,xx,yy-1,1.3,2,'#ffd899');}
  }
  const a=centre(s.start),sx=toX(a.x),sy=toY(a.y);c.strokeStyle='#c4bab26e';c.lineWidth=1;
  for(let n=0;n<3;n++) {c.strokeRect(sx-11+n*2,sy-10+n*4,22-n*4,3);}
  for(const [x,y,xd,yd] of [[LEFT-8,TOP-8,-1,-1],[LEFT+COLS*TILE+8,TOP-8,1,-1],[LEFT-8,TOP+ROWS*TILE+8,-1,1],[LEFT+COLS*TILE+8,TOP+ROWS*TILE+8,1,1]]){
    path(c,[[x,y-4],[x+4,y],[x,y+4],[x-4,y]],'#a1a78c');c.fillStyle='#7d927e';c.fillRect(x+(xd<0?-14:5),y,9,1);c.fillRect(x,y+(yd<0?-14:5),1,9);
  }
}
function staticArt(c,s,atlas) {
  const cached=ART.get(s);let surface=cached?.surface;
  if(!surface||cached.atlas!==atlas){
    const doc=c.canvas?.ownerDocument;
    if(doc) surface=doc.createElement('canvas');else if(typeof OffscreenCanvas!=='undefined') surface=new OffscreenCanvas(800,480);
    if(!surface){castlePainting(c,s,atlas);return;}
    surface.width=800;surface.height=480;const paint=surface.getContext('2d');
    if(!paint){castlePainting(c,s,atlas);return;}
    castlePainting(paint,s,atlas);ART.set(s,{surface,atlas});
  }
  c.drawImage(surface,0,0,800,480);
}
function drawExit(c,s,atlas) {
  const goal=centre(s.exit),x=toX(goal.x),y=toY(goal.y),open=s.found===3;
  glow(c,x,y,open?32:22,open?'#89ffcf80':'#82b99d45');
  c.save();c.translate(x,y);
  c.beginPath();c.moveTo(-11,12);c.lineTo(-11,-1);c.quadraticCurveTo(-11,-8,0,-15);c.quadraticCurveTo(11,-8,11,-1);c.lineTo(11,12);c.closePath();c.fillStyle=open?'#184c43':'#203d3d';c.fill();c.strokeStyle=open?'#aaf4ce':'#83bca6';c.lineWidth=2;c.stroke();
  if(atlas&&!open)c.drawImage(atlas,256,256,256,256,-10,-12,20,23);
  if(open){path(c,[[-6,0],[0,-7],[6,0],[2,0],[2,6],[-2,6],[-2,0]],'#c5ffe1');}
  else {c.strokeStyle='#b4c7b2';c.lineWidth=1.5;c.beginPath();c.arc(0,-1,3.2,Math.PI,0);c.lineTo(3.2,2);c.stroke();c.fillStyle='#b4c7b2';c.fillRect(-4,1,8,6);}
  c.restore();
}
function drawSeal(c,x,y,phase,tick) {
  const bob=Math.sin(tick/22+phase)*1.3;
  glow(c,x,y,22,'#bbecd955');c.save();c.translate(x,y+bob);
  path(c,[[0,-10],[8,-3],[6,6],[0,11],[-6,6],[-8,-3]],'#b2c7c1','#e9faf0',1.5);
  path(c,[[0,-7],[4,-1],[0,7],[-4,-1]],'#37615e','#648e83',1);
  c.fillStyle='#e6feee';c.fillRect(-1,-4,2,6);c.restore();
}
function cone(c,s,g) {
  const x=toX(g.x),y=toY(g.y),range=REACH*TILE/UNIT;
  const light=c.createRadialGradient(x,y,2,x,y,range);light.addColorStop(0,'#fccb717a');light.addColorStop(.76,'#ecc07857');light.addColorStop(1,'#efc58130');
  c.beginPath();c.moveTo(x,y);
  for(let k=0;k<=34;k++){
    const theta=g.angle-VIEW/2+VIEW*k/34,dx=Math.cos(theta),dy=Math.sin(theta),distance=rayDistance(s.lanternMap,g.x,g.y,dx,dy,REACH)*TILE/UNIT;
    c.lineTo(x+dx*distance,y+dy*distance);
  }
  c.closePath();c.fillStyle=light;c.fill();c.strokeStyle='#e0b77355';c.lineWidth=.7;c.stroke();
}
function figure(c,x,y,player,angle,moving,tick) {
  const sway=moving?Math.sin(tick*.43):0;
  c.save();c.translate(x,y);oval(c,1,3,10,6,'#08151d76');c.rotate(angle+Math.PI/2);c.scale(player?1.12:1.04,player?1.12:1.04);
  c.lineCap='round';c.lineJoin='round';
  oval(c,-3,6+sway,2,3.4,'#101d24');oval(c,3,6-sway,2,3.4,'#101d24');
  if(player){
    path(c,[[-5,-4],[4,-4],[6,1],[8,9],[1,8],[-6,10],[-5,4],[-8,4]],'#316a59','#152e30',1.1);
    path(c,[[-3,0],[-1,8],[4,7],[2,-1]],'#4d8470');
    path(c,[[-6,7],[-7,10],[-1,9],[3,8],[8,10],[7,7],[2,6]],'#ced6b7');
    oval(c,0,-4,5.6,6.6,'#a78357');oval(c,-.4,-5.7,5.3,5,'#e1c284');
    path(c,[[-5,-6],[-1,-10],[4,-8],[6,-4],[5,4],[2,5],[2,0],[-1,2],[-4,3]],'#d7b979');
    path(c,[[-4,-6],[0,-9],[3,-7],[-1,-7],[-3,-4]],'#f5dfa4');
    c.beginPath();c.moveTo(6,1);c.lineTo(9,-7);c.strokeStyle='#cdb78d';c.lineWidth=1;c.stroke();
  }else{
    path(c,[[-6,-4],[4,-4],[7,2],[9,9],[-8,9],[-6,2]],'#4a3e45','#241e2a',1);
    path(c,[[-5,-1],[-1,1],[5,7],[7,9],[3,9]],'#94745d');
    oval(c,0,-4,5.4,6.1,'#6b5c58');path(c,[[-5,-3],[-4,-8],[0,-11],[5,-6],[4,-2],[0,-4]],'#8f8271','#493e3a',.7);
    c.fillStyle='#9f8c72';c.fillRect(5,-3,2,7);glow(c,7,-5,9,'#ffd688cf');
    c.fillStyle='#ffdc96';c.fillRect(5,-7,4,5);c.strokeStyle='#a9824c';c.lineWidth=.8;c.strokeRect(4.5,-7.5,5,6);
  }
  c.restore();
}
export function draw(c,s,options={}) {
  const atlas=options.backdrop?.naturalWidth?options.backdrop:null;
  c.save();staticArt(c,s,atlas);drawExit(c,s,atlas);
  s.seals.forEach((id,i)=>{if(!(s.found&(1<<i))){const p=centre(id);drawSeal(c,toX(p.x),toY(p.y),i*2,s.tick);}});
  for(const g of s.guards) cone(c,s,g);
  for(const g of s.guards) figure(c,toX(g.x),toY(g.y),false,g.angle,true,s.tick+g.phase*6);
  const p=s.player,px=toX(p.x),py=toY(p.y),seen=s.tick-s.alertTick<25;
  glow(c,px,py,19,seen?'#ffc18a4d':'#b2e3be4d');c.beginPath();c.arc(px,py,12.5,0,Math.PI*2);c.lineWidth=1.6;c.strokeStyle=seen?'#ffc38b':'#bbf6d2';c.stroke();
  figure(c,px,py,true,p.face,p.moving,s.tick);
  if(seen){const offset=(s.tick-s.alertTick)/25*6;c.font='bold 14px sans-serif';c.fillStyle='#ffe2a9';c.textAlign='center';c.fillText('+5 s',px,py-15-offset);}
  c.restore();
}

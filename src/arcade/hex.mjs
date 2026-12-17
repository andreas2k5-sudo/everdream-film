// Fixed 30 Hz simulation shared by the client and the ranked replay validator.
const LEFT=28, RIGHT=772, TOP=49, SHIELD=422, R=7, LIMIT=2700, TAU=2*Math.PI;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const HALLS=[
  {name:'The Cloister',rows:['.###.','#####'],pitch:108},
  {name:'The Reliquary',rows:['.####.','##..##','.####.'],pitch:98},
  {name:'The Looking Glass',rows:['.##.##.','#.###.#','.#####.'],pitch:88}
];
const GLASS=[
  ['#13453e','#268774','#94e3bb'],['#173e58','#397ba4','#a8e1ee'],
  ['#58331e','#ba7e39','#f6d594'],['#4c3057','#976d9b','#e2bedf']
];
function hash(seed){
  let n=2166136261;
  for(const ch of String(seed))n=Math.imul(n^ch.charCodeAt(0),16777619);
  return n>>>0;
}
function makeBricks(seed,stage){
  const design=HALLS[stage], salt=hash(seed+'|'+stage),bricks=[];
  const shift=((salt>>>8)%5-2)*11;
  for(const [row,pattern] of design.rows.entries()){
    const bits=salt&1?[...pattern].reverse().join(''):pattern;
    for(let col=0;col<bits.length;col++){
      if(bits[col]!== '#')continue;
      const w=design.pitch-7;
      bricks.push({x:400+(col-(bits.length-1)/2)*design.pitch-w/2+shift,y:70+row*40,
        w,h:31,color:(row+col+((salt>>>4)%4))%4,cut:(salt+row+col)%3,hp:1,reinforced:false,lastHit:-300});
    }
  }
  if(stage>0){const etched=bricks[(salt>>>16)%bricks.length]; etched.hp=2;etched.reinforced=true}
  return bricks;
}
export function create(seed){
  return {seed,stage:0,cleared:0,bricks:makeBricks(seed,0),tick:0,paddle:400,paddleV:0,
    x:400,y:SHIELD-14,vx:0,vy:0,phase:'serve',readyAt:0,moveTicks:0,previous:0,
    lives:3,score:0,combo:0,charge:0,nova:false,shattered:0,lastStrike:0,
    event:'',eventAt:-1000,effects:[],trail:[],done:false};
}
function width(s){return 142-s.stage*8}
function resetBall(s,wait){
  s.phase='serve';s.readyAt=s.tick+wait;s.moveTicks=0;s.nova=false;
  s.x=s.paddle;s.y=SHIELD-14;s.vx=0;s.vy=0;s.trail.length=0;s.combo=0;
}
function launch(s){
  const scatter=((hash(s.seed+'serve'+s.stage+s.lives)%201)-100)/100;
  const angle=clamp(s.paddleV*.058+scatter*.27,-.88,.88),speed=13+s.stage;
  s.vx=Math.sin(angle)*speed;s.vy=-Math.cos(angle)*speed;s.phase='play';s.lastStrike=s.tick;
}
function event(s,text){s.event=text;s.eventAt=s.tick}
function effect(s,x,y,tone,kind){
  s.effects.push({x,y,tone,kind,at:s.tick});
  if(s.effects.length>16)s.effects.shift();
}
function damage(s,b){
  b.hp--;b.lastHit=s.tick;s.lastStrike=s.tick;
  effect(s,b.x+b.w/2,b.y+b.h/2,b.color,b.hp?'chip':'shard');
  if(b.hp)return;
  s.shattered++;s.combo++;s.charge=Math.min(4,s.charge+1);
  s.score+=100+25*(Math.min(6,s.combo)-1)+s.stage*20;
  if(s.combo>1)event(s,'Chain ×'+s.combo);
}
function strike(s,b){
  damage(s,b);
  if(s.nova){
    s.nova=false;const x=b.x+b.w/2,y=b.y+b.h/2;
    effect(s,x,y,2,'nova');
    for(const n of s.bricks){
      if(n!==b&&n.hp&&Math.hypot(n.x+n.w/2-x,n.y+n.h/2-y)<136)damage(s,n);
    }
    event(s,'Nova');
  }
  if(s.bricks.some(n=>n.hp))return;
  s.cleared++;
  if(s.cleared===HALLS.length){
    s.done=true;s.phase='won';
    s.score+=s.lives*125+Math.max(0,Math.floor((LIMIT-s.tick)/30))*7;
  }else{
    s.stage++;s.bricks=makeBricks(s.seed,s.stage);resetBall(s,13);event(s,HALLS[s.stage].name);
  }
}
function rebound(s){
  const impact=clamp((s.x-s.paddle)/(width(s)/2+R),-1,1);
  let angle=clamp(impact*1.13+s.paddleV*.022,-1.15,1.15);
  // A nearly centred return assists toward the nearest intact pane. The player
  // can still choose wider angles by catching with an edge of the shield.
  if(Math.abs(impact)<.36||s.tick-s.lastStrike>200){
    let target=null,dist=Infinity;
    for(const b of s.bricks){if(b.hp){const d=Math.abs(b.x+b.w/2-s.x);if(d<dist){dist=d;target=b}}}
    if(target)angle=clamp(Math.atan2(target.x+target.w/2-s.x,SHIELD-target.y-target.h),-1.11,1.11);
  }
  const speed=13+s.stage*1.25;
  s.vx=Math.sin(angle)*speed;s.vy=-Math.cos(angle)*speed;s.y=SHIELD-R-1;s.combo=0;
  effect(s,s.x,SHIELD,0,'catch');
}
function fly(s){
  const px=s.x,py=s.y;s.x+=s.vx/3;s.y+=s.vy/3;
  if(s.x<LEFT+R){s.x=LEFT+R;s.vx=Math.abs(s.vx)}else if(s.x>RIGHT-R){s.x=RIGHT-R;s.vx=-Math.abs(s.vx)}
  if(s.y<TOP+R){s.y=TOP+R;s.vy=Math.abs(s.vy)}
  if(s.vy>0&&py+R<=SHIELD&&s.y+R>=SHIELD&&Math.abs(s.x-s.paddle)<width(s)/2+R){rebound(s);return}
  if(s.y>480+R){
    s.lives--;if(!s.lives){s.done=true;s.phase='lost'}else{resetBall(s,14);event(s,'Ward broken')}
    return;
  }
  for(const b of s.bricks){
    if(!b.hp||s.x<b.x-R||s.x>b.x+b.w+R||s.y<b.y-R||s.y>b.y+b.h+R)continue;
    if(px<=b.x-R&&s.vx>0){s.x=b.x-R-.05;s.vx=-s.vx}
    else if(px>=b.x+b.w+R&&s.vx<0){s.x=b.x+b.w+R+.05;s.vx=-s.vx}
    else if(s.vy>0){s.y=b.y-R-.05;s.vy=-s.vy}
    else{s.y=b.y+b.h+R+.05;s.vy=-s.vy}
    strike(s,b);return;
  }
}
export function step(s,mask,tick){
  if(s.done)return;
  s.tick=tick+1;const dir=Number(!!(mask&2))-Number(!!(mask&8)),press=(mask&1)&&!(s.previous&1);s.previous=mask;
  s.paddleV=dir?clamp(s.paddleV+dir*3.1,-13,13):s.paddleV*.53;
  s.paddle=clamp(s.paddle+s.paddleV,LEFT+width(s)/2,RIGHT-width(s)/2);
  if(s.phase==='serve'){
    s.x=s.paddle;s.y=SHIELD-14;if(dir)s.moveTicks++;
    if(s.tick>=s.readyAt&&(press||s.moveTicks>=10))launch(s);
  }else if(s.phase==='play'){
    if(press&&s.charge===4&&!s.nova){s.charge=0;s.nova=true;event(s,'Nova armed')}
    s.trail.push({x:s.x,y:s.y});if(s.trail.length>8)s.trail.shift();
    for(let i=0;i<3&&s.phase==='play';i++)fly(s);
  }
  if(s.tick>=LIMIT&&!s.done){s.done=true;s.phase='time'}
}
export function result(s){return s.done?{score:s.score,metric:s.cleared,clean:s.cleared===3&&s.lives===3}:null}
export function hud(s){
  return 'Chamber '+(s.stage+1)+'/3 · '+Math.max(0,Math.ceil((LIMIT-s.tick)/30))+' s · '+s.lives+' lives · '+s.score+' pts';
}
function line(c,points,stroke,width=1,fill=null,close=false){
  c.beginPath();c.moveTo(...points[0]);for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  if(close||fill)c.closePath();if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
}
function orb(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
}
function aura(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function metal(c,y1,y2){
  const g=c.createLinearGradient(0,y1,0,y2);g.addColorStop(0,'#fbedd0');g.addColorStop(.24,'#95ae9d');g.addColorStop(.43,'#34564d');
  g.addColorStop(.74,'#b3c5a9');g.addColorStop(1,'#61543c');return g;
}
function text(c,value,x,y,size,color,align='center',serif=false){
  c.textAlign=align;c.textBaseline='middle';c.font=(serif?'500 ':'600 ')+size+'px '+(serif?'Georgia, serif':'system-ui,sans-serif');
  c.fillStyle=color;c.fillText(value,x,y);
}
function backdrop(c,img){
  if(img&&img.complete!==false&&(img.naturalWidth||img.width)>0){
    c.drawImage(img,0,0,800,480);c.fillStyle='#06110fd1';c.globalAlpha=.48;c.fillRect(0,0,800,480);c.globalAlpha=1;
  }else{
    const g=c.createLinearGradient(0,0,800,480);g.addColorStop(0,'#233c38');g.addColorStop(.55,'#0b2025');g.addColorStop(1,'#313b37');c.fillStyle=g;c.fillRect(0,0,800,480);
    for(let i=0;i<7;i++){
      const x=67+i*111;c.beginPath();c.moveTo(x-44,375);c.lineTo(x-44,192);c.quadraticCurveTo(x-41,130,x,100);
      c.quadraticCurveTo(x+41,130,x+44,192);c.lineTo(x+44,375);c.closePath();c.fillStyle='#0d252be6';c.fill();c.strokeStyle='#7b84704a';c.lineWidth=3;c.stroke();
      line(c,[[x,103],[x,374]],'#7b84702e',1);
    }
    for(const x of [49,751]){aura(c,x,250,65,'#efaa4559');orb(c,x,250,3,'#f9d99b')}
  }
  const frame=metal(c,41,461);c.strokeStyle='#071614cc';c.lineWidth=7;c.strokeRect(LEFT-1,TOP-1,RIGHT-LEFT+2,395);
  c.strokeStyle=frame;c.lineWidth=1.4;c.strokeRect(LEFT-2,TOP-2,RIGHT-LEFT+4,397);
  for(const x of [LEFT,RIGHT])for(const y of [TOP,445])line(c,[[x-5,y],[x,y-6],[x+5,y],[x,y+6]],'#d2b88a',1,'#38645a',true);
  c.fillStyle='#071713e0';c.fillRect(0,0,800,41);c.fillRect(0,448,800,32);
}
function pane(c,b,tick){
  const [ink,mid,bright]=GLASS[b.color],x=b.x,y=b.y,w=b.w,h=b.h;
  const g=c.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,bright);g.addColorStop(.36,mid);g.addColorStop(.68,ink);g.addColorStop(1,mid);
  const corners=[[x+6,y],[x+w-6,y],[x+w,y+6],[x+w,y+h-5],[x+w-6,y+h],[x+5,y+h],[x,y+h-5],[x,y+6]];
  line(c,corners,'#081b1a',4,'#102521',true);line(c,corners,'#c2af83',1.25,g,true);
  const cx=x+w*(.44+b.cut*.06),cy=y+h*.5;
  for(const [dx,dy] of [[5,2],[w-5,2],[w-5,h-2],[5,h-2]])line(c,[[x+dx,y+dy],[cx,cy]],'#0d2928bb',1.8);
  line(c,[[cx-9,cy],[cx,cy-7],[cx+9,cy],[cx,cy+7]],'#d9d3a9',1.2,bright,true);
  line(c,[[x+6,y+4],[x+w*.37,y+4],[x+w*.25,y+10],[x+8,y+12]],null,1,'#ffffff3d');
  if(b.reinforced){line(c,[[cx-17,cy],[cx,cy-12],[cx+17,cy],[cx,cy+12]],'#eec77e',2,null,true);
    if(b.hp===1)line(c,[[x+w*.3,y],[cx-5,cy-2],[cx+4,cy+1],[x+w*.64,y+h]],'#e3f7de',1.8)}
  if(tick-b.lastHit<7){c.fillStyle='#ffecaf52';c.fillRect(x+4,y+3,w-8,h-6)}
}
function drawShield(c,s){
  const x=s.paddle,y=SHIELD,w=width(s)/2,g=metal(c,y-3,y+17);
  c.beginPath();c.moveTo(x-w,y-2);c.quadraticCurveTo(x-w*.8,y+5,x-8,y+3);
  c.lineTo(x,y-2);c.lineTo(x+8,y+3);c.quadraticCurveTo(x+w*.8,y+5,x+w,y-2);
  c.quadraticCurveTo(x+w*.73,y+19,x+12,y+13);c.lineTo(x,y+21);c.lineTo(x-12,y+13);
  c.quadraticCurveTo(x-w*.73,y+19,x-w,y-2);c.closePath();c.fillStyle=g;c.fill();c.strokeStyle='#efe2b2';c.lineWidth=1.4;c.stroke();
  line(c,[[x-w+8,y+3],[x-12,y+7],[x,y+16],[x+12,y+7],[x+w-8,y+3]],s.nova?'#ffcf6a':'#64c8a9',2);
  line(c,[[x-6,y+7],[x,y+2],[x+6,y+7],[x,y+13]],'#ead39b',1,s.nova?'#ffce60':'#3eae90',true);
}
function drawFx(c,s){
  for(const e of s.effects){
    const t=s.tick-e.at;if(t>16)continue;
    const color=GLASS[e.tone][2];c.save();c.globalAlpha=1-t/17;
    if(e.kind==='nova'||e.kind==='catch'){
      c.strokeStyle=color;c.lineWidth=e.kind==='nova'?3:1.5;c.beginPath();c.ellipse(e.x,e.y,5+t*(e.kind==='nova'?6:2),4+t*(e.kind==='nova'?4:.5),0,0,TAU);c.stroke();
    }else{
      for(let j=0;j<7;j++){
        const a=j*TAU/7+e.x*.01,xx=e.x+Math.cos(a)*t*2.7,yy=e.y+Math.sin(a)*t*1.9+t*t*.055;
        line(c,[[xx-2,yy-3],[xx+4,yy],[xx-2,yy+3]],null,1,color);
      }
    }
    c.restore();
  }
}
export function draw(c,s,options={}){
  c.save();backdrop(c,options.backdrop);
  text(c,HALLS[s.stage].name,34,21,24,'#f1e7c8','left',true);
  text(c,Math.max(0,Math.ceil((LIMIT-s.tick)/30))+' s',400,22,22,'#d7e3cf');
  text(c,s.score.toLocaleString('en-GB')+' pts',765,22,23,'#f0e2b9','right',true);
  for(const b of s.bricks)if(b.hp)pane(c,b,s.tick);
  if(!options.reducedMotion){
    drawFx(c,s);
    s.trail.forEach((v,i)=>{c.globalAlpha=(i+1)/15;orb(c,v.x,v.y,2+i*.55,s.nova?'#ffc571':'#a0ead7')});c.globalAlpha=1;
  }
  drawShield(c,s);
  if(s.phase==='play'||s.phase==='serve'){
    aura(c,s.x,s.y,s.nova?29:19,s.nova?'#ffb44ccd':'#7debd1b8');
    orb(c,s.x,s.y,R+1,s.nova?'#f0bd5a':'#91dbbc');orb(c,s.x-.7,s.y-1,R-2.6,'#fff8dd');orb(c,s.x-2.4,s.y-2.8,1.6,'#ffffff');
  }
  text(c,'◆'.repeat(s.lives)+'◇'.repeat(3-s.lives),32,463,18,'#d9b981','left');
  const prompt=s.phase==='serve'?'↑  Launch':s.nova?'Nova armed':s.charge>=4?'↑  Arm Nova':s.tick-s.eventAt<34?s.event:'Chamber '+(s.stage+1)+' / 3';
  text(c,prompt,400,464,19,'#e1e8cf');text(c,'NOVA  '+s.charge+'/4',766,463,17,'#d5c9a4','right');
  c.restore();
}

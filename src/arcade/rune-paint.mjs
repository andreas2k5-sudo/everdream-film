// Fixed 800 × 480 world coordinates match the game's pointer conversion.
const TAU=Math.PI*2,CX=400,CY=240;
const stones=[
  {x:400,y:84,ink:'#173e34',tone:'#4e9070',edge:'#bdedbb',light:'#ebffbf',key:'↑  1',shape:[[-72,-16],[-50,-43],[-8,-53],[34,-49],[67,-29],[78,-5],[62,21],[14,42],[-41,37],[-72,18]]},
  {x:607,y:240,ink:'#143c52',tone:'#468498',edge:'#a1dce9',light:'#e5ffff',key:'→  2',shape:[[-72,-8],[-59,-31],[-30,-50],[10,-57],[47,-43],[67,-22],[77,-1],[57,24],[19,41],[-28,40],[-63,22]]},
  {x:400,y:380,ink:'#5d3025',tone:'#ba7544',edge:'#ffcd8b',light:'#fff4ca',key:'↓  3',shape:[[-71,3],[-46,-29],[-12,-54],[7,-62],[31,-41],[65,-14],[74,8],[37,35],[-13,44],[-52,31]]},
  {x:193,y:240,ink:'#392c48',tone:'#81678b',edge:'#dfbfdf',light:'#ffeaff',key:'←  4',shape:[[-82,-1],[-56,-24],[-29,-42],[6,-54],[44,-44],[70,-26],[79,-9],[56,20],[23,40],[-19,39],[-58,22]]}
];
export function hit(x,y){
  const i=stones.findIndex(p=>Math.abs(x-p.x)<=87&&y>=p.y-64&&y<=p.y+66);
  return i<0?0:1<<i;
}
function polygon(c,points,stroke,fill,width=1,close=true){
  c.beginPath();c.moveTo(...points[0]);for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
  if(close)c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
}
function circle(c,x,y,r,stroke,width=1,fill=null){
  c.beginPath();c.arc(x,y,r,0,TAU);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
}
function gradient(c,x1,y1,x2,y2,stops){
  const g=c.createLinearGradient(x1,y1,x2,y2);for(const [at,color] of stops)g.addColorStop(at,color);return g;
}
function aura(c,x,y,r,shade){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,shade);g.addColorStop(1,'transparent');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function metal(c,l,t,r,b){
  return gradient(c,l,t,r,b,[[0,'#4e4934'],[.16,'#e1cf9d'],[.28,'#857350'],[.52,'#443a2b'],[.78,'#b4a07a'],[1,'#e6d9ac']]);
}
function label(c,txt,x,y,size,color,align='center',serif=false){
  c.font=(serif?'500 ':'600 ')+size+'px '+(serif?'Georgia, serif':'system-ui,sans-serif');
  c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.fillText(txt,x,y);
}
function back(c,img){
  if(img){
    const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,z=Math.max(800/w,480/h);
    c.drawImage(img,(800-w*z)/2,(480-h*z)/2,w*z,h*z);c.fillStyle='#06161038';c.fillRect(0,0,800,480);
  }else{
    c.fillStyle=gradient(c,0,0,790,480,[[0,'#24392f'],[.36,'#0d2322'],[.72,'#18302b'],[1,'#3b362a']]);c.fillRect(0,0,800,480);
    aura(c,86,62,240,'#ab975e43');aura(c,640,420,206,'#248a6d45');
    for(let i=0;i<31;i++){
      const y=i*29-371;c.beginPath();c.moveTo(-20,y+190);c.bezierCurveTo(120,y+86,140,y+185,235,y+106);
      c.bezierCurveTo(350,y+24,350,y+62,453,y+12);c.bezierCurveTo(546,y-65,690,y-30,830,y-156);c.strokeStyle=i%4?'#a0c4ae0c':'#a0c4ae21';c.lineWidth=i%4?.8:1.6;c.stroke();
    }
  }
  c.save();c.translate(CX,CY);c.scale(1,.75);
  for(const r of [172,189,193,201,211,217])circle(c,0,0,r,'#c2af7b61',r===193?2:1);
  for(let i=0;i<64;i++){
    const a=TAU*i/64,r=i%4?202:192;
    polygon(c,[[r*Math.cos(a),r*Math.sin(a)],[209*Math.cos(a),209*Math.sin(a)]],'#d7c68b79',null,i%4?1:2,false);
  }
  c.restore();
  for(const [x,y,dx,dy] of [[15,14,1,1],[785,14,-1,1],[15,466,1,-1],[785,466,-1,-1]]){
    c.save();c.translate(x,y);c.scale(dx,dy);polygon(c,[[0,73],[0,9],[9,0],[94,0]],'#ad9c68a3',null,2,false);
    polygon(c,[[5,54],[5,18],[18,5],[64,5]],'#a9956559',null,1,false);circle(c,11,11,2,null,1,'#af9970');c.restore();
  }
}
function glyph(c,i){
  c.beginPath();
  if(i===0){
    c.moveTo(-21,4);c.lineTo(-24,-12);c.lineTo(-10,-5);c.lineTo(0,-24);c.lineTo(10,-5);c.lineTo(24,-12);c.lineTo(21,4);c.closePath();
    c.moveTo(-16,12);c.lineTo(16,12);
  }else if(i===1){
    for(let j=0;j<2;j++){const y=j*16-14;c.moveTo(-24,y+9);c.bezierCurveTo(-14,y+12,-9,y-7,1,y);c.bezierCurveTo(13,y+9,16,y+1,23,y-6)}
  }else if(i===2){
    c.moveTo(0,-26);c.bezierCurveTo(6,-11,28,-1,15,12);c.bezierCurveTo(11,19,5,21,-4,20);c.bezierCurveTo(-27,16,-24,0,-12,-12);c.quadraticCurveTo(-11,-2,-6,-2);c.quadraticCurveTo(2,-10,0,-26);c.closePath();
    c.moveTo(-3,12);c.quadraticCurveTo(6,5,4,-1);
  }else{
    c.moveTo(-19,18);c.quadraticCurveTo(-3,-8,22,-23);
    c.moveTo(-10,6);c.lineTo(-20,-8);c.lineTo(-5,-1);
    c.moveTo(1,-8);c.lineTo(1,-22);c.lineTo(6,-12);c.moveTo(4,-11);c.lineTo(19,-6);c.lineTo(10,-15);
  }
}
function stone(c,i,active,tick,reducedMotion){
  const p=stones[i],points=p.shape;
  const scale=(k,dy)=>points.map(([x,y])=>[x*k,y*k+dy]);
  c.save();c.translate(p.x,p.y);c.lineJoin='round';c.lineCap='round';
  if(active)aura(c,0,0,103+(reducedMotion?0:3*Math.sin(tick*.26)),p.edge+'aa');
  polygon(c,scale(1.09,6),'#151c16','#0d1414cf',3);
  polygon(c,scale(1.075,0),metal(c,-80,-55,74,55),'#344a41',4.4);
  polygon(c,scale(1.015,0),active?'#fff9c9':'#e2cb9e',gradient(c,-60,-49,55,48,[[0,active?p.light:p.edge],[.28,p.tone],[.76,p.ink],[1,p.tone]]),2.1);
  const mid=scale(.75,-2);
  for(let j=0;j<points.length;j++){
    const k=(j+1)%points.length;
    polygon(c,[points[j],points[k],mid[k],mid[j]],'#0b211e50',j%3===0?'#fff4cf34':j%3===1?'#07151540':'#bce3cf12',.8);
  }
  polygon(c,mid,active?'#fbf2bf':'#b6b99599',gradient(c,-41,-35,31,34,[[0,p.tone],[.6,p.ink],[1,p.tone]]),1.2);
  c.save();c.translate(0,-7);glyph(c,i);c.strokeStyle='#0a1c17';c.lineWidth=8;c.stroke();glyph(c,i);c.strokeStyle=active?'#fff9d6':p.edge;c.lineWidth=active?5.3:4.2;c.stroke();c.restore();
  if(active){
    polygon(c,scale(1.11,0),'#fff4be',null,3.8);
    for(const k of [-1,1])polygon(c,[[k*96,-11],[k*84,0],[k*96,11]],null,'#fff5cd');
  }
  polygon(c,[[-37,34],[37,34],[45,46],[36,60],[-36,60],[-45,46]],active?'#fff1c8':'#a39875','#0c1b19',1.8);
  label(c,p.key,0,47,24,active?'#fffacc':'#eee9d5');
  c.restore();
}
function dial(c,s){
  const n=s.level||1,watch=s.phase==='watch',count=watch?s.watchIndex:s.cursor;
  circle(c,CX,CY,70,'#181e15',5,'#081514f2');circle(c,CX,CY,70,metal(c,340,185,470,299),2.5);
  circle(c,CX,CY,60,'#9b8a5e87',1);
  for(let i=0;i<n;i++){
    const a=-Math.PI/2+i*TAU/n;
    c.beginPath();c.arc(CX,CY,65,a+.04,a+TAU/n-.04);const marked=watch?i===count:i<count;
    c.strokeStyle=marked?'#f1d191':'#49604b';c.lineWidth=marked?4:2;c.stroke();
  }
  const done=s.phase==='done',caption=done?(s.reason==='complete'?'Mastered':s.reason==='timeout'?'Time up':'Finished'):s.phase==='clear'?'Sealed':watch?'Watch':'Echo';
  label(c,caption,CX,CY-7,done?26:34,done&&s.reason!=='complete'?'#ffcfad':'#fff3d4','center',true);
  label(c,done?(s.cleared||0)+' / 10':Math.max(0,Math.min(n,watch?(count??-1)+1:count||0))+' / '+n,CX,CY+22,21,'#c7d7bd');
}
function indicators(c,s){
  const total=((s.totalMs||0)+(s.phase==='repeat'?(s.levelMs||0):0))/1000;
  const shade=c.createLinearGradient(0,0,0,80);shade.addColorStop(0,'#06120de3');shade.addColorStop(1,'#06120d00');
  c.fillStyle=shade;c.fillRect(0,0,170,82);c.fillRect(612,0,188,82);
  label(c,'LEVEL',29,28,17,'#e1cea0','left');label(c,(s.level||1)+' / 10',28,57,32,'#f3efdc','left',true);
  label(c,'TOTAL TIME',772,28,17,'#e1cea0','right');label(c,total.toFixed(3)+' s',774,57,32,'#f3efdc','right',true);
}
let scene=null;
function board(c,img){
  if(!scene||scene.img!==img){
    const doc=c.canvas?.ownerDocument;
    const surface=typeof OffscreenCanvas==='function'?new OffscreenCanvas(1200,720):doc?.createElement('canvas');
    if(surface){
      surface.width=1200;surface.height=720;
      const paint=surface.getContext('2d');
      if(paint){paint.scale(1.5,1.5);back(paint,img);stones.forEach((_,i)=>stone(paint,i,false,0,true));scene={img,surface}}
    }
  }
  if(scene?.img===img&&scene.surface)c.drawImage(scene.surface,0,0,800,480);
  else{back(c,img);stones.forEach((_,i)=>stone(c,i,false,0,true))}
}
export function draw(c,s,options={}){
  const b=options.backdrop,img=b&&b.complete!==false&&(b.naturalWidth||b.width)>0?b:null;
  c.save();board(c,img);dial(c,s);indicators(c,s);
  if(s.lit>=0&&s.lit<4&&(s.phase==='watch'||s.phase==='repeat'))stone(c,s.lit,true,s.tick||0,options.reducedMotion);
  c.restore();
}

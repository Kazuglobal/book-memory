// 同じ教室から、違う人生へ。   |   45s / 24 fps / 1920 x 1080
const W=1920,H=1080,pi=Math.PI,{sin,cos,abs,pow,min,max}=Math;
const canvas=document.querySelector('canvas'), c=canvas.getContext('2d',{alpha:false});
const tex={},spines=[];
let books,seed=7531;
function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
const sat=v=>max(0,min(1,v)), lerp=(a,b,v)=>a+(b-a)*v;
const ease=x=>sat(x)**2*(3-2*sat(x)), ramp=(t,a,b)=>ease((t-a)/(b-a));
function layer(op,fn){if(op<=0)return;c.save();c.globalAlpha*=sat(op);fn();c.restore()}
function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function gradient(x,y,u,v,...colors){
 const g=c.createLinearGradient(x,y,u,v);
 colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g
}
function surface(w,h,fn){const a=document.createElement('canvas');a.width=w;a.height=h;fn(a.getContext('2d'));return a}
function font(g,n,weight=600,space=.08){
 g.font=weight+' '+n+'px "Yu Mincho","Hiragino Mincho ProN",serif';
 g.letterSpacing=(n*space)+'px';g.textAlign='center';g.textBaseline='middle';
}
function label(s,x,y,n,col='#fff7e2',space=.09){
 font(c,n,600,space);c.fillStyle=col;c.fillText(s,x,y);
}
function makeSpine(book,i){
 return surface(100,960,g=>{
  g.fillStyle=book.cloth;g.fillRect(0,0,100,960);
  g.fillStyle=g.createPattern(tex.grain,'repeat');g.globalAlpha=.64;g.fillRect(0,0,100,960);g.globalAlpha=1;
  const m=g.createLinearGradient(0,0,100,0);
  ['#050400ac','#fff6cc27','#0001','#0008'].forEach((a,j)=>m.addColorStop(j/3,a));g.fillStyle=m;g.fillRect(0,0,100,960);
  g.fillStyle='#f0d09b';
  for(const y of [35,41,110,830,900,906])g.fillRect(7,y,86,2);
  font(g,32);g.fillText(String(i+1).padStart(2,'0'),50,78);
  const n=min(46,530/book.title.length);font(g,n);
  Array.from(book.title).forEach((p,j)=>{
   g.save();g.translate(50,159+j*n*1.15);if(p==='ー')g.rotate(pi/2);
   g.fillText(p,0,0);g.restore()
  });
  font(g,28);g.fillText(book.author,50,866)
 });
}
async function init(list){
 books=list;
 const sources={lives:'lives.png',flower:'florist.png',art:'featured-flower-shop.webp',talk:'talk.png',grain:'book-grain.svg'};
 for(const i of [1,2,7,8])sources[i]=i+'.webp';
 for(const i of [1,2,7])for(let j=0;j<3;j++)sources[i+'-'+j]=i+'-'+j+'.webp';
 for(let i=0;i<5;i++)sources['c'+i]='cover'+i+'.png';
 await Promise.all(Object.entries(sources).map(async([k,v])=>{
   const im=new Image();im.src='assets/'+v;await im.decode();tex[k]=im
 }));
 await document.fonts.ready;
 books.forEach((b,i)=>spines.push(makeSpine(b,i)));
 tex.paper=surface(640,896,g=>{
  g.fillStyle='#fff4dc';g.fillRect(0,0,640,896);
  g.globalAlpha=.31;g.fillStyle=g.createPattern(tex.grain,'repeat');g.fillRect(0,0,640,896)
 });
 tex.left=surface(640,896,g=>{
  g.drawImage(tex.paper,0,0);
  font(g,33,600,.045);g.fillStyle='#48341e';
  ['地元に帰って、','小さな花屋を開いた。'].forEach((s,i)=>g.fillText(s,320,414+i*65));
  font(g,19);g.fillText('—  1  —',90,840)
 });
 tex.right=surface(640,896,g=>{
  g.drawImage(tex.paper,0,0);g.drawImage(tex.art,32,256,576,384);
  font(g,19);g.fillStyle='#48341e';g.fillText('—  2  —',550,840)
 });
 // Pigment advances at different speeds along the fibres.
 tex.washes=Array.from({length:45},(_,i)=>surface(480,270,g=>{
   const m=g.createImageData(480,270);
   for(let y=0;y<270;y++)for(let x=0;x<480;x++){
    const f=Math.hypot(x-211,(y-123)*1.18)+8*sin(x*.13+y*.07)+4*cos(x*.29-y*.11)+15*sin(y*.08)+rand()*9;
    m.data[4*(480*y+x)+3]=255*sat((i*8.7-f)/24)
   }
   g.putImageData(m,0,0);
 }));
 tex.dabs=surface(W,H,()=>{});
 tex.dust=Array.from({length:74},()=>[rand()*2100,rand()*1200,rand()*2+.3,rand()*6]);
 tex.vignette=surface(W,H,g=>{
   const r=g.createRadialGradient(950,455,320,950,455,1250);
   r.addColorStop(0,'#1c0e0600');r.addColorStop(1,'#10090599');
   g.fillStyle=r;g.fillRect(0,0,W,H)
 });
 tex.lamp=surface(512,512,g=>{
   const r=g.createRadialGradient(256,256,0,256,256,256);
   r.addColorStop(0,'#ffc6747d');r.addColorStop(1,'#fbb77300');
   g.fillStyle=r;g.fillRect(0,0,512,512)
 });
}
function full(im,s=1,dx=0,dy=0){
 const k=max(W/im.width,H/im.height)*s;
 c.drawImage(im,(W-im.width*k)/2+dx,(H-im.height*k)/2+dy,im.width*k,im.height*k)
}
function dust(t,a=1){
 layer(a,()=>{
  c.globalCompositeOperation='screen';
  for(const [x,y,r,k] of tex.dust){
    c.fillStyle='rgba(255,238,181,'+(.22+.16*sin(2*t+k))+')';
    c.beginPath();c.arc((x+sin(t*.5+k)*16+t*6)%2100-80,(y+1200-t*r*3)%1200-40,r,r*0,pi*2);c.fill()
  }
 })
}
function flare(x,y,w,alpha){
 layer(alpha,()=>{c.globalCompositeOperation='screen';c.drawImage(tex.lamp,x-w/2,y-w/2,w,w)})
}
function memory(id,t,u){
 const z=id===1?1.035+.10*u:id===2?1.17-.12*u:1.12-.075*u;
 for(let j=0;j<3;j++){
   const offset=(u-.5)*(id===2?-1:1);
   full(tex[id+'-'+j],z+j*.009,offset*(48+j*13),offset*(12+4*j))
 }
 if(id===1){
   flare(1430+70*u,150,1190,.42+.08*sin(t*1.4));dust(t);
 }else if(id===2){flare(505,140,830,.45);dust(t,.5)}
 else {flare(715,142,1180,.32);dust(t,.62)}
 c.drawImage(tex.vignette,0,0);
}
function cutaway(i,u,t){
 const s=1.012+.062*(i%2?1-u:u);
 const w=W*s,h=H*s;
 c.drawImage(tex.lives,5+836*(i%2),5+470*(i>>1),826,460,(W-w)*.51,(H-h)*.3,w,h);
 if(i===0)flare(1740,473,990,.24+.12*u);
 if(i===1){
  layer(.12,()=>{
   c.globalCompositeOperation='screen';
   for(let j=0;j<9;j++) {
    const v=(j/9+u*.88)%1;
    c.drawImage(tex.lamp,830+sin(v*5+j)*120,680-v*570,480+v*160,480)
   }
  })
 }
 if(i===2)flare(671,120,1080,.23);
 if(i===3)flare(1780,260,830,.16);
 c.drawImage(tex.vignette,0,0)
}
function line(t,a,b,s,n=64){
 const o=ramp(t,a,a+.62)*ramp(t,b,b-.5);
 layer(o,()=>{
  box(0,635,W,445,gradient(0,635,0,1080,'#0d090500','#0d080662','#0f0908c2'));
  c.shadowColor='#140e05';c.shadowBlur=14;c.shadowOffsetY=3;
  label(s,960,894+(1-o)*14,n);
 })
}
function interview(t){
 const q=ramp(t,17.85,18.38), a=ramp(t,19.58,20.02);
 layer(q*ramp(t,22.05,21.57),()=>{
  box(0,0,W,H,'#22140586');
  c.translate(960,517+44*(1-q));c.scale(1.218,1.218);
  c.shadowColor='#150d08ae';c.shadowBlur=65;c.shadowOffsetY=27;
  box(-639,-218,1278,436,'#f8f5ed');c.shadowColor='transparent';
  c.drawImage(tex.talk,0,0,1278,253,-639,-218,1278,253);
  layer(a,()=>c.drawImage(tex.talk,0,255,1278,137,-639,37+(1-a)*20,1278,137));
  layer(1-a,()=>{for(let i=0;i<3;i++){c.fillStyle='#7d5939';c.beginPath();c.arc(550+i*15,92+4*sin(6*t-i),4,0,2*pi);c.fill()}})
 })
}
function bloom(t){
 const v=sat((t-21.74)/1.48);
 if(v<=0)return;
 const g=tex.dabs.getContext('2d');
 g.clearRect(0,0,W,H);g.globalCompositeOperation='source-over';
 g.drawImage(tex.art,0,-100,W,1280);g.globalCompositeOperation='destination-in';
 const u=v*44,idx=Math.floor(u);
 g.drawImage(tex.washes[idx],0,0,W,H);
 c.drawImage(tex.dabs,0,0);
 if(idx<44)layer(u-idx,()=>{g.clearRect(0,0,W,H);g.globalCompositeOperation='source-over';g.drawImage(tex.art,0,-100,W,1280);g.globalCompositeOperation='destination-in';g.drawImage(tex.washes[idx+1],0,0,W,H);c.drawImage(tex.dabs,0,0)})
}
// Orthographic product camera. x runs across the boards, z is height over the table.
// Project the hinge and the thickness of each board, including the fore-edge.
function plane(im,x,y,w,h,zx,zy,shade=0){
 c.save();c.translate(x,y);c.transform(w/im.width,zy/im.width,0,h/im.height,0,0);
 if(abs(w)>0.6){
  c.drawImage(im,0,0);
  if(shade>0)box(0,0,im.width,im.height,'rgba(27,14,5,'+shade+')');
  if(zx){
   box(0,0,im.width,im.height,gradient(0,0,im.width,0,...(zx>0?['#30190360','#30190300','#30190300','#30190300']:['#30190300','#30190300','#30190300','#30190360'])))
  }
 }
 c.restore()
}
function closeBook(t,pull,close,scale=1,offset=0){
 const angle=close*pi, w=532*scale,h=w*1.4;
 const cam=lerp(1920/(w*.9),1,pull);
 c.save();
 c.translate(960+offset,540-84*pull+20*close);
 c.scale(cam,cam);c.rotate(-.058*pull+.058*close);
 c.translate(-w*.5*(1-pull+close),0);
 const top=-h/2;
 const left=-w*cos(angle),rise=-w*sin(angle)*.32;
 const shadow=(x,ww)=>{
   c.save();c.shadowColor='#100703bc';c.shadowBlur=36;c.shadowOffsetY=30;c.shadowOffsetX=19;
   box(x,top+12,ww,h,'#1e2c31');c.restore()
 };
 shadow(0,w);
 if(left<0)layer(1-ramp(close,0,.2),()=>shadow(left,-left));
 for(let i=0;i<12;i++)box(0,top+6+i*1.6,w,h,i%2?'#d3b98a':'#f9e7bf');
 box(0,top+24,w+2,h,'#132931');
 plane(tex.right,0,top,w,h,1,0);
 if(close>0&&left>0) {
  c.save();c.beginPath();c.rect(0,top,w,h);c.clip();
  box(0,top,min(w,left+155*(1-close)),h,gradient(0,0,left+155*(1-close),0,'#240f0799','#180c0799','#160b0300'));
  c.restore()
 }
 // The paper stack lifts in an arc ahead of the stiffer front board.
 if(close>0&&close<1){
  const theta=pi*ease(close*1.28);
  let x=0,y=0;
  for(let k=0;k<24;k++){
    const phi=theta+.25*sin(theta)*cos(pi*(k+.5)/24);
    const dx=-w/24*cos(phi),dy=-w/24*sin(phi)*.32;
    c.save();c.translate(x,y);c.transform(dx,dy,0,1,0,0);
    box(-.025,top,1.05,h,'rgb('+[250,234,201].map(v=>Math.round(v*(.89+.10*cos(phi)))).join(',')+')');
    c.restore();x+=dx;y+=dy
  }
 }
 if(left<0) {
  plane(tex.left,left,top+rise,-left,h,-1,-rise,.15*sin(angle));
  box(left-4,top+rise,5,h,'#2a3738');
 } else {
  plane(tex.c4,0,top,left,h,0,rise,.27*sin(angle));
  box(left,top+rise,4,h,'#313534');
  layer(.35*sin(pi*ramp(close,.58,1)),()=>{
    c.transform(left/w,rise/w,0,1,0,0);
    const x=w*(close-.6)*4-w*.26;
    c.globalCompositeOperation='screen';
    box(0,top,w,h,gradient(x-110,0,x+100,-70,'#f7e9b000','#fceacccc','#f5e2b000'))
  })
 }
 c.restore()
}
function table(t){
 full(tex[8],1.48,0,-226);
 box(0,0,W,H,'#22120573');c.drawImage(tex.vignette,0,0);
 flare(318,97,1090,.34);dust(t,.66)
}
function lineup(t){
 const open=ramp(t,28,31.2), turn=ramp(t,32.1,34.55), zoom=ramp(t,33.15,36.95);
 const size=lerp(532,318,open)-zoom*22;
 const center=476+14*open+20*zoom;
 const space=lerp(362,318,turn);
 const order=[0,1,4,2,3];
 const volumes=[];
 for(let i=-12;i<=13;i++){
   const hero=abs(i)<=2;
   const index=hero?order[i+2]:i<0?-i+2:i+12;
   const show=hero?i===0?1:ramp(t,28.65+(abs(i)-1)*.62,29.65+(abs(i)-1)*.62):zoom;
   if(!show) continue;
   const side=Math.sign(i);
   const ang=side*(1.419+.10*sin(i*.84))*turn;
   const spine=abs(sin(ang))*size*.14;
   const front=size*cos(ang);
   const pitch=abs(i)>2?zoom*lerp(1,.75,(abs(i)-2)/11):1;
   const spread=abs(i)*space*(.65+.35*show);
   const d=abs(i);
   const wide= size/2+(d-.5)*82+12*sin(d*.6);
   const x=960+side*lerp(spread,wide,ramp(turn,.15,1));
   const factor=(.93+.07*show)*pitch*(1-.018*min(d,6)*turn);
   const base=center+size*.7+(1-show)*114-(1-pitch)*98;
   volumes.push({i,index,x,show,ang,front:front*factor,side,spine:spine*factor,h:size*1.4*factor,base});
 }
 volumes.sort((a,b)=>abs(b.i)-abs(a.i));
 for(const {i,index,x,show,ang,front,side,spine,h,base} of volumes){
  layer(show,()=>{
   const y=base-h;
   const l=x-(front+spine)/2;
   const lift=sin(ang)*.083*h;
   c.save();c.translate(x,base+8);c.scale(1,.15);
   const g=c.createRadialGradient(0,0,0,0,0,(front+spine)*.79);
   g.addColorStop(0,'#0f0803ed');g.addColorStop(1,'#14090300');
   box(-520,-520,1040,1040,g);c.restore();
   if(spine>.5)plane(spines[index],side>0?l:l+front,y,spine,h,0,0);
   const fx=side>0?l+spine:l;
   const fy=y+(side<0?-lift:0);
   if(index<5){
    c.save();c.shadowColor='#12090183';c.shadowOffsetY=9;c.shadowBlur=18;
    plane(tex['c'+index],fx,fy,front,h,0,lift,.34*abs(sin(ang)));c.restore()
   }else{
    c.save();c.translate(fx,fy);c.transform(1,lift/front,0,1,0,0);
    box(0,0,front,h,gradient(0,0,front,0,'#161613',books[index].cloth,'#211b14'));
    c.restore()
   }
  })
 }
}
function logo(t){
 const q=ramp(t,40,41.48);
 layer(q,()=>{
  c.save();c.translate(1335,368+(1-q)*18);c.scale(3.22,3.22);
  c.beginPath();c.strokeStyle='#f7d899';c.lineWidth=1.14;c.lineJoin='round';
  c.stroke(new Path2D('M18 7Q12 2 4 3v19q8-1 14 4 6-5 14-4V3Q24 2 18 7v19M1 7v18q9-1 17 2 8-3 17-2V7'));c.restore();
  label('おもいだな',1394,564,103);
  label('また、会いたくなる。',1400,710,48,'#ffebc8',.13)
 });
}
function draw(t){
 c.setTransform(1,0,0,1,0,0);box(0,0,W,H,'#1b120c');
 if(t<0){
  table(0);lineup(31.85);return canvas.toDataURL('image/jpeg',.96).split(',')[1]
 }
 if(t<8.05){
   memory(1,t,sat(t/5.5));
   layer(ramp(t,4.9,5.8),()=>memory(2,t,sat((t-5)/3)));
   line(t,.62,5.06,'同じ教室で、笑っていた僕たち。');
   line(t,5.25,8.04,'それぞれの、明日へ。');
   box(0,0,W,H,'rgba(23,14,7,'+(.82*(1-ramp(t,0,.85)))+')')
 }else if(t<16){
   const i=Math.floor((t-8)/2);cutaway(i,(t-8-i*2)/2,t);
   line(t,8.28,11.95,'あれから、');
   line(t,12.02,16,'いくつの物語が生まれただろう。')
 }else if(t<23.24){
   full(tex.flower,1+.07*(1-ramp(t,16,21.85)));
   flare(1620,170,1070,.19);c.drawImage(tex.vignette,0,0);
   interview(t);bloom(t);
 }else if(t<28){
   table(t);
   closeBook(t,ramp(t,23.24,25.13),ramp(t,26.35,27.95));
 }else if(t<37.6){
   table(t);lineup(t);
 }else if(t<40.1){
   memory(7,t,sat((t-37.6)/2.5))
 }else{
   table(t);
   box(0,0,W,H,gradient(0,0,W,0,'#15090421','#15090499','#150904cf'));
   closeBook(t,1,ramp(t,40.1,41.63),.99,lerp(-175,-420,ramp(t,40.1,41.63)));
   logo(t)
 }
 if(t>=22&&t<28.4)line(t,22.04,28.38,'思い出を語ると、AIが絵本にしてくれる。',55);
 if(t>=28.4&&t<33.1)line(t,28.48,33.08,'離れていた時間が、',62);
 if(t>=33&&t<37.6)line(t,33.02,37.56,'ひとつの本棚に。',62);
 if(t>=37&&t<37.6)layer(ramp(t,37,37.6),()=>memory(7,t,0));
 if(t>=39.5&&t<40.1)layer(ramp(t,39.5,40.1),()=>box(0,0,W,H,'#160f0a'));
 if(t>=40.1)layer(1-ramp(t,40.1,40.52),()=>box(0,0,W,H,'#160f0a'));
 layer(ramp(t,44.47,45),()=>box(0,0,W,H,'#160f0a'));
 return canvas.toDataURL('image/jpeg',.953).split(',')[1]
}

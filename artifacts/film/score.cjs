// Original score "窓際の席" | 80 bpm, 4/4. All voices and effects are synthesized here.
const fs=require('node:fs'), path=require('node:path');
const rate=48000,N=rate*45,L=new Float32Array(N),R=new Float32Array(N);
const {sin,cos,exp,min,max,PI}=Math,T=PI*2;
let seed=345763;
function noise(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2147483648-1}
const hz=m=>440*2**((m-69)/12);
function add(t,d,p,a,voice){
 const j=Math.round(rate*t),n=min(N-j,Math.floor(rate*d)),l=a*Math.sqrt((1-p)*.5),r=a*Math.sqrt((1+p)*.5);
 for(let i=0;i<n;i++){
  const s=voice(i/rate,i)*min(1,(n-i)/900);
  L[i+j]+=s*l;R[i+j]+=s*r
 }
}
function key(t,m,v){
 const f=hz(m),p=(m-60)*.013;
 const dur=5.9-(m-50)*.062;
 let lp=0;
 add(t,dur,p,v,(s,i)=>{
  const a=s*T*f, env=(1-exp(-s*158))*exp(-s*3.8/dur);
  lp=lp*.83+noise()*.17;
  return env*(.61*sin(a)+.28*sin(a*1.0011)+.11*sin(a*.998)
    +.36*sin(a*2.0009+.26)*exp(-s*1.15)+.18*sin(a*3.004)*exp(-s*1.95)
    +.051*sin(a*4.008+.2)*exp(-s*2.7)+.072*sin(a*5.014)*exp(-s*6)
    +.059*sin(a*6.023)*exp(-s*10)+.07*lp*exp(-s*29))
 })
}
function bow(t,m,d,v,pan){
 const f=hz(m),phase=noise()*3;
 add(t,d,pan,v,s=>{
  const a=s*T*f+.125*sin(s*30.8+phase);
  return sin(PI*s/d)**1.6*(sin(a)+.44*sin(a*2+.6)+.24*sin(a*3+.2)+.15*sin(a*4)+.075*sin(a*5))*(.9+.1*sin(7*s+phase))
 })
}
// Bass, open fifth/tenth and right-hand voicing. Light rubato above the fixed picture cuts.
const harmony=[
 [38,45,54,61,64],[33,45,52,57,61],[35,42,50,57,61],
 [30,42,49,54,57],[31,43,50,54,59],[38,45,52,54,57],
 [28,40,47,55,59],[33,40,52,57,62],[35,42,50,54,61],
 [30,42,49,57,61],[31,43,50,54,59],[38,45,50,57,61],
 [28,40,47,55,62],[33,45,52,57,61],[38,45,54,57,64]
];
const melody=[
 [[0,69],[1,74],[2.5,76],[3,78]],[[0,76],[2,73],[3,69]],
 [[0,71],[1.5,74],[2.5,78],[3,81]],[[0,78],[2,76],[3.5,73]],
 [[0,74],[1,71],[2,69],[3,67]],[[0,66],[1.5,69],[2,74],[3,76]],
 [[0,71],[2,67],[3,71]],[[0,69],[1.5,73],[2.5,76],[3.5,81]],
 [[0,83],[1,81],[2,78],[3,76]],[[0,73],[1.5,76],[2,78],[3,81]],
 [[0,83],[1,81],[2,79],[3,78]],[[0,76],[1,74],[2.5,69],[3,66]],
 [[0,67],[1.5,71],[2,74],[3,78]],[[0,76],[1,73],[2,69],[3.5,73]],
 [[0,74],[.06,78],[.13,81]]
];
harmony.forEach((ch,b)=>{
 const t=.12+3*b,w=b>=7&&b<=12?1:.82;
 key(t,ch[0],.205*w);
 if(b!==14){
  [1,2,3,4,3,2,3].forEach((n,j)=>{
   if((b<2||b===6||b===13)&&j%2===0)return;
   key(t+(j+1)*.375+.014*noise(),ch[n],(.075+.018*noise())*w)
  })
 }else ch.slice(1).forEach((m,j)=>key(t+.027*(j+1),m,.105));
 melody[b].forEach(([at,m],j)=>key(t+.04+at*.75+.011*noise(),m,(j===0?.23:.16)*w));
 if(b>=2){
  for(let j=1;j<=4;j++){
   const vol=(b<4?.018:b<7?.033:b<13?.058:.034);
   bow(t-.77+.04*j,ch[j],4.67,vol,j%2?.47:-.45);
   bow(t-.7,ch[j]+.075,4.42,vol*.57,j%2?-.62:.55)
  }
 }
});
// Filtered breeze, paper, and soft cover impacts.
function air(t,d,vol,cut,p){
 let lo=0,hi=0;
 add(t,d,p,vol,s=>{
  const n=noise();lo+=(n-lo)*cut;hi+=(n-hi)*cut*.15;
  return (lo-hi)*sin(PI*s/d)**1.8*(.8+.2*cos(s*8))
 })
}
air(0,7,.046,.054,-.55);air(1,6,.041,.041,.65);air(5.1,2.8,.059,.09,-.12);
for(const t of [21.87,23.23,26.42,32.35,40.22]){
 air(t,.93,.065,.22,-.32);air(t+.19,.72,.064,.42,.28);air(t+.54,.32,.05,.62,.09)
}
for(const t of [27.87,29.62,30.28,41.55]){
 add(t,.3,.15,.115,s=>sin(T*(91*s+.86*(1-exp(-s*36))))*exp(-s*23));
 air(t,.11,.07,.68,.08)
}
// Two fine glass taps with inharmonic partials.
for(const [t,f,p] of [[37.91,1369,-.26],[38.08,1150,.31]]){
 add(t,1.38,p,.097,s=>(1-exp(-s*2400))*(sin(T*f*s)*exp(-6*s)+.5*sin(T*f*2.63*s)*exp(-10*s)+.22*sin(T*f*4.7*s)*exp(-17*s)));
 air(t,.033,.25,.9,p)
}
// Cross-fed early reflections and damped stereo tails.
const dl=new Float32Array(N),dr=new Float32Array(N);
for(const [d,a] of [[.039,.12],[.056,.094],[.081,.084],[.119,.072],[.173,.064],[.231,.05]]){
 const k=Math.round(rate*d),h=k+379;let l=0,r=0;
 for(let i=h;i<N;i++){
  l=.42*l+.58*(R[i-k]+.55*dr[i-k]);r=.46*r+.54*(L[i-h]+.55*dl[i-h]);
  dl[i]+=l*a;dr[i]+=r*a
 }
}
let peak=0;
for(let i=0;i<N;i++){
 const v=min(1,i/(.06*rate),(N-i)/(1.18*rate));
 L[i]=(L[i]+dl[i])*v;R[i]=(R[i]+dr[i])*v;
 peak=max(peak,Math.abs(L[i]),Math.abs(R[i]))
}
const buf=Buffer.alloc(44+N*4);
buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);
buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(2,22);
buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*4,28);buf.writeUInt16LE(4,32);buf.writeUInt16LE(16,34);
buf.write('data',36);buf.writeUInt32LE(N*4,40);
for(let i=0;i<N;i++){
 buf.writeInt16LE(Math.round(L[i]*28500/peak),44+i*4);
 buf.writeInt16LE(Math.round(R[i]*28500/peak),46+i*4)
}
const dir=path.resolve(process.env.FILM_OUT||path.join(__dirname,'../../scratch/film'));
fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'score.wav'),buf);

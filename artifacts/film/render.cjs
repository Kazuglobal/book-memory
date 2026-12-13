// Offline 24 fps renderer. node render.cjs [proof|run|poster] [first-frame] [end-frame]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
process.chdir(__dirname);
const mode=process.argv[2]||'proof';
const fps=24,start=Number(process.argv[3]||0),end=Number(process.argv[4]||1080);
const proof=[1.9,5,6.7,8.9,10.8,12.9,14.7,16.9,20.2,22.5,23.8,25.2,27,28.3,31.8,33.5,35.8,38.4,40.8,43.6];
(async()=>{
 const browser=await chromium.launch({channel:process.env.FILM_BROWSER||'chrome',args:['--disable-gpu','--allow-file-access-from-files']});
 const dir=path.resolve(process.env.FILM_OUT||'../../scratch/film');
 fs.mkdirSync(dir,{recursive:true});
 try {
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 page.on('pageerror',err=>console.error(err));
 await page.goto(pathToFileURL(path.resolve('stage.html')).href);
 await page.evaluate(async books=>await init(books),JSON.parse(fs.readFileSync('assets/books.json')));
 const frame=async t=>Buffer.from(await page.evaluate(t=>draw(t),t),'base64');
 if(mode==='proof'){
  const sharp=require('sharp');
  const tiles=[];
  for(const [i,t] of proof.entries()) {
   const data=await frame(t);
   fs.writeFileSync(path.join(dir,'proof-'+i+'.jpg'),data);
   tiles.push({input:await sharp(data).resize(360).png().toBuffer(),left:(i%4)*360,top:Math.floor(i/4)*203});
  }
  await sharp({create:{width:1440,height:1015,channels:3,background:'black'}}).composite(tiles).jpeg({quality:94}).toFile(path.join(dir,'proof.jpg'));
  return;
 }
 if(mode==='poster'){fs.writeFileSync(path.join(dir,'poster.jpg'),await frame(-1));return}
 const destination=path.join(dir,'scene-'+start+'.mp4');
 const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','pipe:0','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-an','-c:v','libx264','-threads','4','-preset','veryfast','-crf','15','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',destination],{stdio:['pipe','inherit','inherit']});
 const closed=once(ff,'close');
 try{
  for(let i=start;i<end;i++) {
   if(!ff.stdin.write(await frame(i/fps))) await once(ff.stdin,'drain');
   if(i%72===0)console.log(i,'/',end,new Date().toISOString());
  }
 }finally{ff.stdin.end()}
 if((await closed)[0]!==0)throw Error('ffmpeg failed');
 }finally{await browser.close()}
})();

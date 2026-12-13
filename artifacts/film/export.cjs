// Assemble the master, streaming copy and thumbnail using the rendered frames and stereo mix.
const {execFileSync}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs'),sharp=require('sharp');
const input=path.resolve(process.env.FILM_OUT||path.join(__dirname,'../../scratch/film'));
const target=path.join(input,'exports');
fs.mkdirSync(target,{recursive:true});
function encode(name,args,rate){
 execFileSync('ffmpeg',['-loglevel','error','-y','-i',path.join(input,'scene-0.mp4'),
  '-i',path.join(input,'score.wav'),'-map','0:v:0','-map','1:a:0',...args,
  '-c:a','aac','-b:a',rate,'-movflags','+faststart',path.join(target,name)],{stdio:'inherit'});
}
encode('omoidana-film.mp4',['-c:v','copy','-metadata','title=同じ教室から、違う人生へ。｜おもいだな'],'224k');
encode('omoidana.mp4',['-vf','scale=1280:720:flags=lanczos','-c:v','libx264','-threads','5',
 '-preset','medium','-crf','21','-maxrate','3200k','-bufsize','4500k','-g','48','-pix_fmt','yuv420p'],'144k');
sharp(path.join(input,'poster.jpg')).resize(1440).webp({quality:88}).toFile(path.join(target,'poster.webp'));

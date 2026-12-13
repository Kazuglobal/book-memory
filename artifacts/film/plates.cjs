// Refresh the textures from the real LP components. Run from the app root.
const {build}=require('esbuild');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const root='src/components/lp/omoide/';
const read=p=>fs.readFileSync(p,'utf8');
(async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import {ShelfBookCover} from './src/components/shelfArchive/ShelfBookCover';
 import {featuredBooks,sampleBookId,classRows} from './src/components/lp/omoide/sampleShelf';
 import {clothPaletteFor} from './src/lib/shelf3d/palette';
 import {InterviewDemo} from './src/components/lp/omoide/InterviewDemo';
 import {OMOIDE_COPY} from './src/components/lp/omoide/copy';
 const books=featuredBooks('ja');
 const app=createRoot(document.querySelector('main'));
 window.books=[...books,...classRows('ja').flatMap(c=>c.books)].map(b=>({...b,cloth:clothPaletteFor(sampleBookId(b)).cloth}));
 window.covers=()=>app.render(<>{books.map((b,i)=><div className="sample-binding" key={i} style={{'--cloth':window.books[i].cloth}}>
 <ShelfBookCover title={b.title} author={b.author} cover={b.cover} volume={'0'+(i+1)} brand="おもいだな"/></div>)}</>);
 const copy=OMOIDE_COPY.ja;
 copy.demo.turns[0]={q:'卒業してから、どんな人生を歩んできた？',a:'地元に帰って、小さな花屋を開いたよ。'};
 window.chat=()=>app.render(<InterviewDemo copy={copy}/>);
 window.covers()
 `},jsx:'automatic',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}});
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const page=await browser.newPage({viewport:{width:1360,height:960},deviceScaleFactor:2});
 const globals=read('src/app/globals.css');
 const css=globals.slice(globals.indexOf('.picture-book-cover {'),globals.indexOf('/* Open hardcover:'))+read(root+'omoide.css')+read(root+'reunion.css');
 await page.route('**/*',route=>{
   const name=new URL(route.request().url()).pathname;
   if(name==='/')return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><style>body{margin:0} :root{--font-zen-old-mincho:"Yu Mincho";--font-zen-kaku-gothic:"Yu Gothic";--font-noto-sans-jp:"Yu Gothic"}'+css+' .sample-binding{width:420px;margin:60px}</style><main class="omoide reunion"></main></html>'});
   if(!/^\/(lp\/wide\/[\w-]+\.webp|book-(foil|grain)\.svg)$/.test(name))return route.abort();
   return route.fulfill({path:path.resolve('public'+name)});
 });
 await page.goto('http://film.local/');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 const out=path.join(__dirname,'assets/');
 fs.writeFileSync(out+'books.json',JSON.stringify(await page.evaluate(()=>window.books),null,2));
 for(let i=0;i<5;i++){
  const el=page.locator('.picture-book-cover').nth(i);
  await el.locator('img').evaluate(img=>img.decode());
  await el.screenshot({path:out+'cover'+i+'.png'});
 }
 await page.evaluate(()=>window.chat());
 const chat=page.getByRole('region',{name:'AIインタビューのやりとり'});
 await chat.scrollIntoViewIfNeeded();
 await chat.getByText('地元に帰って、小さな花屋を開いたよ。').waitFor();
 await page.waitForTimeout(530);
 const box=await chat.locator('..').boundingBox();
 await page.screenshot({clip:{...box,height:239},path:out+'talk.png'});
 }finally{await browser.close()}
})()

#!/usr/bin/env node
/**
 * trainer-2027-shot — capture du Trainer 2027 avec la solution RÉVÉLÉE et une
 * décision jouée, pour voir le panneau Stratégie (barre empilée + matrice).
 *   node scripts/trainer-2027-shot.mjs --tables=1T --w=1901 --h=903 --out=x.png
 */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const arg=(n,d)=>{const h=process.argv.find(a=>a.startsWith(`--${n}=`));return h?h.split('=').slice(1).join('='):d;};
const URL=arg('url','http://localhost:7788'),TABLES=arg('tables','1T'),W=+arg('w',1901),H=+arg('h',903),OUT=arg('out',`trainer-2027-${TABLES}.png`);
const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const browser=await puppeteer.launch({executablePath:exe,headless:'new',args:['--hide-scrollbars'],defaultViewport:{width:W,height:H}});
try{
  const page=await browser.newPage();
  await page.goto(URL,{waitUntil:'networkidle2'});
  const click=t=>page.evaluate(t=>{const el=[...document.querySelectorAll('button,.ntab,.mtbtn')].find(x=>x.textContent.trim()===t||x.textContent.includes(t));if(el){el.click();return true}return false},t);
  await page.waitForFunction(()=>[...document.querySelectorAll('button,.ntab')].some(x=>x.textContent.includes('Entraineur GTO')),{timeout:15000});await click('Entraineur GTO');await sleep(1500);
  await click(TABLES);await sleep(200);
  await click('Lancer la session');await sleep(1500);
  if(process.argv.includes('--brut')){await page.screenshot({path:OUT});process.exit(0);}
  await click('Afficher la solution');await sleep(300);
  // Répond sur chaque table : premier bouton d'action visible non-fold.
  // Une seule action par table : deux clics dans le même instant ne sont pas un geste de joueur.
  await page.evaluate(()=>{const z=document.querySelectorAll('.mt-slot');for(const s of z.length?z:[document]){[...s.querySelectorAll('button.gto-btn')].find(x=>x.getBoundingClientRect().width>0&&!/Fold/i.test(x.textContent))?.click();}});
  await sleep(2500);
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important;}'});
  await sleep(300);
  const info=await page.evaluate(()=>({matrix:document.querySelectorAll('.pf27-mx-cell').length,hero:document.querySelectorAll('.pf27-mx-cell.hero').length,stack:document.querySelectorAll('.pf27-freqstack i').length,panelH:document.querySelector('.pf-p2')?.scrollHeight,panelVis:document.querySelector('.pf-p2')?.clientHeight}));
  await page.screenshot({path:OUT});
  console.log(JSON.stringify(info));
}finally{await browser.close();}

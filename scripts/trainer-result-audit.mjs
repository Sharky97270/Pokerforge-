#!/usr/bin/env node
/* Résultat après réponse, en mosaïque : verdict et cases doivent être ENTIERS
   dans la région sous la table, sans défiler, et aucun texte coupé.
     node scripts/trainer-result-audit.mjs [--url=] [--ms=30000] [--shots=dossier] */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg=(n,d)=>{const h=process.argv.find(a=>a.startsWith(`--${n}=`));return h?h.split('=').slice(1).join('='):d;};
const URL=arg('url','http://localhost:7788'),MS=+arg('ms',30000),SHOTS=arg('shots','');
const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome'].find(p=>fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:exe,headless:'new'});let ko=0;
await Promise.all([['2T',1901,903],['2T',1366,768],['3T',1366,768],['4T',1901,903],['4T',1366,768],
  /* panneau latéral rouvert : les tuiles tombent à ~200 px */ ['4T',1366,768,true],['3T',1366,768,true]].map(async([t,w,h,panneau])=>{
  const p=await (await b.createBrowserContext()).newPage();await p.setViewport({width:w,height:h});
  p.on('pageerror',e=>{ko++;console.log(t,w,'ERREUR',String(e).slice(0,160));});
  await p.goto(URL);await p.waitForFunction(()=>[...document.querySelectorAll('button,.ntab')].some(x=>x.textContent.includes('Entraineur GTO')),{timeout:25000});
  const c=x=>p.evaluate(x=>[...document.querySelectorAll('button,.ntab,.mtbtn')].find(y=>y.textContent.includes(x)&&!y.disabled)?.click(),x);
  await c('Entraineur GTO');await sleep(1300);await c(t);await sleep(200);await c('Lancer la session');await sleep(1800);
  await c('Afficher la solution');
  if(panneau){await p.evaluate(()=>[...document.querySelectorAll('div,button')].find(x=>!x.children.length&&x.textContent.trim()==='◀'&&x.getBoundingClientRect().left>800)?.click());await sleep(700);}
  const zones=()=>p.evaluate(()=>[...document.querySelectorAll('.mt-slot .tb-zone')].map(z=>Math.round(z.getBoundingClientRect().height)).join());
  const avant=await zones();const defauts=new Map();let vus=0,max=0,photo=false;const fin=Date.now()+MS;
  while(Date.now()<fin){
    await p.evaluate(()=>{const v=x=>x.getBoundingClientRect().width>0&&!x.disabled;
      for(const s of document.querySelectorAll('.mt-slot')){const a=[...s.querySelectorAll('button.gto-btn,button.ab')].filter(v);if(a.length)a[Math.floor(Math.random()*a.length)].click();}});
    await sleep(1100);
    const r=await p.evaluate(()=>[...document.querySelectorAll('.mt-resultat')].map(u=>{const U=u.getBoundingClientRect(),g=u.querySelector('.res-grille'),o=[];
      if(!g)return{bas:0,o:['pas de cases']};u.scrollTop=0;const bas=g.getBoundingClientRect().bottom-U.top;
      if(bas>U.height-12+.5)o.push(`cases coupées : bas ${bas.toFixed(0)} pour ${(U.height-12).toFixed(0)}`);
      const s=u.querySelector('.hf-une-ligne');if(!s)o.push('pas de verdict');else if(s.scrollWidth>s.clientWidth+1)o.push('verdict coupé : '+s.innerText.replace(/\n/g,' '));
      for(const e of u.querySelectorAll('.res-nom,.res-val,.vil-fin'))if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3)o.push('texte coupé : '+e.textContent);
      /* L'explication sous les cases doit garder sa hauteur : on la lit en défilant. */
      for(const e of u.querySelectorAll('.solbox,.blbox'))if(e.scrollHeight>e.clientHeight+2)o.push('explication écrasée : '+e.className);
      if(o.length)o.push('largeur de tuile '+Math.round(U.width));return{bas:Math.round(bas),h:Math.round(U.height),o};}));
    for(const x of r){vus++;max=Math.max(max,x.bas);x.o.forEach(d=>defauts.set(d,(defauts.get(d)||0)+1));}
    {const z=await zones();
      if(!z){/* plus de table : normal seulement si la session est finie */const bilan=await p.evaluate(()=>document.body.innerText.match(/session termin[^\n]*|nouvelle session|bilan[^\n]*|résultats? de la session/i)?.[0]);
        if(bilan)console.log(`   ${t} ${w} : session finie (« ${bilan} »)`);else defauts.set('tables disparues : '+(await p.evaluate(()=>document.body.innerText.slice(0,300).replace(/\n+/g,' | '))),1);break;}
      if(z!==avant)defauts.set(`table déplacée : ${avant} → ${z}`,1);}
    if(SHOTS&&!photo&&r.length>=+t[0]-(t==='4T'?1:0)){photo=true;await p.screenshot({path:`${SHOTS}/resultat-${t}-${w}${panneau?'-panneau':''}.png`});}
    await p.evaluate(()=>{[...document.querySelectorAll('button')].find(x=>x.getBoundingClientRect().width>0&&!x.disabled&&/Avancer les/.test(x.textContent))?.click();
      [...document.querySelectorAll('button')].find(x=>x.getBoundingClientRect().width>0&&!x.disabled&&/suivante/.test(x.textContent))?.click();});
    await sleep(500);
  }
  if(!vus){ko++;console.log(t,w,'aucun résultat vu');}
  ko+=defauts.size;console.log(`${t} ${w}x${h}${panneau?' panneau ouvert':''} : ${vus} résultats, bas des cases au plus ${max}px → ${defauts.size} défaut(s)`);
  for(const[d,n]of defauts)console.log('   ',d,'×'+n);
}));
await b.close();process.exit(ko?1:0);

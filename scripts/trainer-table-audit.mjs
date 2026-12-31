#!/usr/bin/env node
/* Audit de la table 2027 sur ce qui est PEINT : joue des mains réelles et
   relève, à chaque étape, tout contact entre cartes, mises, pot, board et
   pastilles, tout objet hors zone et tout texte coupé.
     node scripts/trainer-table-audit.mjs [--url=] [--modes=1T,2T,3T,4T,mobile] [--ms=40000] [--fh] [--shots=dossier] */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg=(n,d)=>{const h=process.argv.find(a=>a.startsWith(`--${n}=`));return h?h.split('=').slice(1).join('='):d;};
const URL=arg('url','http://localhost:7788'),MS=+arg('ms',40000),SHOTS=arg('shots',''),FH=process.argv.includes('--fh');
const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome'].find(p=>fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const CAS=arg('modes','1T,2T,3T,4T,mobile').split(',').flatMap(m=>m==='mobile'?[['1T',390,844]]:[[m,1901,903],[m,1366,768]]);
const click=(p,t)=>p.evaluate(t=>{const e=[...document.querySelectorAll('button,.ntab,.mtbtn,.pf-seg-item,[role=button],span,div')].filter(x=>x.getBoundingClientRect().width>0&&x.textContent.trim().length<t.length+6&&x.textContent.includes(t)).pop();e?.click();return !!e;},t);
const mesure=()=>{
  const r=[];const tables=[...document.querySelectorAll('.tb-root')].filter(t=>t.getBoundingClientRect().width>0);
  tables.forEach((t,ti)=>{
    const z=t.parentElement.getBoundingClientRect();
    const objs=[...t.querySelectorAll('.tb-pod,.tb-card,.tb-fold,.tb-bet:not(.tb-collect),.tb-pot>span')].map(e=>{const b=e.getBoundingClientRect();
      return{n:(e.closest('[data-seat]')?.dataset.seat||'')+' '+(e.className||'pot')+' '+e.textContent,g:e.parentElement.className,b,e,anim:e.getAnimations?.().some(a=>a.playState==='running')}});
    for(const o of objs){
      if(o.anim)continue;
      if(o.b.left<z.left-1||o.b.top<z.top-1||o.b.right>z.right+1||o.b.bottom>z.bottom+1)r.push(`T${ti+1} hors zone: ${o.n} (${[z.left-o.b.left,z.top-o.b.top,o.b.right-z.right,o.b.bottom-z.bottom].map(Math.round)}) root ${t.style.width}x${t.style.height} zone ${t.parentElement.clientWidth}x${t.parentElement.clientHeight}`);
      if(/tb-(bet|pod)/.test(o.e.className)&&o.e.scrollWidth>o.e.clientWidth+1)r.push(`T${ti+1} texte coupé: ${o.n} (${o.e.scrollWidth}>${o.e.clientWidth})`);
      const st=o.e.querySelector?.('.tb-id');if(st&&st.scrollWidth>st.clientWidth+1)r.push(`T${ti+1} pastille trop étroite: ${o.n}`);
    }
    for(let i=0;i<objs.length;i++)for(let j=i+1;j<objs.length;j++){const a=objs[i],c=objs[j];if(a.anim||c.anim)continue;
      const w=Math.min(a.b.right,c.b.right)-Math.max(a.b.left,c.b.left),h=Math.min(a.b.bottom,c.b.bottom)-Math.max(a.b.top,c.b.top);
      if(w>.6&&h>.6)r.push(`T${ti+1} contact: ${a.n} × ${c.n} (${w.toFixed(0)}x${h.toFixed(0)})`);}
  });
  return{tables:tables.length,r,mises:document.querySelectorAll('.tb-bet[data-bb]').length,board:document.querySelectorAll('.tb-board .tb-card').length,show:document.querySelectorAll('.tb-showdown').length};
};
const b=await puppeteer.launch({executablePath:exe,headless:'new',args:['--hide-scrollbars']});
let total=0;
await Promise.all(CAS.map(async([t,w,h])=>{
  const c=await b.createBrowserContext(),p=await c.newPage();await p.setViewport({width:w,height:h,isMobile:w<500,hasTouch:w<500});
  const errs=[];p.on('pageerror',e=>errs.push(String(e).slice(0,160)));
  await p.goto(URL,{waitUntil:'domcontentloaded'});
  if(w>500){await p.waitForFunction(()=>[...document.querySelectorAll('button,.ntab')].some(x=>x.textContent.includes('Entraineur GTO')),{timeout:20000}).catch(()=>{});}else await sleep(4000);
  await p.evaluate(()=>{const e=[...document.querySelectorAll('button,.ntab,a,[role=button],nav *')].find(x=>/Entra[iî]n/.test(x.textContent));e?.click();});await sleep(1500);
  if(w>500)await p.evaluate(t=>[...document.querySelectorAll('.mtbtn,button')].find(x=>x.textContent.trim().startsWith(t))?.click(),t);
  if(FH)await click(p,'Full Hand');
  await sleep(300);await p.evaluate(()=>[...document.querySelectorAll('button')].find(x=>/Lancer la session/.test(x.textContent))?.click());await sleep(2000);
  const vus=new Map();let n=0,passagers=0,mises=0,boards=0,show=0,tables=0;const fin=Date.now()+MS;
  while(Date.now()<fin){
    await sleep(350);
    const m=await p.evaluate(mesure).catch(()=>null);if(!m)continue;
    n++;mises+=m.mises;boards+=m.board>0;show+=m.show>0;tables=Math.max(tables,m.tables);
    /* Une image prise entre un changement de taille et le rendu qui y répond
       n'est pas un défaut : on ne retient que ce qui tient encore 400 ms après. */
    if(m.r.length){await sleep(400);const m2=await p.evaluate(mesure).catch(()=>null);const s=new Set(m2?.r||[]);passagers+=m.r.filter(x=>!s.has(x)).length;m.r=m.r.filter(x=>s.has(x));}
    for(const x of m.r){const nouveau=!vus.has(x);vus.set(x,(vus.get(x)||0)+1);if(nouveau&&SHOTS&&vus.size<=3)await p.screenshot({path:`${SHOTS}/contact-${t}-${w}-${vus.size}.png`});}
    if(n%3===0)await p.evaluate(()=>{const v=x=>{const r=x.getBoundingClientRect();return r.width>0&&!x.disabled};
      for(const z of document.querySelectorAll('.mt-slot').length?document.querySelectorAll('.mt-slot'):[document.body]){const a=[...z.querySelectorAll('button.gto-btn,button.ab,.ab')].filter(v);const s=a.filter(x=>!/Fold/i.test(x.textContent));const l=s.length?s:a;if(l.length)l[Math.floor(Math.random()*l.length)].click();}
      [...document.querySelectorAll('button')].find(x=>v(x)&&/suivante|Avancer les|Main suivante|Suivant/i.test(x.textContent))?.click();}).catch(()=>{});
  }
  if(SHOTS)await p.screenshot({path:`${SHOTS}/fin-${t}-${w}.png`});
  total+=vus.size+errs.length+(tables?0:1);
  console.log(`${t} ${w}x${h}${FH?' FH':''} : ${n} relevés, ${tables} table(s), ${mises} mises, ${boards} avec board, ${show} abattages → ${vus.size} défaut(s), ${passagers} passager(s)${errs.length?' ERREURS JS '+errs[0]:''}`);
  for(const[k,v]of[...vus].slice(0,8))console.log('   ',k,'×'+v);
  await c.close();
}));
await b.close();process.exit(total?1:0);

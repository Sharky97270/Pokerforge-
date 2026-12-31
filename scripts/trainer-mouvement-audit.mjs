#!/usr/bin/env node
/* Mouvement sur la table 2027 : joue des coups complets, relève chaque image
   peinte et vérifie que
     1. la table garde sa place et sa taille du début à la fin ;
     2. à chaque nouvelle street, les mises partent vers le pot au lieu de
        disparaître sur place ;
     3. chaque jeton part de la place de mise de SON joueur et arrive au pot ;
     4. le pot, qui comprend les mises posées, change avec l'action : ni pendant
        le trajet des jetons, ni deux fois ;
     5. aucune mise de la street précédente ne reste derrière.
     node scripts/trainer-mouvement-audit.mjs [--url=] [--modes=1T,2T,4T,mobile] [--ms=45000] */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg=(n,d)=>{const h=process.argv.find(a=>a.startsWith(`--${n}=`));return h?h.split('=').slice(1).join('='):d;};
const URL=arg('url','http://localhost:7788'),MS=+arg('ms',45000);
const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome'].find(p=>fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const TAILLES={mobile:['1T',390,844],'1T':['1T',1366,768],'2T':['2T',1366,768],'3T':['3T',1366,768],'4T':['4T',1901,903]};

const releve=()=>{
  const S=window.__mvt={images:0,streets:0,avecMises:0,vols:0,defauts:{}},etat=new Map();
  /* Un défaut = un type, avec son nombre et un premier exemple. */
  const non=(type,ex)=>{const d=S.defauts[type]||(S.defauts[type]={n:0,ex});d.n++;};
  const c=e=>{const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2];};
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const image=()=>{
    S.images++;const t=performance.now();
    [...document.querySelectorAll('.tb-zone')].forEach((z,i)=>{
      const root=z.querySelector('.tb-root'),felt=z.querySelector('.tb-felt');if(!root||!felt)return;
      const nom='T'+(i+1),f=felt.getBoundingClientRect(),boite=[f.left,f.top,f.width,f.height].map(Math.round).join(',');
      const pot=z.querySelector('.tb-pot>span'),montant=z.querySelector('.pf-pot-value')?.textContent;
      const board=[...z.querySelectorAll('.tb-board .tb-card')].length;
      const mises=new Map([...z.querySelectorAll('.tb-bet[data-bb]')].map(e=>[e.dataset.seat,{bb:e.dataset.bb,p:c(e)}]));
      const no=z.querySelector('.tb-collect')?.dataset.collect;
      const vols=new Map([...z.querySelectorAll('.tb-collect')].map(e=>[e.dataset.seat,c(e)]));
      let e=etat.get(i);if(!e)etat.set(i,e={boite,cartes:[...z.querySelectorAll('.tb-hero-cards .tb-card')].map(x=>x.dataset.c).join(),t0:t,mises,board,montant,attente:null,vol:null});
      /* 2px de tolérance : l'arrondi au pixel n'est pas un mouvement. */
      if(boite.split(',').some((v,j)=>Math.abs(v-e.boite.split(',')[j])>2)){const bilan=[...document.querySelectorAll('.pf-fh-bilan')].find(x=>x.getBoundingClientRect().height>0);
        /* Mobile : le bilan de fin de coup prend sa place à la table, une fois la main finie. */
        if(t-e.t0>1500&&!(innerWidth<500&&(bilan||e.bilan)))non('table déplacée ou redimensionnée',`${nom} ${e.boite} → ${boite}`);e.boite=boite;e.bilan=!!bilan;}
      const bl=document.querySelector('.t1-actions-under .pf-fh-bilan');if(bl&&bl.clientHeight&&bl.scrollHeight>bl.clientHeight+1&&!e.coupe){e.coupe=1;non('bilan de fin de coup à faire défiler',`${nom} ${bl.scrollHeight} pour ${bl.clientHeight}px`);}if(!bl)e.coupe=0;
      if(montant!==e.montant){const cartes=[...z.querySelectorAll('.tb-hero-cards .tb-card')].map(x=>x.dataset.c).join();if(e.change&&e.change.cartes===cartes&&montant===e.change.de&&t-e.change.t<150)non("pot qui clignote",`${nom} ${e.change.de} → ${e.montant} → ${montant}`);e.change={t,de:e.montant,cartes:e.cartes};e.cartes=cartes;}
      if(board>e.board&&e.board+board>0&&(e.board>=3||board===3)){
        S.streets++;
        if(e.dernieres?.size){S.avecMises++;e.attente={t,vu:e.vol!=null||t-(e.finVol||-9e9)<700,board};}
      }
      if(vols.size){
        if(e.vol&&e.vol.no!==no){e.vol=null;e.dernieres=null;}
        if(!e.vol){
          S.vols++;e.vol={t,no,images:0,boite,debut:z.querySelector('.tb-collect').getAnimations()[0]?.effect.getComputedTiming().progress??1,pot:montant,depart:new Map(),fin:new Map()};
          for(const[s,p]of vols){const m=e.mainMises===[...z.querySelectorAll('.tb-hero-cards .tb-card')].map(x=>x.dataset.c).join()&&e.dernieres?.get(s);/* Image manquée au départ : le jeton est déjà en route, sa position ne dit rien. */
            const an=z.querySelector(`.tb-collect[data-seat="${s}"]`)?.getAnimations()[0],tm=an?.effect.getComputedTiming();
            if(m&&dist(m.p,p)>8&&!(tm?.progress>.2))non('jeton parti loin de sa mise',`${nom} ${s} à ${Math.round(dist(m.p,p))}px, animation à ${tm?.progress}`);e.vol.depart.set(s,p);}
        }
        e.vol.dernier=t;e.vol.images++;e.vol.prog=Math.min(...[...z.querySelectorAll('.tb-collect')].map(x=>x.getAnimations()[0]?.effect.getComputedTiming().progress??1));
        e.vol.main=[...z.querySelectorAll('.tb-hero-cards .tb-card')].map(x=>x.dataset.c).join();/* Le tas reste posé le premier quart de l'animation : le dernier call se voit. */
        if(!e.vol.tot&&boite===e.vol.boite&&e.vol.debut<.1&&[...z.querySelectorAll('.tb-collect')].some(x=>{const s=x.dataset.seat,g=x.getAnimations()[0]?.effect.getComputedTiming().progress??1;return g<.2&&e.vol.depart.has(s)&&dist(e.vol.depart.get(s),vols.get(s))>6;})){e.vol.tot=1;non('jeton parti sans se poser',nom);}
        e.vol.potC=c(pot);for(const[s,p]of vols)e.vol.fin.set(s,p);
        /* Une nouvelle mise posée pendant le trajet change le pot à bon droit. */
        const sig=[...mises].map(([s,m])=>s+m.bb).join();if(e.vol.sig==null)e.vol.sig=sig;
        if(montant!==e.vol.pot&&!e.vol.change&&sig===e.vol.sig)e.vol.change=t;
        for(const s of vols.keys())if(mises.has(s)&&mises.get(s).bb===e.dernieres?.get(s)?.bb)non('mise peinte en double pendant sa collecte',`${nom} ${s}`);
        if(e.attente)e.attente.vu=true;
      }else if(e.vol){
        const v=e.vol,duree=v.dernier-v.t;
        if(duree>900&&v.images>45)non('ramassage trop long',`${nom} ${Math.round(duree)} ms, ${v.images} images`);
        const main=[...z.querySelectorAll('.tb-hero-cards .tb-card')].map(x=>x.dataset.c).join();
        /* « Main suivante » coupe le trajet à bon droit ; rien d'autre ne le peut. */
        if(v.prog<.8&&main===v.main)non('ramassage coupé en route',`${nom} à ${Math.round(v.prog*100)} % après ${Math.round(duree)} ms`);
        if(v.prog>=.8)for(const[s,p]of v.fin){const d0=dist(v.depart.get(s)||p,v.potC),d1=dist(p,v.potC);if(d0>40&&d1>d0*.35)non("jeton arrêté avant le pot",`${nom} ${s} à ${Math.round(d1)}px, parti à ${Math.round(d0)}px`);}
        if(v.change)non('pot changé pendant le trajet des jetons',`${nom} à ${Math.round(v.change-v.t)} ms sur ${Math.round(duree)}`);
        for(const s of v.fin.keys()){const m=mises.get(s),a=e.dernieres?.get(s);if(m&&a&&m.bb===a.bb)non('mise revenue à sa place après être partie au pot',`${nom} ${s} ${m.bb}bb`);}
        e.vol=null;e.finVol=t;e.dernieres=null;
      }
      if(e.attente&&t-e.attente.t>900){if(!e.attente.vu)non('nouvelle street : mises disparues sans aller au pot',`${nom} à ${e.attente.board} cartes`);e.attente=null;}
      if(!vols.size&&mises.size){e.dernieres=mises;e.mainMises=[...z.querySelectorAll('.tb-hero-cards .tb-card')].map(x=>x.dataset.c).join();}
      if(board<e.board)e.dernieres=mises.size?mises:null;
      e.mises=mises;e.board=board;e.montant=montant;
    });
    requestAnimationFrame(image);
  };requestAnimationFrame(image);
};

const b=await puppeteer.launch({executablePath:exe,headless:'new'});let ko=0;
await Promise.all(arg('modes','1T,2T,4T,mobile').split(',').map(async m=>{
  const[t,w,h]=TAILLES[m],p=await(await b.createBrowserContext()).newPage();await p.setViewport({width:w,height:h});
  p.on('pageerror',e=>{ko++;console.log(m,'ERREUR',String(e).slice(0,160));});
  await p.goto(URL);await p.waitForFunction(()=>[...document.querySelectorAll('button,.ntab')].some(x=>x.textContent.includes('Entraineur GTO')),{timeout:30000});
  const c=x=>p.evaluate(x=>[...document.querySelectorAll('button,.ntab,.mtbtn')].find(y=>y.textContent.includes(x)&&!y.disabled)?.click(),x);
  await c('Entraineur GTO');await sleep(1300);if(m!=='mobile')await c(t);await sleep(200);
  await p.evaluate(()=>{let n=[...document.querySelectorAll('div,span')].find(e=>!e.children.length&&/^..?\s*Full Hand$/i.test(e.textContent.trim()));for(let i=0;i<4&&n;i++){n.click&&n.click();n=n.parentElement;}});
  await sleep(300);await c('Lancer la session');/* Le panneau latéral se replie tout seul au début de la session. */
  await sleep(4000);await p.evaluate(releve);
  const fin=Date.now()+MS;
  while(Date.now()<fin){
    await p.evaluate(()=>{const v=x=>x.getBoundingClientRect().width>0&&!x.disabled,z=[...document.querySelectorAll('.mt-slot')];
      for(const s of z.length?z:[document]){const a=[...s.querySelectorAll('button.gto-btn,button.ab')].filter(v).filter(x=>!/fold|tapis|all-?in|push|shove/i.test(x.textContent));if(a.length)a[Math.floor(Math.random()*a.length)].click();}});
    await sleep(700);
    await p.evaluate(()=>[...document.querySelectorAll('button')].filter(x=>x.getBoundingClientRect().width>0&&!x.disabled&&/suivante|Avancer les/i.test(x.textContent)).pop()?.click());
    await sleep(400);
  }
  const r=await p.evaluate(()=>window.__mvt),d=Object.entries(r.defauts);
  if(!r.avecMises||!r.vols){ko++;console.log(m,'rien à mesurer : aucune mise suivie d\'une nouvelle street');}
  ko+=d.length;console.log(`${m} ${w}x${h} : ${r.images} images, ${r.streets} streets dont ${r.avecMises} avec mises, ${r.vols} collectes → ${d.length} défaut(s)`);
  for(const[k,x]of d)console.log(`    ×${x.n} ${k} (${x.ex})`);
}));
await b.close();process.exit(ko?1:0);

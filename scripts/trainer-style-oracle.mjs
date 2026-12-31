#!/usr/bin/env node
/**
 * trainer-style-oracle — preuve qu'une suppression de CSS ne change RIEN au rendu.
 *
 * Relève le style CALCULÉ (getComputedStyle) de chaque élément du Trainer, dans
 * des scénarios rejouables (Math.random graine fixe, animations figées), puis
 * compare deux relevés. Une règle héritée peut être supprimée si et seulement
 * si le relevé d'après est identique au relevé d'avant.
 *
 *   node scripts/trainer-style-oracle.mjs --out=avant.json
 *   node scripts/trainer-style-oracle.mjs --out=apres.json
 *   node scripts/trainer-style-oracle.mjs --compare=avant.json,apres.json
 *
 * Limite assumée : les états :hover/:focus ne sont pas relevés (un relevé
 * calculé ne voit que l'état au repos).
 */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const arg = (n, d) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const URL = arg('url', 'http://localhost:7788');
const SEEDS = arg('seeds', '20270101').split(',').map(Number);

const PROPS = [
  'display', 'position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'z-index', 'transform', 'opacity', 'visibility',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-top-style',
  'border-top-left-radius', 'border-bottom-right-radius', 'outline-color', 'outline-width', 'outline-style',
  'color', 'background-color', 'background-image', 'box-shadow', 'filter', 'text-shadow', 'mix-blend-mode',
  'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'white-space',
  'flex-direction', 'flex-grow', 'flex-shrink', 'flex-basis', 'gap', 'align-items', 'justify-content', 'overflow-x', 'overflow-y',
  'cursor', 'pointer-events',
];
const PSEUDO_PROPS = ['content', 'background-image', 'background-color', 'opacity', 'box-shadow', 'border-top-color', 'inset', 'mix-blend-mode'];

const SCENARIOS = [
  { tables: '1T', w: 1901, h: 903 }, { tables: '2T', w: 1901, h: 903 },
  { tables: '3T', w: 1901, h: 903 }, { tables: '4T', w: 1901, h: 903 },
  { tables: '1T', w: 1366, h: 768 }, { tables: '2T', w: 1366, h: 768 },
  { tables: '1T', w: 390, h: 844, mobile: true },
];

async function releve() {
  const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
  const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--hide-scrollbars'] });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = {};
  try {
    for (const SEED of SEEDS) for (const sc of SCENARIOS) {
      const page = await browser.newPage();
      await page.setViewport({ width: sc.w, height: sc.h, isMobile: !!sc.mobile, hasTouch: !!sc.mobile });
      await page.evaluateOnNewDocument(seed => {
        let s = seed >>> 0;
        Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        try { localStorage.clear(); } catch {}
      }, SEED);
      await page.goto(URL, { waitUntil: 'networkidle2' });
      const click = t => page.evaluate(t => { const el = [...document.querySelectorAll('button,.ntab,.mtbtn')].find(x => x.textContent.trim() === t || x.textContent.includes(t)); if (el) { el.click(); return true; } return false; }, t);
      await click('Entraineur GTO'); await sleep(800);
      await click(sc.tables); await sleep(200);
      await click('Lancer la session'); await sleep(1500);
      await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;}' });
      const etats = {};
      const capture = () => page.evaluate((PROPS, PSEUDO_PROPS) => {
        const root = document.querySelector('.pf27'); if (!root) return null;
        const chemin = e => { const p = []; for (let n = e; n && n !== root; n = n.parentElement) { let i = 0; for (let x = n; (x = x.previousElementSibling);) i++; p.unshift(`${n.tagName.toLowerCase()}:${i}`); } return p.join('/'); };
        const res = {};
        for (const e of root.querySelectorAll('*')) {
          if (e.tagName === 'STYLE' || e.tagName === 'SCRIPT') continue;
          const cs = getComputedStyle(e); const v = {};
          for (const k of PROPS) v[k] = cs.getPropertyValue(k);
          for (const ps of ['::before', '::after']) {
            const c = getComputedStyle(e, ps);
            if (c.content && c.content !== 'none' && c.content !== 'normal') for (const k of PSEUDO_PROPS) v[ps + k] = c.getPropertyValue(k);
          }
          res[chemin(e) + '|' + String(e.className || '').slice(0, 60)] = v;
        }
        return res;
      }, PROPS, PSEUDO_PROPS);
      etats.decision = await capture();
      await click('Afficher la solution'); await sleep(300);
      await page.evaluate(() => { const b = [...document.querySelectorAll('button.gto-btn')].filter(x => x.getBoundingClientRect().width > 0); for (const x of b) if (!/Fold/i.test(x.textContent)) { x.click(); } });
      await sleep(2500);
      etats.solution = await capture();
      out[`${SEED}-${sc.tables}-${sc.w}x${sc.h}`] = etats;
      await page.close();
    }
  } finally { await browser.close(); }
  return out;
}

/* Bruit mesuré : deux relevés du MÊME code diffèrent sur une seule boîte (le
   texte du minuteur, ±0.3px de largeur). Tolérance de 0.5px sur width/height
   uniquement — toute autre propriété doit être strictement égale. */
const bruit = (p, x, y) => (p === 'width' || p === 'height') && /px$/.test(x) && /px$/.test(y) && Math.abs(parseFloat(x) - parseFloat(y)) < 0.5;

function compare(a, b) {
  let diffs = 0, absents = 0; const exemples = [];
  for (const sc of Object.keys(a)) for (const et of Object.keys(a[sc])) {
    const A = a[sc][et] || {}, B = (b[sc] || {})[et] || {};
    const cles = new Set([...Object.keys(A), ...Object.keys(B)]);
    for (const k of cles) {
      if (!A[k] || !B[k]) { absents++; if (exemples.length < 25) exemples.push(`${sc}/${et} ${A[k] ? 'disparu' : 'apparu'} ${k}`); continue; }
      for (const p of Object.keys(A[k])) if (A[k][p] !== B[k][p] && !bruit(p, A[k][p], B[k][p])) { diffs++; if (exemples.length < 25) exemples.push(`${sc}/${et} ${k} ${p}: ${A[k][p]} → ${B[k][p]}`); }
    }
  }
  return { diffs, absents, exemples };
}

const cmp = arg('compare', null);
if (cmp) {
  const [fa, fb] = cmp.split(',');
  const r = compare(JSON.parse(fs.readFileSync(fa, 'utf8')), JSON.parse(fs.readFileSync(fb, 'utf8')));
  r.exemples.forEach(x => console.log('  ' + x));
  console.log(r.diffs === 0 && r.absents === 0 ? 'IDENTIQUE — aucun style calculé ne change' : `DIFFÉRENT — ${r.diffs} valeur(s), ${r.absents} élément(s) en plus/en moins`);
  process.exit(r.diffs === 0 && r.absents === 0 ? 0 : 1);
} else {
  const data = await releve();
  const OUT = arg('out', 'trainer-style-oracle.json');
  fs.writeFileSync(OUT, JSON.stringify(data));
  const n = Object.values(data).reduce((s, e) => s + Object.values(e).reduce((t, x) => t + Object.keys(x || {}).length, 0), 0);
  console.log(`relevé : ${Object.keys(data).length} scénarios, ${n} éléments → ${OUT}`);
}

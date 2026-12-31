#!/usr/bin/env node
/**
 * trainer-css-dead-audit — trouve les déclarations CSS héritées de styles.js qui
 * ne GAGNENT JAMAIS la cascade dans le Trainer.
 *
 * Pour chaque élément du Trainer (scénarios 1T→4T, 1366, mobile ; décision puis
 * solution révélée), on demande à Chrome (CDP CSS.getMatchedStylesForNode) les
 * règles qui s'appliquent, et on refait l'arbitrage de la cascade propriété par
 * propriété : la dernière déclaration !important gagne, sinon la dernière
 * normale (Chrome rend les règles dans l'ordre croissant de précédence, le style
 * inline en dernier).
 *
 * Une déclaration est candidate à la suppression si :
 *   ① sa règle s'applique à au moins un élément relevé (pas de « code mort par
 *      absence » : un état non visité pourrait en dépendre) ;
 *   ② elle ne gagne sur AUCUN de ces éléments ;
 *   ③ son sélecteur cite une classe propre au Trainer et aucune classe partagée
 *      avec un autre onglet (Replayer, SharkSolver, Coach) — la suppression ne
 *      peut donc pas se voir ailleurs.
 * La preuve finale reste l'oracle (trainer-style-oracle.mjs) : relevé identique.
 *
 *   node scripts/trainer-css-dead-audit.mjs --out=dead.json
 *   node scripts/trainer-css-dead-audit.mjs --apply=dead.json   # réécrit src/styles.js
 */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const arg = (n, d) => { const h = process.argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const URL = arg('url', 'http://localhost:7788');

/* Classes propres au Trainer (③). Une seule suffit, à condition qu'aucune
   classe partagée ne figure dans le même sélecteur. */
const TRAINER_ONLY = /\.(felt-oval|pf-p2[\w-]*|pf-mt-[\w-]+|hud-[\w-]+|mtr-[\w-]+|sizing-[\w-]+|solbox|sol[\w-]*|blbox|bl[a-z]+|leak[\w-]*|trainer-[\w-]+|t1-[\w-]+|ab(-[\w]+)?|grid[234]|tw|mt-[\w-]+|pf-tw-head|pf-ws-settings-btn|sol-toggle-btn|pf-fold-chip|pf-multiway-chip|pf-seat-hero-chip|hero-seat-badge|seat-card-[\w-]+|evgrid|evg[23]|freq[\w-]*|ev[a-z]+|nextrow|gto-quality|seat-action-badge|vil-decision-banner|hero-reply-zone|pf-pause-[\w-]+|dealer-btn[\w-]*|pf-seat-[\w-]+|pf-player-seat|pf-mt-seat[\w-]*)(?![\w-])/;
const SHARED = /\.(gto-btn[\w-]*|pf-seat-nameplate|pf-pot-[\w-]+|evcell|pf-action-chip[\w-]*|pf-chip-[\w-]+|card[\w-]*|pf-avatar-[\w-]+|pf-card-back[\w-]*|pf-hole-cards|pf-villain-backs|hero-card-wrap|pf-blind-[\w-]+)(?![\w-])/;

/* Une longhand `l` appartient-elle au raccourci `s` ? */
const RACCOURCIS = {
  inset: ['top', 'right', 'bottom', 'left'], gap: ['row-gap', 'column-gap'],
  'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
  border: ['border-top-', 'border-right-', 'border-bottom-', 'border-left-', 'border-image-'],
  'border-color': ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'],
  'border-width': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
  'border-style': ['border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style'],
  overflow: ['overflow-x', 'overflow-y'], 'place-items': ['align-items', 'justify-items'],
  'place-content': ['align-content', 'justify-content'], 'place-self': ['align-self', 'justify-self'],
  font: ['font-', 'line-height'], 'text-decoration': ['text-decoration-'], 'flex-flow': ['flex-direction', 'flex-wrap'],
  'grid-area': ['grid-row-', 'grid-column-'], 'grid-template': ['grid-template-'], grid: ['grid-'],
};
const estLonghandDe = (l, s) => {
  if (l.startsWith(s + '-')) return true;
  return (RACCOURCIS[s] || []).some(x => x.endsWith('-') ? l.startsWith(x) : l === x);
};

const SCENARIOS = [
  { tables: '1T', w: 1901, h: 903 }, { tables: '2T', w: 1901, h: 903 },
  { tables: '3T', w: 1901, h: 903 }, { tables: '4T', w: 1901, h: 903 },
  { tables: '1T', w: 1366, h: 768 }, { tables: '2T', w: 1366, h: 768 },
  { tables: '1T', w: 390, h: 844, mobile: true },
];
const SEEDS = (arg('seeds', '20270101,7,42')).split(',').map(Number);

async function analyse() {
  const { CSS, CSS_TABLE } = await import('../src/styles.js');
  const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
  const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--hide-scrollbars'] });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const decl = new Map(); // clé `${sheet}:${start}` → {sheet,start,end,selector,text,matched,wins}
  try {
    for (const seed of SEEDS) for (const sc of SCENARIOS) {
      const page = await browser.newPage();
      await page.setViewport({ width: sc.w, height: sc.h, isMobile: !!sc.mobile, hasTouch: !!sc.mobile });
      await page.evaluateOnNewDocument(seed => {
        let s = seed >>> 0;
        Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        try { localStorage.clear(); } catch {}
      }, seed);
      const cdp = await page.createCDPSession();
      const sheets = new Map();
      cdp.on('CSS.styleSheetAdded', e => sheets.set(e.header.styleSheetId, e.header));
      await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
      await page.goto(URL, { waitUntil: 'networkidle2' });
      const click = t => page.evaluate(t => { const el = [...document.querySelectorAll('button,.ntab,.mtbtn')].find(x => x.textContent.trim() === t || x.textContent.includes(t)); if (el) { el.click(); return true; } return false; }, t);
      await click('Entraineur GTO'); await sleep(800);
      await click(sc.tables); await sleep(200);
      await click('Lancer la session'); await sleep(1500);
      await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;}' });

      /* Quelle feuille est CSS, CSS_TABLE ? Par égalité de texte. */
      const kind = new Map();
      for (const id of sheets.keys()) {
        try {
          const { text } = await cdp.send('CSS.getStyleSheetText', { styleSheetId: id });
          kind.set(id, { k: text === CSS ? 'CSS' : text === CSS_TABLE ? 'CSS_TABLE' : 'other', text });
        } catch { kind.set(id, { k: 'other', text: '' }); }
      }
      const lineStarts = new Map();
      const offset = (id, line, col) => {
        if (!lineStarts.has(id)) { const t = kind.get(id).text; const a = [0]; for (let i = 0; i < t.length; i++) if (t[i] === '\n') a.push(i + 1); lineStarts.set(id, a); }
        return lineStarts.get(id)[line] + col;
      };

      for (const etat of ['decision', 'solution']) {
        if (etat === 'solution') {
          await click('Afficher la solution'); await sleep(300);
          await page.evaluate(() => { for (const x of [...document.querySelectorAll('button.gto-btn')].filter(x => x.getBoundingClientRect().width > 0)) if (!/Fold/i.test(x.textContent)) x.click(); });
          await sleep(2500);
        }
        const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
        const { nodeId: pf } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.pf27' });
        if (!pf) continue;
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: pf, selector: '*' });
        for (const nodeId of [pf, ...nodeIds]) {
          let m; try { m = await cdp.send('CSS.getMatchedStylesForNode', { nodeId }); } catch { continue; }
          const groupes = [{ rules: m.matchedCSSRules || [], inline: m.inlineStyle }];
          for (const pe of m.pseudoElements || []) groupes.push({ rules: pe.matches || [], inline: null });
          for (const g of groupes) {
            /* Liste ordonnée des déclarations longhand : [prop, important, déclKey|null] */
            const entrees = [];
            for (const { rule } of g.rules) {
              if (rule.origin !== 'regular') continue;
              const info = kind.get(rule.styleSheetId);
              const sheetK = info ? info.k : 'other';
              /* ── PIÈGE MESURÉ ──────────────────────────────────────────────
                 Chrome ajoute EN FIN de règle des copies SANS `range` : les
                 longhands calculées de chaque déclaration (y compris une copie
                 de `position` pour `position:absolute`). Les rattacher « à la
                 précédente » créditait la victoire de `position` à `box-shadow`
                 et faisait passer pour morte une déclaration gagnante (tiroir de
                 session cassé). On rattache donc PAR NOM ; si une copie reste
                 orpheline, toute la règle est réputée gagnante (prudence). */
              const explicites = [];
              for (const p of rule.style.cssProperties) {
                if (p.disabled || p.parsedOk === false || !p.range) continue;
                let key = null;
                if (sheetK !== 'other') {
                  const start = offset(rule.styleSheetId, p.range.startLine, p.range.startColumn);
                  const end = offset(rule.styleSheetId, p.range.endLine, p.range.endColumn);
                  key = `${sheetK}:${start}`;
                  if (!decl.has(key)) decl.set(key, { sheet: sheetK, start, end, selector: rule.selectorList.text, text: info.text.slice(start, end), matched: 0, wins: 0, beatenBy: {} });
                  decl.get(key).matched++;
                }
                explicites.push({ name: p.name, key });
                entrees.push({ name: p.name, imp: !!p.important, key, sheet: sheetK });
              }
              let orpheline = false;
              for (const p of rule.style.cssProperties) {
                if (p.disabled || p.parsedOk === false || p.range) continue;
                if (explicites.some(e => e.name === p.name)) continue; // simple copie d'une déclaration déjà comptée
                const owner = [...explicites].reverse().find(e => estLonghandDe(p.name, e.name));
                if (!owner) { orpheline = true; continue; }
                entrees.push({ name: p.name, imp: !!p.important, key: owner.key, sheet: sheetK });
              }
              if (orpheline) for (const e of explicites) if (e.key) decl.get(e.key).wins++;
            }
            if (g.inline) for (const p of g.inline.cssProperties || []) if (!p.disabled) entrees.push({ name: p.name, imp: !!p.important, key: null, sheet: 'inline' });
            /* Arbitrage par nom de propriété */
            const parNom = new Map();
            for (const e of entrees) { if (!parNom.has(e.name)) parNom.set(e.name, []); parNom.get(e.name).push(e); }
            for (const [, l] of parNom) {
              const imp = l.filter(e => e.imp);
              const w = (imp.length ? imp : l)[(imp.length ? imp : l).length - 1];
              if (w.key && decl.has(w.key)) decl.get(w.key).wins++;
              for (const e of l) if (e !== w && e.key && decl.has(e.key)) { const b = decl.get(e.key).beatenBy; b[w.sheet] = (b[w.sheet] || 0) + 1; }
            }
          }
        }
      }
      await page.close();
      process.stdout.write(`.`);
    }
  } finally { await browser.close(); }
  const tous = [...decl.values()];
  const candidats = tous.filter(d => d.matched > 0 && d.wins === 0 && TRAINER_ONLY.test(d.selector) && !SHARED.test(d.selector.replace(TRAINER_ONLY, '')) && !SHARED.test(d.selector));
  return { relevees: tous.length, candidats };
}

const apply = arg('apply', null);
if (apply) {
  const { candidats } = JSON.parse(fs.readFileSync(apply, 'utf8'));
  const { CSS, CSS_TABLE } = await import('../src/styles.js');
  const raw = fs.readFileSync('src/styles.js', 'utf8');
  let src = raw.replace(/\r\n/g, '\n');
  const base = { CSS: src.indexOf(CSS), CSS_TABLE: src.indexOf(CSS_TABLE) };
  if (base.CSS < 0 || base.CSS_TABLE < 0) throw new Error('styles.js ne correspond plus au relevé');
  const coupes = candidats.map(d => ({ a: base[d.sheet] + d.start, b: base[d.sheet] + d.end, t: d.text }))
    .sort((x, y) => y.a - x.a);
  for (const c of coupes) {
    if (src.slice(c.a, c.b) !== c.t) throw new Error(`décalage : ${c.t}`);
    let b = c.b; while (src[b] === ' ') b++;
    src = src.slice(0, c.a) + src.slice(b);
  }
  /* Règles devenues vides : `sel{}` → supprimées, SÉLECTEUR ENTIER compris.
     Piège mesuré : un sélecteur sur plusieurs lignes (`a,\nb{}`) dont on ne
     retirait que la dernière ligne laissait `a,` se greffer sur la règle
     suivante — elle s'appliquait alors à des éléments qu'elle ne visait pas.
     On remonte donc jusqu'à la fin de la construction précédente : `}`, `{`,
     `;` ou la fin d'un commentaire. Uniquement dans les deux chaînes CSS. */
  const videRe = /\{\s*\}/g;
  for (let guard = 0; guard < 5000; guard++) {
    videRe.lastIndex = 0;
    let m, fait = false;
    while ((m = videRe.exec(src))) {
      const a = m.index;
      if (a < base.CSS) continue;
      let s = a - 1;
      while (s >= 0 && src[s] !== '}' && src[s] !== '{' && src[s] !== ';' && !(src[s] === '/' && src[s - 1] === '*') && src[s] !== '`') s--;
      const sel = src.slice(s + 1, a);
      if (!sel.trim() || /[`$]/.test(sel)) continue;
      let e = a + m[0].length; while (src[e] === ' ' || src[e] === '\t') e++;
      if (src[e] === '\n') e++;
      /* garde le saut de ligne qui précède le sélecteur */
      let s0 = s + 1; while (src[s0] === '\n' || src[s0] === ' ' || src[s0] === '\t') s0++;
      src = src.slice(0, s0) + src.slice(e);
      fait = true; break;
    }
    if (!fait) break;
  }
  fs.writeFileSync('src/styles.js', raw.includes('\r\n') ? src.replace(/\n/g, '\r\n') : src);
  console.log(`${coupes.length} déclaration(s) retirée(s) de src/styles.js`);
} else {
  const r = await analyse();
  fs.writeFileSync(arg('out', 'trainer-css-dead.json'), JSON.stringify(r, null, 1));
  console.log(`\n${r.relevees} déclarations de styles.js relevées sur le Trainer, ${r.candidats.length} ne gagnent jamais (sélecteur propre au Trainer)`);
}

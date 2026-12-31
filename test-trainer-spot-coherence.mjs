/* Cohérence des spots SERVIS par le Trainer : on génère de vrais spots avec les
   fonctions de TrainerTab (empaquetées à la volée) et on vérifie que la table,
   la consigne et les boutons racontent le même coup. */
import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SPOTS, POSITIONS_BY_SIZE } from "./src/data/content.js";
import { mergeIdenticalActions } from "./src/trainerSpotActions.js";
import { trainerHandLedger } from "./src/trainerHandLedger.js";
import { attachPreflopLine } from "./src/preflopLine.js";
import { sizingContext, resolveTrainerAction } from "./src/trainerSizing.js";

const src = fs.readFileSync("./src/tabs/TrainerTab.jsx", "utf8")
  + "\nexport { buildQ as __file, validateTrainerSpot as __valide, TRAINER_POSTFLOP_ORDER as __ordre };\n";
const out = path.join(os.tmpdir(), `pf-spots-${process.pid}.mjs`);
await build({
  stdin: { contents: src, resolveDir: path.resolve("src/tabs"), loader: "jsx" },
  bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error", jsx: "automatic",
  define: { "import.meta.env": "{}", "import.meta.glob": "__glob" },
  loader: { ".png": "empty", ".svg": "empty", ".jpg": "empty", ".webp": "empty", ".css": "empty", ".mp3": "empty" },
  plugins: [{ name: "brut", setup(b) {
    b.onResolve({ filter: /\?(raw|url|worker)/ }, a => ({ path: a.path, namespace: "brut" }));
    b.onLoad({ filter: /.*/, namespace: "brut" }, () => ({ contents: "export default ''", loader: "js" }));
  } }],
  banner: { js: "const __glob=()=>({});import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
});
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
let mod;
try { mod = await import(pathToFileURL(out).href); } finally { fs.rmSync(out, { force: true }); }
const { __file, __valide, __ordre } = mod;

/* La file réelle : spots statiques, dynamiques et évolutifs, avec les filtres
   qu'un joueur peut poser. */
const __fusion = s => mergeIdenticalActions(s, __valide(s).ctx, POSITIONS_BY_SIZE[6]);
const __ligne = s => { attachPreflopLine(s); return s; };
const N = +(process.argv[2] || 150);
const base = { street: "Tous", cat: "Tous", fmt: "Tous", hp: "Tous", vp: "Tous" };
const FILTRES = [{}, { nplayers: 6 }, { nplayers: 9 }, { nplayers: 2 }, { street: "Preflop" }, { street: "Flop" }, { street: "Turn" }, { street: "River" },
  { street: "Turn", hp: "BTN", vp: "BB" }, { street: "Flop", hp: "BB", vp: "BTN" }, { street: "River", hp: "SB", vp: "BB" }, { hp: "BTN", vp: "BB" }, { hp: "BB", vp: "BTN" }, { hp: "CO", vp: "HJ" }, { hp: "UTG", vp: "BB" }, { stackEff: "10" }, { stackEff: "20", nplayers: 6 }, { stackEff: "40" }];
const spots = [];
for (const f of FILTRES) for (let i = 0; i < 3; i++) for (const x of __file({ ...base, ...f }, N)) spots.push([JSON.stringify(f) + (x.templateId && x.templateId !== "legacy-static" ? " ia" : ""), x]);

/* Les spots écrits à la main sont trop rares dans la file pour qu'un tirage les
   couvre : on les contrôle tous. */
spots.push(...SPOTS.map(x => ["statique", __fusion(__ligne({ ...x }))]));

const echecs = new Map();
const non = (code, sp, d) => { const e = echecs.get(code) || { n: 0, ex: [] }; e.n++; if (e.ex.length < 8) e.ex.push(`${sp.street} ${sp.hpos}/${sp.vpos} ${d}`); echecs.set(code, e); };
let vus = 0;
for (const [source, sp] of spots) {
  const fil = source[0] === "{" ? JSON.parse(source.split(" ")[0]) : {};
  if ((fil.street && fil.street !== sp.street) || (fil.hp && fil.hp !== sp.hpos) || (fil.vp && fil.vp !== sp.vpos)) non("filtre demandé non respecté", sp, source);
  const { valid, ctx } = __valide(sp);
  if (!valid) continue;                       // jamais servi au joueur
  vus++;
  const pre = /^pre/i.test(sp.street), c = {};
  if (pre) Object.assign(c, sp.line?.committed || { SB: .5, BB: 1 });
  for (const a of ctx.preActions) if (String(a.street || sp.street).toLowerCase() === sp.street.toLowerCase()) c[a.position] = Math.max(c[a.position] || 0, a.amountBb || 0);
  const toCall = +sp.toCall || 0, niveau = Math.max(0, ...Object.values(c)), h = c[sp.hpos] || 0;
  const dit = JSON.stringify(c);
  if (!pre) {
    if (!toCall && niveau > 0) non("mises posées alors que personne n'a misé", sp, `${source} ${dit}`);
    if (toCall && h > 0) non("Hero a déjà misé sur une street qu'il découvre", sp, `${source} ${dit} toCall ${toCall}`);
    const p = x => __ordre.indexOf(x);
    if (!toCall && p(sp.hpos) >= 0 && p(sp.vpos) >= 0 && p(sp.hpos) < p(sp.vpos) && ctx.preActions.some(a => a.street === sp.street && a.position === sp.vpos)) non("le vilain a parlé avant Hero qui est premier", sp, source);
  }
  /* Tout l'argent se joue par demi-blindes : un montant hors du pas est arrondi
     par le bouton et pas par la consigne (« à payer 21.8bb » / « Call 22bb »). */
  const horsPas = [["à payer", toCall], ["pot", +sp.pot || 0], ["mise affrontée", ctx.facing?.amount || 0], ...Object.entries(c)].filter(([, v]) => Math.abs(v * 2 - Math.round(v * 2)) > 1e-6);
  if (horsPas.length) non("montant hors du pas de 0.5bb", sp, `${source} ${sp.templateId || sp.cat} ${horsPas.map(([k, v]) => k + " " + v).join(", ")}`);
  if (Math.abs(niveau - h - toCall) > .01 && !(pre && !ctx.facing)) non("montant à payer ≠ mise affrontée", sp, `${source} ${dit} toCall ${toCall}`);
  /* La même comptabilité que la table : tapis restants et capacité adverse. */
  const lg = trainerHandLedger({ spot: sp, ctx, seatOrder: POSITIONS_BY_SIZE[sp.nplayers || 6], streetContributions: c, pot: sp.pot, seatStates: {}, toCall });
  const sz = sizingContext({ street: sp.street, streetCommitted: c, heroPos: sp.hpos, heroRemaining: lg.seats[sp.hpos].remaining, potBefore: sp.pot, toCall, opponentCapacity: lg.opponentCapacity });
  const r = sp.acts.map(a => resolveTrainerAction({ action: a, ctx: sz }));
  const suivre = r.find(x => x.family === "CALL" && !x.allIn);
  if (suivre && toCall > 0 && suivre.label !== `Call ${toCall}bb`) non("bouton Call ≠ montant à payer annoncé", sp, `${source} à payer ${toCall}bb / ${suivre.label}`);
  if (toCall > 0 && r.some(x => x.family === "CHECK")) non("Check proposé face à une mise", sp, `${source} ${sp.acts.map(a => a.id + ":" + a.l)}`);
  if (!pre && !toCall && r.some(x => x.family === "FOLD")) non("Fold proposé sans mise", sp, source);
  if (!sp.acts[sp.ok]) non("bonne réponse absente des boutons", sp, source);
  if (sp.acts.some(a => sp.freq && !Number.isFinite(sp.freq[a.id]))) non("bouton sans fréquence", sp, `${source} ${sp.acts.map(a => a.id)} ${JSON.stringify(sp.freq)}`);
  if (new Set(r.map(x => x.label)).size !== r.length) non("deux boutons identiques", sp, `${source} ${sp.acts.map(a => a.l + "=" + a.s)} → ${r.map(x => x.label)} (${sp.stack}, pot ${sp.pot})`);
}
console.log(`${vus} spots servables contrôlés sur ${spots.length} générés`);
for (const [k, e] of echecs) { console.log(`✗ ${k} : ${e.n}`); e.ex.forEach(x => console.log("    " + x)); }
if (vus < spots.length * .5) { console.log("✗ trop peu de spots valides pour conclure"); process.exit(1); }
if (echecs.size) process.exit(1);
console.log("✅ Spots cohérents : mises, montants à payer et boutons concordent");
process.exit(0);

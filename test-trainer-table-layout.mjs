/* Table du Trainer 2027 : aucun objet réservé n'en touche un autre, tout tient
   dans la zone, et chaque mise est plus près de son joueur que des autres. */
import { fitTableLayout, computeTableLayout, layoutRects, overlaps } from "./src/trainer2027/tableLayout.js";

const ZONES = {
  "1T 1901": [1395, 483], "1T 1366": [860, 361], "2T 1901": [682, 567], "2T 1366": [414, 432],
  "3T/4T 1901": [682, 221], "3T 1366": [272, 468], "4T 1366": [201, 468],
  "mobile": [390, 380], "mobile haut": [360, 460], "1T 2560": [2050, 900],
};
let ok = 0, ko = 0;
const verifie = (c, m) => { if (c) ok++; else { ko++; console.error("ECHEC", m); } };
const dist = (a, b) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));

function controle(nom, w, h, n, heroSlot, bavard) {
  const l = computeTableLayout({ w, h, n, heroSlot });
  verifie(l, `${nom} ${n}J hero@${heroSlot} : aucune disposition`);
  if (!l) return;
  const rs = layoutRects(l);
  for (let i = 0; i < rs.length; i++) {
    const a = rs[i];
    verifie(a.r.x >= -.01 && a.r.y >= -.01 && a.r.x + a.r.w <= w + .02 && a.r.y + a.r.h <= h + .02, `${nom} ${n}J ${a.nom} hors zone`);
    for (let j = i + 1; j < rs.length; j++) verifie(!overlaps(a.r, rs[j].r), `${nom} ${n}J ${a.nom} touche ${rs[j].nom}`);
  }
  l.slots.forEach((s, i) => {
    const moi = Math.min(dist(s.bet, s.pod), dist(s.bet, s.cards));
    l.slots.forEach((o, j) => { if (i !== j) verifie(Math.min(dist(s.bet, o.pod), dist(s.bet, o.cards)) > moi, `${nom} ${n}J mise ${i} plus près de ${j}`); });
  });
  verifie(l.sizes.fs >= 9, `${nom} ${n}J texte trop petit`);
  if (bavard) console.log(`${nom.padEnd(12)} ${n}J ${l.format}/${l.variante} s=${l.sizes.s.toFixed(2)} hero ${l.sizes.hw.toFixed(0)}x${l.sizes.hh.toFixed(0)} board ${l.sizes.bw.toFixed(0)} dos ${l.sizes.cw.toFixed(0)} feutre ${l.felt.w.toFixed(0)}x${l.felt.h.toFixed(0)}`);
}
for (const [nom, [w, h]] of Object.entries(ZONES)) for (let n = 2; n <= 9; n++) controle(nom, w, h, n, 0, process.argv.includes("-v"));
/* Vue « à sa position » : le Hero peut être assis n'importe où. */
for (const [nom, [w, h]] of Object.entries(ZONES)) for (const n of [6, 9]) for (let s = 1; s < n; s++) controle(nom, w, h, n, s);
/* Redimensionnement continu : pas de taille intermédiaire sans solution. */
verifie(fitTableLayout({ w: 200, h: 130, n: 9 }), "repli très petite tuile");
for (let w = 257; w <= 1400; w += 57) for (let h = 200; h <= 620; h += 61) controle(`libre ${w}x${h}`, w, h, 6, 0);
console.log(`${ok} vérifications OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);

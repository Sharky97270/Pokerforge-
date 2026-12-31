/* PokerForge — Trainer 2027 : moteur de placement de la table.

   Une seule règle : chaque objet possède un RECTANGLE RÉSERVÉ, et deux
   rectangles ne se touchent jamais. La mise d'un joueur a donc sa place même
   quand il n'a rien misé, et rien ne bouge pendant la main.

   Le moteur cherche la plus grande échelle pour laquelle tout tient, puis
   agrandit la main du Hero et le board tant qu'aucun rectangle ne se touche.
   La forme suit la tuile (large ou en hauteur) au lieu d'imposer un ovale.

   Module PUR (ni React ni DOM), tout est en pixels. Testé par
   test-trainer-table-layout.mjs. */

const rect = (x, y, w, h) => ({ x, y, w, h });
const centre = (cx, cy, w, h) => rect(cx - w / 2, cy - h / 2, w, h);
export const overlaps = (a, b, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const ecart = (a, b) => Math.hypot(
  Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)),
  Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)),
);
const union = (a, b) => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return rect(x, y, Math.max(a.x + a.w, b.x + b.w) - x, Math.max(a.y + a.h, b.y + b.h) - y);
};

/* Places dans le sens du jeu ; l'index 0 est le bas-centre.
   [bord, position le long du bord]. */
const LARGE = {
  2: [["T", .5]],
  3: [["T", .24], ["T", .76]],
  4: [["L", .5], ["T", .5], ["R", .5]],
  5: [["L", .56], ["T", .27], ["T", .73], ["R", .56]],
  6: [["L", .6], ["T", .19], ["T", .5], ["T", .81], ["R", .6]],
  7: [["B", .14], ["L", .42], ["T", .3], ["T", .7], ["R", .42], ["B", .86]],
  8: [["B", .15], ["L", .46], ["T", .2], ["T", .5], ["T", .8], ["R", .46], ["B", .85]],
  9: [["B", .15], ["L", .48], ["T", .15], ["T", .385], ["T", .615], ["T", .85], ["R", .48], ["B", .85]],
};
const HAUTE = {
  2: [["T", .5]],
  3: [["L", .28], ["R", .28]],
  4: [["L", .4], ["T", .5], ["R", .4]],
  5: [["L", .66], ["L", .2], ["R", .2], ["R", .66]],
  6: [["L", .68], ["L", .24], ["T", .5], ["R", .24], ["R", .68]],
  7: [["L", .7], ["L", .3], ["T", .22], ["T", .78], ["R", .3], ["R", .7]],
  8: [["L", .74], ["L", .5], ["L", .2], ["T", .5], ["R", .2], ["R", .5], ["R", .74]],
  9: [["L", .76], ["L", .53], ["L", .27], ["T", .22], ["T", .78], ["R", .27], ["R", .53], ["R", .76]],
};

/* Plafond des cartes : une part de la hauteur de la table, pour qu'elles ne la
   dominent jamais, avec un plancher de lisibilité dans les petites tuiles. */
const plafonds = h => {
  const hero = Math.max(48, Math.min(84, h * .19), Math.min(120, h * .13));
  return { hero, board: Math.max(40, hero * .8), dos: Math.max(42, hero * .5) };
};

/* Tailles des objets pour une échelle `s`. Le texte a un plancher : en dessous
   de 9 px il ne se lit plus, et c'est alors le reste qui rétrécit. */
function tailles(s, fHero, fBoard, avatar, max) {
  const fs = Math.max(9, 13 * s);
  const av = avatar ? Math.max(16, 36 * s) : 0;
  const cw = Math.min(max.dos, Math.max(14, 36 * s));
  const hw = Math.min(max.hero, 74 * s * fHero), bw = Math.min(max.board, 58 * s * fBoard);
  const potFs = Math.max(10, 17 * s);
  return {
    s, fs, av, potFs,
    podH: Math.max(fs * 2.3 + (avatar ? 4 : 2), av + 4), podW: av + 7 * .62 * fs + (avatar ? 18 : 15),
    cw, ch: cw * 1.4, cg: Math.max(1, 2 * s),
    hw, hh: hw * 1.4, hg: Math.max(2, 5 * s),
    bw, bh: bw * 1.4, bg: Math.max(2, 5 * s),
    betFs: fs, betH: fs + Math.max(6, 8 * s), betW: fs * 1.25 + 7 * .62 * fs + 13,
    potH: potFs + Math.max(6, 9 * s), potW: potFs * 9.4,
    gap: Math.max(2, 6 * s),
  };
}

/* Pastille + cartes d'un siège. `variante` : la main du Hero au-dessus de sa
   pastille ("pile") ou à côté ("cote"), ce qui économise la hauteur. */
function bloc(k, place, felt, hero, variante) {
  const [bord, t] = place;
  const cw = hero ? 2 * k.hw + k.hg : 2 * k.cw + k.cg;
  const ch = hero ? k.hh : k.ch;
  const w = Math.max(k.podW, cw), g = Math.max(1, k.gap * .35);
  if (bord === "T") {
    const cx = felt.x + felt.w * t, y = felt.y - k.podH / 2;
    return { pod: rect(cx - k.podW / 2, y, k.podW, k.podH), cards: rect(cx - cw / 2, y + k.podH + g, cw, ch) };
  }
  if (bord === "B") {
    const cx = felt.x + felt.w * t, bas = felt.y + felt.h + k.podH / 2;
    if (hero && variante === "cote")
      return { cards: rect(cx - cw / 2, bas - ch, cw, ch), pod: rect(cx + cw / 2 + g + 1, bas - k.podH, k.podW, k.podH) };
    return { pod: rect(cx - k.podW / 2, bas - k.podH, k.podW, k.podH), cards: rect(cx - cw / 2, bas - k.podH - g - ch, cw, ch) };
  }
  const cy = felt.y + felt.h * t, total = k.podH + g + ch;
  const x = bord === "L" ? felt.x - k.podW * .3 : felt.x + felt.w + k.podW * .3 - w;
  const y = cy - total / 2;
  const px = bord === "L" ? x : x + w - k.podW;
  const cx = px + k.podW / 2 - cw / 2;
  return { cards: rect(Math.max(x, Math.min(cx, x + w - cw)), y, cw, ch), pod: rect(px, y + ch + g, k.podW, k.podH) };
}

/* Places possibles d'une mise, de la plus naturelle (devant le joueur, vers le
   centre) à la moins bonne. */
function candidatsMise(b, bord, k, felt) {
  const u = union(b.pod, b.cards), g = k.gap, w = k.betW, h = k.betH;
  const cx = u.x + u.w / 2, cy = u.y + u.h / 2, c = b.cards;
  const versD = cx <= felt.x + felt.w / 2;
  const droite = y => rect(u.x + u.w + g, y, w, h), gauche = y => rect(u.x - g - w, y, w, h);
  const cDroite = y => rect(c.x + c.w + g, y, w, h), cGauche = y => rect(c.x - g - w, y, w, h);
  const dessous = dx => rect(cx - w / 2 + dx, u.y + u.h + g, w, h), dessus = dx => rect(cx - w / 2 + dx, u.y - g - h, w, h);
  const cote = versD ? [droite, cDroite, gauche, cGauche] : [gauche, cGauche, droite, cDroite];
  const mi = c.y + c.h / 2 - h / 2, d = (versD ? 1 : -1) * w * .45;
  if (bord === "T") return [dessous(0), dessous(d), dessous(-d), cote[1](mi), cote[3](mi), cote[1](c.y + c.h - h), cote[3](c.y + c.h - h)];
  if (bord === "B") return [dessus(0), dessus(d), dessus(-d), cote[1](c.y), cote[3](c.y), cote[1](mi), cote[3](mi)];
  return [cote[0](cy - h / 2), cote[1](mi), cote[0](b.pod.y + b.pod.h / 2 - h / 2), cote[0](u.y), cote[0](u.y + u.h - h), dessus(d), dessous(d), dessus(0), dessous(0)];
}

function essai({ w, h, places, heroSlot, s, fHero, fBoard, variante, aspect, avatar, soigne }) {
  const k = tailles(s, fHero, fBoard, avatar, plafonds(h));
  const mx = k.podW * .3 + 2, my = k.podH / 2 + 2;
  let fw = w - 2 * mx, fh = h - 2 * my;
  if (fw <= 0 || fh <= 0) return null;
  fw = Math.min(fw, fh * aspect.max); fh = Math.min(fh, fw * aspect.maxH);
  const felt = rect((w - fw) / 2, (h - fh) / 2, fw, fh);
  const zone = rect(0, 0, w, h);
  const dedans = r => r.x >= 0 && r.y >= 0 && r.x + r.w <= zone.w + .01 && r.y + r.h <= zone.h + .01;

  const blocs = places.map((p, i) => bloc(k, p, felt, i === heroSlot, variante));
  const fixes = [];
  for (const [i, b] of blocs.entries()) {
    if (!dedans(b.pod) || !dedans(b.cards)) return null;
    for (const r of [b.pod, b.cards]) {
      if (fixes.some(o => o.i !== i && overlaps(o.r, r, k.gap * .6))) return null;
      fixes.push({ i, r });
    }
  }

  /* Colonne centrale : pot au-dessus du board, cherchée entre le siège du haut
     et la main du bas. */
  const boardW = 5 * k.bw + 4 * k.bg, hCentre = k.potH + k.gap + k.bh, cx = w / 2;
  let haut = felt.y + k.gap, bas = felt.y + felt.h - k.gap;
  for (const { r } of fixes) {
    if (r.x > cx + boardW / 2 || r.x + r.w < cx - boardW / 2) continue;
    if (r.y + r.h / 2 < h / 2) haut = Math.max(haut, r.y + r.h + k.gap); else bas = Math.min(bas, r.y - k.gap);
  }
  const jeu = bas - haut - hCentre;
  if (jeu < 0 || boardW > felt.w - 2 * k.gap || k.potW > felt.w - 2 * k.gap) return null;
  const reserve = k.betH + k.gap;
  const departs = [...new Set([
    jeu / 2, Math.max(0, jeu - reserve), Math.min(jeu, reserve), 0, jeu,
  ].map(v => Math.round(v)))].filter(v => v <= jeu + .5);

  /* En recherche d'échelle la première solution suffit ; au rendu final
     (`soigne`) on garde celle où les mises sont le plus devant leur joueur. */
  let choix = null;
  for (const d of departs) {
    const y = haut + Math.min(d, jeu);
    const pot = rect(cx - k.potW / 2, y, k.potW, k.potH);
    const board = rect(cx - boardW / 2, y + k.potH + k.gap, boardW, k.bh);
    if (fixes.some(o => overlaps(o.r, pot, k.gap * .6) || overlaps(o.r, board, k.gap * .6))) continue;
    const obstacles = [...fixes.map(o => o.r), pot, board];
    const enveloppes = blocs.map(b => [b.pod, b.cards]);
    const dist = (r, i) => Math.min(ecart(r, enveloppes[i][0]), ecart(r, enveloppes[i][1]));
    /* Une mise n'est acceptée que si elle est nettement plus près de son
       joueur que de tout autre : on doit savoir à qui elle est. */
    const naturel = blocs.map((b, i) => candidatsMise(b, places[i][0], k, felt));
    const options = naturel.map((c, i) => c.filter(r => {
      if (!dedans(r) || obstacles.some(o => overlaps(o, r, 2))) return false;
      const moi = dist(r, i);
      return blocs.every((_, j) => j === i || dist(r, j) > moi * 1.3);
    }));
    if (options.some(o => !o.length)) continue;
    const ordre = options.map((_, i) => i).sort((a, b) => options[a].length - options[b].length);
    const mises = new Array(places.length); let pas = 0;
    const pose = n => {
      if (n === ordre.length) return true;
      if (++pas > 3000) return false;
      const i = ordre[n];
      for (const r of options[i]) {
        if (ordre.slice(0, n).some(j => overlaps(mises[j], r, 3))) continue;
        mises[i] = r;
        if (pose(n + 1)) return true;
      }
      return false;
    };
    if (!pose(0)) continue;
    const out = { k, felt, pot, board, slots: blocs.map((b, i) => ({ ...b, bet: mises[i], bord: places[i][0] })) };
    if (!soigne) return out;
    const cout = mises.reduce((t, r, i) => t + naturel[i].indexOf(r), 0);
    if (!choix || cout < choix.cout) choix = { cout, out };
  }
  return choix && choix.out;
}

const cache = new Map();

/**
 * @param w,h       zone disponible, en px
 * @param n         nombre de joueurs (2 à 9)
 * @param heroSlot  place du Hero (0 = bas-centre)
 * @returns { felt, pot, board, slots:[{pod,cards,bet,bord}], sizes, format } ou null
 */
export function computeTableLayout({ w, h, n = 6, heroSlot = 0 } = {}) {
  w = Math.round(w); h = Math.round(h);
  if (!(w > 60) || !(h > 60) || !LARGE[n]) return null;
  const cle = `${w}x${h}:${n}:${heroSlot}`;
  if (cache.has(cle)) return cache.get(cle);
  let best = null;
  for (const [format, table] of [["large", LARGE], ["haute", HAUTE]]) {
    const places = [["B", .5], ...table[n]];
    /* Une table, pas un couloir : au plus 2,45 fois plus large que haute. Seule
       une tuile très basse (4T) garde toute sa largeur, sinon rien n'y tient. */
    const aspect = format === "large" ? { max: h < 260 ? 3.1 : 2.45, maxH: 1 } : { max: 1.35, maxH: w < 300 ? 2.4 : 1.75 };
    /* Le portrait ne cède sa place que dans une tuile vraiment étroite. */
    for (const avatar of w < 300 || h < 170 ? [true, false] : [true]) for (const variante of heroSlot === 0 ? ["pile", "cote"] : ["pile"]) {
      const base = { w, h, places, heroSlot, variante, aspect, avatar };
      let r = null, s = 1.3, fHero = 1, fBoard = 1;
      for (; s > .15; s *= .965) { r = essai({ ...base, s, fHero, fBoard }); if (r) break; }
      if (!r) continue;
      for (let bouge = true; bouge;) {
        bouge = false;
        if (r.k.bw < plafonds(h).board - .5) { const e = essai({ ...base, s, fHero, fBoard: fBoard * 1.05 }); if (e) { r = e; fBoard *= 1.05; bouge = true; } }
        if (r.k.hw < plafonds(h).hero - .5 && r.k.hw < r.k.bw * 1.4) { const e = essai({ ...base, s, fHero: fHero * 1.05, fBoard }); if (e) { r = e; fHero *= 1.05; bouge = true; } }
      }
      r = essai({ ...base, s, fHero, fBoard, soigne: true }) || r;
      const score = r.k.hw + 1.6 * r.k.bw + r.k.cw + 14 * Math.min(1.1, r.k.s) + (variante === "pile" ? 4 : 0) + (avatar ? 6 : 0);
      if (!best || score > best.score) best = { score, format, variante, ...r };
    }
  }
  const out = best && { format: best.format, variante: best.variante, felt: best.felt, pot: best.pot, board: best.board, slots: best.slots, sizes: best.k, w, h };
  if (cache.size > 200) cache.clear();
  cache.set(cle, out);
  return out;
}

/** Arrondi du feutre : des coins francs et de vrais bords droits. */
export const feltRadius = felt => Math.min(felt.w, felt.h) * .3;

/** Tous les rectangles réservés, nommés : pour les tests et l'audit. */
export function layoutRects(l) {
  const out = [{ nom: "pot", r: l.pot }, { nom: "board", r: l.board }];
  l.slots.forEach((s, i) => out.push({ nom: `pastille ${i}`, r: s.pod }, { nom: `cartes ${i}`, r: s.cards }, { nom: `mise ${i}`, r: s.bet }));
  return out;
}

/* Tuile trop petite même pour l'échelle minimale : on calcule sur une zone plus
   grande et on réduit l'ensemble, plutôt que de laisser des objets se toucher. */
export function fitTableLayout({ w, h, n, heroSlot = 0 } = {}) {
  if (!(w > 60) || !(h > 60)) return null;
  for (let f = 1; f < 4; f *= 1.12) {
    const layout = computeTableLayout({ w: w * f, h: h * f, n, heroSlot });
    if (layout) return { layout, scale: f === 1 ? 1 : w / layout.w };
  }
  return null;
}

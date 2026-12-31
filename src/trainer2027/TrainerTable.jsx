/* PokerForge — Trainer 2027 : LA table, commune à 1T, 2T, 3T, 4T et au mobile.

   Elle ne décide d'aucune position : `tableLayout.js` réserve un rectangle à
   chaque objet, elle peint dedans. Elle ne décide d'aucun montant non plus :
   TrainerTab lui passe un modèle déjà résolu (sièges, mises, pot). */
import React from "react";
import { getSuitStyle } from "../components/table/deck.js";
import { PlayerAvatarPremium } from "../components/table/Avatars.jsx";
import { normalizeChipTheme } from "../components/poker/chips/index.js";
import { fitTableLayout, feltRadius } from "./tableLayout.js";

const px = r => ({ left: r.x, top: r.y, width: r.w, height: r.h });

/* Enseignes et figures dessinées : une police système les rend différemment
   d'un appareil à l'autre. */
const ENSEIGNE = {
  "♠": "M50 5C61 27 92 42 92 66c0 14-10 23-22 23-7 0-12-3-16-8 1 8 4 13 9 17H37c5-4 8-9 9-17-4 5-9 8-16 8C18 89 8 80 8 66 8 42 39 27 50 5Z",
  "♥": "M50 94C38 78 7 60 7 34 7 18 18 8 30 8c9 0 16 5 20 13C54 13 61 8 70 8c12 0 23 10 23 26 0 26-31 44-43 60Z",
  "♦": "M50 4C58 22 71 38 87 50 71 62 58 78 50 96 42 78 29 62 13 50 29 38 42 22 50 4Z",
  "♣": "M50 5c12 0 21 9 21 21 0 7-3 12-7 16 3-1 5-1 8-1 12 0 21 9 21 21s-9 21-21 21c-8 0-14-4-18-10 1 11 4 18 10 24H36c6-6 9-13 10-24-4 6-10 10-18 10C16 83 7 74 7 62s9-21 21-21c3 0 5 0 8 1-4-4-7-9-7-16C29 14 38 5 50 5Z",
};
const FIGURE = {
  K: "M8 30 27 50 38 20 45 26 45 17 38 17 38 10 45 10 45 3 55 3 55 10 62 10 62 17 55 17 55 26 62 20 73 50 92 30 84 76H16ZM16 82H84V94H16Z",
  Q: "M50 8a7 7 0 1 1-.1 0ZM11 26a6 6 0 1 1-.1 0ZM89 26a6 6 0 1 1-.1 0ZM13 40 31 58 50 24 69 58 87 40 80 78H20ZM20 84H80V94H20Z",
  J: "M50 3 59 15V58H41V15ZM22 62H78V73H22ZM43 77H57V88H43ZM50 86a6 6 0 1 1-.1 0Z",
};
/* Largeur du board sous laquelle le détail devient du bruit. Un seul seuil par
   table : la main et le board gardent toujours le même dessin. */
const DETAIL_MIN = 42;
const Trace = ({ d, className }) => <svg className={className} viewBox="0 0 100 100" aria-hidden="true"><path d={d} fillRule="evenodd" /></svg>;

function CarteFace({ c, w, fine, delay = 0 }) {
  const st = getSuitStyle(c.s), r = c.r === "T" ? "10" : c.r;
  const figure = fine && FIGURE[r];
  return (
    <div className={`tb-card ${fine ? "tb-fine" : "tb-mini"}`} data-c={r + c.s} style={{ width: w, height: w * 1.4, "--cw": `${w}px`, "--suit": st.color, animationDelay: `${delay}s` }}>
      <b className={r === "10" ? "dix" : undefined}>{r}</b>
      {fine && <Trace className="tb-pip" d={ENSEIGNE[c.s]} />}
      <Trace className={figure ? "tb-motif tb-figure" : "tb-motif"} d={figure || ENSEIGNE[c.s]} />
    </div>
  );
}
const CarteDos = ({ w }) => <div className="tb-card tb-back" style={{ width: w, height: w * 1.4, "--cw": `${w}px` }} />;

function Jeton({ size, cols }) {
  return <span className="tb-chip" style={{ width: size, height: size, "--c1": cols[0], "--c2": cols[1] || cols[0] }} />;
}

/* Couleur du jeton selon le montant, dans la palette du thème choisi. */
const couleurs = (theme, montant, all) => {
  const c = normalizeChipTheme(theme).cols;
  const i = all ? 3 : montant <= 1 ? 0 : montant <= 5 ? 1 : montant <= 16 ? 2 : montant <= 60 ? 3 : 4;
  return [c[i % c.length], "#f4f8ff"];
};
const TAILLE_JETON = { small: .85, compact: .85, large: 1.15 };

function Siege({ s, slot, k, onRange }) {
  const { pod, cards } = slot;
  const cw = s.isHero ? k.hw : k.cw, g = s.isHero ? k.hg : k.cg;
  const main = s.isHero ? s.cards : s.revealed;
  return (
    <div className={`tb-seat${s.isHero ? " hero" : s.isVillain ? " villain" : ""}${s.folded ? " folded" : ""}${s.active ? " active" : ""}${s.inPot ? " in-pot" : ""}`} data-seat={s.pos}>
      <div className={`tb-cards${s.isHero ? " tb-hero-cards" : main ? " tb-showdown" : " tb-backs"}`} data-folded={s.folded ? "1" : undefined}
        style={{ ...px(cards), gap: g, alignItems: s.folded && !s.isHero ? (slot.bord === "T" ? "flex-start" : "flex-end") : undefined }}>
        {s.folded && !s.isHero
          ? <span className="tb-fold" style={{ fontSize: k.fs * .82 }}>Fold</span>
          : main ? main.map((c, i) => <CarteFace key={i} c={c} w={cw} fine={k.bw >= DETAIL_MIN} delay={i * .05} />)
          : <><CarteDos w={cw} /><CarteDos w={cw} /></>}
      </div>
      <div className={`tb-pod${onRange ? " tb-clic" : ""}`} style={{ ...px(pod), fontSize: k.fs, borderRadius: k.av ? pod.h / 2 : 7, paddingLeft: k.av ? 2 : 5 }}
        onClick={onRange || undefined} title={onRange ? (s.isHero ? "Voir ma range" : "Voir la range du vilain") : undefined}>
        {k.av > 0 && (s.verdict
          ? <span className="tb-verdict" style={{ width: k.av, height: k.av, fontSize: k.av * .55, "--v": s.verdict.color }}>{s.verdict.icon}</span>
          : <span className="tb-avatar" style={{ width: k.av, height: k.av }}>
              <PlayerAvatarPremium isHero={s.isHero} isVillain={s.isVillain} profile={s.profile} size={Math.round(k.av)} active={s.active} compact />
            </span>)}
        <span className="tb-id">
          <span className="tb-pos">{s.pos}{s.dealer && <em className="tb-dealer" title="Bouton" aria-label="Bouton" />}</span>
          <span className="tb-stack">{s.stackLabel}</span>
        </span>
      </div>
    </div>
  );
}

function Mise({ s, r, k, fmt, theme, sizeMode }) {
  const amount = s.bet?.amount || 0;
  if (!(amount > 0)) {
    if (s.thinking) return <div className="tb-bet tb-think" style={px(r)}><i /><i /><i /></div>;
    if (s.said) return <div className="tb-bet tb-said" data-seat={s.pos} style={{ ...px(r), fontSize: k.betFs * .92 }}>{s.said}</div>;
    return null;
  }
  const { kind, label, allIn } = s.bet;
  return (
    <div className={`tb-bet tb-${allIn ? "allin" : kind}`} data-seat={s.pos} data-bb={amount} data-kind={allIn ? "allin" : kind} data-label={label || undefined}
      style={{ ...px(r), fontSize: k.betFs }} title={`${s.pos} · ${allIn ? "All-in" : label || ""} ${fmt(amount)}`}>
      <Jeton size={k.betFs * 1.15 * (TAILLE_JETON[sizeMode] || 1)} cols={couleurs(theme, amount, allIn)} />
      <span>{fmt(amount)}</span>
    </div>
  );
}

/**
 * @param seats  sièges dans l'ordre du jeu, le premier occupant la place du bas
 * @param collect [{pos, amount}] mises en route vers le pot
 * @param onCollected appelé quand le dernier jeton est arrivé
 */
export function TrainerTable({ area, seats, board = [], boardKey, pot, potPop, collect = [], collectId, collectMs = 500, onCollected, fmt, state = "", theme, sizeMode, onRange }) {
  const heroSlot = Math.max(0, seats.findIndex(s => s.isHero));
  const fit = area ? fitTableLayout({ w: area.w, h: area.h, n: seats.length, heroSlot }) : null;
  if (!fit) return null;
  const { layout: l, scale } = fit, k = l.sizes;
  const c = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  /* Avant le flop la place du board est libre : le pot l'occupe, au centre. */
  const potR = board.length ? l.pot : { ...l.pot, y: l.board.y + l.board.h / 2 - l.pot.h / 2 };
  /* Seuls les jetons dessinés comptent : le dernier annonce la fin du trajet. */
  const enVol = collect.map(x => ({ ...x, n: seats.findIndex(s => s.pos === x.pos) })).filter(x => x.n >= 0);
  const enRoute = new Set(enVol.map(x => x.pos));
  return (
    <div className="tb-root" data-format={l.format} data-scale={k.s.toFixed(2)} style={{ width: l.w, height: l.h, transform: scale !== 1 ? `scale(${scale})` : undefined }}>
      <div className={`tb-felt${state ? ` ${state}` : ""}`} style={{ ...px(l.felt), borderRadius: feltRadius(l.felt) }}><span className="tb-line" /></div>

      <div className={`tb-pot${potPop ? " pop" : ""}`} style={{ ...px(potR), fontSize: k.potFs }}>
        <span><small>POT</small><b className="pf-pot-value">{fmt(pot)}</b></span>
      </div>

      {board.length > 0 && (
        <div className="tb-board" key={boardKey} style={{ ...px(l.board), gap: k.bg }}>
          {board.map((x, i) => <CarteFace key={i} c={x} w={k.bw} fine={k.bw >= DETAIL_MIN} delay={i * .07} />)}
          {Array.from({ length: Math.max(0, 5 - board.length) }, (_, i) => <span key={`v${i}`} className="tb-vide" style={{ width: k.bw, height: k.bh }} />)}
        </div>
      )}

      {seats.map((s, i) => <Siege key={s.pos} s={s} slot={l.slots[i]} k={k} onRange={onRange && (s.isHero || s.isVillain) ? onRange : null} />)}
      {seats.map((s, i) => enRoute.has(s.pos) && !(s.bet?.amount > 0) ? null : <Mise key={`m-${s.pos}`} s={s} r={l.slots[i].bet} k={k} fmt={fmt} theme={theme} sizeMode={sizeMode} />)}

      {enVol.map((x, i) => {
        const r = l.slots[x.n].bet, a = c(r), b = c(potR);
        return (
          <div key={`c-${collectId}-${x.pos}`} className="tb-bet tb-collect" data-seat={x.pos} data-collect={collectId} onAnimationEnd={i === enVol.length - 1 ? onCollected : undefined}
            style={{ ...px(r), fontSize: k.betFs, "--dx": `${b.x - a.x}px`, "--dy": `${b.y - a.y}px`, animationDuration: `${collectMs}ms`, animationDelay: `${i * 28}ms` }}>
            <Jeton size={k.betFs * 1.15} cols={couleurs(theme, x.amount)} /><span>{fmt(x.amount)}</span>
          </div>
        );
      })}
    </div>
  );
}

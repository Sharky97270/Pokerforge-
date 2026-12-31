/* PokerForge — Trainer 2027 : LA table, commune à 1T, 2T, 3T, 4T et au mobile.

   Elle ne décide d'aucune position : `tableLayout.js` réserve un rectangle à
   chaque objet, elle peint dedans. Elle ne décide d'aucun montant non plus :
   TrainerTab lui passe un modèle déjà résolu (sièges, mises, pot). */
import React from "react";
import { getSuitStyle } from "../components/table/deck.js";
import { PlayerAvatarPremium } from "../components/table/Avatars.jsx";
import { normalizeChipTheme } from "../components/poker/chips/index.js";
import { fitTableLayout } from "./tableLayout.js";

const px = r => ({ left: r.x, top: r.y, width: r.w, height: r.h });

function CarteFace({ c, w, delay = 0 }) {
  const st = getSuitStyle(c.s);
  return (
    <div className="tb-card" style={{ width: w, height: w * 1.4, "--cw": `${w}px`, "--suit": st.color, animationDelay: `${delay}s` }}>
      <b>{c.r === "T" ? "10" : c.r}</b><i>{c.s}</i>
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
          : main ? main.map((c, i) => <CarteFace key={i} c={c} w={cw} delay={i * .05} />)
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
 */
export function TrainerTable({ area, seats, board = [], boardKey, pot, potPop, collect = [], collectMs = 500, fmt, state = "", theme, sizeMode, onRange }) {
  const heroSlot = Math.max(0, seats.findIndex(s => s.isHero));
  const fit = area ? fitTableLayout({ w: area.w, h: area.h, n: seats.length, heroSlot }) : null;
  if (!fit) return null;
  const { layout: l, scale } = fit, k = l.sizes;
  const c = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  /* Avant le flop la place du board est libre : le pot l'occupe, au centre. */
  const potR = board.length ? l.pot : { ...l.pot, y: l.board.y + l.board.h / 2 - l.pot.h / 2 };
  const enRoute = new Set(collect.map(x => x.pos));
  return (
    <div className="tb-root" data-format={l.format} data-scale={k.s.toFixed(2)} style={{ width: l.w, height: l.h, transform: scale !== 1 ? `scale(${scale})` : undefined }}>
      <div className={`tb-felt${state ? ` ${state}` : ""}`} style={{ ...px(l.felt), borderRadius: Math.min(l.felt.w, l.felt.h) * .46 }}><span className="tb-line" /></div>

      <div className={`tb-pot${potPop ? " pop" : ""}`} style={{ ...px(potR), fontSize: k.potFs }}>
        <span><small>POT</small><b className="pf-pot-value">{fmt(pot)}</b></span>
      </div>

      {board.length > 0 && (
        <div className="tb-board" key={boardKey} style={{ ...px(l.board), gap: k.bg }}>
          {board.map((x, i) => <CarteFace key={i} c={x} w={k.bw} delay={i * .07} />)}
          {Array.from({ length: Math.max(0, 5 - board.length) }, (_, i) => <span key={`v${i}`} className="tb-vide" style={{ width: k.bw, height: k.bh }} />)}
        </div>
      )}

      {seats.map((s, i) => <Siege key={s.pos} s={s} slot={l.slots[i]} k={k} onRange={onRange && (s.isHero || s.isVillain) ? onRange : null} />)}
      {seats.map((s, i) => enRoute.has(s.pos) ? null : <Mise key={`m-${s.pos}`} s={s} r={l.slots[i].bet} k={k} fmt={fmt} theme={theme} sizeMode={sizeMode} />)}

      {collect.map((x, i) => {
        const n = seats.findIndex(s => s.pos === x.pos);
        if (n < 0) return null;
        const r = l.slots[n].bet, a = c(r), b = c(potR);
        return (
          <div key={`c-${x.pos}`} className="tb-bet tb-collect" data-seat={x.pos}
            style={{ ...px(r), fontSize: k.betFs, "--dx": `${b.x - a.x}px`, "--dy": `${b.y - a.y}px`, animationDuration: `${collectMs}ms`, animationDelay: `${i * 28}ms` }}>
            <Jeton size={k.betFs * 1.15} cols={couleurs(theme, x.amount)} /><span>{fmt(x.amount)}</span>
          </div>
        );
      })}
    </div>
  );
}

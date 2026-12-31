/* Boutons d'un spot : deux actions qui donnent le MÊME coup n'en font qu'une.

   Les gabarits proposent des tailles en part de pot sans connaître le tapis qui
   reste : à 18bb derrière un pot de 44, « Bet 50% » et « Overbet » sont tous deux
   plafonnés au tapis, et le joueur voyait deux fois « Tapis 18bb » — l'un noté
   juste, l'autre faux. On les fusionne avant de servir le spot. */
import { sizingContext, resolveTrainerAction } from "./trainerSizing.js";
import { trainerHandLedger } from "./trainerHandLedger.js";

/* Contexte de mise au moment où Hero doit parler. */
export function decisionSizingContext(spot, ctx, seatOrder = []) {
  const street = spot.street || "Preflop", engages = {};
  if (/^pre/i.test(street)) Object.assign(engages, spot.line?.committed || { SB: 0.5, BB: 1 });
  for (const a of ctx?.preActions || []) {
    if (!a?.position || String(a.street || street).toLowerCase() !== street.toLowerCase()) continue;
    engages[a.position] = Math.max(engages[a.position] || 0, Number(a.amountBb) || 0);
  }
  const lg = trainerHandLedger({ spot, ctx, seatOrder, streetContributions: engages, pot: spot.pot, toCall: spot.toCall });
  return sizingContext({
    street, streetCommitted: engages, heroPos: spot.hpos, heroRemaining: lg.seats[spot.hpos]?.remaining ?? lg.depthBb,
    potBefore: spot.pot, toCall: spot.toCall || 0, opponentCapacity: lg.opponentCapacity,
  });
}

/* Rend le spot tel quel, ou une copie aux actions fusionnées. Fréquences
   additionnées, EV de la meilleure des deux, bonne réponse suivie. */
export function mergeIdenticalActions(spot, ctx, seatOrder = []) {
  if (!Array.isArray(spot?.acts) || spot.acts.length < 3) return spot;
  const sz = decisionSizingContext(spot, ctx, seatOrder);
  const groupes = new Map();
  spot.acts.forEach((a, i) => {
    const r = resolveTrainerAction({ action: a, ctx: sz });
    if (!groupes.has(r.label)) groupes.set(r.label, { r, idx: [] });
    groupes.get(r.label).idx.push(i);
  });
  if (groupes.size === spot.acts.length || groupes.size < 2) return spot;
  const acts = [], freq = {}, ev = {};
  let ok = spot.ok;
  for (const { r, idx } of groupes.values()) {
    const membres = idx.map(i => spot.acts[i]);
    let a = membres[0];
    if (idx.length > 1 && r.allIn) a = membres.find(m => m.id === "ALLIN") || { ...a, id: "ALLIN", l: r.label, s: "All-in" };
    if (idx.includes(spot.ok)) ok = acts.length;
    const f = membres.map(m => spot.freq?.[m.id]).filter(Number.isFinite), e = membres.map(m => spot.ev?.[m.id]).filter(Number.isFinite);
    if (f.length) freq[a.id] = f.reduce((x, y) => x + y, 0);
    if (e.length) ev[a.id] = Math.max(...e);
    acts.push(a);
  }
  return { ...spot, acts, freq, ev, ok, best: acts[ok]?.l ?? spot.best };
}

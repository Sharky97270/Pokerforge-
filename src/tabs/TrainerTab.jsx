// PokerForge — Entraineur GTO : layouts, IA vilain, generation de spots, table, session (extrait de App.jsx, Phase 3.3)
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { T } from "../theme.js";
import { useIsMobile, useMaxWidth, vibrate, VIB } from "../utils/ui.js";
import { roundBb, shuffle, fmtNum, fmtSpr, coherentTableFormat } from "../utils/format.js";
import { loadStats, saveStats, saveStatsSafe, loadHistory } from "../stats.js";
import { SPOTS, POKER_EVENTS, POSITIONS_BY_SIZE } from "../data/content.js";
import { Card, CardBack, HeroHoleCards, VillainBackCards } from "../components/table/Cards.jsx";
import { CHIP_THEMES, BlindChipStack, TrainingPotStack, SeatActionZone, PlayerSeat } from "../components/table/Chips.jsx";
import { trainerAvatarKey, trainerSeatAvatarProfile, PlayerAvatarPremium } from "../components/table/Avatars.jsx";
import { useRangeTheme } from "../components/range/useRangeTheme.js";
import RangeColorSettings, { RangeLegend } from "../components/range/RangeColorSettings.jsx";
import { rgba as rangeRgba, buildLegend as buildRangeLegend } from "../rangeColorTheme.js";
import { TRAINER_VISUAL_CONFIG, getTrainerVisualLayoutConfig, trainerBoardCollisionZone, trainerTableGeometry, trainerBoardPosition, trainerPotPosition } from "../trainerVisualConfig.js";
import { trainerDensity, trainerDensityVars, trainerDensityName, trainerMarkerClearance, trainerMarkerApproachMax, trainerDealerAngleOffset, trainerSeatBlockPx, trainerAvatarSizeVar, trainerAvatarPaintedPx, HERO_CARD_SIZE_BY_TABLES, VILLAIN_CARD_SIZE_BY_TABLES, BOARD_CARD_SIZE_BY_TABLES } from "../trainerDensity.js";
import { trainerMarkerPoint, trainerDealerPoint, trainerCentreAnchorsFelt, trainerCentralExclusionZone, trainerCorridorPx, betBadgeMaxWidthPx, trainerZoneAspect, trainerBoardZoom, feltHeightPx, TRAINER_FELT_ASPECT, TABLE_Z } from "../trainerTableGeometry.js";
import { seatAxis, seatAxisClear, seatFlexDirection, trainerSeatZones } from "../trainerSeatAnchors.js";
import dealerSvgUrl from "../assets/trainer-v2/dealer-button.svg";
import { trainerActionDisplayVerb, trainerActionCssClass, normalizeTrainerActionEvent, validateSpotConsistency, trainerLabelSaysAllIn } from "../trainerActionEvent.js";
import { trainerRoundCloseDecision, spotVerdict } from "../trainerRoundEngine.js";
import { ADAPTIVE_MODE_OPTIONS, describeCoachSpot, createTrainingSpotFromHand, buildTrainerIntegrationQueue, countEvolutiveSpots, recordAdaptiveDecision } from "../spotAiEngine.js";
import { buildTrainingConfig, trainingConfigToFilters, trainingConfigToEngineOpts, saveTrainingConfig } from "../trainingConfig.js";
import { resolveTrainingConstraints } from "../constraintEngine.js";
import { finalizeTrainingSpots } from "../spotSchema.js";
import { createSpotRecoveryManager, RECOVERY_STATUS } from "../spotRecovery.js";
import { orchestrateTrainingRequest, describeUnderstanding } from "../aiTrainingOrchestrator.js";
import { createAnimationQueue } from "../immersionEngine.js";
import { CINE, cineDuration, collectTotalMs, collectContributions, projectDisplayedPot, streetRankFromBoard } from "../trainerBetCinematics.js";
import { preflopPot, carriedLineForPostflopSpot } from "../potAccounting.js";
import { attachPreflopLine, buildPreflopLine, paintedPreflopAmounts, paintedPreflopTotal, blindOf as preflopBlindOf } from "../preflopLine.js";
import { createFullHand, applyAction as fhApplyAction, playVillain as fhPlayVillain, amountToCall as fhAmountToCall, defaultVillainPolicy, raiseBounds as fhRaiseBounds, stackOf as fhStackOf, legalActions as fhLegalActions } from "../fullHandEngine.js";
import { generateSimilarSpots, buildSimilarSession } from "../spotSimilarityEngine.js";
import { applySolverStrategy } from "../trainerStrategyProvider.js";
import { recordSolutionDiag, recordPauseDiag } from "../trainerDiagnostics.js";
import { PAUSE_AFTER, PAUSE_AFTER_OPTIONS, PAUSE_AFTER_DEFAULT, PAUSE_AFTER_HELP, normalizePauseAfter,
  shouldPauseAfter, classFromSpotVerdict, classFromPostflopQuality, isEvaluableSpot,
  decisionId as pauseDecisionId, pauseKey, pausedCountLabel } from "../trainerPausePolicy.js";
import { isSolvablePostflop, buildPostflopSolveRequest, mapWorkerResultToStrategy } from "../trainerPostflopSolver.js";
/* ⚖️ Adaptive Sizing Engine (§29/§87) — le Trainer CONSOMME une solution ; il
   n'en choisit jamais les sizings. Import de la seule API publique de PFASE. */
import { spotsFromSolutions, spotFromSolution } from "../sizing/trainerBridge.js";
import { hydrateStore, storeStatus as pfaseStoreStatus } from "../sizing/solutionStore.js";
/* `getSolutionById` prend un solutionId ; `getSolution` prend (hash, complexité).
   Confondre les deux rendait systématiquement null — la solution existait bien,
   mais on la cherchait avec la mauvaise clé. */
import { getSolutionById as getPfaseSolution } from "../sizing/solutionStore.js";
import { solvePostflopAsync } from "../solver/cfrPostflopClient.js";
import { evaluatePostflopDecision } from "../postflopHeuristic.js";
/* ── ÉTAT CANONIQUE DE L'ARGENT ET DES MONTANTS (C2/C4→C9) ────────────────
   Le rendu ne calcule plus de seconde vérité : il lit ces modules purs. */
import { trainerHandLedger, assignSeatStacks } from "../trainerHandLedger.js";
import { sizingContext, sizingPresets, resolveTrainerAction, clampRaiseTo, stepRaiseTo,
  sizingSelectorVisible, roundStep, fmtBbNum, villainThreeBetTo, villainIsolateTo, villainBetTo,
  actionFamily, followsSizingSelector, TRAINER_BB_STEP } from "../trainerSizing.js";
import { trainerSeatStatuses } from "../trainerSeatStatus.js";
import { jamThreshold, jamThresholdNote, JAM_PROVENANCE } from "../trainerJamThreshold.js";
import { exploitAdjustment, EXPLOIT_MODE_LABEL, EXPLOIT_PANEL_LABEL } from "../trainerExploit.js";
import { solvePreflopPushFold } from "../solver/api.js";
import { potDistributionSupport } from "../potDistribution.js";
import { dealVillainHand, villainHandStrength, handTilt, neutralStrength } from "../trainerVillainHand.js";
import { resolveExtraCallers, SQUEEZE_RANGE_PCT, OPEN_RANGE_PCT, EXTRA_CALLER_LIMITS } from "../trainerExtraCallers.js";
import PF27_CSS from "../trainer2027/trainer-2027.css?raw";
import { TrainerReviewPanel, appendPlayedSpot, loadPlayedSpots, buildTrainerReview } from "./PracticedHands.jsx";

const SEAT_DEFAULT_STATS={
  "UTG":{vpip:20,pfr:16},"HJ":{vpip:22,pfr:18},"CO":{vpip:25,pfr:20},
  "BTN":{vpip:28,pfr:23},"SB":{vpip:30,pfr:19},"BB":{vpip:24,pfr:17},
};

/* ═══════════════════════════════════════
   SEATS CONFIG
═══════════════════════════════════════ */
const SEATS6=[
  {pos:"BTN",x:78,y:76},{pos:"SB",x:50,y:92},{pos:"BB",x:22,y:76},
  {pos:"UTG",x:18,y:30},{pos:"HJ",x:50,y:12},{pos:"CO",x:82,y:30},
];
/* Positions recalibrées pour mode 1 table (oval plus haut, max y=82%) */
const SEATS6_1T=[
  {pos:"BTN",x:84,y:68},{pos:"SB",x:62,y:82},{pos:"BB",x:38,y:82},
  {pos:"UTG",x:16,y:68},{pos:"HJ",x:32,y:16},{pos:"CO",x:68,y:16},
];
const TRAINING_SEAT_ORDER=["HJ","CO","BTN","SB","BB","UTG"];
const BOARD_SAFE_ZONE_PADDING=3.5;
const TRAINING_BOARD_SAFE_ZONE=TRAINER_VISUAL_CONFIG.boardSafeZone;
function pointTowardCenter(pt,push=.45){
  return {x:pt.x+(50-pt.x)*push,y:pt.y+(50-pt.y)*push};
}
/* ── DÉGAGEMENT GÉOMÉTRIQUE AUTOUR DU BLOC DE SIÈGE ──
   Toutes les ancres de jetons se résumaient à pointTowardCenter(siège, push),
   c'est-à-dire une FRACTION de la distance au centre. Le défaut est structurel :
   la poussée ne connaît pas la taille du bloc de siège, donc plus un siège est
   proche du centre, moins son jeton s'en éloigne. Mesuré en 1T 6-max : blinde SB
   à 5% du siège pour un demi-bloc de ~6% → jeton posé sur la tête du joueur ;
   même cause pour le bouton D sur la plaque BTN.
   On impose donc un dégagement MINIMUM : le point est repoussé hors d'une
   ellipse centrée sur le siège (rayons ≈ demi-bloc avatar/plaque + demi-jeton),
/* Rayons du bloc de siège, en % de la zone de table. Le multi a des sièges plus
   GROS relativement à sa table (48px sur ~400 = 12%, contre 68px sur ~866 = 8%)
   → dégagement proportionnellement plus large. */
/* Coût d'occupation d'un point : combien il mord sur les blocs de sièges de la
   table. Sert à choisir une place pour un tas de jetons, plutôt qu'à corriger une
   place déjà mauvaise — un simple « repousse hors de MON siège » ne dit rien des
   sièges VOISINS, et c'est là que les jetons finissaient (mesuré : le c-bet du CO
/* Choisit la place d'un tas de jetons autour de son siège : on balaie un éventail
   d'angles vers le centre de la table et deux rayons, et on garde le point le moins
   encombré. À coût égal on préfère la direction naturelle (siège → centre) et le
/* ══════════════════════════════════════════════════════════════════════════
   ANNEAU DE JETONS — placement UNIQUE de toutes les mises.

   Le modèle précédent plaçait chaque tas INDÉPENDAMMENT : une fraction de la
   distance au centre, puis une cascade de corrections (dégagement du siège,
   séparation d'avec les blindes, le bouton, le board, puis un balayage de
   secours). Chaque correction en déclenchait une autre ailleurs, parce qu'aucune
   étape ne connaissait l'ensemble des jetons affichés.

   Ici les tas sont posés sur une ELLIPSE CONCENTRIQUE au feutre, chacun à
   l'angle de son propre siège. Trois propriétés tombent d'elles-mêmes :
     · les sièges sont répartis uniformément en angle, donc les jetons aussi →
       deux tas ne peuvent plus se percuter, quel que soit le nombre de joueurs ;
     · l'anneau est strictement à l'INTÉRIEUR du cercle des sièges → un tas ne
       peut plus mordre sur un bloc de siège ;
     · chaque tas est « devant » son joueur, sur le rayon qui le relie au pot —
       la convention des clients de poker.
   Reste une seule contrainte à arbitrer : le rayon, pris entre le board (dedans)
   et les sièges (dehors). ══════════════════════════════════════════════════ */
function trainerFeltEllipse(layout,numTables=1){
  const g=layout?.tableGeometry||feltGeometryFor(numTables);
  return {
    cx:(g.left+(100-g.right))/2,
    cy:(g.top+(100-g.bottom))/2,
    rx:(100-g.left-g.right)/2,
    ry:(100-g.top-g.bottom)/2,
  };
}
/* Rayon de l'anneau, en fraction du demi-axe du feutre. Plus la table est
   peuplée, plus les blocs de sièges descendent vers l'intérieur : on resserre
   légèrement pour garder l'anneau dégagé. */
/* Rayons de l'anneau, en fraction des demi-axes du feutre. Ils ne sont pas égaux :
   la bande libre entre le board et les blocs de sièges est LARGE horizontalement
   et ÉTROITE verticalement. Mesuré en 1T 7-max (feutre 658x506, blocs 88x130) :
     · horizontal — board à 0.32 rx, bord interne des blocs à 0.77 rx → on vise .55
     · vertical   — board à 0.31 ry, bord interne des blocs à 0.58 ry → on vise .45
   Un anneau circulaire ne peut pas satisfaire les deux : c'est pour ça que les
   premiers essais posaient les tas sur les sièges. */
/* Bornes calculées, pas réglées à la main (mesures 1T : feutre 658x506, bloc de
   siège 88x170, badge de mise 104x44, sièges à .90 rx / .84 ry) :
     horizontal — mini board .32 + demi-badge .158 = .48
                  maxi  sièges .90 − demi-bloc .134 − demi-badge .158 = .61
                  → .55, au centre d'une fenêtre confortable.
     vertical   — mini board .31 + demi-badge .087 = .40
                  maxi  sièges .84 − demi-bloc .322 − demi-badge .087 = .431
                  → .41. Le cas contraignant est le vilain ENCORE EN JEU, seul à
                  garder ses cartes (163px de bloc) ; les sièges couchés sont
                  retombés à 117px. La fenêtre reste étroite (.03) : le budget
                  vertical de cette table est structurellement tendu. */
function chipRingFactor(seatCount=6,numTables=1){
  const dense=seatCount>=8?-.03:seatCount>=7?-.015:0;
  const multi=numTables>=3?-.02:0;
  return {x:.55+dense+multi,y:.41+dense*.4+multi};
}
/* ── RAPPROCHEMENT DES MARQUEURS VERS LEUR JOUEUR ──────────────────────────
   Les rayons ci-dessus sont un PLANCHER : ils ont été calibrés sur le format le
   plus contraint, et y sont exactement à la limite. Le problème est qu'ils sont
   exprimés en fraction du feutre, alors que ce qui borne réellement l'anneau —
   la moitié du bloc de siège plus la moitié du marqueur — se compte en PIXELS.
   La bande libre vaut donc

       libre(px) = R·(ρ_siège − ρ_anneau) − BUDGET·échelle

   et elle CROÎT avec le feutre : sur un grand écran l'anneau reste au rayon du
   petit format et les marqueurs flottent au milieu du tapis, loin du joueur
   auquel ils appartiennent (constat utilisateur). Mesuré, déplacement libre le
   long de l'axe marqueur→siège, marge 6px :

       1366x768  blindes  0px/83px    mises  0px/95px    bouton D 10px
       1920x950  blindes 65px/149px   mises 44px/157px   bouton D 97px

   On vise donc directement le point qui laisse le budget en pixels, au lieu
   d'une fraction figée : ρ_cible = ρ_siège − BUDGET·échelle/R(direction).
   Le calcul est fait PAR SIÈGE et PAR DIRECTION, ce qui règle d'un coup
   l'anisotropie du feutre — la bande est large horizontalement, nulle
   verticalement, et la formule rend spontanément un rapprochement nul sur l'axe
   vertical (mesuré : ρ_cible y tombe SOUS le rayon actuel, donc plancher).

   Le budget est PAR TYPE, parce que les trois marqueurs ne butent pas sur le même
   obstacle — mesuré à 1920x950, audit apparié n=26..30 :
     · blinde   — bute sur l'AVATAR (18 cas sur 22), le plus externe des trois.
                  +30% de rayon : 0 paire mieux / 0 pire, aucune cause nouvelle.
     · bouton D — bute sur l'avatar aussi, mais il vit à un tiers d'écart de siège
                  en ANGLE : plus loin, il rencontre les CARTES du voisin
                  (mesuré à +30% : boutonD↔cartes 0→12). Budget intermédiaire.
     · mise     — bute sur SES PROPRES cartes et sa plaque, nettement plus
                  internes (mesuré à +12% uniforme : mise↔plaque 0→6). Budget le
                  plus large, donc le rapprochement le plus prudent.
   C'est la raison d'être d'un budget par TYPE plutôt que d'un rayon unique.

   Chaque budget est calé pour que le rapprochement soit NUL à 1366x768 : ce
   format n'a aucune marge (0px de déplacement libre mesuré), et tout gain qu'on
   y prend se paie immédiatement en chevauchements. Vérifié par audit apparié. */
const MARKER_CLEARANCE_PX={BLIND:105,DEALER:120,BET:154};
/* ── LE BUDGET SUIT LA DENSITÉ (mission 3T/4T, §4) ──
   Ces trois nombres décrivent un OBSTACLE : demi-bloc de siège + demi-marqueur,
   mesurés en 1T. En multi-table les deux rétrécissent — avatar 68→30px, tas de
   blinde 46→33px de haut — mais le budget, lui, restait celui du 1T. Sur un
   feutre 3T (demi-axes 181×93px) un budget de 105px dépassait le demi-axe
   vertical : la formule rendait systématiquement « format contraint », les
   marqueurs retombaient sur le PLANCHER (ρ≈0.50) et se retrouvaient tous groupés
   à mi-tapis, sans lien visuel avec leur joueur — exactement le défaut signalé.
   Le facteur par mode le ramène à la taille réelle des obstacles de ce mode. */
function markerClearanceFor(markerType,numTables){
  return (MARKER_CLEARANCE_PX[markerType]||0)*trainerMarkerClearance(numTables,markerType);
}
/* Le plafond n'est pas là pour la sécurité (la formule est déjà bornée par le
   siège) mais pour la LISIBILITÉ : au-delà, sur un très grand écran, le marqueur
   se collerait au joueur et la table perdrait son aération. En mosaïque le
   risque est l'inverse — un marqueur trop loin de son joueur — donc le plafond
   se desserre avec la densité. */
const MARKER_APPROACH_MAX=1.30;
/* Demi-axes du feutre en PIXELS. `ringGeom` vient de la mesure du conteneur
   (useTrainerRingScale) : sans elle on ne peut pas raisonner en pixels, et on
   retombe simplement sur le plancher — c'est le comportement au premier rendu. */
function feltPixelRadii(layout,numTables,ringGeom){
  if(!ringGeom||!(ringGeom.areaW>0)||!(ringGeom.areaH>0))return null;
  const g=layout?.tableGeometry||feltGeometryFor(numTables);
  return {
    rxPx:ringGeom.areaW*(100-(g.left||0)-(g.right||0))/200,
    ryPx:ringGeom.areaH*(100-(g.top||0)-(g.bottom||0))/200,
  };
}
/* Multiplicateur de rayon d'UN siège, pour UN type de marqueur. 1 = inchangé. */
function markerApproach(seat,ell,{numTables=1,seatCount=6,markerType="BET",ringGeom=null,layout=null}={}){
  const budget=markerClearanceFor(markerType,numTables);
  const px=budget?feltPixelRadii(layout,numTables,ringGeom):null;
  if(!px)return 1;
  const {cx,cy,rx,ry}=ell;
  const u=(seat.x-cx)/(rx||1),v=(seat.y-cy)/(ry||1);
  const rhoSeat=Math.hypot(u,v);
  if(!(rhoSeat>0))return 1;
  const ang=Math.atan2(v,u),co=Math.cos(ang),si=Math.sin(ang);
  const f=chipRingFactor(seatCount,numTables);
  const rhoRing=Math.hypot(co*f.x,si*f.y);
  if(!(rhoRing>0))return 1;
  // Longueur en px d'une unité de rayon normalisé, dans la direction du siège.
  const rDir=Math.hypot(co*px.rxPx,si*px.ryPx);
  if(!(rDir>0))return 1;
  const rhoTarget=rhoSeat-budget*(ringGeom.scale||1)/rDir;
  const m=rhoTarget/rhoRing;
  if(!(m>1))return 1;                       // format contraint : on garde le plancher
  /* Le plafond se resserre sur les feutres VRAIMENT étroits. Le critère est le
     demi-grand axe MESURÉ, pas une media query : il réagit aussi au repli des
     panneaux latéraux, qui change la largeur de la tuile sans changer celle de
     la fenêtre. Mesuré à 1366×768, la mosaïque 4T passe sur une seule rangée et
     le feutre tombe à 226px de large (rx=113) contre 305 (rx=152) à 1680 : à
     plafond inchangé, les tas venaient sur la plaque de leur joueur et sur le
     pot (mise↔plaque 9, mise↔pot 9 sur 12 tirages). */
  const tight=px.rxPx<130;
  return Math.min(m,trainerMarkerApproachMax(numTables,markerType,{tight}));
}
/* ── POCHE LATÉRALE : même correction, exprimée en pixels ──
   L'écart de la poche était un POURCENTAGE de la table (15%). En pixels il suit
   donc la largeur de l'écran : 95px à 1366, mais 178px à 1920, alors que les
   cartes qu'il doit contourner ne grandissent, elles, que de l'échelle de
   l'anneau (+25%). D'où la blinde du siège haut-centre qui part flotter loin sur
   le côté. On budgète l'écart en pixels, calé pour valoir exactement 15% / 6% au
   format contraint, et on ne dépasse jamais ces valeurs.

   La MISE fait exception et garde l'écart d'origine : la poche longe les cartes
   du joueur, et c'est le plus large des trois objets (badge 77px, contre 49px
   pour un tas de blinde). Sur le siège du bas ces cartes sont celles du Hero,
   au grand format — resserrer la poche y posait le badge dessus (mesuré à
   1920x950 : cartes↔mise sur le propre siège, 33x41px, 2 tirages sur 34).
   Les blindes et le bouton, eux, passent. */
const POCKET_DX_PX={BLIND:118,DEALER:103,BET:Infinity};
const POCKET_DY_PX=30;
function pocketOffsetPct(basePct,budgetPx,areaPx,scale){
  if(!(areaPx>0)||!isFinite(budgetPx))return basePct;
  return Math.min(basePct,budgetPx*(scale||1)/areaPx*100);
}
/* L'anneau règle tous les sièges dont le rayon passe À CÔTÉ du board. Il en reste
   un ou deux : ceux de l'AXE VERTICAL (le Hero en bas-centre, et le siège
   haut-centre des structures paires). Là, le rayon traverse le board de part en
   part, et la bande libre entre le bas du board et le haut des cartes du joueur a
   été mesurée à 27px pour un tas qui en fait 44 : il n'y a pas de place, quel que
   soit le rayon choisi. Les élargir angulairement ne marche pas non plus — il
   faudrait ~59° de rotation pour dégager la largeur du board, soit plus que
   l'écart entre deux sièges.
   Ces sièges posent donc leur tas dans la POCHE latérale, à côté de leurs propres
   cartes — exactement ce que font les clients de poker pour la main du Hero. La
   poche est radialement bien plus externe que l'anneau : aucun risque de
   rencontre avec les tas des voisins. */
function isVerticalAxisSeat(seat){return Math.abs(seat.x-50)<12;}
function trainerChipRingPoint(layout,pos,{numTables=1,seatCount=6,markerType="BET",ringGeom=null}={}){
  const seat=layout?.seats?.[pos];
  if(!seat)return null;
  const ell=trainerFeltEllipse(layout,numTables);
  const {cx,cy,rx,ry}=ell;
  if(isVerticalAxisSeat(seat)){
    // Côté de la poche : opposé à l'autre blindeur quand il y en a un près de
    // l'axe, sinon vers l'intérieur de la table.
    const other=layout.seats?.[pos==="SB"?"BB":"SB"];
    const away=other&&Math.abs(other.x-seat.x)>2?(other.x>seat.x?-1:1):1;
    const dx=pocketOffsetPct(numTables>=3?13:15,POCKET_DX_PX[markerType],ringGeom?.areaW,ringGeom?.scale)*away;
    const dy=pocketOffsetPct(6,markerType==="BET"?Infinity:POCKET_DY_PX,ringGeom?.areaH,ringGeom?.scale)*(seat.y>=cy?-1:1); // vers le centre, d'un cran
    return {x:clampTrainingPoint(seat.x+dx),y:clampTrainingPoint(seat.y+dy)};
  }
  // Angle NORMALISÉ sur l'ellipse : des sièges régulièrement espacés le restent
  // sur l'anneau (ce ne serait pas vrai avec un angle cartésien sur une ellipse).
  const ang=Math.atan2((seat.y-cy)/(ry||1),(seat.x-cx)/(rx||1));
  const f=chipRingFactor(seatCount,numTables);
  const m=markerApproach(seat,ell,{numTables,seatCount,markerType,ringGeom,layout});
  return {x:clampTrainingPoint(cx+Math.cos(ang)*rx*f.x*m),y:clampTrainingPoint(cy+Math.sin(ang)*ry*f.y*m)};
}
function seatRegion(pt){
  if(pt.y<=28)return"top";
  if(pt.y>=74)return"bottom";
  if(pt.x<=18)return"left";
  if(pt.x>=82)return"right";
  return"default";
}
function clampTrainingPoint(v,min=3,max=97){return Math.max(min,Math.min(max,v));}
function pushGetter(cfg,pos,region,fallback){
  if(typeof cfg==="number")return cfg;
  return cfg?.[pos]??cfg?.[region]??cfg?.default??fallback;
}
function clampPointOutsideBoard(pt,seat,safeZone=TRAINING_BOARD_SAFE_ZONE,padding=BOARD_SAFE_ZONE_PADDING){
  const zone={
    xMin:safeZone.xMin-padding,xMax:safeZone.xMax+padding,
    yMin:safeZone.yMin-padding,yMax:safeZone.yMax+padding,
  };
  const inside=pt.x>=zone.xMin&&pt.x<=zone.xMax&&pt.y>=zone.yMin&&pt.y<=zone.yMax;
  if(!inside)return {x:clampTrainingPoint(pt.x),y:clampTrainingPoint(pt.y)};
  const dx=seat.x-50;
  const dy=seat.y-50;
  if(Math.abs(dx)>Math.abs(dy)){
    return {x:clampTrainingPoint(dx<0?zone.xMin:zone.xMax),y:clampTrainingPoint(pt.y)};
  }
  return {x:clampTrainingPoint(pt.x),y:clampTrainingPoint(dy<0?zone.yMin:zone.yMax)};
}
function seatOffsetPoint(pt,region,offsets){
  const off=offsets[region]||offsets.default||{x:0,y:0};
  return {x:clampTrainingPoint(pt.x+off.x),y:clampTrainingPoint(pt.y+off.y)};
}
function applyTrainingAnchorOverrides(anchorSet,overrides){
  if(!overrides)return anchorSet;
  Object.entries(overrides).forEach(([key,pt])=>{
    if(!pt||!anchorSet[key])return;
    anchorSet[key]={
      ...anchorSet[key],
      x:clampTrainingPoint(pt.x??anchorSet[key].x),
      y:clampTrainingPoint(pt.y??anchorSet[key].y),
    };
  });
  if(overrides.betAnchor){
    if(!overrides.preflopBetAnchor)anchorSet.preflopBetAnchor={...anchorSet.betAnchor};
    if(!overrides.postflopBetAnchor)anchorSet.postflopBetAnchor={...anchorSet.betAnchor};
  }
  return anchorSet;
}
function createTrainingTableLayout(name,seats,options={}){
  const safeZone=options.boardSafeZone||TRAINING_BOARD_SAFE_ZONE;
  const tableGeometry=options.tableGeometry;
  const boardPosition=options.boardPosition;
  const potPosition=options.potPosition;
  const cardOffsets=options.cardOffsets||{
    top:{x:0,y:-7},bottom:{x:0,y:-9},left:{x:-6,y:-4},right:{x:6,y:-4},default:{x:0,y:-6},
  };
  const stackOffsets=options.stackOffsets||{
    top:{x:0,y:9},bottom:{x:0,y:9},left:{x:0,y:9},right:{x:0,y:9},default:{x:0,y:9},
  };
  const anchors={};
  Object.entries(seats).forEach(([pos,seat])=>{
    const region=seatRegion(seat);
    const actionPush=pushGetter(options.actionPush,pos,region,.27);
    const blindPush=pushGetter(options.blindPush,pos,region,.18);
    const dealerPush=pushGetter(options.dealerPush,pos,region,.16);
    const labelPush=pushGetter(options.actionLabelPush,pos,region,actionPush+.07);
    const blindAnchor=clampPointOutsideBoard(pointTowardCenter(seat,blindPush),seat,safeZone);
    const betAnchor=clampPointOutsideBoard(pointTowardCenter(seat,actionPush),seat,safeZone);
    anchors[pos]=applyTrainingAnchorOverrides({
      region,
      seatAnchor:{...seat},
      cardsAnchor:seatOffsetPoint(seat,region,cardOffsets),
      stackAnchor:seatOffsetPoint(seat,region,stackOffsets),
      blindAnchor,
      betAnchor,
      preflopBetAnchor:{...betAnchor},
      postflopBetAnchor:{...betAnchor},
      dealerAnchor:clampPointOutsideBoard(pointTowardCenter(seat,dealerPush),seat,safeZone),
      actionLabelAnchor:clampPointOutsideBoard(pointTowardCenter(seat,labelPush),seat,safeZone),
    },options.anchorOverrides?.[pos]);
  });
  return {name,seats,seatAnchors:anchors,boardSafeZone:safeZone,tableGeometry,boardPosition,potPosition};
}
/* ── SIÈGES MOBILES 1T : anneau d'ancrage FIXE (architecture SeatSlot) ──
   Les emplacements physiques ne bougent JAMAIS ; seules les positions poker
   (labels) tournent à l'intérieur. slot[0] = bas (toujours le héros), puis on
   tourne dans le sens anti-horaire (bas-gauche → haut → bas-droite) pour
   préserver l'ordre de table (adjacence BTN-SB-BB → blindes/dealer corrects).
   Coordonnées en % du canvas. */
/* ── ANCRAGE CENTRALISÉ DES SIÈGES (hero-centric mobile, §6/§14) ──
   Index 0 = HERO (bas-centre). Une seule source de vérité pour TOUTES les tailles
   de table et TOUS les spots. Calibration §1/§2 :
   - HERO remonté (~81%) : laisse une ZONE DE SÉCURITÉ BASSE constante sous le bloc
     hero (avatar+badge+plaque) ET absorbe les cartes hero agrandies (+50%) sans
     déborder le feutre ni le bandeau de décision.
   - Sièges du HAUT descendus (~+3%) : marge constante avec le bord supérieur du
     feutre → avatars/cartes des joueurs du haut jamais rognés (§2/§7). */
const MOBILE_SEAT_RINGS = {
  2: [{ x: 50, y: 80 }, { x: 50, y: 17 }],
  3: [{ x: 50, y: 80 }, { x: 21, y: 35 }, { x: 79, y: 35 }],
  4: [{ x: 50, y: 80 }, { x: 15, y: 54 }, { x: 50, y: 15 }, { x: 85, y: 54 }],
  5: [{ x: 50, y: 80 }, { x: 17, y: 63 }, { x: 27, y: 23 }, { x: 73, y: 23 }, { x: 83, y: 63 }],
  6: [{ x: 50, y: 80 }, { x: 16, y: 71 }, { x: 16, y: 31 }, { x: 50, y: 15 }, { x: 84, y: 31 }, { x: 84, y: 71 }],
  7: [{ x: 50, y: 80 }, { x: 16, y: 65 }, { x: 18, y: 33 }, { x: 40, y: 15 }, { x: 60, y: 15 }, { x: 82, y: 33 }, { x: 84, y: 65 }],
  8: [{ x: 50, y: 80 }, { x: 15, y: 65 }, { x: 16, y: 41 }, { x: 34, y: 17 }, { x: 50, y: 14 }, { x: 66, y: 17 }, { x: 84, y: 41 }, { x: 85, y: 65 }],
  9: [{ x: 50, y: 81 }, { x: 13, y: 70 }, { x: 13, y: 40 }, { x: 27, y: 17 }, { x: 44, y: 14 }, { x: 56, y: 14 }, { x: 73, y: 17 }, { x: 87, y: 40 }, { x: 87, y: 70 }],
};
/* ── ANCRAGE CENTRALISÉ DES SIÈGES — WEB (desktop, table large paysage) ──
   Même principe hero-centric que le mobile (index 0 = HERO bas-centre) mais
   calibré pour l'ellipse LARGE du web : x plus étalé (≈8→92), plage verticale
   compacte (≈14→80). Une seule source pour toutes les tailles 2→9, réutilisée
   par le 1T web et (mise à l'échelle) par le multi-table. */
const WEB_SEAT_RINGS = {
  2: [{ x: 50, y: 79 }, { x: 50, y: 17 }],
  3: [{ x: 50, y: 79 }, { x: 17, y: 31 }, { x: 83, y: 31 }],
  4: [{ x: 50, y: 79 }, { x: 11, y: 47 }, { x: 50, y: 15 }, { x: 89, y: 47 }],
  5: [{ x: 50, y: 79 }, { x: 12, y: 56 }, { x: 26, y: 20 }, { x: 74, y: 20 }, { x: 88, y: 56 }],
  6: [{ x: 50, y: 79 }, { x: 9, y: 63 }, { x: 15, y: 26 }, { x: 50, y: 15 }, { x: 85, y: 26 }, { x: 91, y: 63 }],
  /* 7-max : hero remonté (79→75) → zone de sécurité réelle sous le bloc Hero,
     fini le contact avec le bandeau de décision (§12). Sièges hauts descendus
     (16→18 / 27→28) → marge avec la bordure haute pour les cartes de HJ/CO (§7). */
  7: [{ x: 50, y: 75 }, { x: 9, y: 60 }, { x: 15, y: 28 }, { x: 37, y: 18 }, { x: 63, y: 18 }, { x: 85, y: 28 }, { x: 91, y: 60 }],
  8: [{ x: 50, y: 79 }, { x: 8, y: 61 }, { x: 12, y: 35 }, { x: 31, y: 18 }, { x: 50, y: 14 }, { x: 69, y: 18 }, { x: 88, y: 35 }, { x: 92, y: 61 }],
  9: [{ x: 50, y: 79 }, { x: 8, y: 64 }, { x: 10, y: 40 }, { x: 25, y: 21 }, { x: 42, y: 14 }, { x: 58, y: 14 }, { x: 75, y: 21 }, { x: 90, y: 40 }, { x: 92, y: 64 }],
};
/* ── GÉOMÉTRIE DU FEUTRE PAR STRUCTURE (web) ──
   Par défaut le feutre suit la géométrie du mode (1T..4T). Certaines structures
   méritent une ellipse dédiée : le 7-max paraissait trop APLATI (ratio ~1.71).
   Ici on rend ~+10% de hauteur (et un poil moins de largeur) → ovale horizontal
   plus généreux, sans jamais devenir rond. Clé = nombre de joueurs, donc la
   même géométrie s'applique en 1T/2T/3T/4T (mise à l'échelle par conteneur).
   Les autres structures ne sont PAS modifiées (aucune clé = comportement actuel). */
/* STANDARD 1T (maquette validée) — géométrie de feutre UNIQUE et cohérente pour
   toutes les structures : feutre plus ÉTROIT (marges de sécurité sur les 4 côtés,
   « davantage d'espace autour »), ovale conservé, anneau doré visible. Les sièges
   sont TOUJOURS calculés depuis cette ellipse (WEB_ELLIPSE_BY_COUNT) → posés sur
   l'anneau, jamais « dans le tapis ». Les tables denses (8/9) gardent un feutre un
   peu plus large pour loger tous les sièges sans chevauchement. */
const WEB_GEOMETRY_BY_COUNT = {
  2: { top: 8, left: 10, right: 10, bottom: 13, railInset: 7, innerInset: 16 },
  3: { top: 8, left: 9, right: 9, bottom: 13, railInset: 7, innerInset: 16 },
  4: { top: 8, left: 9, right: 9, bottom: 13, railInset: 7, innerInset: 16 },
  5: { top: 8, left: 9, right: 9, bottom: 13, railInset: 7, innerInset: 16 },
  6: { top: 8, left: 9, right: 9, bottom: 13, railInset: 7, innerInset: 16 },
  7: { top: 7, left: 8, right: 8, bottom: 12, railInset: 7, innerInset: 16 },
  8: { top: 7, left: 7, right: 7, bottom: 12, railInset: 7, innerInset: 16 },
  9: { top: 7, left: 6, right: 6, bottom: 12, railInset: 7, innerInset: 16 },
};
/* ── SIÈGES CALCULÉS SUR L'ANNEAU (§6) ──
   Pour ces structures, on n'utilise PLUS de coordonnées saisies à la main : les
   sièges sont posés sur l'ellipse de l'anneau doré (rayon constant `ringFactor`),
   répartis uniformément, Hero à 90° (bas-centre) puis l'ordre poker autour.
   -> fini les joueurs « enfoncés » dans le tapis (HJ/CO étaient à 0.58 du rayon).
   `heroDrop` : le Hero seul garde un retrait vertical — son bloc (cartes+avatar+
   plaque) est haut et doit préserver la zone de sécurité sous lui (§12). */
const WEB_ELLIPSE_BY_COUNT = {
  /* ringFactorY < ringFactor : l'anneau est suivi pleinement en X, mais légèrement
     comprimé en Y — sinon les sièges du haut (posés pile sur l'ellipse) collent au
     bord et leurs cartes touchent la bordure (mesuré : marge 0px). §1 demande de
     conserver des marges de sécurité pour UTG/LJ/HJ.
     heroDrop : le Hero descend un peu pour ouvrir l'écart board -> cartes Hero (§3)
     sans perdre sa zone de sécurité sous lui (§12). */
  /* 6-max (§2) : « réduire l'écart entre chaque avatar et l'anneau » → ringFactor
     0.9 → 0.94 (avatars plus près du rail). ringFactorY reste plus bas : le siège
     du haut (θ=270°) rend ses cartes AU-DESSUS de lui, les coller au rail les
     ferait sortir du conteneur (§8 « aucun chevauchement / aucun rognage »). */
  /* 6-max : ringFactorY 0.84 -> 0.92 remonte les sièges vers le rail. Ça sert
     DEUX besoins d'un coup :
       · §2/§3 « rapprocher chaque avatar de l'anneau » ;
       · le budget vertical. Mesuré : entre le bas du bloc du siège haut-centre
         et les cartes Hero il n'y avait que 134px, alors que pot(53) + board(79)
         + les écarts mini (8+12) en réclament 152 → déficit de 18px, d'où le pot
         posé sur la plaque du joueur du haut. Remonter ce siège de ~18px rend
         exactement le budget manquant, sans rogner ses cartes (marge vérifiée). */
  /* ringFactorY 0.84 : valeur prouvée sans rognage de l'avatar du siège haut-centre
     (au-delà de ~0.87 il est coupé par le bord). Le budget vertical n'est PAS
     récupéré en remontant ce siège — il l'est en compactant le pot (voir CSS
     .t1-left[data-nplayers="6"] .pf-pot-readout). */
  6: { ringFactor: 0.94, ringFactorY: 0.84, heroDrop: 0.665 },
  7: { ringFactor: 0.9, ringFactorY: 0.84, heroDrop: 0.665 },
  /* Toutes les structures posent leurs sièges sur l'anneau (STANDARD 1T).
     ringFactor ~0.94 : avatar sur le rail. ringFactorY < ringFactor : compression
     verticale légère pour que les cartes du siège du haut ne touchent pas le bord. */
  2: { ringFactor: 0.9, ringFactorY: 0.84, heroDrop: 0.62 },
  3: { ringFactor: 0.94, ringFactorY: 0.84, heroDrop: 0.665 },
  4: { ringFactor: 0.94, ringFactorY: 0.84, heroDrop: 0.665 },
  5: { ringFactor: 0.94, ringFactorY: 0.84, heroDrop: 0.665 },
  8: { ringFactor: 0.95, ringFactorY: 0.85, heroDrop: 0.665 },
  9: { ringFactor: 0.96, ringFactorY: 0.86, heroDrop: 0.665 },
};
/* ── CALAGE VERTICAL DU BOARD PAR STRUCTURE (web, §1/§3) ──
   Mesuré en 7-max : Pot→Board = 44px (cible 16-24) et Board→Cartes Hero = -17px
   (chevauchement, cible 18-26). Le board vivait trop bas : on le remonte pour
   consommer le vide sous le pot et rendre l'espace aux cartes Hero.
   Clé = nombre de joueurs → les autres structures gardent leur position. */
const WEB_BOARD_Y_BY_COUNT = {
  /* STANDARD 1T : board centré, juste sous le pot, pour toutes les structures. */
  2: 49, 3: 49, 4: 49, 5: 49, 6: 49, 7: 49, 8: 49, 9: 49,
};
/* Pot postflop remonté de concert avec le board (§1 « exploiter l'espace
   supérieur ») : les 2 sièges hauts du 7-max sont à x≈32 et x≈68, la colonne
   centrale (x50) est donc libre — remonter le pot ne touche pas leurs cartes. */
/* ATTENTION — différence structurelle entre 6-max et 7-max :
   en 7-max les deux sièges hauts sont à x≈32 et x≈68, la colonne centrale (x50)
   est libre → le pot peut être remonté sans risque.
   En 6-max un siège tombe PILE en haut-centre (x50), dans la colonne du pot :
   remonter le pot le fait chevaucher sa plaque (mesuré : recouvrement de 8px).
   Le pot doit donc rester SOUS ce siège. */
const WEB_POT_Y_BY_COUNT = {
  /* STANDARD 1T : pot descendu (~34%) pour passer SOUS le siège du haut même
     lorsqu'il est actif (cartes au-dessus → bloc plus bas). Pot compact (CSS) +
     hauteur fixe rendent la place. Board juste dessous (WEB_BOARD_Y=49). */
  /* 2/4/8/9 : pot descendu à 38 — dans ces structures le siège haut-centre est
     souvent le villain ACTIF (nameplate + stats + bouton R → bloc plus bas, ~348px)
     que le pot effleurait. 6 : top-seat rarement actif → 35 suffit. 3/5/7 : pas de
     siège au haut-centre → 34. */
  /* 9 : corrigé de 40 → 34. La règle ci-dessus classe les structures selon la
     présence d'un siège HAUT-CENTRE (x50), qui force le pot à descendre sous lui.
     Or le 9-max n'en a pas : ses sièges tombent à ±20° du sommet, le couloir
     central est libre — il appartient à la famille « top fendu » (3/5/7). À 40 le
     pot venait toucher le haut du board (mesuré : recouvrement 74x9px). */
  /* 8 : corrigé de 40 → 35, la valeur du 6-max — sa structure jumelle (siège
     haut-centre présent). Mesuré : couloir libre de 84px entre le bas du siège
     haut-centre et le haut du board, pour un pot de 30px ; à 40 le pot mordait le
     board de 12px. 35 laisse ~27px de part et d'autre, et tient encore si ce
     siège est le vilain ACTIF (bloc ~26px plus haut). */
  /* 2 et 4 : corrigés de 41 → 35, comme 6 et 8. Les quatre structures PAIRES ont
     un siège haut-centre et leur budget vertical mesuré donne la même réponse :
     couloir de 47px (HU) à 84px (8-max) entre le bas de ce siège et le haut du
     board, pour un pot de 30px → centre à ~35%. À 41 le pot mordait le board
     (mesuré 74x17px en 4-max). La table se lit maintenant sans exception :
     35 = siège haut-centre présent, 34 = couloir central libre. */
  2: 35, 3: 34, 4: 35, 5: 34, 6: 35, 7: 34, 8: 35, 9: 34,
};
/* Pot PRÉFLOP (pas de board) : la branche « sans board » vivait à y=50%, soit au
   centre exact de la table — là où remontent les cartes du Hero, qui masquaient
   la valeur du pot (vu à l'image). Sans board, la place du board est libre : on
   y descend le pot, entre le siège du haut et les cartes du Hero. */
const WEB_POT_Y_PREFLOP_BY_COUNT = {
  2: 40,
  3: 40,
  4: 40,
  5: 40,
  6: 40,
  7: 40,
  8: 40,
  9: 40,
};
function computeHeroCentricSeats(positions, heroPos, geometry, opts = {}) {
  const n = positions.length;
  const seats = {};
  if (!n) return seats;
  // ── MODE « VUE TABLE » (canonique) ──
  // Pas de rotation vers le héros : chaque position occupe sa place naturelle,
  // répartie uniformément sur l'ellipse (départ à gauche = 180°, sens horaire).
  // Reproduit le hexagone 6-max historique et se généralise à 2→9 joueurs.
  if (opts.canonical) {
    const g = geometry || { top: 8, left: 6, right: 6, bottom: 8 };
    const cx = (g.left + (100 - g.right)) / 2, cy = (g.top + (100 - g.bottom)) / 2;
    const rx = (100 - g.left - g.right) / 2, ry = (100 - g.top - g.bottom) / 2;
    const fx = opts.web ? 0.92 : 0.9, fy = opts.web ? 0.9 : 0.92;
    for (let i = 0; i < n; i++) {
      const ang = (180 + i * (360 / n)) * Math.PI / 180;
      seats[positions[i]] = { x: +(cx + fx * rx * Math.cos(ang)).toFixed(2), y: +(cy + fy * ry * Math.sin(ang)).toFixed(2) };
    }
    return seats;
  }
  const heroIdx = Math.max(0, positions.indexOf(heroPos));
  const ordered = [];
  for (let i = 0; i < n; i++) ordered.push(positions[(heroIdx + i) % n]);
  // ── Sièges posés sur l'anneau doré (§6) : rayon constant, répartition uniforme.
  if (opts.ellipse) {
    const g = geometry || { top: 6, left: 4, right: 4, bottom: 10 };
    const cx = (g.left + (100 - g.right)) / 2, cy = (g.top + (100 - g.bottom)) / 2;
    const rx = (100 - g.left - g.right) / 2, ry = (100 - g.top - g.bottom) / 2;
    const f = opts.ellipse.ringFactor ?? 0.9;
    const fy = opts.ellipse.ringFactorY ?? f;
    for (let i = 0; i < n; i++) {
      const ang = (90 + i * (360 / n)) * Math.PI / 180;
      seats[ordered[i]] = {
        x: +(cx + f * rx * Math.cos(ang)).toFixed(2),
        y: +(cy + fy * ry * Math.sin(ang)).toFixed(2),
      };
    }
    // Hero : même colonne (bas-centre) mais remonté — son bloc est haut (§12).
    seats[ordered[0]] = { x: +cx.toFixed(2), y: +(cy + (opts.ellipse.heroDrop ?? 0.64) * ry).toFixed(2) };
    return seats;
  }
  const ring = (opts.web ? WEB_SEAT_RINGS : MOBILE_SEAT_RINGS)[n];
  if (ring) {
    for (let i = 0; i < n; i++) seats[ordered[i]] = { ...ring[i] };
    return seats;
  }
  // Repli (tailles hors table) : ancien calcul par arc sur l'ellipse du feutre.
  const g = geometry || { top: 6, left: 8, right: 8, bottom: 8 };
  const cx = (g.left + (100 - g.right)) / 2, cy = (g.top + (100 - g.bottom)) / 2;
  const rx = (100 - g.left - g.right) / 2, ry = (100 - g.top - g.bottom) / 2;
  const fx = 0.88, fy = 0.84;
  seats[ordered[0]] = { x: +cx.toFixed(2), y: +(cy + 0.64 * ry).toFixed(2) };
  const m = n - 1;
  const gap = 118, start = 90 + gap / 2, span = 360 - gap;
  for (let k = 0; k < m; k++) {
    const ang = (start + k * (span / (m - 1))) * Math.PI / 180;
    seats[ordered[k + 1]] = { x: +(cx + fx * rx * Math.cos(ang)).toFixed(2), y: +(cy + fy * ry * Math.sin(ang)).toFixed(2) };
  }
  return seats;
}
const TRAINER_VISUAL_1T=getTrainerVisualLayoutConfig(1);
const TRAINER_VISUAL_2T=getTrainerVisualLayoutConfig(2);
const TRAINER_VISUAL_3T=getTrainerVisualLayoutConfig(3);
const TRAINER_VISUAL_4T=getTrainerVisualLayoutConfig(4);
const TRAINER_VISUAL_1T_MOBILE=getTrainerVisualLayoutConfig(1,"mobile");
const TRAINER_VISUAL_2T_MOBILE=getTrainerVisualLayoutConfig(2,"mobile");
const TRAINER_VISUAL_3T_MOBILE=getTrainerVisualLayoutConfig(3,"mobile");
const TRAINER_VISUAL_4T_MOBILE=getTrainerVisualLayoutConfig(4,"mobile");
const trainingTableLayout1T=createTrainingTableLayout("1T",TRAINER_VISUAL_1T.seatPositions,TRAINER_VISUAL_1T);
const trainingTableLayout2T=createTrainingTableLayout("2T",TRAINER_VISUAL_2T.seatPositions,TRAINER_VISUAL_2T);
const trainingTableLayout3T=createTrainingTableLayout("3T",TRAINER_VISUAL_3T.seatPositions,TRAINER_VISUAL_3T);
const trainingTableLayout4T=createTrainingTableLayout("4T",TRAINER_VISUAL_4T.seatPositions,TRAINER_VISUAL_4T);
const trainingTableLayout1TMobile=createTrainingTableLayout("1T-mobile",TRAINER_VISUAL_1T_MOBILE.seatPositions,TRAINER_VISUAL_1T_MOBILE);
const trainingTableLayout2TMobile=createTrainingTableLayout("2T-mobile",TRAINER_VISUAL_2T_MOBILE.seatPositions,TRAINER_VISUAL_2T_MOBILE);
const trainingTableLayout3TMobile=createTrainingTableLayout("3T-mobile",TRAINER_VISUAL_3T_MOBILE.seatPositions,TRAINER_VISUAL_3T_MOBILE);
const trainingTableLayout4TMobile=createTrainingTableLayout("4T-mobile",TRAINER_VISUAL_4T_MOBILE.seatPositions,TRAINER_VISUAL_4T_MOBILE);
/* ── §14 — LES CARTES D'UN ADVERSAIRE : DOS, OU MAIN ABATTUE ───────────────
   Un seul composant pour les deux états, et un seul conteneur `.pf-hole-cards`
   dans les deux cas : un siège ne doit JAMAIS porter deux jeux de cartes (§15),
   pas même une fraction de seconde pendant la bascule.

   La décision « ce siège montre-t-il ? » n'appartient pas au rendu : elle vient
   de `state.revealed`, que le moteur ne remplit qu'au showdown (fullHandEngine).
   Ici on ne fait que peindre ce qu'on a reçu. */
function SeatOpponentCards({revealed=null,size="md",gap=2,...rest}){
  if(Array.isArray(revealed)&&revealed.length===2&&revealed.every(c=>c&&c.r&&c.s))
    return(
      <div className="pf-hole-cards pf-showdown-hand" style={{display:"flex",gap}}>
        {revealed.map((c,i)=><Card key={`${c.r}${c.s}`} r={c.r} s={c.s} size={size} delay={i*.06} revealed/>)}
      </div>
    );
  return <VillainBackCards size={size} gap={gap} {...rest}/>;
}
const TRAINING_SEAT_LAYOUTS={
  1:trainingTableLayout1T,
  2:trainingTableLayout2T,
  3:trainingTableLayout3T,
  4:trainingTableLayout4T,
  multi:trainingTableLayout2T,
};
const TRAINING_SEAT_LAYOUTS_MOBILE={
  1:trainingTableLayout1TMobile,
  2:trainingTableLayout2TMobile,
  3:trainingTableLayout3TMobile,
  4:trainingTableLayout4TMobile,
  multi:trainingTableLayout2TMobile,
};
function getTrainingLayout(numTables,isMobile=false){
  if(isMobile)return TRAINING_SEAT_LAYOUTS_MOBILE[numTables]||trainingTableLayout2TMobile;
  return TRAINING_SEAT_LAYOUTS[numTables]||trainingTableLayout2T;
}
function pctCss(v){return `${Number(v||0)}%`;}
function feltGeometryFor(numTables){
  return trainerTableGeometry(numTables);
}
function boardPointFor(numTables){
  return trainerBoardPosition(numTables);
}
function potPointFor(numTables,hasBoard=false){
  return trainerPotPosition(numTables,hasBoard);
}
/* ── ANCRAGE FEEDBACK (§9) — ZONE RÉSERVÉE unique, jamais sur board/pot/cartes Hero.
   Mesuré en live : la colonne centrale (x≈42-58) est saturée de haut en bas
   (siège haut → pot → board → cartes Hero → siège Hero). Le board est LARGE et
   identique sur toutes les structures 1T (cartes 2xl → x≈33-67, y≈34-59) : une
   position à mi-hauteur est coincée entre board et sièges latéraux. On place donc
   le macaron AU-DESSUS du board (y<34, sous le pot postflop y≈28-34), décalé à
   droite du pot (x>58) et à gauche des sièges latéraux → zone libre sur toutes les
   structures. Coordonnées en % de .t1-table-area (même repère que les sièges).
   Source unique consommée par le rendu du feedback — pas de coordonnée figée éparse. */
const WEB_FEEDBACK_XY_BY_COUNT = {
  /* Deux familles de structures (mesuré en live) :
     • SIÈGE HAUT-CENTRE occupé (2,4,6 — un joueur pile à x50 en haut) → épaule
       intérieure droite x64 : à droite du pot, au-dessus du board (y24<34), à gauche
       des sièges latéraux. Zone libre vérifiée en HU (avec board) et 6-max.
     • TOP FENDU (3,5,7,9 — pas de siège central, interstice x≈44-56 en haut) → on
       loge le macaron dans ce couloir central, au-dessus du pot (y14<28). Zone libre
       vérifiée en 9-max.
     • 8 (dense : siège haut-centre x44-56 ET siège haut-droite x71-83) → couloir
       DIAGONAL entre les deux (x≈56-71, au-dessus de y21). Mesuré en live : macaron
       x60-66/y9-19, dégagé des deux sièges. (Une 1re valeur best-effort {x:78,y:24}
       tombait en plein sur le siège haut-droite — corrigée après mesure.) */
  2: { x: 64, y: 24 }, 3: { x: 50, y: 14 }, 4: { x: 64, y: 24 },
  5: { x: 50, y: 14 }, 6: { x: 64, y: 24 }, 7: { x: 50, y: 14 },
  8: { x: 63, y: 14 }, 9: { x: 50, y: 14 },
};
const MOBILE_FEEDBACK_XY = { x: 70, y: 20 };
function feedbackPointFor(seatCount, isMobile=false){
  if(isMobile) return { ...MOBILE_FEEDBACK_XY };
  return { ...(WEB_FEEDBACK_XY_BY_COUNT[seatCount] || { x: 67, y: 42 }) };
}
function trainerFeltStyle(numTables,{phase,errorFlash,geometry}={}){
  const g=geometry||feltGeometryFor(numTables);
  const isCompact=numTables>=2;
  const insetGlow=isCompact?118:180;
  const topGlow=isCompact?48:72;
  const bottomGlow=isCompact?54:90;
  const railBase=isCompact?3:4;
  const activeGold=isCompact?".68":".76";
  const borderAlpha=isCompact?".62":".72";
  const boxShadow=errorFlash
    ?`inset 0 0 ${insetGlow}px rgba(0,0,0,.62),inset 0 ${isCompact?20:28}px ${topGlow}px rgba(255,255,255,.045),inset 0 -${isCompact?28:42}px ${isCompact?60:88}px rgba(0,0,0,.52),0 0 0 ${railBase}px rgba(5,15,12,.96),0 0 0 ${railBase+3}px rgba(255,69,96,.68),0 0 ${isCompact?38:55}px rgba(255,69,96,.32),0 ${isCompact?20:30}px ${bottomGlow}px rgba(0,0,0,.86)`
    :phase==="hero"
      ?`inset 0 0 ${insetGlow}px rgba(0,0,0,.58),inset 0 ${isCompact?20:28}px ${topGlow}px rgba(255,255,255,.05),inset 0 -${isCompact?28:42}px ${isCompact?58:88}px rgba(0,0,0,.5),0 0 0 ${railBase}px rgba(5,15,12,.96),0 0 0 ${railBase+2}px rgba(218,156,48,${activeGold}),0 0 0 ${railBase+6}px rgba(0,191,255,.18),0 ${isCompact?20:28}px ${bottomGlow}px rgba(0,0,0,.84),0 0 ${isCompact?42:74}px rgba(0,140,255,.22)`
      :`inset 0 0 ${insetGlow}px rgba(0,0,0,.58),inset 0 ${isCompact?20:28}px ${topGlow}px rgba(255,255,255,.045),inset 0 -${isCompact?28:42}px ${isCompact?58:88}px rgba(0,0,0,.5),0 0 0 ${railBase}px rgba(5,15,12,.96),0 0 0 ${railBase+2}px rgba(31,139,255,.30),0 0 0 ${railBase+6}px rgba(255,194,71,.08),0 ${isCompact?20:28}px ${bottomGlow}px rgba(0,0,0,.84),0 0 ${isCompact?38:64}px rgba(0,140,255,.16)`;
  return {
    position:"absolute",
    top:pctCss(g.top),
    left:pctCss(g.left),
    right:pctCss(g.right),
    bottom:pctCss(g.bottom),
    background:"radial-gradient(ellipse at 50% 18%,rgba(26,62,115,.95) 0%,rgba(13,38,78,.99) 38%,rgba(6,20,46,.998) 70%,#030b1e 100%)",
    border:`2px solid rgba(255,208,90,${borderAlpha})`,
    borderRadius:"50%",
    boxShadow,
    animation:phase==="hero"&&!isCompact?"tableHeroGlow 2.5s ease-in-out infinite":undefined,
    transition:"box-shadow .3s",
    overflow:"hidden",
    filter:`drop-shadow(0 0 ${isCompact?26:40}px rgba(0,191,255,.14)) drop-shadow(0 ${isCompact?13:22}px ${isCompact?22:34}px rgba(0,0,0,.72))`,
  };
}
function feltRailStyle(numTables,kind="outer",geometry){
  const g=geometry||feltGeometryFor(numTables);
  return {
    position:"absolute",
    inset:kind==="outer"?g.railInset:g.innerInset,
    borderRadius:"50%",
    border:kind==="outer"?"2px solid rgba(231,236,243,.12)":"1px solid rgba(255,208,90,.14)",
    background:kind==="outer"?"linear-gradient(180deg,rgba(231,236,243,.035),rgba(0,0,0,.06))":"radial-gradient(ellipse at 50% 0%,rgba(231,236,243,.045) 0%,transparent 52%)",
    boxShadow:kind==="outer"?"0 0 0 1px rgba(0,0,0,.62),inset 0 0 0 1px rgba(255,208,90,.08)":"inset 0 0 18px rgba(0,0,0,.24)",
    pointerEvents:"none",
  };
}
function pointInsideFeltGeometry(pt,geom,margin=1.5){
  return pt.x>=geom.left+margin&&pt.x<=100-geom.right-margin&&pt.y>=geom.top+margin&&pt.y<=100-geom.bottom-margin;
}
function seatAnchorPoint(layout,pos,key="seatAnchor"){
  return layout.seatAnchors?.[pos]?.[key]||layout.seats?.[pos]||{x:50,y:50};
}
function seatActionPoint(layout,pos,{hasBoard=false}={}){
  const key=hasBoard?"postflopBetAnchor":"preflopBetAnchor";
  return seatAnchorPoint(layout,pos,key)||seatAnchorPoint(layout,pos,"betAnchor");
}
function blindAnchorPoint(layout,pos){
  return seatAnchorPoint(layout,pos,"blindAnchor");
}
/* Le bouton D appartient au JOUEUR, pas au pot : il vit donc sur un anneau plus
   EXTERNE que celui des mises, au même angle que son siège. Les deux ne peuvent
   plus se superposer — c'était le dernier conflit du modèle précédent, où le
   bouton et le tas du BTN se disputaient le même dégagement (recouvrement 22x22px,
   soit toute la surface du bouton).
   Le bouton est sur le BTN ; en HEADS-UP il n'y a pas de BTN, il est sur la SB. */
function dealerAnchorPoint(layout,numTables=1,ringGeom=null){
  const seats=layout?.seats||{};
  const pos=seats.BTN?"BTN":"SB";
  const seat=seats[pos]||{x:50,y:50};
  const seatCount=Object.keys(seats).length||6;
  const ell=trainerFeltEllipse(layout,numTables);
  const {cx,cy,rx,ry}=ell;
  if(isVerticalAxisSeat(seat)){
    // Siège sur l'axe : son tas occupe une poche latérale — le bouton prend l'autre.
    const chip=trainerChipRingPoint(layout,pos,{numTables,seatCount,markerType:"BET",ringGeom});
    const side=chip&&chip.x>=seat.x?-1:1;
    const dx=pocketOffsetPct(13,POCKET_DX_PX.DEALER,ringGeom?.areaW,ringGeom?.scale);
    const dy=pocketOffsetPct(4,POCKET_DY_PX*.67,ringGeom?.areaH,ringGeom?.scale);
    return {x:clampTrainingPoint(seat.x+side*dx),y:clampTrainingPoint(seat.y+(seat.y>=cy?-dy:dy))};
  }
  // Bouton D : MÊME anneau que les mises, mais décalé en ANGLE (un tiers de l'écart
  // entre deux sièges). Il ne peut donc ni se retrouver sous le tas du BTN, ni
  // atteindre celui du voisin — alors qu'un anneau plus externe le ramenait sur le
  // bloc du siège (mesuré 13x22px).
  const ang=Math.atan2((seat.y-cy)/(ry||1),(seat.x-cx)/(rx||1));
  const f=chipRingFactor(seatCount,numTables);
  // Sens du décalage : vers l'AVAL de l'ordre poker. Essayé dans l'autre sens pour
  // éviter la blinde SB — mesuré sur 15 tirages, le taux de tables sans collision
  // visible chute de 72% à 13% : le bouton vient alors se loger contre le tas du
  // BTN lui-même. Le sens actuel est le bon, ne pas l'inverser.
  const a2=ang+(2*Math.PI/Math.max(2,seatCount))*trainerDealerAngleOffset(numTables);
  const m=markerApproach(seat,ell,{numTables,seatCount,markerType:"DEALER",ringGeom,layout});
  return {x:clampTrainingPoint(cx+Math.cos(a2)*rx*f.x*m),y:clampTrainingPoint(cy+Math.sin(a2)*ry*f.y*m)};
}
function actionLabelAnchorPoint(layout,pos){
  return seatAnchorPoint(layout,pos,"actionLabelAnchor");
}
/* ── ÉCHELLE DES OBJETS POSÉS SUR L'ANNEAU ──
   La géométrie de l'anneau est en POURCENTAGES du feutre : elle est donc
   invariante d'échelle, et une séparation angulaire vaut toujours la même
   fraction de table. Mais les objets qu'on y pose sont en PIXELS FIXES. Mesuré
   entre deux formats :
     feutre    866x542 -> 632x360   (x0.73 en largeur, x0.66 en HAUTEUR)
     bouton D    22x22 ->   22x22   (x1.00)
     tas blinde  61x64 ->   61x64   (x1.00)
     badge mise  96x44 ->   90x41   (x0.94)
   Sur un feutre court, un tas de blinde occupe donc 18% de la hauteur totale au
   lieu de 12% : les écarts calibrés en grand n'achètent plus assez de pixels.
   Conséquence mesurée à 1366x768 : 0 tirage sur 60 sans chevauchement.

   On rend donc aux objets la même échelle qu'au feutre. Preuve, en tirages
   appariés (n=40, 1366x768), réponse monotone et sans contre-exemple :
     échelle .80 -> 23 paires mieux / 0 pire, tirages propres 4->24
     échelle .75 -> 30 / 0, propres 2->21
     échelle .66 -> 35 / 0, propres 2->26   (.66 = 360/542, proportion stricte)
   Le PLANCHER est un arbitrage de lisibilité, pas une optimisation : à .66 le
   montant misé tombe à 6.6px, et c'est le chiffre dont dépend la décision. On
   s'arrête donc à .80 (montant à 8px), qui efface déjà entièrement
   blinde↔boutonD, blinde↔mise, cartes↔mise et mise↔plaque.

   Hauteur de référence 542px : le feutre à 1600x950, format sur lequel toute la
   géométrie de l'anneau a été calibrée. L'échelle y vaut donc 1 — rien ne change
   là où la table était déjà propre.

   NB : le seul chevauchement que ceci ne peut pas traiter est boutonD↔mise, où
   les deux objets rapetissent ensemble et conservent leur recouvrement. C'est un
   défaut de géométrie pure (décalage de 0.34 écart de siège, insuffisant pour
   dégager un badge large). Élargir ce décalage a été testé et REJETÉ : il
   échange boutonD↔mise 11->1 contre boutonD↔cartes 0->11, net négatif. */
const RING_SCALE_REF_HEIGHT=542;
const RING_SCALE_FLOOR=.80;
/* La même mesure sert deux fois : elle règle la TAILLE des objets (--pf-ring-scale,
   ci-dessus) et elle donne le repère en PIXELS dont le placement a besoin pour
   savoir de combien il peut rapprocher un marqueur de son joueur (markerApproach).
   Un seul ResizeObserver pour les deux — et donc une seule vérité sur la taille
   courante de la table, y compris quand un panneau latéral s'ouvre ou se ferme. */
/* Ref de RAPPEL, et non ref d'objet : le conteneur mesuré n'est pas le même en 1T
   (.t1-table-area) et en multi (.training-table-zone). Un useEffect à dépendances
   vides ne mesurerait que le conteneur présent au montage et garderait ensuite une
   taille périmée après un passage 1T <-> 4T. Ici l'observateur se rebranche sur le
   nœud réellement monté. Ce composant rend UNE table : en multi, chaque table a
   donc sa propre mesure, son propre centre et ses propres rayons (§10). */
function useTrainerRingScale(){
  const [geom,setGeom]=useState(null);
  const state=useRef({el:null,ro:null,onResize:null});
  const measure=useCallback(el=>{
    if(!el)return;
    const r=el.getBoundingClientRect();
    const h=r.height||RING_SCALE_REF_HEIGHT;
    const s=Math.min(1,Math.max(RING_SCALE_FLOOR,h/RING_SCALE_REF_HEIGHT));
    el.style.setProperty("--pf-ring-scale",s.toFixed(3));
    // Arrondi puis comparaison : un ResizeObserver qui publierait à chaque
    // fraction de pixel relancerait le rendu qu'il observe.
    const next={areaW:Math.round(r.width),areaH:Math.round(h),scale:+s.toFixed(3)};
    setGeom(prev=>(prev&&prev.areaW===next.areaW&&prev.areaH===next.areaH&&prev.scale===next.scale)?prev:next);
  },[]);
  const ref=useCallback(el=>{
    const st=state.current;
    if(st.ro){st.ro.disconnect();st.ro=null;}
    if(st.onResize){window.removeEventListener("resize",st.onResize);st.onResize=null;}
    st.el=el;
    if(!el){setGeom(null);return;}
    measure(el);
    if(typeof ResizeObserver==="undefined"){
      st.onResize=()=>measure(el);
      window.addEventListener("resize",st.onResize);
      return;
    }
    st.ro=new ResizeObserver(()=>measure(el));
    st.ro.observe(el);
  },[measure]);
  // Pas de nettoyage en useEffect ici : React rappelle DÉJÀ la ref avec null au
  // démontage, et c'est cette branche qui débranche l'observateur. Un
  // useEffect(()=>()=>…,[]) en plus est non seulement redondant, il est faux —
  // en StrictMode (dev) React monte, démonte puis remonte les effets, si bien que
  // son nettoyage débranchait l'observateur que la ref venait d'attacher, sans que
  // rien ne le rebranche. Symptôme mesuré : --pf-ring-scale figée à sa valeur de
  // montage, un observateur témoin posé sur le MÊME nœud se déclenchant, lui,
  // normalement — donc des marqueurs qui ne suivaient plus le redimensionnement.
  return [ref,geom];
}
function pointInsideZone(pt,zone){
  return pt.x>=zone.xMin&&pt.x<=zone.xMax&&pt.y>=zone.yMin&&pt.y<=zone.yMax;
}
function pointDistance(a,b){
  if(!a||!b)return Infinity;
  const dx=(a.x||0)-(b.x||0),dy=(a.y||0)-(b.y||0);
  return Math.sqrt(dx*dx+dy*dy);
}
function resolveTrainerActionPoint(layout,pos,{hasBoard=false,numTables=1,ringGeom=null,markerType="BET"}={}){
  const seat=layout.seats?.[pos]||{x:50,y:50};
  const seatCount=Object.keys(layout.seats||{}).length||6;
  const ring=trainerChipRingPoint(layout,pos,{numTables,seatCount,markerType,ringGeom});
  // Repli : layout sans géométrie exploitable (anneaux mobiles figés).
  if(!ring)return {x:clampTrainingPoint(pointTowardCenter(seat,.27).x),y:clampTrainingPoint(pointTowardCenter(seat,.27).y)};
  let pt={...ring};
  // Le board occupe une BANDE horizontale au centre du feutre : les rayons qui la
  // traversent (sièges des flancs) doivent poser leur tas juste en dehors. C'est
  // la SEULE correction qui subsiste — tout le reste est garanti par l'anneau.
  const collisionZone=trainerBoardCollisionZone(hasBoard,numTables);
  if(pointInsideZone(pt,collisionZone)){
    pt=clampPointOutsideBoard(pt,seat,collisionZone,3);
  }
  return {x:clampTrainingPoint(pt.x),y:clampTrainingPoint(pt.y)};
}
/* La blinde postée EST la mise du joueur sur la street : elle vit donc sur le même
   anneau, au même point que son tas. C'est aussi ce qui règle un double affichage
   ancien — un joueur qui ouvrait montrait DEUX tas, sa blinde et son open, alors
   que son engagement total est un seul montant (le rendu n'affiche désormais que
   l'un des deux, cf. seatShowsChips). */
function resolveTrainerBlindPoint(layout,pos,numTables=1,ringGeom=null){
  return resolveTrainerActionPoint(layout,pos,{hasBoard:false,numTables,ringGeom,markerType:"BLIND"});
}
/* ── ENTRÉE UNIQUE DU PLACEMENT DES MARQUEURS DE SIÈGE ─────────────────────
   Mise, blinde postée et bouton dealer partagent une seule géométrie : même
   ellipse, même angle de siège, même budget de dégagement, seul le type change
   (rayon propre, et pour le dealer un décalage angulaire). Les trois fonctions
   ci-dessus restent le détail d'implémentation ; c'est par ici qu'on passe.
   Tout ce qui affiche la table du Trainer — 1T comme multi, GTO comme Exploit,
   Spot / Street / Full Hand / Session / Mix — hérite donc du même placement. */
function getSeatRelativeMarkerPosition({layout,pos,markerType="BET",numTables=1,hasBoard=false,ringGeom=null,heroPos=null,avatarPx=0,avatarHeroPx=0}={}){
  if(!layout)return {x:50,y:50};
  const seats=layout.seats||{};
  const common={
    seats,numTables,hasBoard,ringGeom,heroPos,avatarPx,avatarHeroPx,
    geometry:layout.tableGeometry,
    isMobile:/mobile/i.test(layout.name||""),
    potYByCount:WEB_POT_Y_BY_COUNT,
    potYPreflopByCount:WEB_POT_Y_PREFLOP_BY_COUNT,
    boardYByCount:WEB_BOARD_Y_BY_COUNT,
  };
  if(markerType==="DEALER"){
    // Le bouton est sur le BTN ; en heads-up il n'y a pas de BTN, il est sur la SB.
    const owner=seats.BTN?"BTN":"SB";
    const d=trainerDealerPoint({...common,pos:owner});
    return d?{x:d.x,y:d.y}:{x:50,y:50};
  }
  const p=trainerMarkerPoint({...common,pos,markerType});
  /* `mode` / `deviationDeg` voyagent jusqu'au DOM (data-marker-*) : un audit
     qui voit un badge sur des cartes doit pouvoir dire POURQUOI il y est. */
  return p?{x:p.x,y:p.y,mode:p.mode,deviationDeg:p.deviationDeg}:{x:50,y:50};
}



/* ═══════════════════════════════════════
   VILLAIN AI
═══════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════
   VILLAIN PROFILES — IA dynamique et réaliste
════════════════════════════════════════════════════════ */
const VILLAIN_PROFILES={
  Nit:{
    vpip:12,pfr:10,agg:1.1,"3bet":2,
    foldToCbet:74,callCbet:20,raiseCbet:6,
    foldToRaise:80,callRaise:16,
    bluffFreq:6,cbetFreq:45,donkFreq:5,
    allinCallRange:.28,
    desc:"Très serré · Fold fréquent · Peu d'initiatives",
    leaks:["Fold too much vs cbet","Never bluffs river","Way too tight OOP"],
    exploitTip:"Bet souvent pour la valeur. Ne bluff jamais. Il fold tout ce qui est marginal.",
    gtoDeviation:"Fort : trop de folds, pas assez de défenses, ranges trop serrées.",
    col:"#9FB0CC",
  },
  TAG:{
    vpip:22,pfr:18,agg:2.8,"3bet":7,
    foldToCbet:52,callCbet:34,raiseCbet:14,
    foldToRaise:55,callRaise:30,
    bluffFreq:28,cbetFreq:70,donkFreq:12,
    allinCallRange:.48,
    desc:"Solide et équilibré · Peu d'erreurs · Proche GTO",
    leaks:["Légèrement trop tight OOP","Underbluff river","Overvalue top pair"],
    exploitTip:"Proche du GTO. Exploits minimes. Value bet thin, bluff sélectivement.",
    gtoDeviation:"Faible : bonne base, quelques fréquences légèrement déséquilibrées.",
    col:"#1F8BFF",
  },
  LAG:{
    vpip:35,pfr:28,agg:3.8,"3bet":12,
    foldToCbet:38,callCbet:38,raiseCbet:24,
    foldToRaise:42,callRaise:40,
    bluffFreq:45,cbetFreq:82,donkFreq:22,
    allinCallRange:.62,
    desc:"Large et agressif · Pression constante · Bluffs fréquents",
    leaks:["Overbluff turns","Too wide 3-bet range","Bluff catching too light"],
    exploitTip:"3-bet light pour l'isoler. Value bet large quand il appelle trop. Trap avec les monstres.",
    gtoDeviation:"Moyen : ranges trop larges, fréquences de bluff élevées, défense excessive.",
    col:"#FF8A3D",
  },
  "Calling Station":{
    vpip:48,pfr:8,agg:.8,"3bet":2,
    foldToCbet:18,callCbet:72,raiseCbet:10,
    foldToRaise:25,callRaise:68,
    bluffFreq:5,cbetFreq:20,donkFreq:30,
    allinCallRange:.75,
    desc:"Call excessivement · Rare fold · Sous-agression",
    leaks:["Calls too wide postflop","Never raises without nuts","Easy to read"],
    exploitTip:"Bet grosse avec toutes tes mains de valeur. Ne bluff JAMAIS. Taille maximale sur river.",
    gtoDeviation:"Très fort : fold equity ≈ 0, impossible à bluffer, sizing purement value-oriented.",
    col:"#FF4560",
  },
  Fish:{
    vpip:55,pfr:12,agg:1.2,"3bet":3,
    foldToCbet:42,callCbet:48,raiseCbet:10,
    foldToRaise:50,callRaise:42,
    bluffFreq:15,cbetFreq:35,donkFreq:40,
    allinCallRange:.65,
    desc:"Récréatif · Erreurs fréquentes · Sizings incohérents",
    leaks:["Random sizings","Bad hand selection","Emotional decisions"],
    exploitTip:"Patient et value-oriented. Il perd souvent avec des mains dominées. Large value bet.",
    gtoDeviation:"Très fort : joue hors ranges, décisions non-théoriques, exploitable massivement.",
    col:"#FFC247",
  },
  "Aggro Reg":{
    vpip:26,pfr:22,agg:4.2,"3bet":11,
    foldToCbet:44,callCbet:30,raiseCbet:26,
    foldToRaise:40,callRaise:35,
    bluffFreq:38,cbetFreq:85,donkFreq:15,
    allinCallRange:.55,
    desc:"Forte agressivité · Raises fréquents · Pression constante",
    leaks:["Overbluff turns and rivers","Too many check-raises","Exploitable by trapping"],
    exploitTip:"Trap avec les monstres. Il surchage les turns. Fold tes bluffs sur river.",
    gtoDeviation:"Moyen : bonnes fréquences mais overbluff sur certaines streets.",
    col:"#9B5CFF",
  },
  Maniac:{
    vpip:65,pfr:50,agg:6.5,"3bet":22,
    foldToCbet:20,callCbet:35,raiseCbet:45,
    foldToRaise:22,callRaise:35,
    bluffFreq:65,cbetFreq:92,donkFreq:50,
    allinCallRange:.80,
    desc:"Très agressif · Bluffs excessifs · Imprévisible",
    leaks:["Massively overbluffs","Never gives up","Unbalanced ranges"],
    exploitTip:"Appelle plus large. Il bluff constamment. Trap et call-down avec des mains moyennes.",
    gtoDeviation:"Extrême : ranges déséquilibrées, bluff bien trop fréquent, exploitable via calls élargis.",
    col:"#FF2D75",
  },
  Reg:{
    vpip:25,pfr:20,agg:3.0,"3bet":8,
    foldToCbet:50,callCbet:33,raiseCbet:17,
    foldToRaise:52,callRaise:33,
    bluffFreq:30,cbetFreq:72,donkFreq:10,
    allinCallRange:.50,
    desc:"Régulier solide · Proche de la théorie · Quelques leaks",
    leaks:["Slightly predictable cbets","Some river sizing tells"],
    exploitTip:"Joue proche du GTO. Exploits marginaux. Focalise sur tes propres fréquences.",
    gtoDeviation:"Faible : quelques écarts mineurs de fréquences.",
    col:"#34D8FF",
  },
};

/* VPIP d'un profil, pour les sièges supplémentaires qui doivent décider de
   suivre ou non. Un profil inconnu retombe sur le Reg — jamais sur une valeur
   inventée qui rendrait le siège arbitrairement large ou serré. */
function trainerProfileVpip(type){
  const p=VILLAIN_PROFILES[type]||VILLAIN_PROFILES.Reg;
  return p.vpip;
}

/* ── Plateformes et populations ── */
const PLATFORM_PROFILES={
  winamax:{
    name:"Winamax",flag:"🇫🇷",
    desc:"Population agressive, bluffs fréquents, pression constante",
    mod:{agg:+0.15,bluff:+0.12,cbet:+0.08},
    dominant:["LAG","Aggro Reg"],
    note:"Winamax NL: population parmi les plus agressive d'Europe. Attends-toi à beaucoup de 3-bets.",
  },
  pokerstars:{
    name:"PokerStars",flag:"♠",
    desc:"Population équilibrée, profils récréatifs aux micros",
    mod:{agg:-0.05,bluff:-0.05,cbet:+0.0},
    dominant:["TAG","Fish","Calling Station"],
    note:"PokerStars micro/low: nombreux récréatifs passifs. Value bet heavy.",
  },
  ggpoker:{
    name:"GGPoker",flag:"🌐",
    desc:"Dynamique et agressif, sizings extrêmes fréquents",
    mod:{agg:+0.20,bluff:+0.15,cbet:+0.12},
    dominant:["LAG","Aggro Reg","Maniac"],
    note:"GGPoker: sizings overbet fréquents, action très rapide, bluffs agressifs.",
  },
  wpt:{
    name:"WPT Global",flag:"🃏",
    desc:"Mix de réguliers et récréatifs, stakes moyens",
    mod:{agg:+0.05,bluff:+0.05,cbet:+0.03},
    dominant:["TAG","Reg","LAG"],
    note:"WPT Global: population mixte équilibrée.",
  },
  highstakes:{
    name:"High Stakes",flag:"💎",
    desc:"Profils très proches de la théorie, peu de leaks",
    mod:{agg:0,bluff:0,cbet:0},
    dominant:["TAG","Reg","Aggro Reg"],
    note:"High Stakes: près du GTO, exploits minimes, focus sur ses propres fréquences.",
  },
  unibet:{
    name:"Unibet",flag:"🇪🇺",
    desc:"Population soft, beaucoup de récréatifs passifs",
    mod:{agg:-0.12,bluff:-0.10,cbet:-0.08},
    dominant:["Nit","Fish","Calling Station"],
    note:"Unibet: très soft, value bet large avec toutes tes bonnes mains.",
  },
};

/* ── Niveau du field (stakes) → tendances population, n'agit qu'en mode Exploit ──
   agg/bluff/cbet : modificateurs additifs ; fold>0 = field discipliné (fold/discipline+),
   fold<0 = field soft (call station, overcall, sous-bluff). */
const FIELD_MODS={
  "Standard":{agg:0,bluff:0,cbet:0,fold:0,label:"population standard"},
  "Récréatif":{agg:-0.18,bluff:-0.16,cbet:-0.10,fold:-0.20,label:"récréatifs : calling-station, sous-bluff massif"},
  "Micro-limites":{agg:-0.14,bluff:-0.13,cbet:-0.08,fold:-0.15,label:"micro : loose-passif, overcall"},
  "Low Stakes":{agg:-0.08,bluff:-0.07,cbet:-0.04,fold:-0.08,label:"low : encore passif, peu de 3-bet"},
  "Mid Stakes":{agg:0,bluff:0,cbet:0,fold:0,label:"mid : équilibré"},
  "Reg":{agg:0.03,bluff:0.02,cbet:0.02,fold:0.04,label:"reg : proche GTO"},
  "Tough Reg":{agg:0.06,bluff:0.04,cbet:0.03,fold:0.08,label:"tough reg : équilibré, peu exploitable"},
  "High Stakes":{agg:0.05,bluff:0.03,cbet:0.02,fold:0.06,label:"high stakes : GTO+, exploits minimes"},
};

/* ── IA Villain avancée ── */
function villainDecide(street,heroAct,vType,pot,mode="gto",platform="pokerstars",spr=8,stack=100,vPos="BB",boardLen=0,field="Standard",ctx={}){
  /* Contexte de sizing (C12) : l ouverture affrontee et le nombre de suiveurs.
     Sans eux, la taille d une relance ne peut etre que devinee. */
  const openTo=Number(ctx.openTo)>0?Number(ctx.openTo):0;
  const extraCallers=Math.max(0,Number(ctx.callers)||0);
  const profile=VILLAIN_PROFILES[vType]||VILLAIN_PROFILES["Reg"];
  const platformMod=PLATFORM_PROFILES[platform]?.mod||{agg:0,bluff:0,cbet:0};
  const fieldMod=(mode!=="gto"&&FIELD_MODS[field])?FIELD_MODS[field]:{agg:0,bluff:0,cbet:0,fold:0};
  const r=Math.random();

  // Modificateurs contextuels
  const isIP=(vPos==="BTN"||vPos==="CO"||vPos==="HJ"); // villain en position
  const isShort=spr<4; // short stack = plus d'agressivité push/fold
  const isDeep=spr>15; // deep stack = sizing plus petit, plus de nuance
  const streetMod=street==="River"?1.12:street==="Turn"?1.05:1.0;

  /* ── LE VILAIN REGARDE SES CARTES (C12 / G5) ─────────────────────────────
     Sa main n'entrait dans AUCUNE des formules ci-dessous : la décision était
     un tirage pondéré par le profil, la position, le SPR et le field. Elle le
     reste — c'est ce qui porte le style du joueur — mais elle est désormais
     INFLÉCHIE par la force réelle de sa main sur la street affichée.

     `ctx.hand` vient du spot (`spot.villainHand`), tiré dans la range du
     profil et cohérent avec les cartes connues. Sans main fournie, la force
     vaut 0.5 et le comportement est exactement celui d'avant : aucun spot
     ancien ne change de nature. */
  const vHand=Array.isArray(ctx.hand)&&ctx.hand.length===2?ctx.hand:null;
  const vBoard=Array.isArray(ctx.board)?ctx.board:[];
  const force=vHand?villainHandStrength(vHand,vBoard).strength:0.5;
  /* ── LA RÉFÉRENCE VIENT DE LA DISTRIBUTION, PAS D'UNE INTUITION ──────────
     `handTilt` compare la main à un point neutre. Une première version fixait
     0.22 au postflop alors que la médiane MESURÉE au flop vaut 0.075 : presque
     toute main tombait « sous la moyenne », le Vilain se couchait à tout va, et
     l'audit navigateur l'a vu immédiatement — 17 coups complets, 17 gagnés par
     Hero. `neutralStrength` rend la médiane de la street. */
  const neutre=neutralStrength(vBoard.length);

  // Agressivité effective = profil + platform + mode + contexte
  const gtoMod=mode==="gto"?1:0;
  let effAgg=profile.agg*.15 + platformMod.agg*(1-gtoMod) + fieldMod.agg;
  if(mode==="gto") effAgg=Math.min(.65,effAgg+.1);
  if(isIP) effAgg+=.05; // villain en position = plus agressif
  if(isShort) effAgg+=.08; // short = push/fold
  if(isDeep) effAgg-=.04; // deep = plus de call/float, moins de bluff

  // Villain remporte le pot si hero fold
  if(heroAct==="FOLD")return{action:"WIN",label:"Remporte le pot 🏆",color:T.green};

  // ── PREFLOP — logique dédiée 3-bet / coldcall / fold ──────────────────────
  if(street==="Preflop"||street==="preflop"){
    if(heroAct==="ALLIN"){
      let callP=mode==="gto"?0.42:profile.allinCallRange;
      if(vType==="Calling Station") callP=Math.min(.80,callP+.18);
      if(vType==="Nit") callP=Math.max(.10,callP-.18);
      if(vType==="Maniac") callP=Math.min(.75,callP+.16);
      if(isShort) callP=Math.min(.88,callP+.12); // short = call plus large
      /* La main compte : un tapis se paie avec des cartes, pas avec un dé. */
      callP=Math.max(0,Math.min(.95,callP*handTilt(force,{neutre,sens:+1})));
      return r<callP
        ?{action:"CALL",label:"Call all-in 📲",color:T.green}
        :{action:"FOLD",label:"Fold ✗",color:T.red};
    }
    // Hero ouvre (BET/RAISE/BET33/BET75) → 3-bet, coldcall ou fold
    if(heroAct!=="CHECK"&&heroAct!=="CALL"&&heroAct!=="CHECK_BACK"){
      let threeBetP=mode==="gto"?0.11:(profile.pfr/100)*0.38;
      let foldPfP=mode==="gto"?0.52:Math.max(.25,(100-profile.vpip)/100);
      if(vType==="Nit"){threeBetP*=0.5;foldPfP=Math.min(.80,foldPfP*1.25);}
      if(vType==="LAG"||vType==="Aggro Reg"){threeBetP*=1.8;foldPfP*=0.7;}
      if(vType==="Maniac"){threeBetP*=2.2;foldPfP*=0.55;}
      if(vType==="Calling Station"){threeBetP*=0.3;foldPfP*=0.4;}
      if(vType==="Fish"||vType==="Rec"){threeBetP*=0.6;foldPfP*=0.75;}
      if(isIP) threeBetP=Math.min(.22,threeBetP*1.15); // en position = 3-bet plus
      threeBetP*=(1+fieldMod.agg*1.5);foldPfP*=(1+fieldMod.fold); // field : soft = call plus, 3-bet moins
      /* Une main forte 3-bet plus et se couche moins ; une main faible fait
         l inverse. Les bornes du profil restent celles du profil. */
      threeBetP*=handTilt(force,{neutre,sens:+1});
      foldPfP*=handTilt(force,{neutre,sens:-1});
      threeBetP=Math.max(0,Math.min(.22,threeBetP));foldPfP=Math.max(.1,Math.min(.78,foldPfP));
      if(r<foldPfP) return{action:"FOLD",label:"Fold ✗",color:T.red};
      if(r<foldPfP+threeBetP){
        /* ── UN 3-BET SE MESURE À L'OUVERTURE, PAS AU POT (C12) ────────────
           `Math.round(pot*2.8 + 1.5)` donnait, sur un pot de 4bb après un open
           à 2.5bb, un 3-bet à 13bb — soit 5,2× l'ouverture. La formule ignorait
           l'open, la position, le nombre de suiveurs et le tapis. */
        const sz=villainThreeBetTo({openTo:openTo||2.5,isIP,callers:extraCallers,effectiveStack:stack});
        return{action:"RAISE",label:`3-bet · ${fmt_bb(sz.raiseTo)}`,color:T.blue,amount:sz.raiseTo,
          sizingRule:sz.regle,isAllIn:sz.allIn};
      }
      return{action:"CALL",label:"Call ✓",color:T.green};
    }
    // Hero limp/check en preflop → villain option isolate/check
    let isoP=mode==="gto"?0.38:(profile.cbetFreq/100)*0.8;
    if(vType==="Maniac"||vType==="LAG") isoP=Math.min(.65,isoP*1.4);
    if(vType==="Nit"||vType==="Calling Station") isoP*=0.5;
    if(isIP) isoP=Math.min(.60,isoP+.10);
    if(r<isoP){
      /* Un iso-raise se compte en grosses blindes + un par limpeur, pas en
         multiples du pot. */
      const sz=villainIsolateTo({limpers:Math.max(1,extraCallers+1),isIP,effectiveStack:stack});
      return{action:"RAISE",label:`Isolate · ${fmt_bb(sz.raiseTo)}`,color:T.amber,amount:sz.raiseTo,
        sizingRule:sz.regle,isAllIn:sz.allIn};
    }
    return{action:"CHECK",label:"Check",color:T.text2};
  }

  // Hero all-in facing
  if(heroAct==="ALLIN"){
    let callProb=mode==="gto"?0.45:profile.allinCallRange;
    if(platform==="ggpoker") callProb+=0.08;
    if(vType==="Calling Station") callProb=Math.min(.82,callProb+.18);
    if(vType==="Nit") callProb=Math.max(.12,callProb-.16);
    if(vType==="Maniac") callProb=Math.min(.75,callProb+.14);
    /* Payer un tapis dépend d abord de ce qu on a en main. */
    callProb*=handTilt(force,{neutre,sens:+1});
    callProb=Math.max(.08,Math.min(.9,callProb-fieldMod.fold*0.6)); // field soft = call all-in plus large
    return r<callProb
      ?{action:"CALL",label:"Call all-in 📲",color:T.green}
      :{action:"FOLD",label:"Fold ✗",color:T.red};
  }

  // Hero passive (check/call) → villain peut bet/check
  if(heroAct==="CHECK"||heroAct==="CALL"||heroAct==="CHECK_BACK"){
    let betProb=mode==="gto"
      ?0.52
      :(profile.cbetFreq/100)*(1+platformMod.cbet+fieldMod.cbet);
    // Adjustments contextuels
    if(isIP) betProb+=.08;                         // position = bet plus
    if(isShort) betProb+=.10;                      // short SPR = more bets
    if(street==="River") betProb*=streetMod;       // river polarisé
    if(heroAct==="CALL") betProb*=.85;             // hero a calé = villain moins enclin
    if(vType==="Nit") betProb*=.65;
    if(vType==="Maniac"||vType==="LAG") betProb*=1.3;
    if(vType==="Calling Station") betProb*=.55;    // station = check/call
    /* Une main forte mise pour la valeur ; une main faible checke plus souvent.
       Le bluff du profil survit : le multiplicateur est borné. */
    betProb*=handTilt(force,{neutre,sens:+1,ampleur:0.45});
    betProb=Math.min(.85,Math.max(.05,betProb));

    if(r<betProb){
      // Sizing adapté au contexte : river polarisé = gros ou petit, deep = sizing réduit
      let pct;
      if(mode==="gto"){
        pct=street==="River"
          ?([33,75,75,100,100][Math.floor(r*5)])  // river GTO : bimodal petit/gros
          :([33,33,50,50,75][Math.floor(r*5)]);
      } else {
        if(vType==="Maniac"||vType==="LAG") pct=[66,75,75,100][Math.floor(r*4)];
        else if(vType==="Nit"||vType==="Calling Station") pct=[25,33,33][Math.floor(r*3)];
        else pct=street==="River"?[50,75,100][Math.floor(r*3)]:[33,50,50][Math.floor(r*3)];
      }
      // Deep stack : réduire légèrement les bet sizes (plus de jeu postflop)
      if(isDeep) pct=Math.round(pct*0.85);
      /* La mise est bornée par le tapis effectif, et le pourcentage ANNONCÉ est
         celui du montant réellement engagé — pas celui qu'on visait. */
      const sz=villainBetTo({potBefore:pot,pct,effectiveStack:stack});
      const vilSizing=sz.raiseTo>0?`${fmt_bb(sz.raiseTo)}`:`${pct}%`;
      const etiquette=sz.allIn?"Tapis":`Bet ${sz.pct!=null?sz.pct:pct}%`;
      return{action:"BET",label:`${etiquette} · ${vilSizing}`,color:T.amber,amount:sz.raiseTo,isAllIn:sz.allIn};
    }
    return{action:"CHECK",label:"Check",color:T.text2};
  }

  // Hero aggro (bet/raise) → villain: fold / call / raise
  let foldProb=mode==="gto"
    ?0.38
    :(profile.foldToCbet/100)*(1-platformMod.agg*.5);
  let raiseProb=mode==="gto"
    ?0.14
    :(profile.raiseCbet/100)*(1+platformMod.agg);

  // Ajustements profil
  if(vType==="Calling Station"){foldProb*=.35;raiseProb*=.2;}
  if(vType==="Nit"){foldProb*=1.25;raiseProb*=.6;}
  if(vType==="Maniac"){foldProb*=.6;raiseProb*=1.5;}
  if(vType==="LAG"){foldProb*=.8;raiseProb*=1.3;}
  if(vType==="Fish"||vType==="Rec"){foldProb*=.9;raiseProb*=.5;}
  if(isIP){foldProb*=.9;raiseProb*=1.15;}     // position favorise raise
  if(isShort){raiseProb*=1.4;}                // push/fold zone
  if(isDeep){foldProb*=1.05;raiseProb*=0.9;} // deep = moins de bluff-raise, plus de call
  // River : polarisation par profil — chaque joueur réagit différemment
  if(street==="River"){
    if(vType==="Nit"){raiseProb*=.4;foldProb*=1.3;}         // Nit : fold ou call surtout
    else if(vType==="Maniac"){raiseProb*=1.2;foldProb*=.75;} // Maniac : raise encore en river
    else if(vType==="LAG"||vType==="Aggro Reg"){raiseProb*=1.0;foldProb*=.9;} // LAG : bluff-raise river
    else if(vType==="Calling Station"){raiseProb*=.25;foldProb*=.35;} // Station : call presque tout
    else{raiseProb*=.7;foldProb*=1.1;}                       // Reg/TAG : défaut polarisé
  }

  foldProb*=(1+fieldMod.fold);raiseProb*=(1+fieldMod.agg); // field : soft = fold moins (call station), tough = discipliné
  /* ── FACE À L'AGRESSION D'HERO, LA MAIN DÉCIDE AUSSI (C12) ────────────────
     C'était le cas le plus visible du défaut : le Vilain se couchait ou
     relançait sans jamais regarder ses cartes. Le profil garde la main sur le
     STYLE (un nit se couche plus, un maniac relance plus), la main de poker
     décide du SENS. */
  foldProb*=handTilt(force,{neutre,sens:-1});
  raiseProb*=handTilt(force,{neutre,sens:+1});
  foldProb=Math.max(0,Math.min(.78,foldProb));
  raiseProb=Math.max(0,Math.min(.35,raiseProb));

  if(r<foldProb)return{action:"FOLD",label:"Fold ✗",color:T.red};
  if(r<foldProb+raiseProb){
    /* ── UNE RELANCE NE PEUT PAS DÉPASSER LE TAPIS (C7/C12) ─────────────────
       `Math.round(pot*rzPct)` ne regardait ni le tapis restant du vilain, ni ce
       qu'il avait déjà engagé : sur une river à gros pot, il pouvait « relancer »
       au-delà de sa profondeur — mesuré à l'audit, un siège de 46bb engagé à
       49.5bb, donc des jetons créés. On borne, et on annonce le tapis quand il
       est atteint. */
    const rzPct=mode==="gto"?.6:([.5,.65,.8][Math.floor(r*3)]);
    const sz=villainBetTo({potBefore:pot,pct:rzPct*100,effectiveStack:stack});
    const etiquette=sz.allIn?"Tapis":"Raise";
    return{action:"RAISE",label:`${etiquette} · ${fmt_bb(sz.raiseTo)}`,color:T.blue,amount:sz.raiseTo,isAllIn:sz.allIn};
  }
  return{action:"CALL",label:"Call ✓",color:T.green};
}

/* Helper format bb pour vilain */
function fmt_bb(v){return v>0?`${v}bb`:"";}

/* Niveau de détail des explications du Coach selon le niveau choisi */
function coachView(level){
  switch(level){
    case "Débutant":     return{detailMax:99,showLeaks:true,concise:false,verbose:true, badge:"Pédagogique",col:"#10D87A"};
    case "Intermédiaire":return{detailMax:99,showLeaks:true,concise:false,verbose:false,badge:"Standard",   col:"#1F8BFF"};
    case "Avancé":       return{detailMax:99,showLeaks:true,concise:false,verbose:false,badge:"Avancé",     col:"#34D8FF"};
    case "Reg":          return{detailMax:2, showLeaks:false,concise:true, verbose:false,badge:"Reg · concis",col:"#FFC247"};
    case "Expert":       return{detailMax:1, showLeaks:false,concise:true, verbose:false,badge:"Expert · technique",col:"#9B5CFF"};
    default:             return{detailMax:99,showLeaks:true,concise:false,verbose:false,badge:"",col:"#1F8BFF"};
  }
}
function firstSentence(t){if(!t)return t;const i=t.indexOf(". ");return i>0?t.slice(0,i+1):t;}

/* ── STYLE HERO (§18) — « Adapte les remarques du Coach AI à ton style » ──
   Le réglage était jusqu'ici purement décoratif : il était bien porté par le
   contrat de spot (spotSchema.hero.style) mais AUCUNE sortie ne le lisait, donc
   changer de style ne changeait rien pour l'utilisateur. On produit ici une note
   de coaching CONTEXTUELLE : elle confronte l'action optimale du spot à la
   tendance déclarée et nomme le leak typique du style quand les deux divergent.

   Règle stricte : cette note ne modifie JAMAIS la solution ni les fréquences —
   le GTO reste le GTO (§6). C'est un commentaire, exactement ce que l'UI promet. */
const HERO_STYLE_COACH={
  "GTO":null, // référence : aucune déviation à commenter
  "TAG":{lean:"tight",
    agree:"Cohérent avec ton style TAG : ligne de valeur claire, peu de zones grises.",
    diverge:"Ton style TAG te pousse à passer ici. La ligne optimale est plus large — c'est exactement le spot où un TAG laisse de l'EV."},
  "LAG":{lean:"loose",
    agree:"Cohérent avec ton style LAG : la pression est bien récompensée sur ce spot.",
    diverge:"Ton style LAG te pousse à jouer ce coup. Ici la ligne optimale est plus contenue — le leak LAG classique est de sur-jouer ce type de texture."},
  "Exploitant":{lean:"loose",
    agree:"Ton style exploitant s'aligne : le profil du vilain justifie cette ligne.",
    diverge:"En exploitant, vérifie que la déviation est bien justifiée par les stats du vilain — sur ce spot, la baseline reste plus forte."},
  "Aggressif":{lean:"loose",
    agree:"Ton style agressif est récompensé ici : la ligne optimale est bien la ligne agressive.",
    diverge:"Ton style agressif va vouloir miser. La ligne optimale est passive ici — c'est le spot type où l'agression coûte de l'EV."},
  "Passif":{lean:"tight",
    agree:"Cohérent avec ton style passif : pas besoin de forcer sur ce spot.",
    diverge:"Ton style passif va vouloir temporiser. La ligne optimale est agressive ici — c'est le leak n°1 d'un profil passif."},
  "Personnalisé":{lean:null,
    agree:"Note ce spot dans ton style de référence : compare ta ligne habituelle à la ligne optimale.",
    diverge:"Note ce spot dans ton style de référence : compare ta ligne habituelle à la ligne optimale."},
};
/* Renvoie {text,col} ou null. `spot.ok` donne l'action optimale ; on la classe
   agressive (BET/RAISE/3BET/4BET/5BET/ALLIN) ou non pour choisir le message. */
function heroStyleCoachNote(style,spot){
  const conf=HERO_STYLE_COACH[style];
  if(!conf||!spot||!Array.isArray(spot.acts))return null;
  const best=spot.acts[spot.ok];
  if(!best)return null;
  const t=trainerActionType(best);
  const aggressive=["BET","RAISE","3BET","4BET","5BET","ALLIN"].includes(t);
  if(conf.lean===null)return{text:conf.agree,col:"#34D8FF"};
  // « tight » = le style tend vers le passif/fold ; il s'accorde avec une ligne
  // non-agressive et diverge d'une ligne agressive (et l'inverse pour « loose »).
  const agrees=conf.lean==="tight"?!aggressive:aggressive;
  return{text:agrees?conf.agree:conf.diverge,col:agrees?"#10D87A":"#FFC247"};
}

/* Calcule le délai "réflexion" villain selon profil + complexité */
function villainThinkDelay(vType,heroAct,mode){
  const base=mode==="gto"?900:700;
  const variance=Math.random()*500;
  const byType={Nit:200,Reg:0,TAG:0,LAG:-100,Fish:-200,Rec:-150,Maniac:-250,"Calling Station":-100,"Aggro Reg":-100};
  const byAct={RAISE:150,ALLIN:200,BET33:50,BET50:80,BET75:100,BET100:120,CHECK:0,CALL:0,FOLD:0};
  return Math.max(500,Math.min(1000,base+(byType[vType]||0)+(byAct[heroAct]||0)+variance));
}

/* ── Générer l'explication exploit vs GTO ── */
function getExploitExplanation(spot,profile,platform,mode,isBest,chosenAct,evDiff){
  const p=VILLAIN_PROFILES[profile]||VILLAIN_PROFILES["Reg"];
  const pl=PLATFORM_PROFILES[platform];
  const gtoTip=`GTO recommande ${spot.acts[spot.ok]?.l} à ${spot.freq[spot.acts[spot.ok]?.id]||50}% de fréquence.`;
  if(mode==="gto") return gtoTip;
  // Mode exploit
  const exploitNote=p.exploitTip||"Adapte ton sizing selon les tendances de ce profil.";
  const platformNote=pl?` [${pl.name}: ${pl.note}]`:"";
  return `${gtoTip}\n\nFace à ce profil ${profile} ${platformNote}: ${exploitNote}`;
}

/* ═══════════════════════════════════════
   SPOTS DATA
═══════════════════════════════════════ */

const CATS=["Tous","RFI","Vs Open","Vs 3-bet","Vs 4-bet","Flop","Turn","River","ICM","GTO"];
const FMTS=["Tous","Cash 6-max","Cash 9-max","MTT ChipEV","MTT ICM","MTT Bounty/PKO","Spin & Go"];
const VTYPES=["TAG","LAG","Reg","Fish","Nit","Calling Station","Aggro Reg","Maniac"];
const POS=["BTN","SB","BB","CO","HJ","LJ","UTG"];
const VPOS=["Tous","BB","SB","BTN","CO","HJ","LJ","UTG"];
const SMODES=[{id:20,l:"Sprint",s:"20 spots",c:"#48a878"},{id:50,l:"Standard",s:"50 spots",c:"#4888d8"},{id:100,l:"Marathon",s:"100 spots",c:"#e8a020"},{id:999,l:"Illimite",s:"spots",c:"#8858e0"}];
const DIFF_LABELS=["Tous","Débutant","Intermédiaire","Avancé","Expert"];
const DIFF_MAP={"Tous":0,"Débutant":1,"Intermédiaire":2,"Avancé":3,"Expert":4};
const STREETS=["Preflop","Flop","Turn","River"];

/* ════════════════════════════════════════════════════════
   PARAMÈTRES TRAINER PRO — structure table, stacks, spots, phase, ICM…
════════════════════════════════════════════════════════ */
/* Positions disponibles selon le nombre de joueurs (2J → 9J) */
const TABLE_SIZES=[2,3,4,5,6,7,8,9];
/* Stacks effectifs rapides (bb) */
const STACK_PRESETS=["5","10","15","20","25","30","40","60","100","150","200"];
/* Types de spot → catégorie interne (cat) pour la génération */
const SPOT_TYPES=[
  {id:"Open Raise",cat:"RFI"},{id:"Défense BB",cat:"Vs Open"},{id:"3bet",cat:"Vs Open"},
  {id:"Défense vs 3bet",cat:"Vs 3-bet"},{id:"4bet",cat:"Vs 4-bet"},{id:"Push/Fold",cat:"RFI"},
  {id:"Squeeze",cat:"Vs Open"},{id:"Blind vs Blind",cat:"RFI"},{id:"C-bet Flop",cat:"Flop"},
  {id:"Check/Raise",cat:"Flop"},{id:"Probe Bet",cat:"Turn"},{id:"Donk Bet",cat:"Flop"},
  {id:"Turn Barrel",cat:"Turn"},{id:"River Decision",cat:"River"},{id:"Call Down",cat:"River"},
  {id:"Bluff Catch",cat:"River"},{id:"Value Bet",cat:"River"},{id:"Overbet",cat:"Turn"},
];
const SPOT_TYPE_CAT=Object.fromEntries(SPOT_TYPES.map(t=>[t.id,t.cat]));
/* Phases de tournoi */
const TRN_PHASES=["Toutes","Early Game","Middle Game","Late Game","Bubble","ITM","Demi-finale","Table Finale","Top 3","Heads-Up"];
/* Pression ICM */
const ICM_LEVELS=["Désactivée","Faible","Moyenne","Forte","Extrême"];
/* Formats détaillés → format interne (fmt) pour la génération */
const FORMATS_DETAILED=[
  {id:"Tous",fmt:"Tous"},{id:"MTT",fmt:"MTT ChipEV"},{id:"KO",fmt:"MTT Bounty/PKO"},
  {id:"PKO",fmt:"MTT Bounty/PKO"},{id:"Mystery KO",fmt:"MTT Bounty/PKO"},{id:"Satellite",fmt:"MTT ICM"},
  {id:"Sit&Go",fmt:"MTT ICM"},{id:"Expresso / Spin",fmt:"Spin & Go"},{id:"Cash Game",fmt:"Cash 6-max"},
];
/* Niveau du field (impacte surtout l'Exploit) */
const FIELD_LEVELS=["Standard","Récréatif","Micro-limites","Low Stakes","Mid Stakes","Reg","Tough Reg","High Stakes"];
/* Style Hero (pour Coach AI) */
const HERO_STYLES=["GTO","TAG","LAG","Exploitant","Aggressif","Passif","Personnalisé"];
/* Profil Vilain avancé → type interne (vt) pour la génération/réponses */
const VILLAIN_ADV=[
  {id:"Tous",vt:"Tous"},{id:"GTO",vt:"Reg"},{id:"Reg",vt:"Reg"},{id:"Fish passif",vt:"Fish"},
  {id:"Fish agressif",vt:"Aggro Reg"},{id:"Nit",vt:"Nit"},{id:"LAG",vt:"LAG"},{id:"Maniac",vt:"Maniac"},
  {id:"Calling Station",vt:"Calling Station"},{id:"Shortstack récréatif",vt:"Fish"},{id:"Reg MTT Winamax",vt:"TAG"},
];
const VADV_MAP=Object.fromEntries(VILLAIN_ADV.map(v=>[v.id,v.vt]));
/* Objectifs d'entraînement → {cat?, types?, icm?} appliqués aux filtres */
const TRAIN_OBJECTIVES=[
  {id:"Mes leaks détectés",leak:true},
  {id:"Spots issus de mes HH",hh:true},
  {id:"Open Raise",cat:"RFI"},{id:"Défense BB",cat:"Vs Open"},{id:"3bet",cat:"Vs Open"},
  {id:"Push/Fold",cat:"RFI",stack:"15"},{id:"ICM",cat:"ICM"},{id:"PKO",fmt:"MTT Bounty/PKO"},
  {id:"Table Finale",cat:"ICM"},{id:"Postflop",cat:"Flop"},{id:"Turn/River",cat:"Turn"},
  {id:"Bluff Catch",cat:"River"},{id:"Value Bet",cat:"River"},
];
/* Niveau Coach AI */
const COACH_LEVELS=["Débutant","Intermédiaire","Avancé","Reg","Expert"];
/* Timer (secondes, 0 = aucun) */
const TIMER_OPTS=[0,5,10,15,20,30];
/* Difficulté pro (libellés affichés) → diff numérique */
const DIFF_PRO=[
  {id:"Toutes",dv:0},{id:"Facile",dv:1},{id:"Standard",dv:2},{id:"Avancé",dv:3},{id:"Expert",dv:4},{id:"Pro",dv:5},
];
/* Multitabling autorisé */
const TABLE_COUNTS=[1,2,3,4];
/* Prime de risque ICM par niveau + contribution de phase → ajuste réellement les ranges */
const ICM_RP={"Désactivée":0,"Faible":0.12,"Moyenne":0.28,"Forte":0.48,"Extrême":0.70};
const PHASE_RP={"Bubble":0.22,"ITM":0.10,"Demi-finale":0.12,"Table Finale":0.18,"Top 3":0.22,"Late Game":0.06,"Heads-Up":0.04};
function icmRiskPremium(icm,phase){
  return Math.min(0.85,Math.round(((ICM_RP[icm]||0)+(PHASE_RP[phase]||0))*100)/100);
}
/* Applique la prime de risque ICM à un spot généré : resserre jam/call, bascule fold marginal */
const ICM_AGGRO_IDS=["ALLIN","RAISE","BET75","BET100","BET50"];
function applyICMToSpot(spot,rp,phase){
  if(!spot||rp<=0)return spot;
  const acts=spot.acts||[];
  const foldIdx=acts.findIndex(a=>a.id==="FOLD");
  // 1) resserre les fréquences : transfère une part de l'agression vers fold
  if(spot.freq&&foldIdx>=0){
    const fr={...spot.freq};let moved=0;
    Object.keys(fr).forEach(id=>{if(ICM_AGGRO_IDS.includes(id)){const cut=Math.round(fr[id]*rp*0.6);fr[id]=Math.max(0,fr[id]-cut);moved+=cut;}});
    const fid=acts[foldIdx].id;if(moved>0)fr[fid]=(fr[fid]||0)+moved;
    spot.freq=fr;
  }
  // 2) bascule la réponse correcte vers fold si l'action recommandée est agressive et marginale
  const bestId=acts[spot.ok]?.id;
  const bestEv=Number((spot.ev||{})[bestId]||0);
  if(foldIdx>=0&&ICM_AGGRO_IDS.includes(bestId)&&bestEv<rp*2.6){
    spot.ok=foldIdx;spot.best=acts[foldIdx].l||"Fold";spot._icmFlip=true;
  }
  // 3) annotation pédagogique ICM
  const ph=phase&&phase!=="Toutes"?` (${phase})`:"";
  spot.expl=(spot.expl||"")+` ⚖ ICM${ph} : prime de risque ≈${Math.round(rp*100)}% — resserre les ranges de jam/call, le fold gagne sur les spots marginaux.`;
  if(Array.isArray(spot.detail))spot.detail=[...spot.detail,{i:"⚖",t:`<strong>ICM ${Math.round(rp*100)}%</strong> : ranges resserrées${spot._icmFlip?" — cette main passe en fold sous pression ICM.":"."}`}];
  spot.icmRp=rp;
  return spot;
}

const EVENTS=POKER_EVENTS;


/* ═══════════════════════════════════════
   RANGE GRID — Affichage des ranges GTO
═══════════════════════════════════════ */
const RANKS_GRID=["A","K","Q","J","T","9","8","7","6","5","4","3","2"];
// Génère une range basée sur position + action + profondeur de stack
function buildRange(pos,action,stackBB=100){
  // Valeurs : "r"=raise/bet, "c"=call, "f"=fold, "rc"=mix raise-call, "rf"=mix raise-fold, "cf"=mix call-fold
  const grid={};
  const deep=stackBB>=80,mid=stackBB>=40&&stackBB<80,short=stackBB<40;

  // Pairs
  RANKS_GRID.forEach((r,i)=>{
    const k=r+r;
    if(action==="open"||action==="3bet"){
      grid[k]=i<=4?"r":i<=7?(deep?"r":"rc"):i<=9?"rc":"cf"; // AA-TT raise, 99-77 mix, 66-22 call/fold
    } else if(action==="cbet"||action==="bet"){
      grid[k]=i<=5?"r":i<=8?"rc":"cf";
    } else if(action==="call3bet"||action==="facing3bet"){
      grid[k]=i<=2?"r":i<=5?"rc":i<=8?"c":"f";
    } else {grid[k]=i<=5?"r":i<=9?"c":"f";}
  });

  // Cartes hautes suited/offsuit
  for(let i=0;i<13;i++){
    for(let j=0;j<13;j++){
      if(i===j)continue;
      const r1=RANKS_GRID[i],r2=RANKS_GRID[j];
      const suited=i<j;
      const k=suited?r1+r2+"s":r1+r2+"o";
      const diff=Math.abs(i-j);
      const top=i<=2&&j<=2; // AK,AQ,KQ
      const broadway=i<=4&&j<=4; // broadways
      const connector=diff<=2;
      const gap=diff<=4;

      if(action==="open"){
        const posBonus=["BTN","CO"].includes(pos)?2:["MP","HJ"].includes(pos)?1:0;
        if(suited){
          grid[k]=top?"r":broadway?"r":connector&&i<=5?"r":connector&&gap&&posBonus>0?"r":connector?"rc":i<=6&&j<=6?"rc":"f";
        } else {
          grid[k]=top?"r":broadway&&i<=3&&j<=3?"r":broadway?"rc":connector&&i<=4?"rf":"f";
        }
      } else if(action==="3bet"||action==="facing3bet"){
        if(suited){
          grid[k]=top?"r":i<=1&&j<=3?"r":i<=2&&j<=2?"rc":broadway&&suited?"rc":connector&&i<=4?"cf":"f";
        } else {
          grid[k]=top&&i<=1?"r":i<=1&&j<=1?"rc":"f";
        }
      } else if(action==="cbet"){
        if(suited){
          grid[k]=top?"r":i<=3&&j<=4?"r":broadway?"rc":connector&&i<=5?"rc":"cf";
        } else {
          grid[k]=top?"r":broadway&&i<=3?"rc":"f";
        }
      } else {
        if(suited){
          grid[k]=top?"r":broadway?"rc":connector&&i<=5?"c":"f";
        } else {
          grid[k]=i<=2&&j<=2?"r":i<=3&&j<=3?"rc":"f";
        }
      }
    }
  }
  return grid;
}

/* Equity heuristique par main (heads-up preflop) */
function estimateEquity(k){
  const RV={"A":14,"K":13,"Q":12,"J":11,"T":10,"9":9,"8":8,"7":7,"6":6,"5":5,"4":4,"3":3,"2":2};
  if(k.length===2){const r=RV[k[0]]||7;return 45+Math.round((r-2)/12*40);}
  const r1=RV[k[0]]||7,r2=RV[k[1]]||7,suited=k.endsWith("s");
  const base=38+Math.round(((r1-2)+(r2-2))/24*28);
  return Math.min(67,base+(suited?3:0)+(Math.abs(r1-r2)<=2?2:0));
}
/* Enrichit buildRange avec fréquences, equity, EV, EQR par main */
function buildRangeFreqs(pos,action,stackBB=100){
  const raw=buildRange(pos,action,stackBB);
  const result={};
  for(const[k,v] of Object.entries(raw)){
    const freq=v==="r"?{r:100,c:0,f:0}:v==="c"?{r:0,c:100,f:0}:v==="rc"?{r:55,c:45,f:0}:v==="rf"?{r:65,c:0,f:35}:v==="cf"?{r:0,c:55,f:45}:{r:0,c:0,f:100};
    const eq=estimateEquity(k);
    const evR=(eq-50)/100*0.8+0.05,evC=(eq-48)/100*0.35;
    const ev=parseFloat(((freq.r/100)*evR+(freq.c/100)*evC).toFixed(2));
    result[k]={action:v,freq,eq,ev,eqr:parseFloat((ev/Math.max(0.001,eq/100)).toFixed(2))};
  }
  return result;
}

/* ── Trainer 2027 — mini-matrice 13×13 du panneau Stratégie ──
   Même source que RangeGrid (buildRangeFreqs), donc même chart HEURISTIQUE :
   le libellé le dit, la matrice ne se présente jamais comme une sortie de
   solveur. La case de la main du Hero est cerclée. Les clés suivent buildRange :
   case (i,j) = RANKS_GRID[i]+RANKS_GRID[j] + (i<j ? "s" : "o"), paire si i===j. */
function heroHandCell(hand){
  if(!Array.isArray(hand)||hand.length<2)return null;
  const a=RANKS_GRID.indexOf(hand[0]?.r),b=RANKS_GRID.indexOf(hand[1]?.r);
  if(a<0||b<0)return null;
  const hi=Math.min(a,b),lo=Math.max(a,b);
  if(hi===lo)return{i:hi,j:hi};
  return hand[0]?.s===hand[1]?.s?{i:hi,j:lo}:{i:lo,j:hi};
}
function StrategyMatrix({pos,action,stackBB,hand}){
  const data=buildRangeFreqs(pos,action,stackBB);
  const hc=heroHandCell(hand);
  const cells=[];
  for(let i=0;i<13;i++)for(let j=0;j<13;j++){
    const k=i===j?RANKS_GRID[i]+RANKS_GRID[i]:RANKS_GRID[i]+RANKS_GRID[j]+(i<j?"s":"o");
    const f=data[k]?.freq||{r:0,c:0,f:100};
    const lbl=i===j?k:(i<j?RANKS_GRID[i]+RANKS_GRID[j]+"s":RANKS_GRID[j]+RANKS_GRID[i]+"o");
    const isHero=hc&&hc.i===i&&hc.j===j;
    cells.push(
      <span key={k} className={`pf27-mx-cell${isHero?" hero":""}`} title={`${lbl} — raise ${f.r}% · call ${f.c}% · fold ${f.f}%`}
        style={{background:`linear-gradient(to right,var(--pf27-raise) 0 ${f.r}%,var(--pf27-call) ${f.r}% ${f.r+f.c}%,var(--pf27-fold-cell) ${f.r+f.c}% 100%)`}}>
        {lbl}
      </span>
    );
  }
  return <div className="pf27-mx" role="img" aria-label={`Range indicative ${pos}`}>{cells}</div>;
}

/* Couleurs par action — GTO Wizard style */

export function RangeGrid({pos,action,stackBB,label,spot,showToggle=false,numTables=1,onOpenSolver,modal=false}){
  const[viewMode,setViewMode]=useState("hero");
  const[hov,setHov]=useState(null);
  const[sel,setSel]=useState(null);
  const rangeTheme=useRangeTheme("trainer");

  const displayPos=viewMode==="villain"?(spot?.vpos||pos):pos;
  const displayAction=viewMode==="villain"?"3bet":(action||"open");
  const rangeData=buildRangeFreqs(displayPos,displayAction,stackBB);
  const cFor=k=>k.length===2?6:k.endsWith("s")?4:12;

  // ── Statistiques globales ──
  let rC=0,cC=0,fC=0,evSum=0,eqSum=0,totalC=0;
  Object.entries(rangeData).forEach(([k,d])=>{
    const n=cFor(k);totalC+=n;
    rC+=n*(d.freq.r/100);cC+=n*(d.freq.c/100);fC+=n*(d.freq.f/100);
    evSum+=d.ev*n;eqSum+=d.eq*n;
  });
  const allC=totalC||1326;
  const rP=Math.round(rC/allC*100);
  const cP=Math.round(cC/allC*100);
  const fP=Math.max(0,100-rP-cP);
  const avgEV=(evSum/Math.max(1,allC)).toFixed(2);
  const avgEQ=Math.round(eqSum/Math.max(1,allC));
  const avgEQR=(evSum/Math.max(0.001,eqSum/100)).toFixed(2);
  const playCombos=Math.round(rC+cC);
  const rangePct=Math.round((rC+cC)/1326*100);

  const vProf=viewMode==="villain"&&spot?.vtype?VILLAIN_PROFILES[spot.vtype]:null;

  // ── Tailles adaptatives (+5% grille vs version précédente) ──
  const modalRange=modal||numTables==="modal"||numTables===0;
  const CP=modalRange?40:numTables>=3?12:numTables===2?15:17; // cellule px
  const FP=modalRange?13:numTables>=3?3.8:numTables===2?4.7:5.8; // font pairs
  const NP=modalRange?10:numTables>=3?0:numTables===2?3.8:4.6;   // font non-pairs
  const LP=modalRange?13:numTables>=3?8:numTables===2?9:10;  // layout font
  const RF=modalRange?11:numTables>=3?5.0:numTables===2?5.5:6.1;  // rank headers
  const showRightPanel=modalRange||numTables<=2;
  const panelWidth=modalRange?260:numTables===1?148:120;

  // ── Background cellule (dégradé vertical selon fréquences) ──
  // Couleurs issues du thème PARTAGÉ (personnalisable) ; les PROPORTIONS
  // restent pilotées uniquement par les fréquences (§6).
  const C_RAISE=rangeRgba(rangeTheme.colors.raise,.86);
  const C_CALL =rangeRgba(rangeTheme.colors.call,.78);
  const C_FOLD =rangeRgba(rangeTheme.colors.fold,.82);
  function cellBg(d){
    if(!d)return"rgba(7,18,38,.88)";
    const f=d.freq;
    if(f.r>=95)return C_RAISE;
    if(f.c>=95)return C_CALL;
    if(f.f>=95)return C_FOLD;
    const segs=[];let acc=0;
    if(f.r>0){segs.push(`${C_RAISE} ${acc}%`);acc+=f.r;segs.push(`${C_RAISE} ${acc}%`);}
    if(f.c>0){segs.push(`${C_CALL} ${acc}%`);acc+=f.c;segs.push(`${C_CALL} ${acc}%`);}
    if(f.f>0){segs.push(`${C_FOLD} ${acc}%`);acc+=f.f;segs.push(`${C_FOLD} ${acc}%`);}
    return segs.length>1?`linear-gradient(to bottom,${segs.join(",")})`:segs[0]||C_FOLD;
  }

  // ── Couleur dominante pour action badge ──
  function mainActColor(d){
    if(!d)return{label:"Fold",col:"#E5485D"};
    if(d.freq.r>=d.freq.c&&d.freq.r>=d.freq.f)return{label:"Raise",col:"#FFB800"};
    if(d.freq.c>=d.freq.f)return{label:"Call",col:"#20CFFF"};
    return{label:"Fold",col:"#E5485D"};
  }

  // ── Conseil GTO auto-généré ──
  function gtoTip(){
    const street=spot?.street||"Preflop";
    const mainAct=rP>cP&&rP>fP?"raise":cP>fP?"call":"fold";
    const boardStr=spot?.board?.length>0?` sur ${spot.board.map(c=>c.r+c.s).join("")}`:"";
    if(street==="Preflop"||!spot?.board?.length){
      if(displayAction==="open"||displayAction==="rfi")
        return`Depuis ${displayPos}, la range d'open privilégie le raise à ${rP}% de la range totale. Maintenir un sizing cohérent protège ta range et maximise l'EV long terme.`;
      if(displayAction==="3bet"||displayAction==="4bet")
        return`En re-raise depuis ${displayPos} : équilibre value/bluffs — Raise ${rP}% · Call ${cP}%. Cette polarisation rend la range non-exploitable face aux réguliers.`;
      return`Défense depuis ${displayPos} : Call ${cP}% maintient la fréquence optimale et protège tes nuts contre l'agressivité adverse.`;
    }
    if(mainAct==="raise")
      return`${street}${boardStr} — La continuance est favorable depuis ${displayPos} (Bet/Raise ${rP}%). L'avantage de range et de nuts justifie la pression appliquée.`;
    if(mainAct==="call")
      return`${street}${boardStr} — Call ${cP}% depuis ${displayPos}. La pot control protège contre les semi-bluffs et conserve l'équité face au range villain.`;
    return`${street}${boardStr} — Fold ${fP}% depuis ${displayPos}. Préserver la stack face à cette pression solver est la ligne optimale avec ces fréquences.`;
  }

  const hovD=hov?rangeData[hov]:null;
  const selD=sel?rangeData[sel]:null;
  const panelHand=sel||hov;
  const panelD=selD||hovD;

  // Légende dynamique, synchronisée avec le thème partagé (§7)
  const LEGEND=[
    {bg:C_RAISE,l:"Raise"},
    {bg:C_CALL,l:"Call"},
    {bg:`linear-gradient(to bottom,${C_RAISE} 50%,${C_CALL} 50%)`,l:"Mix R/C"},
    {bg:`linear-gradient(to bottom,${C_RAISE} 50%,${C_FOLD} 50%)`,l:"Mix R/F"},
    {bg:`linear-gradient(to bottom,${C_CALL} 50%,${C_FOLD} 50%)`,l:"Mix C/F"},
    {bg:C_FOLD,l:"Fold"},
  ];

  return(
    <div className={modalRange?"range-grid-shell modal":"range-grid-shell"} style={{background:"linear-gradient(145deg,#071B44,#040E25)",borderRadius:modalRange?14:12,padding:modalRange?"16px 18px":"10px 12px",border:"1px solid rgba(26,58,128,.8)",marginTop:6,boxShadow:"0 4px 24px rgba(0,0,0,.5)"}}>

      {/* ═══ HEADER ═══ */}
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8,flexWrap:"wrap"}}>
        <div style={{display:"flex",alignItems:"center",gap:5}}>
          <span style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:LP,color:T.gold,fontWeight:800,letterSpacing:".06em"}}>{label||"RANGE GTO"}</span>
          <span style={{padding:"1px 6px",borderRadius:8,background:"rgba(31,139,255,.1)",border:"1px solid rgba(31,139,255,.2)",fontSize:LP-2,color:T.blue,fontFamily:"'Space Grotesk',sans-serif",fontWeight:700}}>{displayPos}</span>
          <span style={{fontSize:LP-3,color:T.text4,fontFamily:"'JetBrains Mono',monospace"}}>{stackBB}bb</span>
          {/* 🎨 Personnalisation des couleurs — système partagé */}
          <RangeColorSettings moduleId="trainer" usedActions={["raise","call","fold"]} compact/>
        </div>
        {(showToggle||spot)&&(
          <div style={{marginLeft:"auto",display:"flex",gap:1.5,background:"rgba(0,0,0,.4)",padding:"2px 3px",borderRadius:20,border:"1px solid rgba(255,255,255,.05)"}}>
            {[["hero","🎮 Hero",T.gold,"rgba(255,194,71,"],["villain","⚡ Vilain","#c090ff","rgba(155,92,255,"]].map(([m,l,col,rgb])=>(
              <button key={m} onClick={()=>{setViewMode(m);setSel(null);}} style={{
                padding:"2px 9px",borderRadius:18,fontSize:LP-3,fontWeight:700,cursor:"pointer",border:"none",
                fontFamily:"'Inter',sans-serif",transition:"all .18s",
                background:viewMode===m?rgb+".16)":"transparent",
                color:viewMode===m?col:"#4A6090",
                boxShadow:viewMode===m?`0 0 10px ${rgb}.2)`:"none",
              }}>{l}</button>
            ))}
          </div>
        )}
      </div>

      {/* ═══ CORPS : Grille + Panneau droit ═══ */}
      <div style={{display:"flex",gap:modalRange?18:10,alignItems:"flex-start",flexWrap:modalRange?"wrap":"nowrap"}}>

        {/* ──── GRILLE 13×13 ──── */}
        <div style={{flexShrink:0,position:"relative",maxWidth:"100%",overflowX:modalRange?"auto":"visible",paddingBottom:modalRange?4:0}}>
          {/* En-têtes colonnes */}
          <div style={{display:"flex",marginBottom:1.5,paddingLeft:CP+2}}>
            {RANKS_GRID.map(r=>(
              <div key={r} style={{width:CP,textAlign:"center",fontSize:RF-1,color:"rgba(255,255,255,.3)",fontFamily:"'JetBrains Mono',monospace",lineHeight:1,flexShrink:0}}>{r}</div>
            ))}
          </div>
          {/* Lignes */}
          {RANKS_GRID.map((r1,i)=>(
            <div key={r1} style={{display:"flex",alignItems:"center",marginBottom:1}}>
              {/* En-tête ligne */}
              <div style={{width:CP,textAlign:"center",fontSize:RF-1,color:"rgba(255,255,255,.3)",fontFamily:"'JetBrains Mono',monospace",flexShrink:0,lineHeight:1}}>{r1}</div>
              {/* Cellules */}
              {RANKS_GRID.map((r2,j)=>{
                const isPair=i===j;
                const isSuited=i<j;
                const k=isPair?r1+r2:isSuited?r1+r2+"s":r1+r2+"o";
                const d=rangeData[k];
                const isHov=hov===k;
                const isSel=sel===k;
                const labelStr=isPair?(r1+r1):NP>0?(isSuited?r1+r2+"s":r1+r2+"o"):"";
                return(
                  <div key={k}
                    className="range-cell-focus"
                    role="button"
                    tabIndex={0}
                    aria-label={`${k}: raise ${d?.freq?.r||0}%, call ${d?.freq?.c||0}%, fold ${d?.freq?.f||0}%`}
                    onMouseEnter={()=>setHov(k)}
                    onMouseLeave={()=>setHov(null)}
                    onClick={()=>setSel(sel===k?null:k)}
                    onKeyDown={(e)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSel(sel===k?null:k);}}}
                    style={{
                      width:CP,height:CP,flexShrink:0,
                      background:cellBg(d),
                      borderRadius:isSel?2:1,
                      transform:isSel?"scale(1.25)":isHov?"scale(1.15)":"scale(1)",
                      zIndex:isSel?30:isHov?20:1,
                      position:"relative",transition:"transform .07s,box-shadow .07s",
                      boxSizing:"border-box",
                      border:`1px solid ${isSel?"rgba(255,194,71,.7)":isHov?"rgba(255,255,255,.25)":"rgba(255,255,255,.03)"}`,
                      boxShadow:isSel?"0 0 8px rgba(255,194,71,.5)":isHov?"0 0 5px rgba(255,255,255,.1)":"none",
                      display:"flex",alignItems:"center",justifyContent:"center",
                      cursor:"pointer",overflow:"visible",
                    }}>
                    {labelStr&&(
                      <span style={{
                        fontSize:isPair?FP:NP,
                        fontWeight:isPair?900:600,
                        color:isPair?"rgba(255,255,255,.92)":"rgba(255,255,255,.6)",
                        fontFamily:"'JetBrains Mono',monospace",
                        lineHeight:1,
                        pointerEvents:"none",
                        letterSpacing:isPair?"-.03em":"-.04em",
                        userSelect:"none",
                      }}>{labelStr}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

          {/* ── Tooltip hover (si pas de panneau droit) ── */}
          {!showRightPanel&&hov&&hovD&&(
            <div style={{position:"absolute",top:0,left:"calc(100% + 8px)",background:"#030D2A",border:"1px solid rgba(155,92,255,.4)",borderRadius:9,padding:"8px 10px",zIndex:200,whiteSpace:"nowrap",minWidth:118,boxShadow:"0 6px 28px rgba(0,0,0,.9)",pointerEvents:"none",animation:"vilActIn .15s forwards"}}>
              <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:12,fontWeight:800,color:"#fff",marginBottom:4,letterSpacing:".04em"}}>{hov}</div>
              <div style={{height:5,borderRadius:2.5,overflow:"hidden",display:"flex",marginBottom:5,background:"rgba(255,255,255,.07)"}}>
                {hovD.freq.r>0&&<div style={{flex:hovD.freq.r,background:"rgba(255,184,0,.88)"}}/>}
                {hovD.freq.c>0&&<div style={{flex:hovD.freq.c,background:"rgba(32,207,255,.82)"}}/>}
                {hovD.freq.f>0&&<div style={{flex:hovD.freq.f,background:C_FOLD}}/>}
              </div>
              {[{l:"Raise",v:hovD.freq.r+"%",c:"#FFB800"},{l:"Call",v:hovD.freq.c+"%",c:"#20CFFF"},{l:"Fold",v:hovD.freq.f+"%",c:"#E5485D"}].filter(x=>parseFloat(x.v)>0).map(({l,v,c})=>(
                <div key={l} style={{display:"flex",justifyContent:"space-between",gap:14,marginBottom:2}}>
                  <span style={{fontSize:7.5,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
                  <span style={{fontSize:8,color:c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}</span>
                </div>
              ))}
              <div style={{height:1,background:"rgba(255,255,255,.07)",margin:"4px 0"}}/>
              {[{l:"EV",v:(hovD.ev>=0?"+":"")+hovD.ev+"bb",c:hovD.ev>=0?T.green:T.red},{l:"Equity",v:hovD.eq+"%",c:T.blue},{l:"Combos",v:cFor(hov),c:T.text2}].map(({l,v,c})=>(
                <div key={l} style={{display:"flex",justifyContent:"space-between",gap:14,marginBottom:2}}>
                  <span style={{fontSize:7.5,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
                  <span style={{fontSize:8,color:c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ──── PANNEAU DROIT (1T et 2T) ──── */}
        {showRightPanel&&(
          <div style={{width:panelWidth,flex:modalRange?"1 1 260px":"0 0 auto",minWidth:modalRange?240:panelWidth,display:"flex",flexDirection:"column",gap:modalRange?9:5}}>

            {/* Analyse main sélectionnée / survolée */}
            {panelD&&panelHand?(
              <div style={{background:"rgba(0,0,0,.35)",borderRadius:9,border:`1px solid ${sel?"rgba(255,194,71,.35)":"rgba(255,255,255,.07)"}`,padding:"7px 9px",animation:"vilActIn .2s forwards"}}>
                <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:6}}>
                  <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:LP+3,fontWeight:900,color:"#fff",letterSpacing:".02em"}}>{panelHand}</span>
                  <span style={{fontSize:7.5,padding:"1.5px 6px",borderRadius:10,background:mainActColor(panelD).col+"22",color:mainActColor(panelD).col,fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,border:`1px solid ${mainActColor(panelD).col}44`}}>{mainActColor(panelD).label}</span>
                </div>
                {/* Fréquences avec barres */}
                {[{l:"Raise",v:panelD.freq.r,c:"rgba(255,184,0,.92)"},{l:"Call",v:panelD.freq.c,c:"rgba(32,207,255,.9)"},{l:"Fold",v:panelD.freq.f,c:"rgba(229,72,93,.82)"}].filter(x=>x.v>0).map(({l,v,c})=>(
                  <div key={l} style={{marginBottom:3}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:1.5}}>
                      <span style={{fontSize:9.5,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
                      <span style={{fontSize:10.5,color:c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}%</span>
                    </div>
                    <div style={{height:4,borderRadius:2,background:"rgba(255,255,255,.07)",overflow:"hidden"}}>
                      <div style={{height:"100%",width:v+"%",background:c,transition:"width .3s"}}/>
                    </div>
                  </div>
                ))}
                <div style={{height:1,background:"rgba(255,255,255,.07)",margin:"5px 0"}}/>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"2px 6px"}}>
                  {[{l:"EV",v:(panelD.ev>=0?"+":"")+panelD.ev+"bb",c:panelD.ev>=0?T.green:T.red},{l:"Equity",v:panelD.eq+"%",c:T.blue},{l:"EQR",v:panelD.eqr.toFixed(2),c:"#FFC247"},{l:"Combos",v:cFor(panelHand),c:T.text2}].map(({l,v,c})=>(
                    <div key={l} style={{display:"flex",flexDirection:"column",padding:"3px 5px",background:"rgba(255,255,255,.03)",borderRadius:4}}>
                      <span style={{fontSize:8.5,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
                      <span style={{fontSize:12,color:c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}</span>
                    </div>
                  ))}
                </div>
                {sel&&<div style={{marginTop:5,fontSize:7.5,color:T.text4,fontFamily:"'Inter',sans-serif",fontStyle:"italic",textAlign:"center"}}>Clique à nouveau pour désélectionner</div>}
              </div>
            ):(
              /* Placeholder si rien sélectionné/survolé */
              <div style={{background:"rgba(0,0,0,.2)",borderRadius:9,border:"1px dashed rgba(255,255,255,.06)",padding:"10px 9px",textAlign:"center"}}>
                <div style={{fontSize:16,marginBottom:4}}>👆</div>
                <div style={{fontSize:7.5,color:T.text4,fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>Survole ou clique une main pour analyser</div>
              </div>
            )}

            {/* Résumé de range */}
            <div style={{background:"rgba(0,0,0,.25)",borderRadius:9,border:"1px solid rgba(26,58,128,.6)",padding:"7px 9px"}}>
              <div style={{fontSize:9,color:T.text4,letterSpacing:".1em",textTransform:"uppercase",fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,marginBottom:5}}>Résumé de range</div>
              {/* Barre composite R/C/F */}
              <div style={{height:6,borderRadius:3,overflow:"hidden",display:"flex",marginBottom:5,gap:0}}>
                {rP>0&&<div style={{flex:rP,background:"rgba(255,184,0,.88)"}}/>}
                {cP>0&&<div style={{flex:cP,background:C_CALL}}/>}
                {fP>0&&<div style={{flex:fP,background:C_FOLD}}/>}
              </div>
              {[{l:"Raise",v:rP,vs:rP+"%",c:"#FFB800"},{l:"Call",v:cP,vs:cP+"%",c:"#20CFFF"},{l:"Fold",v:fP,vs:fP+"%",c:"#E5485D"}].map(({l,v,vs,c})=>(
                <div key={l} style={{display:"flex",alignItems:"center",gap:4,marginBottom:3}}>
                  <span style={{fontSize:8.5,color:T.text4,fontFamily:"'Inter',sans-serif",width:34,flexShrink:0}}>{l}</span>
                  <div style={{flex:1,height:3,borderRadius:1.5,background:"rgba(255,255,255,.06)",overflow:"hidden"}}>
                    <div style={{height:"100%",width:v+"%",background:c,opacity:.75,transition:"width .3s"}}/>
                  </div>
                  <span style={{fontSize:10,color:c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700,width:30,textAlign:"right",flexShrink:0}}>{vs}</span>
                </div>
              ))}
              <div style={{height:1,background:"rgba(255,255,255,.06)",margin:"4px 0"}}/>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"3px 4px"}}>
                {[{l:"Combos",v:playCombos,c:T.text},{l:"Range %",v:rangePct+"%",c:T.text},{l:"Avg EV",v:(parseFloat(avgEV)>=0?"+":"")+avgEV+"bb",c:parseFloat(avgEV)>=0?T.green:T.red},{l:"Equity",v:avgEQ+"%",c:T.blue},{l:"EQR",v:avgEQR,c:"#FFC247"}].map(({l,v,c})=>(
                  <div key={l} style={{display:"flex",flexDirection:"column",padding:"3px 5px",background:"rgba(255,255,255,.025)",borderRadius:4}}>
                    <span style={{fontSize:8,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
                    <span style={{fontSize:11,color:c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Profil villain */}
            {vProf&&(
              <div style={{background:"rgba(155,92,255,.06)",borderRadius:8,border:"1px solid rgba(155,92,255,.2)",padding:"6px 9px"}}>
                <div style={{fontSize:7.5,color:vProf.col,fontWeight:700,fontFamily:"'Space Grotesk',sans-serif",marginBottom:4,display:"flex",alignItems:"center",gap:4}}>
                  ⚡ {spot.vtype}
                  <span style={{fontSize:6.5,color:T.text4,fontWeight:400}}>profil villain</span>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"2px 4px"}}>
                  {[{l:"VPIP",v:vProf.vpip+"%"},{l:"PFR",v:vProf.pfr+"%"},{l:"3bet",v:vProf["3bet"]+"%"},{l:"Agg",v:vProf.agg.toFixed(1)}].map(({l,v})=>(
                    <div key={l} style={{display:"flex",flexDirection:"column",padding:"2px 4px",background:"rgba(255,255,255,.03)",borderRadius:3}}>
                      <span style={{fontSize:8,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
                      <span style={{fontSize:10.5,color:vProf.col,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Stats compactes pour 3T/4T */}
        {!showRightPanel&&(
          <div style={{flex:1,minWidth:0,display:"flex",flexDirection:"column",gap:2}}>
            <div style={{height:4,borderRadius:2,overflow:"hidden",display:"flex",marginBottom:2}}>
              {rP>0&&<div style={{flex:rP,background:C_RAISE}}/>}
              {cP>0&&<div style={{flex:cP,background:C_CALL}}/>}
              {fP>0&&<div style={{flex:fP,background:C_FOLD}}/>}
            </div>
            {[{l:"Raise",v:rP+"%",c:"#FFB800"},{l:"Call",v:cP+"%",c:"#20CFFF"},{l:"Fold",v:fP+"%",c:"#E5485D"},null,{l:"Combos",v:playCombos,c:T.text2},{l:"EV",v:(parseFloat(avgEV)>=0?"+":"")+avgEV,c:T.gold},{l:"Equity",v:avgEQ+"%",c:T.blue},{l:"EQR",v:avgEQR,c:"#FFC247"}].map((s,idx)=>
              s===null?<div key={idx} style={{height:1,background:"rgba(255,255,255,.05)",margin:"1px 0"}}/>:
              <div key={s.l} style={{display:"flex",justifyContent:"space-between"}}>
                <span style={{fontSize:8,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{s.l}</span>
                <span style={{fontSize:8.5,color:s.c,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{s.v}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ═══ SECTION BASSE ═══ */}
      <div style={{marginTop:8}}>

        {/* Légende couleurs */}
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:7,paddingTop:4,borderTop:"1px solid rgba(255,255,255,.05)"}}>
          {LEGEND.map(({bg,l})=>(
            <div key={l} style={{display:"flex",alignItems:"center",gap:3}}>
              <div style={{width:9,height:9,borderRadius:2,background:bg,border:"1px solid rgba(255,255,255,.12)",flexShrink:0}}/>
              <span style={{fontSize:7,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{l}</span>
            </div>
          ))}
        </div>

        {/* Conseil GTO */}
        <div style={{background:"linear-gradient(135deg,rgba(255,194,71,.05),rgba(255,194,71,.02))",borderRadius:8,border:"1px solid rgba(255,194,71,.15)",padding:"7px 10px",marginBottom:6}}>
          <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:4}}>
            <span style={{fontSize:8.5,color:T.gold,letterSpacing:".06em",fontFamily:"'Space Grotesk',sans-serif",fontWeight:800}}>💡 CONSEIL GTO</span>
            <span style={{fontSize:7,color:T.text4,fontFamily:"'Inter',sans-serif"}}>· {displayPos} · {displayAction.toUpperCase()}</span>
          </div>
          <div style={{fontSize:9.5,color:T.text2,fontFamily:"'Inter',sans-serif",lineHeight:1.7}}>{gtoTip()}</div>
        </div>

        {/* Bouton Solver */}
        {spot&&(
          <div style={{display:"flex",alignItems:"center",gap:8,padding:"7px 10px",background:"rgba(52,216,255,.04)",border:"1px solid rgba(52,216,255,.15)",borderRadius:8,cursor:"pointer"}}
            onClick={()=>onOpenSolver&&onOpenSolver({heroPos:spot.hpos,vsPos:spot.vpos,action:displayAction,stack:stackBB,street:spot.street||"Preflop"})}>
            <div style={{flex:1}}>
              <div style={{fontSize:9,color:"#34D8FF",fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,marginBottom:1}}>🦈 Ouvrir dans le Solver</div>
              <div style={{fontSize:8,color:T.text4,fontFamily:"'Inter',sans-serif"}}>{displayPos} vs {spot.vpos||"BB"} · {stackBB}bb · {spot.street||"Preflop"}</div>
            </div>
            <span style={{fontSize:14,color:"rgba(52,216,255,.5)"}}>→</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════
   RANGE POPUP — Modal avec range Hero/Villain
═══════════════════════════════════════ */
export function RangePopup({heroPos,vilPos,heroAction,stackBB,onClose}){
  const[activeTab,setActiveTab]=useState("hero");
  const closeBtnRef=useRef(null);
  useEffect(()=>{
    const previous=document.activeElement;
    const onKey=(e)=>{if(e.key==="Escape")onClose?.();};
    window.addEventListener("keydown",onKey);
    closeBtnRef.current?.focus?.();
    return()=>{
      window.removeEventListener("keydown",onKey);
      previous?.focus?.();
    };
  },[onClose]);
  // Tabs disponibles
  const tabs=[
    {id:"hero",l:`Hero (${heroPos})`,action:heroAction||"open"},
    {id:"vil3",l:`Villain 3bet (${vilPos})`,action:"3bet"},
    {id:"vilcall",l:`Villain Call (${vilPos})`,action:"call"},
  ];
  const cur=tabs.find(t=>t.id===activeTab)||tabs[0];
  const displayPos=activeTab==="hero"?heroPos:vilPos;
  return(
    <div className="rpop-overlay" onClick={onClose}>
      <div className="rpop" role="dialog" aria-modal="true" aria-label="Ranges GTO" onClick={e=>e.stopPropagation()}>
        {/* Header */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <div>
            <div style={{fontFamily:T.brand,fontSize:9,color:T.gold,letterSpacing:".1em",fontWeight:900}}>RANGES GTO</div>
            <div style={{fontSize:9,color:T.text3,fontFamily:T.stats,marginTop:1}}>{heroPos} vs {vilPos} · {stackBB}bb · {heroAction||"Open"}</div>
          </div>
          <button ref={closeBtnRef} aria-label="Fermer les ranges GTO" onClick={onClose} style={{background:"rgba(255,255,255,.05)",border:"1px solid #1A3A80",color:T.text2,cursor:"pointer",fontSize:16,borderRadius:8,width:36,height:36,display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
        </div>
        {/* Tabs */}
        <div className="rpop-tabs">
          {tabs.map(t=><button key={t.id} type="button" className={`rpop-tab${activeTab===t.id?" on":""}`} onClick={()=>setActiveTab(t.id)}>{t.l}</button>)}
        </div>
        {/* Legend couleurs */}
        <div style={{display:"flex",gap:10,marginBottom:8,flexWrap:"wrap"}}>
          {[
            {cls:"rg-raise",l:"Raise / 3bet",col:T.green},
            {cls:"rg-call",l:"Call / Flat",col:T.blue},
            {cls:"rg-mix-rc",l:"Mixé Raise/Call",col:"#80e8a0"},
            {cls:"rg-mix-rf",l:"Mixé Raise/Fold",col:"#a0d060"},
            {cls:"rg-fold",l:"Fold",col:T.text4},
          ].map(x=>(
            <div key={x.l} style={{display:"flex",alignItems:"center",gap:4,fontSize:8.5,color:T.text3,fontFamily:T.stats}}>
              <div className={x.cls} style={{width:10,height:10,borderRadius:2}}/>
              {x.l}
            </div>
          ))}
        </div>
        {/* Range grid */}
        <RangeGrid pos={displayPos} action={cur.action} stackBB={stackBB||100} label={`${displayPos} — ${cur.action==="open"?"Open RFI":cur.action==="3bet"?"3bet range":cur.action==="call"?"Call range":"Range"} · ${stackBB||100}bb`} numTables="modal" modal/>
        {/* Note pédagogique */}
        <div style={{marginTop:10,padding:"8px 10px",background:T.surface,borderRadius:8,border:`1px solid ${T.border}`,fontSize:9,color:T.text3,fontFamily:T.stats,lineHeight:1.6}}>
          {activeTab==="hero"&&"📌 Range offensive de Hero. En vert = raise/bet optimal, en bleu = call/flat, dégradé = fréquences mixées selon l'équilibre GTO."}
          {activeTab==="vil3"&&"📌 Mains avec lesquelles le Villain 3bet face à votre open. Identifiez les mains value (AA-QQ, AK) et les bluffs (A5s, KQs, suited connectors)."}
          {activeTab==="vilcall"&&"📌 Range de flat call du Villain. Ces mains arrivent souvent sur les flops A-haut, boards coordonnés. Attendez-vous à des c/r sur les bonnes textures."}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════
   DONNÉES BIBLIOTHÈQUE GTO
═══════════════════════════════════════ */
const LIB_SUBS={
  "Preflop":["Open RFI","3-bet","4-bet","BB Defense"],
  "Postflop":["C-bet IP","C-bet OOP","Check-Raise","Turn Play","River Play"],
};

/* ── Correspondance unique filtre/spot (source de vérité) ── */
function spotMatchFilter(s,f){
  if(s.hpos===s.vpos)return false; // même siège impossible
  if(f.cat!=="Tous"&&s.cat!==f.cat)return false;
  if(f.fmt!=="Tous"&&s.fmt!==f.fmt)return false;
  if(f.vt!=="Tous"&&s.vtype!==f.vt)return false;
  if(f.hp!=="Tous"&&s.hpos!==f.hp)return false;
  if(f.vp!=="Tous"&&s.vpos!==f.vp)return false;
  if(f.diff&&f.diff!=="Tous"){const dv=DIFF_MAP[f.diff]||0;if((s.diff||2)!==dv)return false;}
  // ── Réglages pro : types de spot (multi) + positions du format de table ──
  if(f.spotTypes&&f.spotTypes.length){
    const cats=new Set(f.spotTypes.map(t=>SPOT_TYPE_CAT[t]||t));
    if(!cats.has(s.cat))return false;
  }
  // Format de table : héros ET vilain doivent tenir dans les N positions (sinon un
  // siège vilain hors-table casserait le rendu hero-centric).
  if(f.nplayers&&POSITIONS_BY_SIZE[f.nplayers]){
    const pos=POSITIONS_BY_SIZE[f.nplayers];
    if(!pos.includes(s.hpos))return false;
    if(s.vpos&&s.vpos!=="Tous"&&!pos.includes(s.vpos))return false;
  }
  if(f.diffLvl){if((s.diff||2)>f.diffLvl)return false;} // niveau pro : accepte la difficulté ≤ sélection
  return true;
}
/* ════════════════════════════════════════════════════════
   GÉNÉRATEUR DE SPOTS DYNAMIQUES — PokerForge v7
   Génère des spots aléatoires pour tous les streets/scénarios
   Compatible avec la structure SPOTS[] existante
════════════════════════════════════════════════════════ */
function generateDynamicSpots(count=50,f={}){
  let _id=9000+Math.floor(Math.random()*1000);
  const R=["A","K","Q","J","T","9","8","7","6","5","4","3","2"];
  const S=["♠","♥","♦","♣"];
  const rnd=a=>a[0|Math.random()*a.length];
  const rndI=(lo,hi)=>lo+(0|Math.random()*(hi-lo+1));
  /* ── UNE PROFONDEUR QUI PEUT PRODUIRE CE POT (C2/C7) ─────────────────────
     Le tapis et le pot étaient tirés INDÉPENDAMMENT : un pot de river de 75bb
     pouvait sortir face à une profondeur de 40bb — un coup que personne n'a pu
     jouer. On tire dans l'intervalle voulu, puis on relève au minimum que la
     ligne exige : chaque joueur a engagé (pot + mise)/2, plus une marge d'une
     grosse blinde pour qu'une action reste possible. `validateSpotConsistency`
     reste le filet ; ceci évite simplement de régénérer pour rien. */
  const stackPourPot=(lo,hi,pot,toCall=0)=>{
    const requis=Math.ceil(((Number(pot)||0)+(Number(toCall)||0))/2)+1;
    return Math.max(rndI(lo,hi),requis);
  };
  const mkDeck=()=>R.flatMap(r=>S.map(s=>({r,s})));
  const shuf=d=>{const a=[...d];for(let i=a.length-1;i>0;i--){const j=0|Math.random()*(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
  /* crude hand strength 0-5 */
  const hStr=h=>{
    const[c1,c2]=h,ri1=R.indexOf(c1.r),ri2=R.indexOf(c2.r);
    const paired=c1.r===c2.r,suited=c1.s===c2.s;
    const hi=Math.min(ri1,ri2),lo=Math.max(ri1,ri2),gap=lo-hi;
    if(paired&&hi<=1)return 5;if(paired&&hi<=3)return 4;
    if(hi===0&&lo===1)return 5;
    if(paired||(hi<=2&&lo<=4))return suited?4:3;
    if(hi<=2&&suited)return 3;if(hi<=2)return 2;
    if(gap<=2&&suited&&lo<=7)return 3;if(gap<=1&&suited)return 2;
    if(hi>=6)return 0;return 1;
  };
  /* board texture */
  const bTex=b=>{
    if(!b.length)return"dry";
    const su=b.map(c=>c.s),fd=su.filter((s,i)=>su.indexOf(s)!==i).length>=2;
    const paired=new Set(b.map(c=>c.r)).size<b.length;
    const ri=b.map(c=>R.indexOf(c.r)).sort((a,v)=>a-v);
    const conn=ri.length>=2&&ri[ri.length-1]-ri[0]<=4;
    return fd&&conn?"wet":fd||conn?"semi-wet":paired?"paired":"dry";
  };
  const FMT=["Cash 6-max","Cash 9-max","MTT ChipEV","MTT ICM","MTT Bounty/PKO"];
  const VT=["TAG","LAG","Reg","Fish","Nit","Aggro Reg","Calling Station"];
  /* ── GÉNÉRATEURS par scénario ── */
  const GEN=[
    /* 0 — Open Raise (RFI) */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO","HJ","UTG","SB"]);
      const vpos=hpos==="SB"?"BB":rnd(["BB","SB"]);
      const stack=rndI(50,200)+"bb",fmt=rnd(FMT),vtype=rnd(VT);
      const v=hStr(hand),sz=hpos==="SB"?"3bb":"2.5bb";
      const rangePct=hpos==="UTG"?15:hpos==="HJ"?20:hpos==="CO"?28:hpos==="BTN"?65:50;
      const ok=v>=2?1:0;
      return{id:`dyn_${_id++}`,cat:"RFI",street:"Preflop",fmt,hpos,vpos,vtype,stack,
        hand,board:[],pot:1.5,toCall:0,
        desc:`${hpos} - ${hand[0].r}${hand[0].s}${hand[1].r}${hand[1].s} - Open ou fold ?`,
        acts:[{id:"FOLD",l:"Fold",s:"0bb"},{id:"BET33",l:`Open ${sz}`,s:"Standard"},{id:"BET75",l:"Open 3bb",s:"Large"}],
        ok,best:ok===0?"Fold":`Open ${sz}`,
        freq:ok===0?{FOLD:80,BET33:15,BET75:5}:{FOLD:5,BET33:75,BET75:20},
        ev:ok===0?{FOLD:0,BET33:-.2,BET75:-.3}:{FOLD:0,BET33:+(0.4+v*.08).toFixed(2),BET75:+(0.35+v*.06).toFixed(2)},
        expl:ok===0?`Main hors range ${hpos} (top ${rangePct}%). Fold.`:`Open ${sz} ${hpos} : main dans le top ${rangePct}%. Sizing standard.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":`Open ${sz}`} ${hpos}</strong>.`},{i:"📊",t:`<strong>Range ${hpos}</strong> : top ${rangePct}%.`},{i:"💰",t:`<strong>EV ${ok===0?"~0":"+"+(0.4+v*.08).toFixed(2)+"bb"}</strong>.`}],
        leaks:ok===0?["Open hors range = perd EV long terme"]:["Fold main ouvrable = trop tight"],diff:v>=4?1:2};
    },
    /* 1 — Blind Defense (BB vs open) */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()];
      const vpos=rnd(["BTN","CO","HJ","UTG"]);
      const hpos="BB",toCall=vpos==="BTN"?1.5:2;
      /* Le pot est la SOMME des engagements (§24), et cette somme, c'est la
         LIGNE qui la produit : l'ouvreur a mis `toCall + 1` — la BB doit
         completer sa propre blinde de 1, d'ou toCall = open − 1. L'ancienne
         formule (toCall + 3.5) rendait 5 au lieu de 4, puis un `Math.round`
         transformait 4.5 en 5 : deux fois un demi-blind de trop dans les cotes
         du pot affichees. */
      const line=buildPreflopLine({street:"Preflop",cat:"Vs Open",hpos,vpos,toCall});
      const openSize=line.facing.amount,pot=line.pot;
      const stack=rndI(50,150)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),ok=v>=4?2:v>=1?1:0;
      const xrSz=Math.round(pot*.8)+2;
      return{id:`dyn_${_id++}`,cat:"Vs Open",street:"Preflop",fmt,hpos,vpos,vtype,stack,
        hand,board:[],pot,toCall,line,
        desc:`BB vs ${vpos} open - ${hand[0].r}${hand[0].s}${hand[1].r}${hand[1].s}`,
        acts:[{id:"FOLD",l:"Fold",s:"0bb"},{id:"CALL",l:"Call",s:`${toCall}bb`},{id:"RAISE",l:`3-bet ${xrSz}bb`,s:"Agressif"}],
        ok,best:ok===0?"Fold":ok===1?"Call":`3-bet ${xrSz}bb`,
        freq:ok===0?{FOLD:85,CALL:10,RAISE:5}:ok===1?{FOLD:20,CALL:65,RAISE:15}:{FOLD:5,CALL:20,RAISE:75},
        ev:{FOLD:0,CALL:ok>=1?.35:-.2,RAISE:ok>=2?.8:-.1},
        expl:ok===0?`Fold BB : main hors range défensif vs ${vpos}.`:ok===1?`Défense BB call. Pot odds corrects, pas assez forte pour 3-bet.`:`3-bet valeur BB. Main premium : maximise EV contre ${vpos} range.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":ok===1?"Call":"3-bet"}</strong> BB.`},{i:"📊",t:`<strong>BB défend ~${vpos==="BTN"?45:40}%</strong> contre open ${vpos}.`}],
        leaks:ok===0?["Fold BB trop souvent = exploitable"]:["Call sans equity = -EV"],diff:2};
    },
    /* 2 — Vs 3-bet */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO","HJ"]),vpos=rnd(["BB","SB"]);
      const open=2.5,bet3=open*3,toCall=Math.round(bet3-open);
      /* La blinde du 3-betteur est DEJA comprise dans son 3-bet : seule celle de
         l'autre blindeur est de l'argent mort. L'ancienne formule ajoutait les
         deux (bet3 + open + 1.5) et rendait 11.5 au lieu de 10.5. La ligne
         tient cette comptabilite d'elle-meme. */
      const line=buildPreflopLine({street:"Preflop",cat:"Vs 3-bet",hpos,vpos,toCall,heroOpenSize:open});
      const pot=line.pot;
      const stack=rndI(80,150)+"bb";
      const fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(["TAG","Reg","Aggro Reg"]);
      const v=hStr(hand),ok=v>=5?2:v>=3?1:0;
      return{id:`dyn_${_id++}`,cat:"Vs 3-bet",street:"Preflop",fmt,hpos,vpos,vtype,stack,
        hand,board:[],pot,toCall,line,
        desc:`${hpos} vs 3-bet ${vpos} - ${hand[0].r}${hand[0].s}${hand[1].r}${hand[1].s}`,
        acts:[{id:"FOLD",l:"Fold",s:ok===0?"GTO":"Tight"},{id:"CALL",l:"Call",s:`${toCall}bb`},{id:"RAISE",l:"4-bet 22bb",s:"Optimal"},{id:"ALLIN",l:"4-bet Shove",s:"100bb"}],
        ok:Math.min(ok,2),best:ok===0?"Fold":ok===1?"Call":"4-bet 22bb",
        freq:ok===0?{FOLD:75,CALL:15,RAISE:8,ALLIN:2}:ok===1?{FOLD:25,CALL:55,RAISE:15,ALLIN:5}:{FOLD:0,CALL:25,RAISE:65,ALLIN:10},
        ev:{FOLD:0,CALL:ok>=1?1.2:-.3,RAISE:ok>=2?2.2:.5,ALLIN:ok>=2?1.8:.2},
        expl:ok===0?`Fold face 3-bet : main hors range continuer vs ${vpos}.`:ok===1?`Call : main borderline, bonne equity implicite.`:`4-bet 22bb : main premium contre range 3-bet ${vpos}.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":ok===1?"Call":"4-bet 22bb"}</strong>.`},{i:"📊",t:`<strong>Range 3-bet ${vpos} ${vtype}</strong> : ~${vtype==="Aggro Reg"?"12":"8"}%.`}],
        leaks:ok===0?["4-bet trop large = exploitable"]:["Fold main premium face 3-bet = erreur"],diff:2};
    },
    /* 3 — C-bet IP Flop */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO","HJ"]),vpos="BB";
      const pot=rndI(5,14),stack=stackPourPot(60,150,pot)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),tex=bTex(board);
      const ok=v>=3||tex==="dry"?1:tex==="wet"&&v<=1?0:Math.random()>.4?1:0;
      const b33=Math.round(pot*.33),b75=Math.round(pot*.75);
      return{id:`dyn_${_id++}`,cat:"Flop",street:"Flop",fmt,hpos,vpos,vtype,stack,
        hand,board,pot,toCall:0,
        desc:`Flop ${board.map(c=>c.r+c.s).join("")} (${tex}) - BB check`,
        acts:[{id:"CHECK",l:"Check",s:"0bb"},{id:"BET33",l:"Cbet 33%",s:`${b33}bb`},{id:"BET75",l:"Cbet 75%",s:`${b75}bb`},{id:"BET100",l:"Cbet pot",s:`${pot}bb`}],
        ok,best:ok===0?"Check":"Cbet 33%",
        freq:ok===0?{CHECK:65,BET33:25,BET75:8,BET100:2}:{CHECK:10,BET33:60,BET75:25,BET100:5},
        ev:{CHECK:ok===0?.8:.4,BET33:ok===1?1.2:.55,BET75:ok===1?.95:.4,BET100:ok===1?.7:.25},
        expl:ok===0?`Check : board ${tex}, range advantage insuffisant. Pot control.`:`Cbet 33% : board ${tex==="dry"?"sec = c-bet range large":"favorable"}, avantage IP.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Check":"Cbet 33%"}</strong> : board ${tex}.`},{i:"📊",t:`<strong>IP sur board ${tex}</strong> : ${tex==="dry"?"c-bet 80% range":"c-bet sélectif 40-50%"}.`},{i:"💰",t:`<strong>EV +${ok===0?.8:1.2}bb</strong>.`}],
        leaks:ok===0?["Cbet 100% = exploitable board wet"]:["Check tout = laisse EV"],diff:tex==="wet"?3:2};
    },
    /* 4 — Check-Raise Flop */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop()];
      const hpos="BB",vpos=rnd(["BTN","CO"]);
      const pot=rndI(8,18),bet=Math.round(pot*.33);
      const stack=stackPourPot(60,120,pot+bet,bet)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(["TAG","Reg","LAG"]);
      const v=hStr(hand),ok=v>=4?2:v>=2?1:0;
      const xrAmt=Math.round(bet*2.8);
      return{id:`dyn_${_id++}`,cat:"Flop",street:"Flop",fmt,hpos,vpos,vtype,stack,
        hand,board,pot:pot+bet,toCall:bet,
        desc:`Flop ${board.map(c=>c.r+c.s).join("")} - ${vpos} bet 33% - Action ?`,
        acts:[{id:"FOLD",l:"Fold",s:"0bb"},{id:"CALL",l:"Call",s:`${bet}bb`},{id:"RAISE",l:`X/R ${xrAmt}bb`,s:"Agressif"}],
        ok,best:ok===0?"Fold":ok===1?"Call":`Check-Raise ${xrAmt}bb`,
        freq:ok===0?{FOLD:75,CALL:15,RAISE:10}:ok===1?{FOLD:20,CALL:65,RAISE:15}:{FOLD:5,CALL:20,RAISE:75},
        ev:{FOLD:0,CALL:ok>=1?.4:-.5,RAISE:ok>=2?1.8:-.4},
        expl:ok===0?`Fold : main sans equity, pot odds insuffisants.`:ok===1?`Call : pot odds corrects. Main borderline.`:`Check-Raise : main forte / draw puissante. Extraire valeur.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":ok===1?"Call":"X/R "+xrAmt+"bb"}</strong>.`},{i:"📊",t:`<strong>Pot odds call</strong> : ${Math.round(bet/(pot+bet+bet)*100)}% equity requise.`}],
        leaks:ok===0?["Call sans equity = -EV"]:["X/R sans main/draw = bluff raté"],diff:3};
    },
    /* 5 — Double Barrel Turn */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO"]),vpos="BB";
      const pot=rndI(12,25),stack=stackPourPot(50,100,pot)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),ok=v>=3?1:v>=1?Math.random()>.5?1:0:0;
      const b66=Math.round(pot*.66);
      return{id:`dyn_${_id++}`,cat:"Turn",street:"Turn",fmt,hpos,vpos,vtype,stack,
        hand,board,pot,toCall:0,
        desc:`Turn ${board.map(c=>c.r+c.s).join("")} - BB check - Double barrel ?`,
        acts:[{id:"CHECK",l:"Check",s:"0bb"},{id:"BET50",l:"Barrel 50%",s:`${Math.round(pot*.5)}bb`},{id:"BET75",l:"Barrel 66%",s:`${b66}bb`},{id:"ALLIN",l:"Shove",s:"All-in"}],
        ok,best:ok===0?"Check":"Barrel 66%",
        freq:ok===0?{CHECK:60,BET50:25,BET75:12,ALLIN:3}:{CHECK:15,BET50:30,BET75:45,ALLIN:10},
        ev:{CHECK:ok===0?.7:.3,BET50:ok>=1?.9:.4,BET75:ok>=1?1.1:.3,ALLIN:ok>=1?.8:.1},
        expl:ok===0?`Check turn : main faible, pas de barrel sans equity.`:`Double barrel 66% : avantage de range IP, turn ${board[3].r+board[3].s} favorable.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Check":"Barrel 66%"}</strong> turn.`},{i:"📊",t:`<strong>Turn ${board[3].r+board[3].s}</strong> : ${["A","K","Q","J","T"].includes(board[3].r)?"blanker IP range":"carte neutre"}.`}],
        leaks:ok===0?["Double barrel sans equity = bluff raté"]:["Check turn = perd fold equity"],diff:3};
    },
    /* 6 — Value Bet River */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop(),d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO"]),vpos="BB";
      const pot=rndI(20,50),stack=stackPourPot(40,80,pot)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),ok=v>=4?2:v>=2?1:0;
      const b66=Math.round(pot*.66),b120=Math.round(pot*1.2);
      return{id:`dyn_${_id++}`,cat:"River",street:"River",fmt,hpos,vpos,vtype,stack,
        hand,board,pot,toCall:0,
        desc:`River ${board.map(c=>c.r+c.s).join("")} - BB check`,
        acts:[{id:"CHECK",l:"Check",s:"0bb"},{id:"BET33",l:"Bet 50%",s:`${Math.round(pot*.5)}bb`},{id:"BET75",l:"Bet 66%",s:`${b66}bb`},{id:"BET100",l:"Overbet",s:`${b120}bb`}],
        ok,best:ok===0?"Check":ok===1?"Bet 50%":"Bet 66%",
        freq:ok===0?{CHECK:75,BET33:15,BET75:7,BET100:3}:ok===1?{CHECK:30,BET33:50,BET75:15,BET100:5}:{CHECK:10,BET33:20,BET75:55,BET100:15},
        ev:{CHECK:ok===0?.5:.1,BET33:ok>=1?.8:.2,BET75:ok>=2?1.2:.3,BET100:ok>=2?.9:.15},
        expl:ok===0?`Check river : showdown gratuit. Main moyenne.`:ok===1?`Bet 50% : value thin. Villain call range > vos mains.`:`Bet 66% : grosse valeur. Extraire max.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Check":ok===1?"Bet 50%":"Bet 66%"}</strong> river.`},{i:"📊",t:`<strong>River ${board[4].r+board[4].s}</strong> : ${["A","K"].includes(board[4].r)?"board lockdown":"carte neutre"}.`},{i:"💰",t:`<strong>EV +${ok===0?.5:ok===1?.8:1.2}bb</strong>.`}],
        leaks:ok===0?["Missed value bet river = perd EV"]:["Overbet sans nuts = trop agressif"],diff:3};
    },
    /* 7 — Bluff Catch River */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop(),d.pop(),d.pop()];
      const hpos=rnd(["BB","SB"]),vpos=rnd(["BTN","CO"]);
      const pot=rndI(20,45),bet=Math.round(pot*.66);
      const stack=stackPourPot(40,80,pot+bet,bet)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),ok=v>=3?1:0;
      return{id:`dyn_${_id++}`,cat:"River",street:"River",fmt,hpos,vpos,vtype,stack,
        hand,board,pot:pot+bet,toCall:bet,
        desc:`River ${board.map(c=>c.r+c.s).join("")} - ${vpos} bet 66%`,
        acts:[{id:"FOLD",l:"Fold",s:"GTO"},{id:"CALL",l:"Call",s:`${bet}bb`},{id:"RAISE",l:"Raise All-in",s:"Bluff"}],
        ok,best:ok===0?"Fold":"Call",
        freq:ok===0?{FOLD:70,CALL:25,RAISE:5}:{FOLD:35,CALL:55,RAISE:10},
        ev:{FOLD:0,CALL:ok===1?.2:-.8,RAISE:ok===1?-.3:-1.4},
        expl:ok===0?`Fold river : pot odds insuffisants, range villain polarisée.`:`Call : pot odds corrects. ${vtype} bluff freq ~${["LAG","Aggro Reg","Maniac"].includes(vtype)?"35-40%":"20-25%"}.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":"Call"}</strong> river.`},{i:"📊",t:`<strong>Pot odds</strong> : ${Math.round(bet/(pot+bet+bet)*100)}% equity requise.`},{i:"🎭",t:`<strong>${vtype}</strong> : bluff freq ~${["LAG","Aggro Reg","Maniac"].includes(vtype)?"35%":"22%"}.`}],
        leaks:ok===0?["Call sans equity river = -EV"]:["Fold correctement exploitable"],diff:3};
    },
    /* 8 — Shove / Push-Fold (short stack) */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO","HJ","SB"]),vpos=hpos==="SB"?"BB":rnd(["BB","SB"]);
      const sv=rndI(8,25),stack=sv+"bb";
      const fmt=rnd(["MTT ICM","MTT ChipEV","Spin & Go","Cash 6-max"]),vtype=rnd(["Nit","TAG","Reg","Calling Station"]);
      const v=hStr(hand),ok=v>=2?1:0;
      return{id:`dyn_${_id++}`,cat:"ICM",street:"Preflop",fmt,hpos,vpos,vtype,stack,
        hand,board:[],pot:1.5,toCall:0,
        desc:`${fmt} — ${hpos} ${sv}bb — Push ou fold ?`,
        acts:[{id:"FOLD",l:"Fold",s:ok===0?"GTO":"Trop tight"},{id:"ALLIN",l:`Shove ${sv}bb`,s:"All-in"}],
        ok,best:ok===0?"Fold":`Shove ${sv}bb`,
        freq:ok===0?{FOLD:85,ALLIN:15}:{FOLD:10,ALLIN:90},
        ev:{FOLD:0,ALLIN:ok===1?+(1.2+(5-sv/10)*.5).toFixed(2):-.5},
        expl:ok===0?`Fold : hors Nash range ${hpos} ${sv}bb.`:`Shove ${sv}bb : Nash range inclut cette main. Fold equity +EV.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":"Shove"} ${sv}bb ${hpos}</strong>.`},{i:"📊",t:`<strong>Nash range ${hpos} ${sv}bb</strong> : top ~${hpos==="BTN"?60:hpos==="CO"?40:hpos==="HJ"?30:55}%.`},{i:"🏆",t:`<strong>${fmt}</strong> : ${fmt.includes("ICM")?"ICM = légèrement plus tight":"ChipEV = push agressif"}.`}],
        leaks:ok===0?["Shove hors Nash range = -EV"]:["Fold push Nash = laisse EV"],diff:sv<=15?2:3};
    },
    /* 9 — Squeeze (3-bet vs open + caller) */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()];
      /* ── UN SQUEEZE EST UNE SEQUENCE, PAS UN POT TIRE AU SORT ──────────────
         Ce generateur posait `pot = rndI(8,14)` puis en deduisait toCall : le
         pot n'etait donc rattachable a AUCUNE contribution, et la table ne
         pouvait pas le peindre (critere §3/§37). Il ne manquait pas une
         correction d'arithmetique mais l'histoire elle-meme. On part donc de ce
         qui s'est passe — un open, un suiveur — et le pot en decoule.

         Le squeeze suppose un siege NON-BLINDE entre l'ouvreur et Hero : sans
         lui, il n'y a personne a squeezer. L'ancien code retombait sur « BTN »
         meme quand Hero ETAIT au bouton, ce qui posait des jetons sur le siege
         de Hero. On choisit donc l'ouvreur en fonction de Hero. */
      const hpos=rnd(["BB","SB","BTN"]);
      const vpos=rnd(hpos==="BTN"?["UTG","HJ"]:["UTG","HJ","CO"]);
      const openSize=vpos==="SB"?3:2.5;
      const toCall=roundBb(openSize-preflopBlindOf(hpos));
      const stack=rndI(80,150)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(["TAG","Reg","Fish"]);
      const line=buildPreflopLine({street:"Preflop",cat:"Vs Open",desc:"squeeze",hpos,vpos,toCall,multiway:[{}]});
      const pot=line.pot,callerPos=line.callers[0]?.pos;
      // Squeeze standard : le pot deja construit + deux ouvertures de pression.
      const v=hStr(hand),sqSz=roundBb(pot+openSize*2),ok=v>=4?2:v>=2?1:0;
      return{id:`dyn_${_id++}`,cat:"Vs Open",street:"Preflop",fmt,hpos,vpos,vtype,stack,
        hand,board:[],pot,toCall,line,
        multiway:callerPos?[{pos:callerPos,type:rnd(["Reg","Fish","TAG"]),amount:openSize,action:"CALL",label:"Call"}]:undefined,
        desc:`${hpos} — Squeeze vs ${vpos} open + call ${callerPos||""}`.trim(),
        acts:[{id:"FOLD",l:"Fold",s:ok===0?"GTO":"Tight"},{id:"CALL",l:"Call",s:`${toCall}bb`},{id:"RAISE",l:`Squeeze ${sqSz}bb`,s:"Agressif"}],
        ok:Math.min(ok,2),best:ok===0?"Fold":ok===1?"Call":`Squeeze ${sqSz}bb`,
        freq:ok===0?{FOLD:80,CALL:15,RAISE:5}:ok===1?{FOLD:25,CALL:55,RAISE:20}:{FOLD:5,CALL:15,RAISE:80},
        ev:{FOLD:0,CALL:ok>=1?.5:-.2,RAISE:ok>=2?1.8:.2},
        expl:ok===0?`Fold : vs 2 joueurs, range squeeze nécessite main premium.`:ok===1?`Call : main correcte, pas assez forte pour squeeze 2 joueurs.`:`Squeeze ${sqSz}bb : main premium, pression maximale.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":ok===1?"Call":"Squeeze"}</strong>.`},{i:"📊",t:`<strong>Squeeze vs 2</strong> : range ~${v>=4?"QQ+/AKs":"KK+"}.`}],
        leaks:ok===0?["Squeeze bluff vs 2 joueurs = -EV"]:["Limp = perd valeur"],diff:3};
    },
    /* 10 — Delayed C-bet Turn (check flop → bet turn) */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop(),d.pop()];
      const hpos=rnd(["BTN","CO"]),vpos="BB";
      const pot=rndI(10,20),stack=stackPourPot(50,100,pot)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),ok=v>=2?1:0,b66=Math.round(pot*.66);
      return{id:`dyn_${_id++}`,cat:"Turn",street:"Turn",fmt,hpos,vpos,vtype,stack,
        hand,board,pot,toCall:0,
        desc:`Turn ${board.map(c=>c.r+c.s).join("")} — Flop check/check — Delayed cbet ?`,
        acts:[{id:"CHECK",l:"Check",s:"0bb"},{id:"BET50",l:"Delayed 50%",s:`${Math.round(pot*.5)}bb`},{id:"BET75",l:"Delayed 66%",s:`${b66}bb`}],
        ok,best:ok===0?"Check":"Delayed Cbet 66%",
        freq:ok===0?{CHECK:70,BET50:20,BET75:10}:{CHECK:20,BET50:30,BET75:50},
        ev:{CHECK:ok===0?.6:.2,BET50:ok>=1?.8:.3,BET75:ok>=1?1.0:.2},
        expl:ok===0?`Check : main faible, pas de delayed cbet sans equity.`:`Delayed cbet 66% : IP range advantage. Villain cappé après check flop.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Check":"Delayed cbet"}</strong> turn.`},{i:"📊",t:`<strong>Flop check/check</strong> : villain range cappée sans nutted mains.`},{i:"💰",t:`<strong>Turn ${board[3].r+board[3].s}</strong> : ${["A","K","Q"].includes(board[3].r)?"favorable IP range":"neutre"}.`}],
        leaks:ok===0?["Check toujours = perd fold equity"]:["Delayed cbet sans avantage = -EV"],diff:3};
    },
    /* 11 — Probe Bet Turn (OOP vs IP passive) */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()],board=[d.pop(),d.pop(),d.pop(),d.pop()];
      const hpos="BB",vpos=rnd(["BTN","CO"]);
      const pot=rndI(12,22),stack=stackPourPot(50,100,pot)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(VT);
      const v=hStr(hand),ok=v>=3?1:0,b50=Math.round(pot*.5);
      return{id:`dyn_${_id++}`,cat:"Turn",street:"Turn",fmt,hpos,vpos,vtype,stack,
        hand,board,pot,toCall:0,
        desc:`Turn ${board.map(c=>c.r+c.s).join("")} — IP check flop — Probe ?`,
        acts:[{id:"CHECK",l:"Check",s:"0bb"},{id:"BET33",l:"Probe 33%",s:`${Math.round(pot*.33)}bb`},{id:"BET50",l:"Probe 50%",s:`${b50}bb`}],
        ok,best:ok===0?"Check":"Probe 50%",
        freq:ok===0?{CHECK:70,BET33:20,BET50:10}:{CHECK:25,BET33:25,BET50:50},
        ev:{CHECK:ok===0?.5:.2,BET33:ok>=1?.7:.2,BET50:ok>=1?.9:.1},
        expl:ok===0?`Check : IP a range forte possible. Probe nécessite equity solide.`:`Probe 50% : IP checked flop = range cappée. OOP prend initiative sur bon turn.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Check":"Probe 50%"}</strong>.`},{i:"📊",t:`<strong>IP check flop</strong> : signal de range cappée = OOP peut probe.`}],
        leaks:ok===0?["Check toujours OOP = trop passif"]:["Probe sans equity = bluff raté"],diff:3};
    },
    /* 12 — 4-Bet Pot */
    ()=>{
      const d=shuf(mkDeck()),hand=[d.pop(),d.pop()];
      const hpos=rnd(["BB","SB"]),vpos=rnd(["BTN","CO","HJ"]);
      /* Meme defaut que le squeeze : `pot = rndI(30,50)` decrivait un pot 4-bet
         que personne n'avait construit. Un pot de 4-bet, ca se raconte —
         ouverture, 3-bet, 4-bet — et les trois sizings suffisent a le poser.
         3-bet OOP ~4x l'open, 4-bet ~2.3x le 3-bet : sizings de reference. */
      const openV=2.5,heroThree=roundBb(openV*(hpos==="BB"?4.4:4.2)),fourBet=roundBb(heroThree*2.3);
      const toCall=roundBb(fourBet-heroThree);
      const line=buildPreflopLine({street:"Preflop",cat:"Vs 4-bet",hpos,vpos,toCall,villainOpenSize:openV,heroThreeBetSize:heroThree});
      const pot=line.pot;
      const stack=rndI(80,150)+"bb",fmt=rnd(["Cash 6-max","Cash 9-max"]),vtype=rnd(["TAG","Reg","LAG"]);
      const v=hStr(hand),ok=v>=5?1:v>=3?Math.random()>.6?1:0:0;
      return{id:`dyn_${_id++}`,cat:"Vs 4-bet",street:"Preflop",fmt,hpos,vpos,vtype,stack,
        hand,board:[],pot,toCall,line,
        desc:`${hpos} vs 4-bet ${vpos} - ${hand[0].r}${hand[0].s}${hand[1].r}${hand[1].s}`,
        acts:[{id:"FOLD",l:"Fold",s:ok===0?"GTO":"Tight"},{id:"CALL",l:"Call",s:`${toCall}bb`},{id:"ALLIN",l:"5-bet Shove",s:"All-in"}],
        ok:Math.min(ok,1),best:ok===0?"Fold":ok===1?"Call":"5-bet Shove",
        freq:ok===0?{FOLD:70,CALL:20,ALLIN:10}:{FOLD:15,CALL:40,ALLIN:45},
        ev:{FOLD:0,CALL:ok>=1?1.5:-.5,ALLIN:ok>=1?2.2:-.8},
        expl:ok===0?`Fold vs 4-bet : range 4-bet très forte (AA/KK/AK mostly). Main trop faible.`:`5-bet shove ou call : main premium, SPR bas favorise all-in.`,
        detail:[{i:"🎯",t:`<strong>${ok===0?"Fold":"Shove/Call"}</strong> vs 4-bet.`},{i:"📊",t:`<strong>Range 4-bet ${vtype}</strong> : ~${vtype==="LAG"?"4%":"2-3%"} (AA/KK/AKs/QQs).`}],
        leaks:ok===0?["Shove bluff vs 4-bet = catastrophe"]:["Fold AAs vs 4-bet = erreur"],diff:3};
    },
  ];

  /* ── Filtres appliqués ── */
  const stF=f.street&&f.street!=="Tous"?f.street:null;
  const catF=f.cat&&f.cat!=="Tous"?f.cat:null;
  const fmtF=f.fmt&&f.fmt!=="Tous"?f.fmt:null;
  // ── Réglages pro ──
  const allowedPos=f.nplayers&&POSITIONS_BY_SIZE[f.nplayers]?new Set(POSITIONS_BY_SIZE[f.nplayers]):null;
  const typeCats=(f.spotTypes&&f.spotTypes.length)?new Set(f.spotTypes.map(t=>SPOT_TYPE_CAT[t]||t)):null;
  const stackOverride=(f.stackEff&&/^\d+$/.test(String(f.stackEff)))?String(f.stackEff):null;
  const icmTag=f.icm&&f.icm!=="Désactivée"?f.icm:null;
  const rp=icmRiskPremium(f.icm,f.phase); // prime de risque ICM/phase

  const weights=[3,2,2,3,2,2,2,2,2,1,2,1,1];
  // Sous forte pression ICM : génère davantage de spots à fort risk premium (all-in : vs 3-bet / vs 4-bet)
  if(rp>=0.3){weights[2]+=4;weights[12]+=4;}
  if(rp>=0.5){weights[0]+=2;} // + de push/fold (open short)
  // Stack court sélectionné (filtre) → territoire push/fold : GEN[8] (Shove/Push-Fold) fortement
  // sur-pondéré + opens short. Sinon, à 8% de poids, les push/fold n'apparaissent quasi jamais
  // alors que c'est exactement le scénario d'un short stack.
  const svOv=stackOverride?parseInt(stackOverride,10):null;
  if(svOv&&svOv<=25){weights[8]+=7;weights[0]+=2;}
  if(svOv&&svOv<=15){weights[8]+=7;}
  if(svOv&&svOv<=10){weights[8]+=6;}
  const totalW=weights.reduce((a,b)=>a+b,0);

  const spots=[],seen=new Set();
  let tries=0;
  while(spots.length<count&&tries<count*25){
    tries++;
    let rand=Math.random()*totalW,gi=0;
    for(let i=0;i<weights.length;i++){rand-=weights[i];if(rand<=0){gi=i;break;}}
    try{
      const spot=GEN[gi]();
      if(!spot)continue;
      /* Filet unique : tout spot preflop repart de sa ligne, y compris ceux dont
         le generateur n'en construit pas explicitement (RFI, push/fold). Le pot
         cesse d'etre une valeur ecrite quelque part — il est la somme des
         engagements, donc reconstructible depuis la table par construction. */
      attachPreflopLine(spot);
      /* ── LE POT REPORTÉ D'UN SPOT POSTFLOP EST UNE SÉQUENCE, PAS UN TIRAGE ──
         Le générateur écrivait un pot au hasard ; le ledger devait ensuite le
         RÉPARTIR entre les joueurs, à parts égales faute de mieux — la somme
         était exacte, l'attribution était une hypothèse, et les blindes mortes
         se retrouvaient attribuées aux deux joueurs.

         On construit maintenant la séquence qui a produit ce pot, et le pot en
         découle : ouverture suivie, puis une mise suivie par street déjà jouée.
         Chaque siège porte alors son engagement RÉEL, blindes mortes comprises. */
      if(!/^pre/i.test(spot.street||"")){
        const _seats=(spot.nplayers&&POSITIONS_BY_SIZE[spot.nplayers])||TRAINER_POS_ORDER;
        const _toCall=Math.max(0,+spot.toCall||0);
        const _ligne=carriedLineForPostflopSpot({
          street:spot.street,hpos:spot.hpos,vpos:spot.vpos,seats:_seats,
          targetPot:Math.max(0,(+spot.pot||0)-_toCall),
          blinds:TRAINER_BLINDS,
        });
        if(_ligne&&_ligne.coherent){
          spot.carriedCommitted=_ligne.committed;
          spot.carriedActions=_ligne.actions;
          spot.pot=roundBb(_ligne.pot+_toCall);
        }
      }
      if(stF&&spot.street!==stF)continue;
      if(catF&&spot.cat!==catF)continue;
      if(typeCats&&!typeCats.has(spot.cat))continue;
      if(fmtF&&spot.fmt!==fmtF)continue;
      if(allowedPos&&!allowedPos.has(spot.hpos))continue; // Hero dans une position du format de table
      if(allowedPos&&spot.vpos&&!allowedPos.has(spot.vpos))continue; // Vilain aussi (sinon siège hors-table)
      if(seen.has(spot.id))continue;
      if(stackOverride){
        spot.stack=stackOverride+"bb";
        // ── Réaligne le SHOVE des spots push/fold sur le nouveau stack ──
        // Sans ça, l'action reste « Shove 23bb » avec un stack de 10bb → validateSpotConsistency
        // rejette (« action exceeds stack ») et TOUS les push/fold disparaissent dès qu'un filtre
        // stack court est choisi (alors que c'est justement là qu'ils sont les plus pertinents).
        const newSv=parseInt(stackOverride,10);
        const allInAct=spot.acts&&spot.acts.find(a=>(a?.id||"").toUpperCase()==="ALLIN");
        if(allInAct&&Number.isFinite(newSv)){
          allInAct.l=`Shove ${newSv}bb`;
          allInAct.amount=newSv;
          if(typeof spot.best==="string"&&/shove/i.test(spot.best))spot.best=`Shove ${newSv}bb`;
          if(typeof spot.desc==="string")spot.desc=spot.desc.replace(/\b\d+(?:\.\d+)?\s*bb\b/,`${newSv}bb`);
          if(typeof spot.expl==="string")spot.expl=spot.expl.replace(/\b\d+(?:\.\d+)?\s*bb\b/g,`${newSv}bb`);
          if(Array.isArray(spot.detail))spot.detail=spot.detail.map(d=>({...d,t:String(d?.t||"").replace(/\b\d+(?:\.\d+)?\s*bb\b/g,`${newSv}bb`)}));
          if(spot.ev&&typeof spot.ev.ALLIN==="number"){
            const shoveBest=spot.acts.findIndex(a=>(a?.id||"").toUpperCase()==="ALLIN")===spot.ok;
            spot.ev.ALLIN=shoveBest?+(1.2+(5-newSv/10)*.5).toFixed(2):-.5;
          }
        }
      }
      if(icmTag){spot.icm=icmTag;}
      if(f.nplayers)spot.nplayers=f.nplayers;
      if(f.phase&&f.phase!=="Toutes")spot.phase=f.phase;
      if(rp>0)applyICMToSpot(spot,rp,f.phase); // resserre réellement les ranges sous ICM
      // ── Garde-fou : aucun spot impossible (ex. Call sans action agressive précédente) ──
      const _val=validateTrainerSpot(spot);
      if(!_val.valid){
        if(typeof console!=="undefined")console.warn("PF Trainer — spot dynamique invalide ignoré:",_val.errors.join(" · "),spot.cat,spot.hpos,"vs",spot.vpos);
        continue; // régénération automatique (la boucle réessaie)
      }
      spot.ctx=_val.ctx; // contexte (historique préflop + action affrontée) pour l'affichage
      /* ── DES TAPIS INÉGAUX, COMME À UNE VRAIE TABLE ────────────────────────
         Jusqu'ici tous les sièges partaient de la même profondeur : honnête,
         mais faux. `spot.stack` reste le tapis EFFECTIF — le plus court des
         tapis encore en jeu, c'est-à-dire ce que règle le filtre — et
         `seatStacks` donne à chacun le sien au-dessus. Le tapis effectif
         continue donc de valoir exactement ce qui a été demandé, mais il naît
         maintenant d'une inégalité réelle au lieu d'une uniformité décrétée. */
      const _positions=(spot.nplayers&&POSITIONS_BY_SIZE[spot.nplayers])||TRAINER_POS_ORDER;
      /* ── LE VILAIN A DES CARTES (C12 / G5) ────────────────────────────────
         Elles sont tirées DANS SA RANGE (le VPIP du profil sert de seuil) et
         hors des cartes déjà connues — main d'Hero et board. Sans elles, sa
         décision ne pouvait être qu'un tirage. */
      spot.villainHand=dealVillainHand({
        used:[...(spot.hand||[]),...(spot.board||[])],
        vpip:(VILLAIN_PROFILES[spot.vtype]||{}).vpip||24,
      }).hand;
      spot.seatStacks=assignSeatStacks({
        positions:_positions, effectiveBb:parseStackBb(spot.stack),
        heroPos:spot.hpos, villainPos:spot.vpos,
      });
      seen.add(spot.id);
      spots.push(spot);
    }catch(e){/* ignore */}
  }
  return spots;
}

function buildQ(f,mode,opts={}){
  const rp=icmRiskPremium(f.icm,f.phase);
  // Spots statiques : clonés + ajustés ICM (ne jamais muter le pool partagé SPOTS)
  const prep=s=>{
    // Toujours cloner (jamais muter le pool SPOTS partagé) et propager le nb de joueurs
    // choisi (sinon les spots statiques rendent avec le layout 6 sièges par défaut).
    const c=rp>0?applyICMToSpot({...s,acts:[...(s.acts||[])],freq:{...(s.freq||{})},ev:{...(s.ev||{})},detail:[...(s.detail||[])]},rp,f.phase):{...s};
    if(f.nplayers)c.nplayers=f.nplayers;
    return c;
  };
  // Garde-fou : on écarte tout spot statique impossible et on attache le contexte calculé
  // Les spots statiques passent par la meme ligne que les spots generes : leurs
  // pots etaient ecrits a la main et plusieurs comptaient une blinde en trop.
  const guard=s=>{attachPreflopLine(s);const v=validateTrainerSpot(s);if(!v.valid){if(typeof console!=="undefined")console.warn("PF Trainer — spot statique invalide ignoré:",v.errors.join(" · "),s.id);return null;}s.ctx=v.ctx;return s;};
  // Filtre street selon le type de session : full/session → préflop (le coup se joue ensuite),
  // street → la street choisie. spot/mix → pas de contrainte (streets variées).
  const streetOK=s=>{
    if(opts.onlyPreflop){
      if(!/^pre/i.test(s.street||""))return false;
      // Full Hand : opens propres RFI + défenses (Hero call un open → flop garanti).
      // On écarte 3-bet/4-bet/squeeze/push qui se résolvent souvent avant le flop.
      if(opts.preferFlop){
        const c=(s.cat||"").toLowerCase();
        if(!(c==="rfi"||c.includes("vs open")||c.includes("défense")||c.includes("defense")))return false;
        // …et on écarte les spots dont la SEULE action non-fold est un tapis :
        // à 15-25bb un RFI devient un push, le coup se termine au préflop et
        // « Full Hand » ne tiendrait pas sa promesse (préflop → river).
        const playable=(s.acts||[]).some(a=>{
          const t=trainerActionType(a);
          if(t==="FOLD"||t==="ALLIN")return false;
          return !/push|tapis|all-?in/i.test(`${a?.l||""} ${a?.s||""}`);
        });
        if(!playable)return false;
      }
      return true;
    }
    if(opts.onlyStreet)return (s.street||"").toLowerCase()===opts.onlyStreet.toLowerCase();
    return true;
  };
  const staticPool=SPOTS.filter(s=>spotMatchFilter(s,f)&&streetOK(s)).map(prep).map(guard).filter(Boolean);
  const dynCount=Math.max(30,mode===999?200:mode*2);
  const dynPool=generateDynamicSpots(dynCount,f).filter(streetOK);
  let pool=[...staticPool,...dynPool];
  // Fallback graduel : d'abord relâcher positions (hpos/vpos), cat/fmt restent (mais on garde la street du mode)
  if(!pool.length)pool=[...SPOTS.filter(s=>spotMatchFilter(s,{...f,hp:"Tous",vp:"Tous"})&&streetOK(s)).map(prep).map(guard).filter(Boolean),...generateDynamicSpots(30,{...f,hp:"Tous",vp:"Tous"}).filter(streetOK)];
  // Dernier recours : tous spots valides respectant la street du mode
  if(!pool.length)pool=[...SPOTS.filter(s=>s.hpos!==s.vpos&&streetOK(s)).map(prep).map(guard).filter(Boolean),...generateDynamicSpots(30,{}).filter(streetOK)];
  // Ultime recours : ignorer le filtre street (évite une queue vide)
  if(!pool.length)pool=[...SPOTS.filter(s=>s.hpos!==s.vpos).map(prep).map(guard).filter(Boolean),...generateDynamicSpots(30,{})];
  const lim=mode===999?Math.max(pool.length*3,180):mode;
  let adaptiveHistory=[];
  try{adaptiveHistory=loadPlayedSpots?.()||[];}catch{}
  const aiQueue=buildTrainerIntegrationQueue({
    legacyPool:pool,
    filters:f,
    count:lim,
    mode:opts.trainerMode||"gto",
    trainMode:opts.trainMode||"spot",
    platform:opts.platform||"pokerstars",
    adaptiveMode:f.adaptiveMode||"balanced",
    history:adaptiveHistory,
    validateSpot:validateTrainerSpot,
    spotTypeMap:SPOT_TYPE_CAT,
    onlyPreflop:!!opts.onlyPreflop,
    preferFlop:!!opts.preferFlop,
    onlyStreet:opts.onlyStreet||null,
  });
  // Format de table : ne garder que les spots dont HÉROS et VILAIN tiennent dans les N
  // positions (l'AI queue peut en produire hors-format), puis stamper nplayers → le rendu
  // hero-centric affiche le bon nombre de sièges et le héros est toujours présent.
  const fitsSize=s=>{if(!s)return false;if(!f.nplayers||!POSITIONS_BY_SIZE[f.nplayers])return true;const p=POSITIONS_BY_SIZE[f.nplayers];return p.includes(s.hpos)&&(!s.vpos||p.includes(s.vpos));};
  const stampNplayers=arr=>{if(f.nplayers)arr.forEach(s=>{if(s){s.nplayers=f.nplayers;s.fmt=coherentTableFormat(s.fmt,f.nplayers);}});return arr;};
  const fitAi=aiQueue.filter(fitsSize);
  if(fitAi.length)return stampNplayers(fitAi.slice(0,lim));
  const fitPool=pool.filter(fitsSize);
  const src=fitPool.length?fitPool:pool;
  let q=[];while(q.length<lim)q=[...q,...shuffle(src)];
  return stampNplayers(q.slice(0,lim));
}
function countQ(f){
  const staticN=SPOTS.filter(s=>spotMatchFilter(s,f)).length;
  const dynN=generateDynamicSpots(20,f).length;
  const aiN=countEvolutiveSpots({filters:f,spotTypeMap:SPOT_TYPE_CAT});
  return staticN+dynN+aiN;
}
function saveHistory(h){try{localStorage.setItem("pf_history",JSON.stringify(h.slice(0,50)));}catch{}}

/* ═══════════════════════════════════════════════════════
   COUCHE SÉCURITÉ — PokerForge v7
   • Obfuscation clé API (XOR + btoa) — jamais en clair
   • Validation + checksum sur chaque lecture localStorage
   • Sanitisation des inputs utilisateur (HH textarea)
   • Rate-limiting sur les appels API Anthropic
   • Quota guard localStorage (5 MB max)
════════════════════════════════════════════════════════ */

// ── Obfuscation clé API (symétrique XOR simple, jamais en clair) ──────────

// ── Checksum intégrité des données localStorage ───────────────────────────
// ── Sanitisation des inputs utilisateur ──────────────────────────────────
function sanitizeText(raw,maxLen=500){
  if(typeof raw!=="string")return "";
  return raw.slice(0,maxLen).replace(/<[^>]*>/g,"").replace(/[<>"']/g,c=>({
    "<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#x27;"
  }[c]));
}

// ── Rate limiter API Anthropic ────────────────────────────────────────────

/* ─── Statistiques longue durée ─────────────────────── */

function updateStatsAfterSession(results,mode){
  const st=loadStats();
  const today=new Date().toDateString();
  const total=results.length;
  const correct=results.filter(r=>r.correct).length;
  const pct=total>0?Math.round(correct/total*100):0;

  // Streak
  if(st.lastDate===today){/* même jour, ne pas changer streak */}
  else if(st.lastDate===new Date(Date.now()-86400000).toDateString()){st.streak++;st.lastDate=today;}
  else{st.streak=1;st.lastDate=today;}
  if(st.streak>st.streakRecord)st.streakRecord=st.streak;

  // Sessions + spots
  st.sessions++;
  st.totalSpots+=total;
  st.xp+=Math.round(correct*10+total*2+(pct>=80?50:pct>=60?20:0));
  st.level=Math.max(1,Math.floor(st.xp/500)+1);
  st.lastGrade=pct>=90?"S":pct>=75?"A":pct>=60?"B":pct>=45?"C":"D";
  st.allPct=[...st.allPct,pct].slice(-30);

  // Week data — décale si nouveau jour
  const todayIdx=new Date().getDay();// 0=dim
  st.weekData[todayIdx]=pct;
  st.weekSpots[todayIdx]=(st.weekSpots[todayIdx]||0)+total;

  // Par catégorie / position / format
  results.forEach(r=>{
    const cat=r.spot?.cat||"?",pos=r.spot?.hpos||"?",fmt=r.spot?.fmt||"?";
    if(!st.catAcc[cat])st.catAcc[cat]={ok:0,total:0};
    st.catAcc[cat].total++;if(r.correct)st.catAcc[cat].ok++;
    if(!st.posAcc[pos])st.posAcc[pos]={ok:0,total:0};
    st.posAcc[pos].total++;if(r.correct)st.posAcc[pos].ok++;
    if(!st.fmtAcc[fmt])st.fmtAcc[fmt]={ok:0,total:0};
    st.fmtAcc[fmt].total++;if(r.correct)st.fmtAcc[fmt].ok++;
  });

  // Leaks = catégories avec acc < 55% et count >= 3
  st.leaks=Object.entries(st.catAcc)
    .filter(([,v])=>v.total>=3)
    .map(([cat,v])=>({cat,acc:Math.round(v.ok/v.total*100),count:v.total}))
    .sort((a,b)=>a.acc-b.acc)
    .slice(0,6);

  // Domain progress (mapping cat → domaine)
  const DOM_MAP={
    "3-bet":"Preflop Ranges","Squeeze":"Preflop Ranges","Open":"Preflop Ranges",
    "Cbet":"Continuation Bet","Double barrel":"Continuation Bet",
    "River":"River Play","Bluff catch":"River Play",
    "ICM":"ICM Tournois","Bulle":"ICM Tournois",
    "Pot odds":"Équité & Maths","Equity":"Équité & Maths",
  };
  const domAgg={};
  Object.entries(st.catAcc).forEach(([cat,v])=>{
    const dom=DOM_MAP[cat]||"Autres";
    if(!domAgg[dom])domAgg[dom]={ok:0,total:0};
    domAgg[dom].ok+=v.ok;domAgg[dom].total+=v.total;
  });
  Object.entries(domAgg).forEach(([d,v])=>{st.domainPct[d]=Math.round(v.ok/v.total*100);});

  // Améliorations
  if(st.allPct.length>=2){
    const delta=pct-st.allPct[st.allPct.length-2];
    if(Math.abs(delta)>=5)st.improvements=[{date:today,delta,metric:"précision"},...st.improvements].slice(0,10);
  }

  saveStats(st);saveStatsSafe(st);
  return st;
}


/* ── RATIO UNIQUE — verrouillé pour TOUTES les tables multi (2T/3T/4T et futurs layouts) ──
   Toutes les felts multi-tables partagent EXACTEMENT le même rapport largeur/hauteur
   (≈1.8:1, proche 16:9) via padding-bottom. Combiné aux colonnes minmax(0,1fr) des
   .grid2/.grid3/.grid4, chaque table devient un clone géométrique parfait des autres. */
const MT_TABLE_PB="55.6%";
const MT_TABLE_RATIO_FALLBACK=0.556;

function parseCssAspectRatio(value){
  const nums=String(value||"").match(/\d*\.?\d+/g)?.map(Number).filter(Number.isFinite)||[];
  if(nums.length>=2&&nums[0]>0&&nums[1]>0)return nums[1]/nums[0];
  if(nums.length===1&&nums[0]>0)return 1/nums[0];
  return null;
}

function parseBbAmount(v){
  if(typeof v==="number")return Number.isFinite(v)?v:0;
  if(!v)return 0;
  const m=String(v).replace(",",".").match(/-?\d+(?:\.\d+)?/);
  return m?parseFloat(m[0]):0;
}
function trainerActionType(action){
  const rawText=[
    action?.id,
    action?.action,
    action?.l,
    action?.label,
    action?.s,
    typeof action==="string"?action:null,
  ].filter(Boolean).join(" ").toUpperCase();
  const id=(action?.id||action?.action||action||"").toString().toUpperCase();
  if(rawText.includes("5-BET")||rawText.includes("5BET"))return"5BET";
  if(rawText.includes("4-BET")||rawText.includes("4BET"))return"4BET";
  if(rawText.includes("3-BET")||rawText.includes("3BET"))return"3BET";
  if(id==="BET33"||id==="BET50"||id==="BET75"||id==="BET100")return"BET";
  if(id==="3BET")return"3BET";
  if(id==="4BET")return"4BET";
  if(id==="5BET")return"5BET";
  if(id==="ALLIN")return"ALLIN";
  if(id==="CHECK_BACK")return"CHECK";
  return id||"ACTION";
}
function trainerVisualActionType(action){
  const txt=(action?.id||action?.action||action?.label||action?.l||action||"").toString().toUpperCase();
  if(txt.includes("FOLD"))return"FOLD";
  if(txt.includes("CHECK"))return"CHECK";
  /* « CALL » CONTIENT « ALL ». Ce test etait une recherche de SOUS-CHAINE : tout
     suivi devenait donc un tapis. Mesure au navigateur, ligne du moteur
     « BB:CALL:3 » : badge « ALL-IN 3bb », en rouge de danger, sur un simple
     suivi — et deux suiveurs d'un squeeze affichaient le meme « ALL-IN 2.5bb »,
     ce qui se lisait comme un doublon. On borne donc par des limites de MOT :
     « ALL-IN », « ALL IN », « ALLIN » et « TAPIS » (le libelle francais des
     boutons de relance complete) en sont, « CALL » n en est pas. « Call all-in »
     reste un tapis : le mot y est, entier.
     Ne pas revenir a includes("ALL") : la regression est invisible en revue et
     evidente a l ecran. */
  if(trainerLabelSaysAllIn(txt))return"ALLIN";
  if(txt.includes("CALL"))return"CALL";
  if(txt.includes("OPEN"))return"OPEN";
  if(txt.includes("5-BET")||txt.includes("5BET"))return"5BET";
  if(txt.includes("4-BET")||txt.includes("4BET"))return"4BET";
  if(txt.includes("3-BET")||txt.includes("3BET"))return"3BET";
  if(txt.includes("RAISE"))return"RAISE";
  if(txt.includes("CBET")||txt.includes("BET")||txt.includes("%"))return"BET";
  const normalized=trainerActionType(action);
  return normalized==="ACTION"?"BET":normalized;
}
function trainerCanonicalActionType(actionType,amountBb,{callAmount,spot,rawLabel=""}={}){
  const toCall=roundBb(callAmount??spot?.toCall??0);
  if(actionType==="BET"&&toCall>0&&amountBb>0){
    if(amountBb<=toCall+.05)return"CALL";
    return /^pre/i.test(spot?.street||"")?"RAISE":"RAISE";
  }
  if(actionType==="RAISE"){
    const raw=String(rawLabel||"").toUpperCase();
    if(raw.includes("5-BET")||raw.includes("5BET"))return"5BET";
    if(raw.includes("4-BET")||raw.includes("4BET"))return"4BET";
    if(raw.includes("3-BET")||raw.includes("3BET"))return"3BET";
  }
  return actionType;
}
function trainerActionAmount(action,spot,pot,opts={}){
  const id=trainerActionType(action);
  const stack=parseBbAmount(spot?.stack)||100;
  if(id==="FOLD"||id==="CHECK"||id==="WIN")return 0;
  if(id==="ALLIN"){
    const explicit=parseBbAmount(action?.l)||parseBbAmount(action?.label)||parseBbAmount(action?.s)||action?.amount||opts.defaultAmount||stack;
    return roundBb(explicit);
  }
  if(id==="CALL")return roundBb(opts.callAmount??action?.amount??spot?.toCall??parseBbAmount(action?.s)??0);
  if(id==="BET"){
    const raw=(action?.id||"").toString().toUpperCase();
    const pct=raw==="BET33" ? .33 : raw==="BET50" ? .5 : raw==="BET75" ? .75 : raw==="BET100" ? 1 : null;
    return roundBb(action?.amount??(pct?pot*pct:parseBbAmount(action?.s)||pot*.5));
  }
  const parsed=parseBbAmount(action?.l)||parseBbAmount(action?.label)||parseBbAmount(action?.s)||opts.defaultAmount||0;
  return roundBb(action?.amount??parsed);
}
function trainerSizingLabel(actionType,amount,pot,rawLabel=""){
  if(actionType==="FOLD")return"fold";
  if(actionType==="CHECK")return"check";
  if(actionType==="ALLIN")return"all-in";
  if(rawLabel&&/%/.test(rawLabel)){
    const m=rawLabel.match(/\d+\s*%/);
    if(m)return m[0].replace(/\s+/g,"");
  }
  if(amount>0&&pot>0){
    const pct=Math.round(amount/pot*100);
    if(actionType==="BET"&&pct>=20&&pct<=140)return`${pct}% pot`;
  }
  return amount>0?`${roundBb(amount)}bb`:"";
}
function trainerActionVerb(actionType){
  return {
    FOLD:"fold",CALL:"call",CHECK:"check",BET:"bet",RAISE:"raise",
    OPEN:"open","3BET":"3-bet","4BET":"4-bet","5BET":"5-bet",ALLIN:"shove",WIN:"wins"
  }[actionType]||actionType.toLowerCase();
}
/* ── LE TAS PORTE LE MONTANT, LE LIBELLÉ PORTE LE VERBE (§36) ──────────────
   Les libellés d'action du Trainer embarquent souvent leur sizing (« 3-bet 9bb »,
   « Squeeze 12bb »). Collés au-dessus d'un tas de jetons, ils écrivent le montant
   une seconde fois — et dès que l'engagement grossit, les deux se contredisent :
   mesuré à l'écran, « 3-bet 9bb » posé sur 88bb de jetons, parce que le libellé
   racontait la décision initiale et le tas l'engagement réel. Un seul des deux
   dit le montant, et c'est le tas. */
function trainerChipVerb(label){
  const v=String(label||"").replace(/\s*\d+(?:[.,]\d+)?\s*bb\b/gi,"").replace(/\s{2,}/g," ").trim();
  return v||null;
}
function trainerDisplayAction(position,actionType,amount,sizingLabel,rawLabel=""){
  if(actionType==="WIN")return`${position} wins`;
  const amountLabel=amount>0?`${roundBb(amount)}bb`:"";
  if(actionType==="BET"&&sizingLabel&&sizingLabel.includes("%"))return`${position} bet ${sizingLabel} - ${amountLabel}`;
  if(actionType==="ALLIN")return`${position} shove ${amountLabel}`;
  if(actionType==="FOLD"||actionType==="CHECK")return`${position} ${trainerActionVerb(actionType)}`;
  return`${position} ${trainerActionVerb(actionType)} ${amountLabel||rawLabel}`.trim();
}
function trainerFeedbackFor(spot,ua,trainerMode){
  const chosen=spot?.acts?.[ua];
  const best=spot?.acts?.[spot?.ok];
  const bestEv=spot?.ev?.[best?.id]??0;
  const myEv=spot?.ev?.[chosen?.id]??0;
  const evDiff=roundBb(myEv-bestEv);
  const freq=spot?.freq?.[chosen?.id]??0;
  /* ── EXPLOIT ≠ RÉFÉRENCE × 1,08 (C11) ────────────────────────────────────
     Ici était écrit : `Math.round(freq*1.08)`. C'était la SEULE différence
     chiffrée entre les deux modes — indépendante du profil, du VPIP/PFR et du
     field, et sans effet sur la meilleure action. Un multiplicateur arbitraire
     donnait à un mode entier l'apparence d'un calcul.

     L'ajustement est maintenant produit par `exploitAdjustment` : il dépend de
     données réelles du profil, chaque adaptation porte le chiffre qui la
     fonde, et il ne publie NI fréquence NI EV — la fréquence affichée reste
     celle de la solution de référence. */
  const adj=trainerMode==="exploit"
    ?exploitAdjustment({
      profile:VILLAIN_PROFILES[spot?.vtype]||null,profileName:spot?.vtype||null,
      street:spot?.street||"Preflop",facingBet:(Number(spot?.toCall)||0)>0,
      position:spot?.hpos||null,depthBb:parseStackBb(spot?.stack)||null,
      baseline:{actionId:best?.id||null,actionLabel:best?.l||"",frequency:spot?.freq?.[best?.id]??0},
      field:spot?.fmt||null,
    })
    :null;
  return {
    result:ua===spot?.ok?"correct":freq>=20?"approx":"error",
    heroAction:chosen?.l||"",
    bestAction:best?.l||"",
    evDiff,
    gtoFrequency:spot?.freq?.[best?.id]??0,
    chosenFrequency:freq,
    exploitAdjustment:adj,
  };
}

/* Feedback ICM / push-fold (signature ICMIZER) — déduit le seuil Nash de jam,
   la rentabilité du push, l'EV et le risque ICM pour un spot push/fold préflop.
   Renvoie null si le spot n'est PAS un push/fold (pas d'action ALLIN préflop). */
function trainerPushFoldInfo(spot){
  if(!spot||!Array.isArray(spot.acts))return null;
  const isPreflop=/^pre/i.test(spot.street||"");
  const shoveIdx=spot.acts.findIndex(a=>(a?.id||"").toUpperCase()==="ALLIN");
  if(!isPreflop||shoveIdx<0)return null;
  const sv=parseStackBb(spot.stack);
  const hpos=spot.hpos;
  /* ── « SEUIL NASH » : CALCULÉ, OU RENOMMÉ (C10) ──────────────────────────
     Ici vivait le produit de deux constantes — une table par position ×
     un coefficient de profondeur — présenté sous le mot « Nash ». Le dépôt
     sait calculer cette range : `solvePreflopPushFold` est certifié et publie
     ses fréquences. Comparaison mesurée aux profondeurs comparables : 55 %
     affiché contre 44,8 % calculé à 15bb.

     `jamThreshold` rend le nombre RÉELLEMENT calculé quand le spot est dans le
     domaine du solveur (SB vs BB, chip-EV, profondeur tabulée), et un « repère
     heuristique » explicitement nommé sinon. Le mot « Nash » n'apparaît jamais
     hors domaine. */
  const seuil=jamThreshold(spot,{solve:solvePreflopPushFold});
  const shoveIsBest=spot.ok===shoveIdx;
  const fmt=spot.fmt||"";
  const icm=/icm|spin/i.test(fmt);
  const evShove=roundBb(spot.ev?.[spot.acts[shoveIdx]?.id]??0);
  const icmRisk=icm?(sv<=12?"élevé":"modéré"):"faible";
  return{
    sv,hpos,seuil,jamTop:seuil.value,shoveIsBest,icm,fmt,evShove,icmRisk,
    profitable:shoveIsBest,
    note:jamThresholdNote(seuil,{shoveIsBest,icm}),
  };
}

/* Carte de feedback push/fold — rendue uniquement pour les spots push/fold, solution visible. */
function PushFoldFeedbackCard({spot,compact=false}){
  const info=trainerPushFoldInfo(spot);
  if(!info)return null;
  const col=info.shoveIsBest?T.green:T.red;
  const riskCol=info.icmRisk==="élevé"?T.red:info.icmRisk==="modéré"?T.amber:T.green;
  const chip={fontSize:compact?8:8.5,fontFamily:T.stats,color:T.text4,background:"rgba(255,255,255,.04)",border:"1px solid rgba(255,255,255,.08)",borderRadius:6,padding:"2px 7px",whiteSpace:"nowrap"};
  return(
    <div style={{margin:compact?"0 8px 6px":"0 14px 10px",borderRadius:10,border:`1px solid ${col}33`,background:`${col}08`,overflow:"hidden"}}>
      <div style={{padding:"7px 12px",borderBottom:`1px solid ${col}1a`,display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <span style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:compact?8.5:9,fontWeight:800,color:col,letterSpacing:".06em"}}>♟ PUSH / FOLD · {info.icm?"ICM":"ChipEV"}</span>
        <span style={{marginLeft:"auto",fontFamily:T.mono,fontSize:8.5,color:T.text4}}>{info.hpos} · {info.sv}bb</span>
      </div>
      <div style={{padding:"8px 12px",display:"flex",flexDirection:"column",gap:6}}>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          {/* Le libellé DIT sa provenance : « range d'équilibre » quand elle
              est calculée, « repère heuristique » quand elle ne l'est pas. */}
          <span style={chip} title={info.seuil.provenance===JAM_PROVENANCE.SOLVER
            ?`${info.seuil.params.modele} · ${info.seuil.params.bareme} · ${info.seuil.params.source}`
            :(info.seuil.reasons?.[0]||"hors domaine du solveur")}>
            {info.seuil.label} : <b style={{color:T.text2}}>top {info.seuil.value}%</b>
            <b style={{marginLeft:5,color:info.seuil.provenance===JAM_PROVENANCE.SOLVER?"#10D87A":T.text4}}>{info.seuil.badge}</b>
          </span>
          <span style={chip}>Jam : <b style={{color:col}}>{info.profitable?"profitable ✓":"non profitable ✗"}</b></span>
          <span style={chip}>EV jam : <b style={{color:info.evShove>=0?T.green:T.red}}>{info.evShove>=0?"+":""}{info.evShove}bb</b></span>
          {info.icm&&<span style={chip}>Risque ICM : <b style={{color:riskCol}}>{info.icmRisk}</b></span>}
        </div>
        <span style={{fontSize:compact?9:9.5,color:"#9FB0CC",fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>{info.note}</span>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════
   CONTEXTE & VALIDATION DES SPOTS D'ENTRAÎNEMENT
   Objectif : aucun spot impossible ne doit être affiché.
   - buildSpotContext()  : reconstruit le chemin d'action préflop jusqu'à
                           Hero + l'action agressive qu'il affronte (open /
                           3-bet / 4-bet / squeeze / c-bet / bet). Sert à
                           afficher l'historique, les jetons du vilain et le
                           badge « Face à … ».
   - validateSpotState / validateAvailableActions / validatePotAndCallAmount
                         : garde-fous. Un « Call » ne peut exister sans une
                           action agressive précédente visible.
   - validateTrainerSpot : agrège tout + renvoie le contexte calculé.
═══════════════════════════════════════════════════════════════════════ */
const TRAINER_POS_ORDER=["UTG","HJ","CO","BTN","SB","BB"];        // ordre d'action préflop
const TRAINER_POSTFLOP_ORDER=["SB","BB","UTG","HJ","CO","BTN"];   // ordre d'action postflop (IP = dernier)
const TRAINER_BLINDS={SB:0.5,BB:1};
function parseStackBb(s){const n=parseFloat(s);return Number.isFinite(n)&&n>0?n:100;}
function blindOf(pos){return TRAINER_BLINDS[pos]||0;}
/* `trainerPostflopFirstActor(hpos,vpos)` vivait ici : il ne savait comparer que
   DEUX positions et rendait "hero" ou "villain". Le coup complet se jouant
   désormais à N, l'ordre de parole postflop se lit directement dans
   TRAINER_POSTFLOP_ORDER pour tous les sièges en jeu (cf. startFullHand) —
   ce qui redonne exactement l'ancien résultat quand il n'y a que deux joueurs. */

/* Reconstruit { preActions:[{position,actionType,amountBb,potAfterAction,street}],
   facing:{kind,label,amount,position}|null, heroCommitted } pour un spot. */
function buildSpotContext(spot){
  const empty={preActions:[],facing:null,heroCommitted:0};
  if(!spot||!spot.hpos||!spot.vpos)return empty;
  /* ── LA LIGNE FAIT FOI (§3/§24/§37) ────────────────────────────────────────
     Quand le spot porte sa sequence preflop, on ne redevine rien : c'est elle
     qui a produit le pot, c'est donc elle que la table doit peindre. Le chemin
     heuristique ci-dessous ne sert plus qu'aux spots sans ligne (postflop, ou
     un spot venu d'ailleurs). */
  if(spot.line&&Array.isArray(spot.line.actions)){
    return{preActions:spot.line.actions,facing:spot.line.facing,heroCommitted:spot.line.heroCommitted};
  }
  const hpos=spot.hpos,vpos=spot.vpos;
  const cat=(spot.cat||"").toLowerCase();
  const desc=(spot.desc||"").toLowerCase();
  const street=spot.street||"Preflop";
  const isPreflop=/^pre/i.test(street);
  const toCall=Math.max(0,+spot.toCall||0);
  const acts=spot.acts||[];
  const hasCall=acts.some(a=>(a.id||"").toUpperCase()==="CALL");
  const isSqueeze=/squeeze/.test(cat)||/squeeze/.test(desc);
  const heroIdx=TRAINER_POS_ORDER.indexOf(hpos);
  const vilIdx=TRAINER_POS_ORDER.indexOf(vpos);

  let pot=1.5; // SB(0.5)+BB(1) déjà postées
  const A=[];
  const push=(position,actionType,amountBb,strt)=>{
    const contributes=!["FOLD","CHECK"].includes(actionType)&&amountBb>0;
    if(contributes)pot=roundBb(pot+amountBb);
    A.push({position,actionType,amountBb:roundBb(amountBb||0),potAfterAction:roundBb(pot),street:strt||street});
  };
  /* Folds des positions AVANT `pos`. Les blindes en font partie (C9) : leur
     jeton reste dans le pot — un fold vaut 0bb — mais leur sortie du coup doit
     être ENREGISTRÉE, sinon le rendu ne peut que la deviner. Hero et le vilain
     gardent évidemment leur rôle. */
  const foldBefore=(pos)=>{
    const idx=TRAINER_POS_ORDER.indexOf(pos);
    for(let i=0;i<idx;i++){
      const p=TRAINER_POS_ORDER[i];
      if(p===hpos||p===vpos)continue;
      push(p,"FOLD",0);
    }
  };

  if(isPreflop){
    // ── Vs 4-bet : Vilain open → Hero 3-bet → Vilain 4-bet ──
    if(cat.includes("4-bet")||cat.includes("4bet")){
      const openV=2.5,heroThree=roundBb(Math.max(9,openV*3.6)),fourBet=roundBb(heroThree+toCall);
      foldBefore(vpos);
      push(vpos,"RAISE",openV);
      push(hpos,"3BET",heroThree);
      push(vpos,"4BET",fourBet);
      return{preActions:A,facing:{kind:"4bet",label:"4-Bet",amount:fourBet,position:vpos},heroCommitted:heroThree};
    }
    // ── Vs 3-bet : Hero open → Vilain 3-bet ──
    if(cat.includes("3-bet")||cat.includes("3bet")){
      const heroOpen=2.5,threeBet=roundBb(heroOpen+toCall);
      foldBefore(hpos);
      push(hpos,"RAISE",heroOpen);
      for(let i=heroIdx+1;i<TRAINER_POS_ORDER.length;i++){
        const p=TRAINER_POS_ORDER[i];
        if(p===vpos)break;
        if(p==="SB"||p==="BB")continue;
        push(p,"FOLD",0);
      }
      push(vpos,"3BET",threeBet);
      return{preActions:A,facing:{kind:"3bet",label:"3-Bet",amount:threeBet,position:vpos},heroCommitted:heroOpen};
    }
    // ── Vs Open / défense / squeeze / iso ──
    if(cat.includes("vs open")||cat.includes("défense")||cat.includes("defense")||cat.includes("iso")||isSqueeze){
      const heroBlind=blindOf(hpos);
      const openSize=roundBb(toCall+heroBlind)||2.5;
      foldBefore(vpos);
      push(vpos,"RAISE",openSize);
      if(isSqueeze){
        const callerPos=TRAINER_POS_ORDER.find((p,i)=>i>vilIdx&&i<heroIdx&&p!=="SB"&&p!=="BB")||"BTN";
        push(callerPos,"CALL",openSize);
      }
      for(let i=vilIdx+1;i<heroIdx;i++){
        const p=TRAINER_POS_ORDER[i];
        if(p==="SB"||p==="BB")continue;
        if(A.some(a=>a.position===p))continue;
        push(p,"FOLD",0);
      }
      return{preActions:A,facing:{kind:isSqueeze?"squeeze":"open",label:isSqueeze?"Open + call":"Open",amount:openSize,position:vpos},heroCommitted:heroBlind};
    }
    // ── Préflop générique avec mise à payer : on suppose un open adverse ──
    if(toCall>0){
      const heroBlind=blindOf(hpos);
      const openSize=roundBb(toCall+heroBlind)||2.5;
      foldBefore(vpos);
      push(vpos,"RAISE",openSize);
      return{preActions:A,facing:{kind:"open",label:"Open",amount:openSize,position:vpos},heroCommitted:heroBlind};
    }
    // ── First-in : RFI / push-fold / limp — Hero ouvre le pot, aucune mise volontaire avant ──
    foldBefore(hpos);
    return{preActions:A,facing:null,heroCommitted:blindOf(hpos)};
  }

  // ── POSTFLOP ── préface préflop simple (pot ouvert) + action de street courante
  /* ── LA PRÉFACE EST LA VRAIE SÉQUENCE QUAND ELLE EXISTE ──────────────────
     Cette préface valait « 2.5 / 2.5 » quel que soit le pot : nominale, donc
     incapable d'expliquer un pot de 48bb. Quand le spot porte sa ligne reportée
     (`carriedActions`, construite par `carriedLineForPostflopSpot`), c'est ELLE
     qu'on montre — chaque street antérieure avec son montant réel. */
  if(Array.isArray(spot.carriedActions)&&spot.carriedActions.length){
    for(const a of spot.carriedActions)A.push({...a,potAfterAction:0});
  }else{
    const heroIP=TRAINER_POSTFLOP_ORDER.indexOf(hpos)>TRAINER_POSTFLOP_ORDER.indexOf(vpos);
    const pfRaiser=heroIP?hpos:vpos,pfCaller=heroIP?vpos:hpos; // l'IP (dernier à parler) a ouvert préflop
    A.push({position:pfRaiser,actionType:"RAISE",amountBb:2.5,potAfterAction:0,street:"Préflop"});
    A.push({position:pfCaller,actionType:"CALL",amountBb:2.5,potAfterAction:0,street:"Préflop"});
  }
  if(toCall>0){
    const isFlop=street.toLowerCase()==="flop";
    A.push({position:vpos,actionType:"BET",amountBb:roundBb(toCall),potAfterAction:roundBb(spot.pot||0),street});
    return{preActions:A,facing:{kind:isFlop?"cbet":"bet",label:isFlop?"C-Bet":"Bet",amount:roundBb(toCall),position:vpos},heroCommitted:0};
  }
  A.push({position:vpos,actionType:"CHECK",amountBb:0,potAfterAction:roundBb(spot.pot||0),street});
  return{preActions:A,facing:null,heroCommitted:0};
}

/* ── RÉSERVE DU BANDEAU D'ACTIONS 1T : MÉMOIRE DE MODULE ───────────────────
   Elle doit survivre au REMONTAGE de la table. Mesuré : `SingleTable` est
   reconstruit à chaque main, donc un état local repartait de zéro et le feutre
   changeait de taille d'une main à l'autre (529 px sur un spot à trois boutons,
   542 px sur un spot à deux) — le §9 demande l'inverse.
   La hauteur réclamée par ce bandeau ne dépend que de sa LARGEUR, qui décide des
   retours à la ligne. D'où cette table largeur → maximum observé : elle se
   réutilise d'une main à l'autre, et une largeur différente (fenêtre
   redimensionnée, panneau replié) a sa propre entrée, donc sa propre mesure. */
const RESERVE_ACTIONS_PAR_LARGEUR=new Map();

function trainerExtraPlayers(spot){
  const raw=[
    ...(Array.isArray(spot?.multiway)?spot.multiway:[]),
    ...(Array.isArray(spot?.extraPlayers)?spot.extraPlayers:[]),
    ...(Array.isArray(spot?.callers)?spot.callers:[]),
  ];
  return raw
    .map(p=>typeof p==="string"?{pos:p}:p||{})
    .map(p=>({...p,pos:p.pos||p.position||p.seat}))
    .filter(p=>TRAINER_POS_ORDER.includes(p.pos));
}

function trainerSeatStates(spot,ctx={},handLog=[],vact=null,answered=null,{ledgerSeats=null,activePlayerId=null,playingFull=false}={}){
  const states={};
  /* Les états étaient initialisés depuis TRAINER_POS_ORDER, qui ne contient que les
     SIX positions du 6-max. Sur une table 7/8/9, les positions LJ, UTG+1 et MP
     n'existaient donc dans AUCUN état : le rendu retombait sur {} → ni `inHand`
     ni `folded`. Résultat visible sur toutes les tables denses : deux ou trois
     joueurs gardaient leurs cartes et n'avaient pas de badge Fold, y compris sur
     un pot heads-up au flop. On part des positions RÉELLES de la table. */
  const tablePositions=(spot?.nplayers&&POSITIONS_BY_SIZE[spot.nplayers])||TRAINER_POS_ORDER;
  const allPositions=[...new Set([...TRAINER_POS_ORDER,...tablePositions])];
  allPositions.forEach(pos=>{
    states[pos]={position:pos,inHand:false,folded:false,multiway:false,invested:0,lastAction:null,lastLabel:null,profile:trainerSeatAvatarProfile(pos)};
  });
  const markInHand=pos=>{
    if(!states[pos])return;
    states[pos].inHand=true;
    states[pos].folded=false;
  };
  const markFolded=pos=>{
    if(!states[pos])return;
    states[pos].folded=true;
    states[pos].inHand=false;
    states[pos].lastAction="FOLD";
    states[pos].lastLabel="Fold";
  };
  const setInvested=(pos,amount,label,type)=>{
    if(!states[pos])return;
    const amt=roundBb(amount||0);
    if(amt>0)states[pos].invested=Math.max(states[pos].invested,amt);
    if(type)states[pos].lastAction=type;
    if(label)states[pos].lastLabel=label;
  };
  markInHand(spot?.hpos);
  markInHand(spot?.vpos);
  trainerExtraPlayers(spot).forEach(p=>{
    if(!states[p.pos]||p.pos===spot?.hpos||p.pos===spot?.vpos)return;
    markInHand(p.pos);
    states[p.pos].multiway=true;
    states[p.pos].profile=p.type||p.profile||trainerSeatAvatarProfile(p.pos);
    setInvested(p.pos,p.amountBb??p.amount??p.committed??0,p.label||p.actionLabel||p.action||"Call",trainerActionType(p.action||"CALL"));
  });
  const applyAction=a=>{
    const pos=a?.position||a?.pos||a?.actor;
    if(!states[pos])return;
    const type=(a?.actionType||trainerActionType(a?.action||a?.act||a?.id||a?.label||"")).toString().toUpperCase();
    const amount=roundBb(a?.amountBb??a?.amount??a?.committed??0);
    const label=a?.label||a?.lbl||a?.displayLabel||(type==="FOLD"?"Fold":type==="CALL"?"Call":type==="CHECK"?"Check":amount>0?`${trainerActionVerb(type)} ${amount}bb`:trainerActionVerb(type));
    if(type==="FOLD"){markFolded(pos);return;}
    markInHand(pos);
    if(pos!==spot?.hpos&&pos!==spot?.vpos)states[pos].multiway=true;
    setInvested(pos,amount,label,type);
  };
  [...(ctx?.preActions||[]),...(handLog||[])].forEach(applyAction);
  if(vact&&spot?.vpos){
    const type=trainerActionType(vact.action||vact);
    if(type==="FOLD")markFolded(spot.vpos);
    else{
      markInHand(spot.vpos);
      setInvested(spot.vpos,vact.amount??0,vact.label||type,type);
    }
  }
  if(answered!==null&&spot?.acts?.[answered]){
    const type=trainerActionType(spot.acts[answered]);
    if(type==="FOLD")markFolded(spot.hpos);
  }
  /* ── UN JOUEUR NE SE COUCHE PAS AVANT SON TOUR (C9) ──────────────────────
     Ici vivait : `if(!inHand && !folded) folded = true` — tout siège qui
     n'était ni Hero ni le vilain désigné était déclaré couché, badge FOLD
     compris. Mesuré à l'écran sur un spot « CO premier à parler » : BTN, SB et
     BB portaient FOLD alors que le BTN parle APRÈS le CO.

     Le statut réel vient maintenant de `trainerSeatStatuses`, qui dérive
     l'ordre de parole de `livePositionsAtDecision()`. On le fusionne ici pour
     que TOUS les consommateurs (plaque, jetons, badges) lisent le même état. */
  const statuts=trainerSeatStatuses({spot,ctx,handLog,vact,answered,seatOrder:allPositions,ledgerSeats,activePlayerId,playingFull});
  allPositions.forEach(pos=>{
    const st=statuts[pos]; if(!st)return;
    states[pos].status=st.status;
    states[pos].folded=st.folded;
    states[pos].inHand=st.inHand;
    states[pos].waiting=st.waiting;
    states[pos].allIn=st.allIn;
    states[pos].badge=st.badge;
    states[pos].hasActed=st.hasActed;
  });
  return states;
}

function validateSpotState(spot){
  const errors=[];
  if(!spot)return{valid:false,errors:["spot manquant"]};
  if(!spot.hpos||!spot.vpos)errors.push("position(s) manquante(s)");
  if(spot.hpos&&spot.vpos&&spot.hpos===spot.vpos)errors.push("Hero et Vilain à la même position");
  const expBoard={Preflop:0,Flop:3,Turn:4,River:5}[spot.street];
  if(expBoard!==undefined&&Array.isArray(spot.board)&&spot.board.length!==expBoard)
    errors.push(`board ${spot.board.length} cartes ≠ ${spot.street}`);
  if(!Array.isArray(spot.hand)||spot.hand.length!==2)errors.push("main Hero invalide");
  if(parseStackBb(spot.stack)<=0)errors.push("stack invalide");
  if(!(+spot.pot>0))errors.push("pot invalide");
  if(!Array.isArray(spot.acts)||spot.acts.length<2)errors.push("actions insuffisantes");
  return{valid:errors.length===0,errors};
}

function validateAvailableActions(spot,ctx){
  const errors=[];
  const acts=spot.acts||[];
  const toCall=Math.max(0,+spot.toCall||0);
  const isPreflop=/^pre/i.test(spot.street||"");
  const callActs=acts.filter(a=>(a.id||"").toUpperCase()==="CALL");
  for(const c of callActs){
    // « Call » préflop sans mise à payer = limp (toléré préflop only, first-in)
    const isLimp=isPreflop&&toCall===0&&/limp/i.test(`${c.l||""} ${c.label||""}`);
    if(isLimp)continue;
    if(toCall<=0)errors.push("option Call sans montant à payer (toCall=0)");
    else if(!ctx||!ctx.facing)errors.push("option Call sans action agressive précédente visible");
  }
  // Hero premier à parler ne peut pas faire face à une mise
  if(ctx&&!ctx.facing&&toCall>0)errors.push("Hero premier à parler mais toCall>0");
  return{valid:errors.length===0,errors};
}

function validatePotAndCallAmount(spot,ctx){
  const errors=[];
  const toCall=+spot.toCall||0;
  const stack=parseStackBb(spot.stack);
  if(toCall<0)errors.push("toCall négatif");
  if(toCall>stack+0.01)errors.push("toCall > stack");
  if(ctx&&ctx.facing){
    if(!(ctx.facing.amount>0))errors.push("action adverse sans sizing");
    if(toCall>ctx.facing.amount+0.1)errors.push("toCall > mise adverse");
    if(!(+spot.pot>=ctx.facing.amount-0.1))errors.push("pot incohérent avec la mise adverse");
  }
  return{valid:errors.length===0,errors};
}

/* ── Garde-fous nommés (audit positions / blinds / bouton / pot / mises) ── */
const PF_VALID_POS=["UTG","UTG+1","MP","LJ","HJ","CO","BTN","SB","BB","EP"];
function validateSeatPositions(spot){
  const e=[];
  if(!spot)return{valid:false,errors:["spot manquant"]};
  if(!PF_VALID_POS.includes(spot.hpos))e.push(`position Hero invalide: ${spot.hpos}`);
  if(!PF_VALID_POS.includes(spot.vpos))e.push(`position Vilain invalide: ${spot.vpos}`);
  if(spot.hpos&&spot.vpos&&spot.hpos===spot.vpos)e.push("Hero et Vilain à la même position");
  return{valid:e.length===0,errors:e};
}
function validateBlindAssignments(){
  // SB = 0.5bb, BB = 1bb (règle fixe PokerForge)
  const e=[];
  if(TRAINER_BLINDS.SB!==0.5)e.push("SB ≠ 0.5bb");
  if(TRAINER_BLINDS.BB!==1)e.push("BB ≠ 1bb");
  return{valid:e.length===0,errors:e};
}
function validateButtonPosition(spot){
  // Hero/Vilain doivent appartenir à l'ordre de table connu (bouton placé de façon cohérente)
  const e=[];
  if(spot&&spot.hpos&&TRAINER_POS_ORDER.indexOf(spot.hpos)<0&&!PF_VALID_POS.includes(spot.hpos))
    e.push(`Hero hors anneau: ${spot.hpos}`);
  return{valid:e.length===0,errors:e};
}
function validatePotSize(spot,ctx){
  const e=[];
  if(!(+spot.pot>0))e.push("pot ≤ 0");
  if(ctx&&ctx.facing&&!(+spot.pot>=ctx.facing.amount-0.1))e.push("pot < mise adverse");
  return{valid:e.length===0,errors:e};
}
function validateVillainBetVisible(spot,ctx){
  // Si Hero doit payer (toCall>0), une mise adverse doit être reconstruite ⇒ jetons visibles.
  const e=[];
  const toCall=Math.max(0,+spot.toCall||0);
  if(toCall>0&&(!ctx||!ctx.facing))e.push("Hero doit payer mais aucune mise adverse visible");
  if(ctx&&ctx.facing&&!(ctx.facing.amount>0))e.push("mise adverse sans montant");
  return{valid:e.length===0,errors:e};
}
/* ── LE POT DOIT ÊTRE RECONSTRUCTIBLE DEPUIS LA TABLE (§3/§37) ──────────────
   Le critère d'acceptation de la mission, transformé en garde-fou : au préflop,
   tout ce qui est dans le pot y a été mis sur cette street, donc

       pot == Σ des montants que la table peint (mises + blindes)

   Un spot qui ne satisfait pas cette égalité est un spot qu'on ne peut PAS
   apprendre à lire : le joueur voit un prix qu'aucun jeton n'explique. Il est
   donc écarté à la génération plutôt que servi. Postflop l'égalité ne tient
   plus (les streets précédentes sont déjà collectées au centre) — on ne teste
   que le préflop. */
function validatePotReconstructible(spot,ctx){
  const e=[];
  if(!spot||!/^pre/i.test(spot.street||""))return{valid:true,errors:e};
  const line=(spot.line&&spot.line.committed)?spot.line:buildPreflopLine(spot);
  if(!line)return{valid:true,errors:e};
  if(line.errors&&line.errors.length)e.push(`séquence préflop impossible : ${line.errors[0]}`);
  const somme=paintedPreflopTotal(line);
  if(Math.abs(somme-(+spot.pot||0))>0.011)
    e.push(`pot non reconstructible : ${spot.pot}bb affiché, ${somme}bb de jetons sur la table (${paintedPreflopAmounts(line).map(c=>`${c.pos}=${c.amount}`).join(" + ")})`);
  return{valid:e.length===0,errors:e};
}
function validateHeroAvailableActions(spot,ctx){return validateAvailableActions(spot,ctx);}
function validateStreetState(spot){
  const e=[];
  const exp={Preflop:0,Flop:3,Turn:4,River:5}[spot.street];
  if(exp!==undefined&&Array.isArray(spot.board)&&spot.board.length!==exp)
    e.push(`board ${spot.board.length} ≠ ${spot.street}`);
  return{valid:e.length===0,errors:e};
}

/* Agrège tous les validateurs + renvoie le contexte. { valid, errors, ctx } */
function validateTrainerSpot(spot){
  const ctx=buildSpotContext(spot);
  const checks=[
    validateSpotState(spot),
    validateSeatPositions(spot),
    validateButtonPosition(spot),
    validateBlindAssignments(),
    validateStreetState(spot),
    validateHeroAvailableActions(spot,ctx),
    validatePotAndCallAmount(spot,ctx),
    validatePotSize(spot,ctx),
    validatePotReconstructible(spot,ctx),
    validateVillainBetVisible(spot,ctx),
  ];
  const errors=[...new Set(checks.flatMap(c=>c.errors))];
  return{valid:errors.length===0,errors,ctx};
}

/* ── Garde-fous Replayer : séquence d'actions + mises visibles ── */

function saveTrainerHandAction(entry){
  try{
    const prev=JSON.parse(localStorage.getItem("pf_trainer_hand_history")||"[]");
    localStorage.setItem("pf_trainer_hand_history",JSON.stringify([...prev,entry].slice(-400)));
  }catch{}
}
/* ── LE POT AFFICHE SUIT LES JETONS, IL NE LES PRECEDE PAS (§12/§26) ───────
   Le moteur encaisse tout de suite — c'est lui la verite, et le SPR comme les
   cotes du pot doivent continuer a le lire. Ce qui change, c'est le NOMBRE
   PEINT : il reste sur la valeur d'avant tant que les jetons n'ont pas
   rejoint le centre. Sans ca l'animation ne raconte rien, elle commente un
   resultat deja annonce (defaut mesure : `setPotWithDelta` ecrivait la valeur
   finale de facon synchrone, puis lancait un « +X » decoratif).

   Une BAISSE du pot n'est jamais une collecte : c'est un changement de spot ou
   de main. On resynchronise alors sans animer, sinon l'affichage resterait sur
   le pot de la main precedente.

   ── LE BALAYAGE DE JETONS N'EST PAS CHAQUE HAUSSE DU POT (§27) ────────────
   Dans un coup complet, le moteur encaisse CHAQUE mise tout de suite (pas
   seulement à la clôture de street) : `enginePot` monte donc à chaque action,
   pas seulement quand la street change. Faire voler un tas de jetons à
   CHAQUE hausse animait la première mise d'Hero, puis celle du vilain,
   longtemps avant que la street ne change visuellement — mesuré,
   `trainer-cine-audit.mjs` : premier envol à 118ms, transition de street à
   2678ms, 2,5s plus tard, rien ne volait plus dans la fenêtre de ±700ms que
   l'audit regarde autour de la transition. Le NOMBRE peint, lui, doit rester
   fidèle à chaque mise (c'est ce que §12/§26 ci-dessus protège) ; seul le
   BALAYAGE visuel (`CollectChips`) doit attendre que la street se clôture
   réellement. `roundKey` permet de distinguer les deux : une hausse qui ne
   fait pas avancer `roundKey` met à jour le nombre sans armer le balayage.
   Ce n'est volontairement PAS le libellé de street : la clôture de la river
   (dernier tour, pas de street suivante) ne change aucun libellé — l'appelant
   passe donc un compteur qui avance à CHAQUE clôture de tour, y compris
   celle-là (cf. `fhCollectGen`). */
function useDisplayedPot(enginePot,numTables=1,roundKey=null){
  const [display,setDisplay]=useState(enginePot);
  const [collect,setCollect]=useState(null);
  const prev=useRef(enginePot);
  const prevRound=useRef(roundKey);
  const timer=useRef(null);
  useEffect(()=>{
    const before=prev.current;
    prev.current=enginePot;
    const roundBefore=prevRound.current;
    prevRound.current=roundKey;
    if(enginePot===before)return;
    if(!(enginePot>before)){
      if(timer.current)clearTimeout(timer.current);
      setCollect(null);setDisplay(enginePot);
      return;
    }
    // `roundKey==null` : appelant qui ne suit pas les tours (mode Spot, où
    // chaque décision n'a qu'une seule mise) — balayage à chaque hausse, comme
    // avant. `roundKey` fourni : seul un tour qui vient de se clôturer arme
    // le balayage.
    const sweep=roundKey==null||roundKey!==roundBefore;
    const duree=collectTotalMs(numTables);
    const now=(typeof performance!=="undefined"?performance.now():Date.now());
    setCollect({startedAt:now,landsAt:now+duree,potBefore:before,sweep});
    if(timer.current)clearTimeout(timer.current);
    timer.current=setTimeout(()=>{setDisplay(enginePot);setCollect(null);},duree);
  },[enginePot,numTables,roundKey]);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  // La projection reste la reference : si le minuteur saute (demontage, onglet
  // masque), l'affichage retombe sur le moteur au lieu de se figer.
  return [projectDisplayedPot(enginePot,collect,collect?collect.landsAt-1:0),!!collect&&collect.sweep,collect];
}

/* Jetons en vol vers le pot, UN PAR CONTRIBUTEUR, partant de SON ancre de mise.
   L'ancien vol partait d'un point fixe (`.chip-hero-fly` cale a bottom:22%/
   left:48%) : il ne disait donc pas qui avait paye, ce que le §9 demande. */
function CollectChips({chips=[],pot,anchorOf,numTables=1}){
  if(!chips.length||!pot)return null;
  return chips.map((c,i)=>{
    const a=anchorOf(c.pos);
    if(!a)return null;
    return(
      <div key={`collect-${c.pos}-${i}`} className="pf-chip-collect" data-seat={c.pos}
        style={{
          left:`${a.x}%`,top:`${a.y}%`,
          "--pf-collect-dx":`${pot.x-a.x}%`,
          "--pf-collect-dy":`${pot.y-a.y}%`,
          "--pf-collect-ms":`${cineDuration("chipTravel",numTables)+cineDuration("potCollect",numTables)}ms`,
          animationDelay:`${i*28}ms`,
        }}>
        <span>{c.amount}bb</span>
      </div>
    );
  });
}

function ChipAnimation({event,compact=false}){
  if(!event)return null;
  const cls=`chip-animation ${event.playerId==="hero"?"chip-from-hero":"chip-from-villain"} ${event.actionType==="ALLIN"?"chip-allin":""}`;
  return(
    <div key={event.id} className={cls} style={{"--from-x":`${event.fromX??50}%`,"--from-y":`${event.fromY??50}%`}}>
      <span>{event.label||event.amountLabel}</span>
      {!compact&&event.amountLabel&&<em>{event.amountLabel}</em>}
    </div>
  );
}

/* ── Analyse post-main (Full Hand) — estimation heuristique par street ──
   Pas de solution GTO multi-street exacte : grading basé sur l'agressivité,
   le profil vilain et le résultat (clairement signalé « estimation » dans l'UI). */
function fhGradeAction(action,street,vtype,result){
  const tight=["Nit","TAG","Reg","Reg passif"].includes(vtype);
  const loose=["LAG","Fish","Maniac","Calling Station","Reg agressif","Rec"].includes(vtype);
  if(action==="FOLD")return {v:"Discipline",col:"#9FB0CC",grade:result==="lose"?58:50};
  if(action==="BET"||action==="RAISE"){
    if(tight)return {v:"Pression efficace",col:T.green,grade:82};
    if(loose)return {v:"Agression risquée vs profil large",col:T.amber,grade:55};
    return {v:"Ligne agressive",col:T.green,grade:72};
  }
  if(action==="CHECK")return {v:"Contrôle du pot",col:T.amber,grade:62};
  if(action==="CALL")return {v:loose?"Call value OK":"Call — équité à surveiller",col:T.amber,grade:60};
  return {v:"—",col:T.text3,grade:60};
}
function fhBuildRecap(fhActs,spot,fhResult,fhReport){
  const order=[["flop","FLOP"],["turn","TURN"],["river","RIVER"]];
  const vtype=spot?.vtype||"Reg";
  const verb=a=>({BET:"Bet",RAISE:"Raise",CHECK:"Check",CALL:"Call",FOLD:"Fold"}[a]||a);
  const report=Array.isArray(fhReport)?fhReport:[];
  const heroGrades=[];
  const streets=order.map(([key,label])=>{
    const acts=(fhActs||[]).filter(a=>a.street===key);
    const rep=report.find(r=>r.street===key); // évaluation réelle de LA décision Héro de cette street
    if(!acts.length&&!rep)return null;
    const line=acts.map(a=>`${a.actor==="Hero"?"Hero":"Vil."} ${verb(a.action)}`).join(" · ");
    let verdict="—",col="#6F81A8",evTxt="",best=null;
    if(rep){
      const q=rep.quality;
      col=(q==="best"||q==="ok")?T.green:q==="imprecise"?T.gold:T.red;
      verdict=q==="best"?"✓ Optimal":q==="ok"?"✓ Correct":q==="imprecise"?"≈ Imprécis":"✗ Erreur";
      evTxt=`${rep.evDelta>=0?"+":""}${fmtNum((rep.evDelta||0),2)}bb`;
      best=rep.best;
      heroGrades.push({label,action:verb(rep.action),correct:rep.correct,evDelta:rep.evDelta||0});
    }else{
      const hero=acts.find(a=>a.actor==="Hero");
      if(hero){const g=fhGradeAction(hero.action,key,vtype,fhResult);verdict=g.v;col=g.col;}
    }
    return {label,col,line,verdict,evTxt,best};
  }).filter(Boolean);
  const totalEvLost=Math.round(report.reduce((a,b)=>a+Math.min(0,b.evDelta||0),0)*100)/100;
  const correct=report.filter(d=>d.correct).length;
  const score=report.length?Math.round(correct/report.length*100):(fhResult==="win"?70:fhResult==="split"?60:50);
  const scoreCol=score>=75?T.green:score>=55?T.gold:T.red;
  const sorted=[...heroGrades].sort((a,b)=>b.evDelta-a.evDelta);
  const best=sorted[0]&&sorted[0].correct?`${sorted[0].label} ${sorted[0].action}`:null;
  const worst=sorted.length&&!sorted[sorted.length-1].correct?`${sorted[sorted.length-1].label} ${sorted[sorted.length-1].action}`:null;
  return {streets,score,scoreCol,best,worst,totalEvLost,decisions:report.length};
}

/* ═══════════════════════════════════════
   SINGLE TABLE COMPONENT
═══════════════════════════════════════ */
export function SingleTable({spot,unit,numTables,hasPrimaryNext=false,showSol,trainerMode="gto",trainMode="spot",platform="pokerstars",onAnswer,onNext,isLast,nextBusy=false,nextError=null,onGoSolver,onFocusToggle,focusMode=false,chipTheme="neon_modern",chipColor="blue",chipSizeMode="auto",onToggleSol,onTableSettled,timerSec=20,field="Standard",coachLevel="Intermédiaire",heroStyle="GTO",spotIndex=0,spotTotal=0,isActive=false,panelTarget=null,heroLayout="hero",onFhState,onTableLive,onCfrUpgrade,paused=null,onResume,onPauseRequest,titleNode=null}){
  const[answered,setAnswered]=useState(null);
  // Publie --pf-ring-scale sur le feutre : les jetons, blindes et le bouton D
  // suivent son échelle au lieu de rester en pixels fixes (cf. useTrainerRingScale).
  const [ringScaleRef,ringGeom]=useTrainerRingScale();
  const[showSpotMacaron,setShowSpotMacaron]=useState(false); // §P0-A : macaron ✓/✗ TEMPORAIRE (fade ~1.6s), l'analyse reste dans le panneau
  const[tl,setTl]=useState([]);
  const[vact,setVact]=useState(null);
  const[thinking,setThinking]=useState(false);
  const[heroReply,setHeroReply]=useState(null);
  const[phase,setPhase]=useState("hero");
  const[dk,setDk]=useState(0);
  const[playingFull,setPlayingFull]=useState(false);
  // §1 — Échelle DYNAMIQUE des cartes Hero : mesurée depuis l'espace réel entre le
  // bas du board et le haut des cartes. Ancrage bas (transformOrigin) → réduire ne
  // fait DESCENDRE que le haut des cartes (l'avatar ne bouge pas), ouvrant la zone
  // libre board→cartes (§1) sans jamais rétrécir le board. 1=aucune réduction.
  const[heroCardScale,setHeroCardScale]=useState(1);
  // §28 CFR postflop — pré-solve en arrière-plan (worker). cfrTick force le re-render
  // quand la solution CFR remplace l'heuristique ; cfrSolving pilote l'indicateur.
  const[cfrTick,setCfrTick]=useState(0);
  const[cfrSolving,setCfrSolving]=useState(false);
  const cfrSpotRef=useRef(null);
  const[chipAnim,setChipAnim]=useState(null);       // legacy: chip-fly centré
  const[heroChip,setHeroChip]=useState(null);       // chip fly depuis hero
  const[vilChip,setVilChip]=useState(null);         // chip fly depuis villain
  const[chipMove,setChipMove]=useState(null);
  const[potAnim,setPotAnim]=useState(false);        // pulse pot
  const[potDelta,setPotDelta]=useState(null);
  const[currentPotBb,setCurrentPotBb]=useState(()=>roundBb(spot?.pot||1.5));
  const[activePlayerId,setActivePlayerId]=useState("hero");
  const[tableAction,setTableAction]=useState(null);
  const[handLog,setHandLog]=useState([]);
  const[heroFeedback,setHeroFeedback]=useState(null);
  const[boardKey,setBoardKey]=useState(0);          // remount board pour animation
  const[phaseFlash,setPhaseFlash]=useState(false);  // flash quand phase change
  const[errorFlash,setErrorFlash]=useState(false);
  const[errorBtn,setErrorBtn]=useState(null);
  const[timerPct,setTimerPct]=useState(100);
  const[showToast,setShowToast]=useState(null);
  const[rangePopup,setRangePopup]=useState(null);
  /* ── SÉLECTION DE TAILLE (C4) ────────────────────────────────────────────
     `null` = aucune sélection : chaque action garde la taille prescrite par le
     spot. Dès que le joueur choisit un préréglage ou actionne le pas à pas, la
     valeur retenue devient LE montant joué — libellé, indice et exécution la
     lisent tous. Elle est remise à zéro à chaque nouveau spot. */
  const[sizePresetId,setSizePresetId]=useState(null);
  const[customRaiseTo,setCustomRaiseTo]=useState(null);
  const timerRef=useRef(null);
  /* Lot 4 bis — reste du chrono en %, mémorisé pour que la pause le SUSPENDE
     au lieu de le remettre à zéro. */
  const timerLeftRef=useRef(100);
  /* Cette table est-elle figée par le réglage « Pause après » ? Toute la
     mécanique d'avancement automatique lit ce booléen, et lui seul : c'est ce
     qui garantit qu'une pause ne dépend jamais d'un état de rendu. */
  const pausedNow=!!paused;
  const pausedRef=useRef(false);
  useEffect(()=>{pausedRef.current=pausedNow;},[pausedNow]);
  const autoFull=useRef(false); // 30% auto full-hand trigger
  const currentPotRef=useRef(roundBb(spot?.pot||1.5));
  const settledRef=useRef(false);
  const fullPending=useRef(false); // true = une main complète va suivre → ne pas régler la table tout de suite
  // AnimationQueue par table (§62/§64) : ordonne la révélation Villain, interruptible
  // (§63) et bornée par un timeout de sécurité (§61). Une instance par SingleTable.
  const animQRef=useRef(null);
  if(!animQRef.current)animQRef.current=createAnimationQueue({tableId:spotIndex,run:(ev)=>ev.perform?.(),speed:"NORMAL"});
  // Timers d'animation fire-and-forget (jetons, pot pulse, phase flash) : suivis
  // pour être ANNULÉS au changement de spot / démontage (§61/§63) — plus aucun
  // setTimeout périmé qui tire un setState sur la main suivante. Timing inchangé.
  const animTimersRef=useRef(new Set());
  const schedAnim=useCallback((fn,ms)=>{
    const id=setTimeout(()=>{animTimersRef.current.delete(id);fn();},ms);
    animTimersRef.current.add(id);
    return id;
  },[]);
  const clearAnimTimers=useCallback(()=>{
    for(const id of animTimersRef.current)clearTimeout(id);
    animTimersRef.current.clear();
  },[]);
  useEffect(()=>()=>{animQRef.current?.cancel();clearAnimTimers();if(fhFeedbackTimer.current)clearTimeout(fhFeedbackTimer.current);},[]); // §63 : annule au démontage
  // ── Mobile v9 : solution plein écran + swipe ──
  const isMobile=useIsMobile();
  /* Densité d'affichage (§9) : mêmes seuils que les media queries de la mosaïque
     (max-width:1560px / écran court), pour que le JS et le CSS ne puissent pas
     diverger d'un cran sur la même fenêtre. */
  const tightViewport=useMaxWidth(1560);
  const density=useMemo(()=>trainerDensity(numTables,{tight:tightViewport}),[numTables,tightViewport]);
  const densityVars=useMemo(()=>trainerDensityVars(numTables,{tight:tightViewport}),[numTables,tightViewport]);
  /* ── OFFSET COMPENSATOIRE SUPPRIMÉ (nettoyage legacy §5) ──────────────────
     Le 1T se rétrécissait de 170 px quand la sidebar était repliée, pour que la
     table ne « saute » pas en largeur au moment du repli. C'était un rattrapage
     de la géométrie par un nombre de pixels écrit en dur.
     Il n'a plus d'objet : pendant la session, le panneau ne participe plus au
     layout, et son drawer ne déplace rien. Le garder retirerait 170 px de table
     à qui a simplement replié ses filtres avant de lancer sa session. */
  // Skin Trainer V2 : jetons vectoriels forcés dans TOUT le Trainer (refonte 1T
  // défigée — même logique que le multi ; le sélecteur de thème reste pour les
  // autres surfaces éventuelles).
  const effChipTheme="trainer_v2";
  const[solOpen,setSolOpen]=useState(false);
  const solRef=useRef(null);
  const solTouch=useRef({y:0,dy:0});
  // Full-hand states (intégrés dans le felt)
  const[fhBoardRef,setFhBoardRef]=useState([]);
  const[fhStreet,setFhStreet]=useState("flop");
  /* Compteur de CLÔTURE DE TOUR, distinct de `fhStreet` : `fhStreet` ne change
     pas quand le tour qui se clôt est celui de la river (il n'y a pas de
     street après), donc l'appel qui ferme la river — et fait réellement
     grossir le pot juste avant l'abattage — ne changeait pas `streetKey` et ne
     déclenchait aucun balayage. Ce compteur avance à CHAQUE clôture de tour
     (changement de street OU passage à `done`), c'est lui que lit
     `useDisplayedPot`. */
  const[fhCollectGen,setFhCollectGen]=useState(0);
  const[fhPhase,setFhPhase]=useState("hero");
  const[fhActs,setFhActs]=useState([]);
  const[fhPot,setFhPot]=useState(0);
  const[fhVilAct,setFhVilAct]=useState(null);
  const[fhVilThink,setFhVilThink]=useState(false);
  const[fhResult,setFhResult]=useState(null);   // "win" | "lose" | "split"
  /* §14 — mains ABATTUES, par position. Vide tant que le coup se joue, et vide
     aussi quand il se termine sur un fold : c'est le moteur qui décide qui
     montre (fullHandEngine → `state.revealed`), jamais le rendu. */
  const[fhRevealed,setFhRevealed]=useState(null);
  const[fhNet,setFhNet]=useState(null);         // résultat net en bb, dérivé du ledger
  /* Configuration hors du domaine jouable du coup complet — affichée, pas subie. */
  const[fhUnsupported,setFhUnsupported]=useState(null);
  // Feedback TEMPORAIRE de la décision de street courante (badge ✓/✗ + EV) — se
  // fade après ~1.5s et est nettoyé avant la carte suivante (§ cycle de feedback).
  const[fhFeedback,setFhFeedback]=useState(null); // {quality,evDelta,best,action,note,correct,street,id}
  // Rapport PAR STREET pour le bilan final (§60/§9).
  const[fhReport,setFhReport]=useState([]);        // [{street,action,best,quality,evDelta,correct,note}]
  const fhFeedbackTimer=useRef(null);
  const FH_STREETS=["flop","turn","river"];
  // État autoritatif du moteur de main complète (fullHandEngine). Les states fh*
  // ci-dessus en sont la projection pour le rendu.
  const fhStateRef=useRef(null);
  /* ── CE QUI VOLE VERS LE POT À LA CLÔTURE D'UNE STREET (§27) ───────────────
     Le moteur remet l'engagement de chaque siège à 0 dans le MÊME pas que le
     changement de street (`closeStreet`, fullHandEngine.js) : au moment où
     `fhSync` voit la nouvelle street, l'engagement déjà peint est celui de
     cette nouvelle street (zéro), pas celui qu'on veut animer. On le capture
     donc ICI, juste avant que `fhStateRef` ne soit écrasé par le nouvel état —
     c'est le DERNIER instant où il porte encore l'argent de la street qui se
     clôt. */
  const fhLastStreetContribRef=useRef(null);
  /* ── QUEL SIÈGE EST QUEL JOUEUR DU MOTEUR ──────────────────────────────
     Le rendu traduisait la position en identifiant avec un ternaire figé
     (`p===hpos?"hero":p===vpos?"villain":"_"`) : tout siège supplémentaire
     tombait sur `"_"` et affichait donc un engagement de 0, quoi qu'il ait
     misé. Maintenant que le moteur joue N joueurs, la correspondance est
     établie UNE fois au lancement du coup et lue partout. */
  const fhSeatMapRef=useRef(null);
  /* Décisions des sièges supplémentaires face à la relance d'Hero, mémorisées
     PAR SPOT : « ↺ Rejouer » relance le coup complet, il ne doit pas faire
     reparler un siège qui a déjà parlé — ni lui faire payer deux fois. */
  const extrasResolvedRef=useRef(null);
  const fhIdForPos=p=>fhSeatMapRef.current?.byPos?.[p]
    ??(p===spot?.hpos?"hero":p===spot?.vpos?"villain":null);
  const fhPosForId=id=>fhSeatMapRef.current?.byId?.[id]
    ??(id==="hero"?spot?.hpos:id==="villain"?spot?.vpos:id);
  /* Engagement de street d'un siège, lu au moteur. */
  const fhContribOf=p=>{
    const id=fhIdForPos(p);
    if(!id)return 0;
    return roundBb((fhStateRef.current?.seatContrib||fhStateRef.current?.contrib||{})[id]||0);
  };
  /* Ce qu'un siège venait d'engager sur la street qui vient de se clore —
     seule source correcte pour le balayage vers le pot (cf. fhLastStreetContribRef
     ci-dessus : au moment où on en a besoin, le moteur a déjà remis `contrib`
     à zéro). */
  const fhLastContribOf=p=>{
    const id=fhIdForPos(p);
    if(!id)return 0;
    return roundBb((fhLastStreetContribRef.current?.contrib||{})[id]||0);
  };
  // Board visible = board progressif du moteur (flop 3 · turn 4 · river 5).
  const fhVisBoard=fhBoardRef;
  const isSmall=numTables>1;
  const fmt=v=>unit==="BB"?`${v}bb`:`${(v*2).toFixed(0)}$`;
  const nextLabel=nextBusy?"Chargement...":nextError?"Reessayer":isLast?"Resultats":"Main suivante";
  const nextShortLabel=nextBusy?"Chargement...":nextError?"Reessayer":isLast?"Resultats":"Suivante";
  /* SEUL chemin de sortie d'une main, quel que soit le bouton qui le déclenche.
     Le nettoyage du coup complet vivait auparavant SUR UN SEUL des boutons
     (`onClick={()=>{setPlayingFull(false);callNext();}}` du récap Full Hand) :
     avancer par le CTA du panneau droit laissait donc `playingFull` à true et
     l'état du coup précédent en place. Deux boutons, deux nettoyages — c'est
     ce qui rendait « le bouton de droite » capricieux. Le nettoyage est
     désormais ICI, en amont de tout appel. */
  const callNext=useCallback(()=>{
    if(nextBusy)return;
    setPlayingFull(false);
    onNext?.();
  },[nextBusy,onNext]);

  // ── Contexte du spot : historique préflop + action affrontée (open/3-bet/c-bet…) ──
  const spotValidation=useMemo(()=>validateTrainerSpot(spot),[spot]);
  const spotCtx=spotValidation.ctx||{preActions:[],facing:null,heroCommitted:0};
  const strictSpotValidation=useMemo(()=>validateSpotConsistency(spot,spotCtx,{requireVillain:true}),[spot,spotCtx]);
  /* ── L'ENGAGEMENT DE CHAQUE SIÈGE SUR LA STREET COURANTE ──────────────────
     Une seule source pour trois usages qui divergeaient : le tas peint devant
     le siège, le marqueur de blinde (qui s'efface quand un tas le remplace) et
     le calcul du pot après chaque action. Tant que chacun se débrouillait, on
     obtenait des tables où le marqueur de blinde disparaissait sans qu'aucun
     jeton ne le remplace — « POT 4.5bb » pour 1bb de jetons peints.

     Au préflop la base est la LIGNE du spot (blindes comprises) ; les coups
     joués ensuite ne font que la relever. Postflop la street repart de zéro. */
  const streetContributions=useMemo(()=>{
    const base={};
    const street=spot?.street||"Preflop";
    const memeStreet=s=>String(s||street).toLowerCase()===String(street).toLowerCase();
    if(/^pre/i.test(street)){
      if(spot?.line?.committed)Object.assign(base,spot.line.committed);
      else{base.SB=TRAINER_BLINDS.SB;base.BB=TRAINER_BLINDS.BB;}
    }
    /* Les actions déjà jouées AVANT la décision de Hero comptent aussi : postflop,
       le c-bet qu'il affronte n'est nulle part ailleurs. On ne retient que celles
       de la street affichée — la préface préflop d'un spot de flop est déjà
       collectée au centre (§27/§28). */
    (spotCtx?.preActions||[]).forEach(a=>{
      if(!a?.position||!memeStreet(a.street))return;
      const amt=roundBb(a.amountBb||0);
      if(amt>(base[a.position]||0))base[a.position]=amt;
    });
    (handLog||[]).forEach(a=>{
      if(!a?.position)return;
      if(a.street&&String(a.street).toLowerCase()!==String(street).toLowerCase())return;
      const t=roundBb(a.totalStreetContributionAfterAction??a.displayAmount??a.amountBb??0);
      if(t>(base[a.position]||0))base[a.position]=t;
    });
    return base;
  },[spot,spotCtx,handLog]);
  const streetContribRef=useRef({});
  /* ── CE QU'UN SIÈGE DOIT ENCORE PAYER (C4/C5) ────────────────────────────
     Le montant à payer d'un CALL est la DIFFÉRENCE entre la mise en cours et
     ce que le siège a déjà devant lui. Les deux réactions du vilain passaient
     le TOTAL atteint par Hero (`heroCommit.amountBb`) : le vilain, qui avait
     déjà 2.5bb devant lui, les remettait une seconde fois.

     Mesuré au navigateur (F10) : Hero 3-bet « to 9 », le vilain suit — et son
     engagement de street finit à 11.5bb. Le pot et les tapis se contredisaient
     sans se contredire entre eux, donc `audit:money` ne pouvait rien voir : il
     fallait comparer les DEUX joueurs pour que l'écart apparaisse.

     La mise en cours est le plus gros engagement de la street, lu dans la ref
     qui la tient — pas déduit de qui a relancé. */
  const aPayerPour=pos=>{
    const c=streetContribRef.current||{};
    const niveau=Object.values(c).reduce((m,v)=>Math.max(m,roundBb(v||0)),0);
    return Math.max(0,roundBb(niveau-roundBb(c[pos]||0)));
  };
  useEffect(()=>{streetContribRef.current={...streetContributions};},[streetContributions]);

  /* ══════════════════════════════════════════════════════════════════════
     ÉTAT CANONIQUE DE L'ARGENT (C2) — une seule vérité pour toute la table.

     Ce bloc remplace `const displayStack = isH ? spot.stack : 60`. Chaque
     siège porte désormais son tapis initial, son engagement de street, son
     engagement total et son tapis RESTANT ; la plaque, le panneau, le tapis
     effectif et le SPR lisent tous ces mêmes nombres.

     Deux passes, parce que les deux informations se répondent : le statut
     d'un siège dit s'il est couché (donc s'il compte dans le tapis effectif),
     et le ledger dit s'il est à tapis (donc son statut). On calcule d'abord
     le statut sans le ledger, puis le ledger, puis le statut définitif.
     ══════════════════════════════════════════════════════════════════════ */
  const ledgerSeatOrder=useMemo(()=>(
    (spot?.nplayers&&POSITIONS_BY_SIZE[spot.nplayers])||TRAINER_POS_ORDER
  ),[spot?.nplayers]);
  const canonicalPotBb=roundBb(playingFull
    ?fhPot
    :(currentPotBb||spot?.pot||(TRAINER_BLINDS.SB+TRAINER_BLINDS.BB)));
  const seatStatesPre=useMemo(()=>trainerSeatStates(spot,spotCtx,handLog,vact,answered),[spot,spotCtx,handLog,vact,answered]);
  const handLedger=useMemo(()=>trainerHandLedger({
    spot,ctx:spotCtx,seatOrder:ledgerSeatOrder,streetContributions,
    pot:canonicalPotBb,seatStates:seatStatesPre,
    fullHandState:playingFull?fhStateRef.current:null,
    /* Sans cette correspondance, le ledger ne connaîtrait du coup complet que
       « hero » et « villain » : un troisième siège afficherait sa profondeur de
       départ alors que son argent est déjà au pot. */
    fullHandSeats:playingFull?(fhSeatMapRef.current?.byPos||null):null,
    toCall:playingFull?null:spot?.toCall,
    /* ── F5 — POT ORPHELIN : un memo qui ne se recalcule pas n'est pas un pot
       qui ne se vide pas (C8/F5). Au moment où le coup s'abat, `fhStateRef`
       porte déjà `{done:true, pot:0}` — mais `fhPot` (potAffiche, pour le
       feutre) VAUT LA MÊME CHOSE juste avant et juste après : c'est le pot
       disputé figé pour l'affichage, qui ne redescend jamais à 0 (§13, voir
       `potAffiche` dans fullHandEngine.js). Quand `fhStreet` ne change pas non
       plus (abattage sur un check-check river : déjà « river » des deux
       côtés), aucune des deux dépendances ne change de VALEUR : React
       n'invalide pas ce memo, et `ledgerProbe`/les plaques continuent de lire
       le `handLedger` d'AVANT l'abattage — pot non nul, affiché comme
       « orphelin » alors que le moteur l'a bel et bien versé. `fhPhase`
       transite de façon fiable à "done" pile à cet instant (et à chaque
       changement de tour) ; il force le recalcul que fhPot/fhStreet peuvent
       manquer. */
  }),[spot,spotCtx,ledgerSeatOrder,streetContributions,canonicalPotBb,seatStatesPre,playingFull,fhPot,fhStreet,fhPhase]);
  /* ── LE LEDGER LU PLUS TARD DOIT ÊTRE CELUI DE PLUS TARD ───────────────────
     `startFullHand` est appelé par un `setTimeout` posé au moment de la
     décision d'Hero. La fonction capturée appartient donc au rendu d'AVANT
     cette décision, et le `handLedger` qu'elle voit est celui d'avant : le
     call d'Hero n'y figure pas.

     Mesuré au navigateur (F10) sur 11 coups complets sur 11 : au flop, la BB
     entrait avec un engagement de 1bb — sa blinde — alors que le pot, lui,
     venait d'une REF et contenait bien son call de 1.5bb. Deux lectures de la
     même vérité, l'une fraîche, l'autre périmée : le tapis d'Hero arrivait au
     flop 1.5bb trop haut, et le coup complet démarrait sur des jetons créés.

     Une ref suit le rendu ; toute lecture différée passe par elle. */
  const handLedgerRef=useRef(handLedger);
  handLedgerRef.current=handLedger;
  const seatStates=useMemo(()=>trainerSeatStates(spot,spotCtx,handLog,vact,answered,{
    ledgerSeats:handLedger.seats,activePlayerId,playingFull,
  }),[spot,spotCtx,handLog,vact,answered,handLedger,activePlayerId,playingFull]);
  /* ── HERO S'EST-IL COUCHÉ ? UNE SEULE VÉRITÉ, DEUX MOTEURS ───────────────
     Le spot (ligne préflop + réponse d'Hero) vit dans `seatStates`. Le coup
     complet, lui, vit dans `fullHandEngine` — qui ne passe PAS par `handLog`.
     Lire l'un sans l'autre, c'est perdre le fold d'Hero dès qu'on joue la main
     jusqu'à la river : ses cartes se rallumeraient au flop. Le fold est un état
     de la MAIN, pas de la street — il tient donc jusqu'à la main suivante, qui
     remonte un spot neuf et remet naturellement l'état à zéro.
     Calculé au rendu (non mémoïsé) : le moteur vit dans une ref, et chaque
     `fhSync` provoque déjà un rendu — comme `fullHandProbe` plus bas. */
  const heroFolded=!!(seatStates[spot?.hpos]||{}).folded
    ||(playingFull&&!!fhStateRef.current?.players?.hero?.folded);
  /* ── LA RÉSERVE SOUS LA TABLE VAUT LE CONTENU RÉEL, PAS UN NOMBRE ─────────
     Le bandeau d'actions 1T mesure ~219 px tant qu'Hero doit parler, puis
     retombe sur son plancher CSS (206 px) dès qu'il a répondu : la zone de
     table, élastique, récupère ces 13 px et TOUS les sièges descendent de
     ~9 px — en pleine main, après le clic. Mesuré au navigateur : 7 mains sur
     20 en 6-max, 8 sur 16 en 9-max, 9 sur 14 à 1920×1080.

     Un plancher en dur ne peut pas régler ça : la hauteur du contenu dépend du
     SPOT (nombre de boutons, ligne de sizings) et de la RÉSOLUTION — mesurée à
     206 px à 1366×768, 219 px à 1600×950, sans débordement ni dans un cas ni
     dans l'autre. Monter la constante à 219 stabiliserait le 1600 et volerait
     13 px de feutre au 1366, qui lui ne bougeait pas.

     On mesure donc la hauteur RÉELLE pendant que les boutons sont à l'écran et
     on la réserve.

     La réserve vit dans `RESERVE_ACTIONS_PAR_LARGEUR`, au niveau du module : la
     table est remontée à chaque main, un état local repartirait de zéro. */
  const actionsUnderRef=useRef(null);
  const[reserveActionsPx,setReserveActionsPx]=useState(0);
  useLayoutEffect(()=>{
    const el=actionsUnderRef.current;
    if(!el)return;
    const mesure=()=>{
      const w=el.clientWidth||0;
      if(!w)return;
      /* `scrollHeight` et non `getBoundingClientRect` : c'est la hauteur que le
         contenu RÉCLAME, celle qu'il faut réserver. */
      const max=Math.max(RESERVE_ACTIONS_PAR_LARGEUR.get(w)||0,el.scrollHeight||0);
      RESERVE_ACTIONS_PAR_LARGEUR.set(w,max);
      setReserveActionsPx(max);
    };
    mesure();
    const ro=typeof ResizeObserver!=="undefined"?new ResizeObserver(mesure):null;
    ro&&ro.observe(el);
    return()=>ro&&ro.disconnect();
  },[spot?.id,phase,playingFull,fhStreet,answered,vact]);

  /* Le tapis RESTANT d'un siège — source unique de la plaque et du panneau.
     Un siège inconnu du ledger retombe sur la profondeur du spot, jamais sur
     une constante d'affichage. */
  const seatRemainingStack=useCallback(pos=>{
    const s=handLedger.seats?.[pos];
    return s?roundBb(s.remaining):roundBb(handLedger.depthBb);
  },[handLedger]);

  /* ══════════════════════════════════════════════════════════════════════
     UN SEUL MONTANT PAR ACTION (C4/C5/C6/C7)

     Trois calculateurs produisaient trois nombres pour la même action : le
     libellé du bouton, le sélecteur de tailles, et le moteur qui relisait le
     TEXTE du libellé. Mesuré : bouton « 4-bet 22bb », sélecteur « 31.5 »,
     19.5bb réellement engagés.

     `resolvedActs` est désormais LA réponse. Le rendu l'affiche, le clavier
     l'utilise, `handleHeroAct` l'envoie au moteur : montant affiché = montant
     envoyé = montant débité.
     ══════════════════════════════════════════════════════════════════════ */
  const sizeCtx=useMemo(()=>sizingContext({
    street:spot?.street||"Preflop",
    streetCommitted:streetContributions,
    heroPos:spot?.hpos,
    heroRemaining:handLedger.seats?.[spot?.hpos]?.remaining??handLedger.depthBb,
    potBefore:canonicalPotBb,
    toCall:spot?.toCall,
    /* Aucune relance ne peut dépasser ce que l'adversaire le mieux doté peut
       égaler : une proposition que personne ne peut suivre n'est pas une taille
       jouable — le surplus reviendrait aussitôt à son propriétaire. */
    opponentCapacity:handLedger.opponentCapacity,
  }),[spot?.street,spot?.hpos,spot?.toCall,streetContributions,handLedger,canonicalPotBb]);
  const sizePresets=useMemo(()=>sizingPresets(sizeCtx),[sizeCtx]);
  const selectedPreset=useMemo(()=>sizePresets.find(p=>p.id===sizePresetId)||null,[sizePresets,sizePresetId]);
  const selectedRaiseTo=customRaiseTo!=null?clampRaiseTo(sizeCtx,customRaiseTo).raiseTo:(selectedPreset?selectedPreset.raiseTo:null);
  const resolvedActs=useMemo(()=>(Array.isArray(spot?.acts)?spot.acts:[]).map(a=>{
    const famille=actionFamily(a,sizeCtx);
    const suit=followsSizingSelector(famille)&&selectedRaiseTo!=null;
    return resolveTrainerAction({action:a,ctx:sizeCtx,selectedRaiseTo:suit?selectedRaiseTo:null});
  }),[spot?.acts,sizeCtx,selectedRaiseTo]);
  /* Le sélecteur ne s'affiche que s'il peut CHANGER quelque chose : au moins
     une relance dimensionnable, et un intervalle légal non réduit à un point.
     Un contrôle inactif vaut moins que pas de contrôle. */
  const showSizingSelector=useMemo(()=>{
    const acts=Array.isArray(spot?.acts)?spot.acts:[];
    if(!acts.some(a=>followsSizingSelector(actionFamily(a,sizeCtx))))return false;
    return sizingSelectorVisible(sizeCtx,acts);
  },[spot?.acts,sizeCtx]);
  /* La valeur montrée par le pas à pas : la sélection si elle existe, sinon la
     taille prescrite de la première relance du spot. Jamais un troisième
     nombre sans rapport avec les boutons. */
  const stepperRaiseTo=useMemo(()=>{
    if(selectedRaiseTo!=null)return selectedRaiseTo;
    const idx=(Array.isArray(spot?.acts)?spot.acts:[]).findIndex(a=>followsSizingSelector(actionFamily(a,sizeCtx)));
    if(idx>=0&&resolvedActs[idx])return resolvedActs[idx].raiseTo;
    return sizeCtx.minTo;
  },[selectedRaiseTo,spot?.acts,sizeCtx,resolvedActs]);
  /* Un nouveau spot efface la sélection : une taille choisie pour un 3-bet à
     9bb n'a aucun sens sur le spot suivant. */
  useEffect(()=>{setSizePresetId(null);setCustomRaiseTo(null);},[spot?.id,spot?.street]);
  const spotErrors=useMemo(()=>[...(spotValidation.errors||[]),...(strictSpotValidation.errors||[])],[spotValidation.errors,strictSpotValidation.errors]);
  const spotImpossible=!spotValidation.valid||!strictSpotValidation.ok;
  const skipRef=useRef(false);
  // Garde-fou final : si un spot impossible atteint l'affichage, on log + passe la main
  useEffect(()=>{
    skipRef.current=false;
    if(spotImpossible){
      if(typeof console!=="undefined")console.warn("PF Trainer strict validator",{
        spotId:spot?.id,
        actionLine:(spotCtx?.preActions||[]).map(a=>`${a.position} ${a.actionType} ${a.amountBb||0}bb`).join(" -> "),
        reason:spotErrors[0],
        errors:spotErrors,
        snapshot:strictSpotValidation.snapshot,
      });
      if(typeof console!=="undefined")console.warn("PF Trainer — spot impossible détecté à l'affichage, main passée:",spotValidation.errors.join(" · "),spot?.cat,spot?.hpos,"vs",spot?.vpos);
      const t=setTimeout(()=>{if(!skipRef.current){skipRef.current=true;callNext();}},1400);
      return()=>clearTimeout(t);
    }
  },[spot,spotImpossible,spotErrors,strictSpotValidation.snapshot,spotCtx,callNext]);

  useEffect(()=>{
    animQRef.current?.cancel(); // §63 : coupe toute révélation Villain en cours du spot précédent
    clearAnimTimers(); // §61 : annule les timers d'animation jetons/pot du spot précédent
    setAnswered(null);setShowSpotMacaron(false);setTl([]);setVact(null);setHeroReply(null);setPhase("hero");setDk(k=>k+1);
    setErrorFlash(false);setErrorBtn(null);setTimerPct(100);setShowToast(spotImpossible?"Spot invalide detecte - generation d'une nouvelle main":null);
    setHeroChip(null);setVilChip(null);setChipMove(null);setPotAnim(false);setPhaseFlash(false);
    const basePot=roundBb(spot?.pot||1.5);
    currentPotRef.current=basePot;settledRef.current=false;
    setCurrentPotBb(basePot);setPotDelta(null);setActivePlayerId("hero");
    setTableAction(null);setHandLog([]);setHeroFeedback(null);
    setBoardKey(k=>k+1); // re-déclenche animation des cartes du board
    setSolOpen(false); // ferme l'overlay solution mobile
    // Reset full-hand state quand le spot change
    setPlayingFull(false);setFhBoardRef([]);setFhStreet("flop");setFhPhase("hero");
    setFhActs([]);setFhPot(0);setFhVilAct(null);setFhVilThink(false);setFhResult(null);setFhNet(null);setFhRevealed(null);setFhUnsupported(null);
    setFhFeedback(null);setFhReport([]); // reset feedback/rapport par street (§ cycle)
    if(fhFeedbackTimer.current){clearTimeout(fhFeedbackTimer.current);fhFeedbackTimer.current=null;}
    fhStateRef.current=null; // reset moteur main complète au changement de spot
    fhSeatMapRef.current=null;     // la correspondance siège → joueur appartient au coup précédent
    extrasResolvedRef.current=null; // idem pour les décisions des suiveurs
    onFhState&&onFhState(null); // §P0-C : le panneau droit repasse sur le spot (préflop)
    fullPending.current=false;
    // Décide si ce spot sera joué jusqu'à la river selon le type de session :
    // full/session = toujours · mix = 50% · spot/street = jamais (défaut legacy = 30%)
    // Le coup complet est INDÉPENDANT du nombre de tables : chaque SingleTable
    // possède son propre moteur (fhStateRef) et sa propre progression, donc 2T/3T/4T
    // jouent N coups complets en parallèle sans interférence.
    const fullDesired=
      trainMode==="full"||trainMode==="session"?true
      :trainMode==="mix"?Math.random()<0.5
      :trainMode==="spot"||trainMode==="street"?false
      :Math.random()<0.30;
    autoFull.current=fullDesired
      &&(spot?.hand?.length>=2)
      &&(spot?.street==="Preflop"||spot?.street==="preflop");
    /* Nouveau spot : le chrono repart plein. Le DÉCOMPTE lui-même vit dans son
       propre effet (juste en dessous) — sinon ajouter la pause à ses dépendances
       rejouerait toute cette réinitialisation de spot (board, sièges, jetons) à
       chaque « Continuer ». */
    timerLeftRef.current=100;
    setTimerPct(100);
  },[spot,timerSec,trainMode]);

  /* ── Compte à rebours de la décision, SUSPENDU par la pause pédagogique ──
     Le temps restant est mémorisé en pourcentage : la pause le gèle, « Continuer »
     le reprend exactement là où il s'est arrêté. Sans cela, reprendre redonnerait
     les secondes entières et le réglage « vitesse de décision » ne voudrait plus
     rien dire. Un chrono déjà écoulé ne redémarre pas. */
  useEffect(()=>{
    if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}
    if(!timerSec||timerSec<=0)return;
    if(pausedNow)return;                      // gelé : aucun tick n'est planifié
    if(answered!==null)return;                // décision prise : plus rien à décompter
    const depart=Math.max(0,Math.min(100,timerLeftRef.current??100));
    if(depart<=0)return;
    const start=Date.now();
    const dureeRestante=Math.max(1,timerSec*1000*(depart/100));
    timerRef.current=setInterval(()=>{
      const pct=Math.max(0,depart-(Date.now()-start)/dureeRestante*depart);
      timerLeftRef.current=pct;
      setTimerPct(pct);
      if(pct<=0){clearInterval(timerRef.current);timerRef.current=null;}
    },80);
    return()=>{if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}};
  },[spot,timerSec,pausedNow,answered]);

  // §1 — Calcul DYNAMIQUE de l'échelle des cartes Hero (1T uniquement ; le multi a
  // ses propres tailles compactes). On mesure l'espace réel board→cartes et on réduit
  // les cartes (ancrage bas) juste ce qu'il faut pour dégager une zone libre sous le
  // board — jamais plus (borne basse 0.62). Idempotent : la hauteur mesurée est
  // dé-scalée via heroCardScaleRef avant recalcul → pas d'oscillation. Recalcule au
  // changement de spot/street/phase et au redimensionnement.
  React.useLayoutEffect(()=>{
    if(numTables!==1){ setHeroCardScale(1); return; }
    const root=document.querySelector('.t1-table-area');
    if(!root)return;
    const measure=()=>{
      const board=root.querySelector('.pf-board-zone');
      const wrap=[...root.querySelectorAll('.hero-card-wrap')].filter(el=>el.offsetParent!==null)[0];
      if(!board||!wrap){ setHeroCardScale(1); return; }
      const wr=wrap.getBoundingClientRect();
      if(!wr.height){ return; }
      const br=board.getBoundingClientRect();
      // Updater FONCTIONNEL : `cur` = échelle réellement appliquée au DOM mesuré →
      // hauteur naturelle = wr.height/cur (idempotent, aucun état parallèle à
      // désynchroniser).
      setHeroCardScale(cur=>{
        cur=cur||1;
        const baseH=wr.height/cur;          // hauteur naturelle (dé-scalée)
        const baseTop=wr.bottom-baseH;      // haut des cartes à l'échelle 1
        const targetTop=br.bottom+10;       // 10px de zone libre sous le board (§1)
        let s=1;
        if(baseTop<targetTop){ s=Math.max(0.62,Math.min(1,(wr.bottom-targetTop)/baseH)); }
        s=Math.round(s*100)/100;
        return Math.abs(s-cur)>0.015 ? s : cur;
      });
    };
    // Mesure SYNCHRONE (pas de requestAnimationFrame : rAF est gelé quand l'onglet
    // est masqué). Le board arrive de façon ASYNCHRONE (animation de distribution) ;
    // le MutationObserver (microtâche, actif même onglet masqué) recalcule dès qu'il
    // apparaît/disparaît. Idempotent → converge sans boucle.
    measure();
    const mo=new MutationObserver(measure);
    mo.observe(root,{childList:true,subtree:true});
    const ro=new ResizeObserver(measure);
    ro.observe(root);
    window.addEventListener('resize',measure);
    return ()=>{ mo.disconnect(); ro.disconnect(); window.removeEventListener('resize',measure); };
  },[numTables,dk,spot]);

  // ── §28 CFR POSTFLOP — pré-solve en arrière-plan (worker), flop/turn/river HU hero-leads ──
  // Le spot reste jouable immédiatement (solution heuristique). Quand le worker rend
  // la solution CFR, on la SUBSTITUE en mutant le spot (comme applySolverStrategy le
  // fait déjà) puis on bump cfrTick pour rafraîchir badge/fréquences/verdict. La garde
  // cfrSpotRef ignore tout résultat périmé (spot déjà changé).
  // Le solve tourne dans UN worker partagé multiplexé par id (cfrPostflopClient) :
  // 2T/3T/4T empilent simplement N requêtes, chacune retombant proprement sur
  // l'heuristique en cas de timeout. Le gate `numTables!==1` d'origine privait le
  // multi-table de la vraie stratégie solveur — supprimé (§4 : le GTO doit être le
  // même moteur quel que soit le nombre de tables).
  useEffect(()=>{
    if(!spot||!isSolvablePostflop(spot)){ setCfrSolving(false); return; }
    if(spot.strategyProvenance==="cfr-experimental"){ setCfrSolving(false); return; } // déjà solvé
    /* ── UNE SOLUTION PFASE NE SE FAIT PAS ÉCRASER (§0/§18/§29) ───────────────
       Ce pré-solve améliore un spot heuristique en le résolvant en arrière-plan.
       Appliqué à un spot issu du moteur de sizing, il fait exactement l'inverse :

         · il REMPLACE une stratégie calculée sur les ranges réelles du solveur
           par une stratégie calculée sur des ranges HEURISTIQUES ;
         · il remplace des sizings SÉLECTIONNÉS par comparaison d'EV, dont le coût
           de simplification a été mesuré, par ceux de son propre arbre ;
         · et il réécrit `strategyProvenance`, de sorte que l'écran annonce
           « SOLUTION CFR POSTFLOP — expérimental » sur une solution qui n'en est
           pas une. C'est le §18 pris à revers : la provenance affichée désigne un
           moteur qui n'a pas produit ce qui est joué.

       Le défaut était invisible parce qu'il est ASYNCHRONE : le spot s'affiche
       correctement, puis bascule quelques secondes plus tard. La QA navigateur le
       manquait en lisant le badge trop tôt — elle gagnait la course. Elle attend
       désormais que la provenance cesse de bouger, et c'est ce qui l'a révélé.

       Règle : le spot qui porte une solution PFASE la garde. */
    if(spot.strategyProvenance==="pfase"||spot.pfase){ setCfrSolving(false); return; }
    const built=buildPostflopSolveRequest(spot);
    if(!built){ setCfrSolving(false); return; }
    const mySpot=spot; cfrSpotRef.current=mySpot;
    let cancelled=false; setCfrSolving(true);
    solvePostflopAsync(built.request).then(res=>{
      if(cancelled||cfrSpotRef.current!==mySpot)return;           // résultat périmé → ignoré
      if(res&&res.ok){
        const strat=mapWorkerResultToStrategy(res,mySpot,built.actsMap,built.meta);
        if(strat&&strat.solved){
          mySpot.ok=strat.ok;
          mySpot.freq={...(mySpot.freq||{}),...strat.freq};
          mySpot.strategySource=strat.source;
          mySpot.strategyProvenance=strat.provenance;
          mySpot.strategyNote=strat.note;
          mySpot.solverMeta=strat.meta;
          mySpot.best=mySpot.acts?.[strat.ok]?.l??mySpot.best;
          setCfrTick(t=>t+1);
          onCfrUpgrade&&onCfrUpgrade();   // re-render du panneau parent (badge/fréquences)
        }
      }
      setCfrSolving(false);
    });
    return ()=>{ cancelled=true; };
  },[dk,spot,numTables]);
  void cfrTick; // consommé pour forcer le re-render à l'arrivée du CFR

  function tlCls(a){
    if(a==="FOLD"||a==="ALLIN")return "tl-fold";
    if(a==="CALL")return "tl-call";
    if(a==="RAISE"||a==="3BET"||a==="4BET"||a==="5BET")return "tl-raise";
    if(a==="CHECK"||a==="CHECK_BACK")return "tl-check";
    if(a==="WIN")return "tl-win";
    return "tl-bet";
  }

  function fireChip(label){
    setChipAnim(label);
    schedAnim(()=>setChipAnim(null),600);
  }
  function fireHeroChip(label){
    setHeroChip(label);
    schedAnim(()=>setHeroChip(null),550);
    // Pot pulse quand chip arrive
    schedAnim(()=>{setPotAnim(true);schedAnim(()=>setPotAnim(false),450);},380);
  }
  function fireVilChip(label){
    setVilChip(label);
    schedAnim(()=>setVilChip(null),550);
    schedAnim(()=>{setPotAnim(true);schedAnim(()=>setPotAnim(false),450);},380);
  }
  function triggerPhaseFlash(){
    setPhaseFlash(true);
    schedAnim(()=>setPhaseFlash(false),400);
  }

  function setPotWithDelta(next,delta){
    currentPotRef.current=roundBb(next);
    setCurrentPotBb(currentPotRef.current);
    if(delta>0){
      const d={id:Date.now()+Math.random(),amount:roundBb(delta)};
      setPotDelta(d);
      setPotAnim(true);
      schedAnim(()=>setPotAnim(false),450);
      schedAnim(()=>setPotDelta(x=>x?.id===d.id?null:x),780);
    }
  }

  function seatCoordFor(pos){
    const layout=getTrainingLayout(numTables,isMobile);
    return layout.seats[pos]||{x:50,y:50};
  }

  function finishTable(){
    setActivePlayerId(null);
    triggerPhaseFlash();
    setPhase("done");
    // Si une main complète enchaîne (Full Hand), on diffère le settlement de la table
    // jusqu'à la fin du coup (sinon le batch multi-table avancerait pendant le jeu).
    if(!settledRef.current&&!fullPending.current){
      settledRef.current=true;
      onTableSettled&&onTableSettled();
    }
  }
  // Fin de main complète → règle enfin la table (permet l'avance du batch multi-table)
  useEffect(()=>{
    if(fhResult&&!settledRef.current){
      settledRef.current=true;
      onTableSettled&&onTableSettled();
    }
  },[fhResult]);

  function commitTableAction({playerId,position,action,callAmount,defaultAmount,stackOverride}){
    const potBefore=currentPotRef.current;
    /* Ce que le joueur a DÉJÀ devant lui. Sans cette information, une relance
       « to X » était ajoutée entière au pot alors qu'une partie y était déjà —
       le pot gonflait de la blinde du relanceur à chaque 3-bet de blindeur. On
       passe par une ref parce que deux actions s'enchaînent parfois dans le
       même tour de rendu (Hero puis le vilain) : l'état React serait en retard. */
    const contribAvant={...streetContribRef.current};
    const event=normalizeTrainerActionEvent({
      rawAction:action,
      actorSeat:position,
      actorId:playerId,
      playerId,
      street:spot.street,
      potBefore,
      amountToCallBeforeAction:callAmount??spot?.toCall??0,
      stack:stackOverride!=null?stackOverride:spot?.stack,
      defaultAmount,
      streetContributions:contribAvant,
    });
    streetContribRef.current={...contribAvant,[position]:roundBb(event.totalStreetContributionAfterAction)};
    const actionType=event.actionType;
    const amountBb=event.displayAmount;
    const contributes=event.contributes;
    const potAfter=event.resultingPot;
    const sizingLabel=trainerSizingLabel(actionType,amountBb,potBefore,event.rawLabel);
    const actionLabel=trainerActionDisplayVerb(actionType,action);
    const displayLabel=event.displayLabel;
    const fullDisplayLabel=trainerDisplayAction(position,actionType,amountBb,sizingLabel,event.rawLabel);
    const actionEvent={...event,sizingLabel,displayLabel,fullDisplayLabel,actionLabel};
    const entry={
      street:spot.street,
      player:playerId==="hero"?"Hero":"Villain",
      position,
      actionType,
      amountBb:roundBb(amountBb),
      committedAmount:roundBb(actionEvent.committedAmount),
      displayAmount:roundBb(actionEvent.displayAmount),
      amountToCallBeforeAction:roundBb(actionEvent.amountToCallBeforeAction),
      totalStreetContributionAfterAction:roundBb(actionEvent.totalStreetContributionAfterAction),
      remainingStackAfterAction:actionEvent.remainingStackAfterAction,
      resultingPot:roundBb(actionEvent.resultingPot),
      isAllIn:actionEvent.isAllIn,
      displayLabel,
      actionEvent,
      potAfterAction:potAfter,
      timestamp:new Date().toISOString(),
    };
    setHandLog(h=>[...h,entry]);
    saveTrainerHandAction({...entry,spotId:spot.id,spotDesc:spot.desc});
    setTableAction({
      playerId,
      position,
      actionType,
      amountBb:roundBb(amountBb),
      committedAmount:roundBb(actionEvent.committedAmount),
      displayAmount:roundBb(actionEvent.displayAmount),
      sizingLabel,
      displayLabel,
      fullDisplayLabel,
      actionLabel,
      isAllIn:actionEvent.isAllIn,
      actionEvent,
      color:playerId==="hero"?T.gold:(action?.color||T.purple),
      id:Date.now()+Math.random(),
    });
    if(contributes){
      /* Le pot n'encaisse que ce qui a QUITTÉ le tapis, et le jeton qui vole
         porte le même nombre : « +6.5bb » quand Hero paie un 3-bet, pas « +9bb »
         qui est le tas total posé devant lui. */
      const versLePot=roundBb(actionEvent.potContribution??amountBb);
      setPotWithDelta(potAfter,versLePot);
      const from=seatCoordFor(position);
      const move={id:Date.now()+Math.random(),playerId,actionType,fromX:from.x,fromY:from.y,label:actionType==="ALLIN"?"ALL-IN":trainerActionVerb(actionType),amountLabel:`+${versLePot}bb`};
      setChipMove(move);
      setTimeout(()=>setChipMove(x=>x?.id===move.id?null:x),720);
    }
    return{actionType,amountBb,potAfter,sizingLabel,displayLabel,fullDisplayLabel,actionEvent};
  }

  function compactActionLine(){
    const rows=handLog.map(a=>`${a.position} ${a.actionType==="BET"||a.actionType==="OPEN"||a.actionType==="RAISE"||a.actionType==="3BET"||a.actionType==="4BET"||a.actionType==="5BET"||a.actionType==="ALLIN"?`${trainerActionVerb(a.actionType)} ${roundBb(a.displayAmount??a.amountBb)}bb`:trainerActionVerb(a.actionType)}`);
    if(activePlayerId==="hero"&&answered===null)rows.push(`${spot.hpos} decision`);
    if(activePlayerId==="hero"&&phase==="hero_reply")rows.push(`${spot.hpos} decision`);
    /* « qui réfléchit » n'est plus forcément le vilain désigné : en coup
       complet à trois, c'est le siège dont c'est le tour. */
    if(activePlayerId&&activePlayerId!=="hero")rows.push(`${fhPosForId(activePlayerId)||spot.vpos} thinking`);
    const visible=numTables>=2?rows.slice(-3):rows;
    return visible.join(" -> ");
  }

  function renderHeroFeedback(){
    if(!heroFeedback)return null;
    const cls=heroFeedback.result==="correct"?"hf-ok":heroFeedback.result==="approx"?"hf-warn":"hf-ko";
    const main=heroFeedback.result==="correct"?"correct":heroFeedback.result==="approx"?"approx":"erreur";
    // Badge de provenance (§2/§28) : dire d'où vient la solution — solveur (exact)
    // ou heuristique (template). Honnêteté : ne jamais présenter une heuristique
    // comme un résultat GTO calculé.
    const cfrExp=spot.strategyProvenance==="cfr-experimental";
    /* ⚖️ Adaptive Sizing : provenance PROPRE (§18). La confondre avec « Solveur »
       priverait l'utilisateur de l'information qui compte ici — quel NIVEAU de
       simplification il affronte, et ce que cette simplification coûte. */
    const pfase=spot.strategyProvenance==="pfase";
    const isChart=spot.strategySource==="chart";
    const solved=spot.strategySource==="solver"&&!pfase;
    const badgeCol=isChart?"#FFB020":pfase?"#9B5CFF":cfrExp?"#20CFFF":solved?"#10D87A":T.text4;
    const provBadge=spot.strategySource?(
      <span title={spot.strategyNote||(solved?"Solution calculée par le solveur":"Solution heuristique (template)")}
        style={{fontFamily:T.stats,fontSize:8,fontWeight:800,letterSpacing:".04em",padding:"2px 7px",borderRadius:20,whiteSpace:"nowrap",
          color:badgeCol,background:isChart?"rgba(255,176,32,.12)":pfase?"rgba(155,92,255,.14)":cfrExp?"rgba(32,207,255,.12)":solved?"rgba(16,216,122,.12)":"rgba(255,255,255,.05)",
          border:`1px solid ${isChart?"rgba(255,176,32,.35)":pfase?"rgba(155,92,255,.4)":cfrExp?"rgba(32,207,255,.35)":solved?"rgba(16,216,122,.35)":"rgba(255,255,255,.12)"}`}}>
        {isChart?"📊 Chart"
          :pfase?(spot.pfase?.strategyKind==="EXPLOIT"
            /* Une exploitation ne porte JAMAIS le symbole de l'équilibre : contre
               qui elle a été calculée fait partie de ce qu'elle est (§0/§45). */
            ? `🎯 vs ${spot.pfase?.exploitLabel||"profil"}`
            : `⚖️ ${spot.pfase?.complexity||"Adaptive"}`)
          :cfrExp?"🦈 CFR (exp.)":solved?"🦈 Solveur":"≈ Heuristique"}
      </span>
    ):null;
    return(
      <div className="hero-feedback-strip">
        <span className={`hf-main ${cls}`}>{heroFeedback.heroAction} {main}</span>
        {provBadge}
        {showSol?(
          <>
            <span>EV {heroFeedback.evDiff>=0?"+":""}{fmtNum(heroFeedback.evDiff,2)}bb</span>
            <span>Meilleure action: <strong>{heroFeedback.bestAction}</strong></span>
            {/* La fréquence de RÉFÉRENCE, nommée selon sa provenance réelle :
                97 % des solutions sont des heuristiques de template, les
                appeler « GTO » les surévalue. */}
            <span>{spot.strategySource==="solver"?"GTO":"Réf."} {heroFeedback.gtoFrequency}%</span>
            {/* L'ajustement exploitant est un ENCART SÉPARÉ, sans fréquence
                fabriquée : il dit ce qu'il observe et pourquoi. */}
            {heroFeedback.exploitAdjustment?.applies&&(
              <span title={heroFeedback.exploitAdjustment.justifications.map(j=>`${j.signal} ${j.valeur} (réf. ${j.reference}) → ${j.effet}`).join(" · ")}
                style={{color:"#FF8A3D"}}>
                ≈ {EXPLOIT_PANEL_LABEL} : {heroFeedback.exploitAdjustment.headline}
              </span>
            )}
          </>
        ):(
          <span>Solution masquée — révèle-la pour l’EV, les fréquences et la meilleure action.</span>
        )}
      </div>
    );
  }

  function handleHeroAct(i){
    if(answered!==null)return;
    if(timerRef.current)clearInterval(timerRef.current);
    const a=spot.acts[i];
    const isCorrect=i===spot.ok;
    /* ── LE MONTANT ENVOYÉ EST CELUI QUI EST AFFICHÉ (C4) ──────────────────
       `handleHeroAct` ne recevait qu'un index et transmettait `spot.acts[i]`
       tel quel ; le montant était ensuite DÉDUIT DU TEXTE du libellé par
       `explicitAmount()`. Le sélecteur ne pilotait donc rien. On envoie
       maintenant la résolution canonique : `raiseTo` pour une mise ou une
       relance (le total atteint), `additionalChips` pour un call (ce qui reste
       à payer) — exactement les grandeurs que `normalizeTrainerActionEvent`
       attend. */
    const res=resolvedActs[i]||null;
    const montantEnvoye=res?(res.sized?res.raiseTo:(res.family==="CALL"?res.additionalChips:0)):null;
    const actionJouee=res
      ?{...a,l:res.label,amountBb:montantEnvoye,committedAmount:undefined,displayAmount:undefined,
        raiseTo:res.sized?res.raiseTo:undefined,additionalChips:res.additionalChips,isAllIn:res.allIn}
      :a;
    const heroCommit=commitTableAction({
      playerId:"hero",position:spot.hpos,action:actionJouee,
      callAmount:res&&res.family==="CALL"?res.additionalChips:undefined,
      /* Le tapis passé au normaliseur est le MAXIMUM atteignable sur la street
         (engagement déjà posé + tapis restant) : c'est ce qui rend la détection
         d'all-in exacte au lieu de la comparer à la profondeur de départ. */
      stackOverride:sizeCtx.maxTo,
    });
    setHeroFeedback(trainerFeedbackFor(spot,i,trainerMode));
    vibrate(isCorrect?VIB.ok:VIB.err); // feedback haptique bonne/mauvaise réponse
    setAnswered(i);
    // §P0-A : macaron ✓/✗ TEMPORAIRE — visible ~1.7s puis fade. L'analyse détaillée
    // (EV, meilleure action, fréquences) reste dans le panneau droit.
    setShowSpotMacaron(true);
    schedAnim(()=>setShowSpotMacaron(false),1700);
    setTl(t=>[...t,{pos:spot.hpos,act:a.id,lbl:a.l,hero:true,amt:heroCommit.amountBb}]);
    onAnswer(isCorrect,i);
    if(!isCorrect){
      setErrorFlash(true);setErrorBtn(i);
      /* §2/§15 — EN MOSAÏQUE, PAS DE BANDEAU PAR-DESSUS LE FEUTRE.
         Le bandeau recouvrait le board et le pot de la table concernée, et il
         disait exactement ce que la pastille de verdict dit déjà, à un endroit
         fixe et pour les quatre tables. Résultat mesuré à l'écran : une table
         sur quatre présentait son résultat autrement que les trois autres —
         c'est ce qui casse la lecture périphérique. En 1T il n'y a rien à
         comparer et la place ne manque pas : le bandeau y reste. */
      /* Ni en mosaïque (le bandeau flottait sur le feutre d'UNE table sur
         quatre), ni au mobile : mesuré à l'écran, il y recouvre l'en-tête de
         l'application alors que le verdict — même mot, même EV perdue — est
         déjà affiché juste sous la table, en permanence. Il ne reste donc
         qu'en 1T de bureau, où il ne masque rien. */
      if(numTables===1&&!isMobile){
        setShowToast(showSol?`Sous-optimal — ${spot.acts[spot.ok].l} est la meilleure action ici`:"Sous-optimal — révèle la solution pour le détail GTO");
        setTimeout(()=>{setShowToast(null);},3200);
      }
      setTimeout(()=>{setErrorFlash(false);},600);
    }
    // Chip animation depuis hero si hero mise
    if(a.id!=="FOLD"&&a.id!=="CHECK"&&a.id!=="CHECK_BACK"){
      fireHeroChip(a.l);
      fireChip(a.l); // legacy centré aussi
    }
    if(a.id==="FOLD"){finishTable();return;}
    const forceFullAfterPreflopCall=/^pre/i.test(spot?.street||"")&&heroCommit.actionType==="CALL";
    const roundDecision=trainerRoundCloseDecision({
      spot,
      ctx:spotCtx,
      heroAction:a,
      autoFull:autoFull.current||forceFullAfterPreflopCall,
      playingFull,
    });
    if(roundDecision.closesRound){
      if(roundDecision.startFullHand)fullPending.current=true;
      finishTable();
      if(roundDecision.startFullHand)setTimeout(()=>startFullHand(),850);
      return;
    }
    triggerPhaseFlash();
    setPhase("villain_thinking");
    setActivePlayerId("villain");
    setThinking(true);
    const delay=villainThinkDelay(spot.vtype,a.id,trainerMode);
    // Révélation Villain via l'AnimationQueue (§62) : un temps de réflexion puis
    // le commit. Si l'utilisateur clique « Main suivante » pendant la réflexion,
    // le changement de spot appelle animQRef.cancel() → le commit est ignoré
    // (invalidé par la génération de la queue) : plus de tir sur la nouvelle main.
    const performVillain=()=>{
      const spr=handLedger.spr!=null?handLedger.spr:(seatRemainingStack(spot.hpos)/(currentPotRef.current||1.5));
      const boardLen=(spot.board||[]).length;
      let v=villainDecide(spot.street,a.id,spot.vtype,currentPotRef.current,trainerMode,platform,spr,seatRemainingStack(spot.vpos),spot.vpos,boardLen,field,
        {openTo:heroCommit.amountBb,callers:trainerExtraPlayers(spot).length,
         hand:spot.villainHand,board:spot.board||[]});
      // Mode Full Hand : si Hero a continué (open/raise, hors all-in), on GARANTIT
      // que la main va au flop — le Villain suit plutôt que fold/3bet/win. Le coup
      // complet est le but du mode ; sans ça il se résout trop souvent au préflop.
      if(autoFull.current&&!playingFull&&/^pre/i.test(spot.street||"")&&a.id!=="FOLD"&&a.id!=="ALLIN"&&v.action!=="CALL"&&v.action!=="CHECK"){
        v={action:"CALL",label:"Call",color:T.green};
      }
      const vilCommit=commitTableAction({playerId:"villain",position:spot.vpos,action:v,callAmount:v.action==="CALL"?aPayerPour(spot.vpos):undefined});
      setVact(v);setThinking(false);
      setTl(t=>[...t,{pos:spot.vpos,act:v.action,lbl:v.label,hero:false,amt:vilCommit.amountBb}]);
      if(v.action!=="FOLD"&&v.action!=="CHECK"&&v.action!=="WIN"){
        fireVilChip(v.label);
        fireChip(v.label);
      }
      if(v.action==="WIN"||v.action==="FOLD"||v.action==="CHECK"||v.action==="CALL"||a.id==="ALLIN"){
        // Main complète si Hero a continué et le vilain reste en jeu (call/check)
        const goFull=autoFull.current&&!playingFull&&a.id!=="FOLD"&&a.id!=="ALLIN"&&(v.action==="CALL"||v.action==="CHECK");
        if(goFull)fullPending.current=true;
        finishTable();
        if(goFull)setTimeout(()=>startFullHand(),1500);
      } else {
        triggerPhaseFlash();setPhase("hero_reply");setActivePlayerId("hero");
      }
    };
    animQRef.current.enqueue([
      {type:"VILLAIN_THINK",duration:delay},   // temps de réflexion (dots animés déjà affichés)
      {type:"VILLAIN_ACT",duration:0,perform:performVillain}, // commit — sauté si annulé (§63)
    ]);
  }

  function handleHeroReply(act){
    vibrate(VIB.tap);
    const replyLabel=act==="CALL"?"Call":act==="FOLD"?"Fold":"Raise";
    /* ── LA RÉPONSE D'HERO PASSE PAR LES MÊMES BORNES (C4/C7) ───────────────
       `Math.round(mise*2.5)` ne regardait ni le tapis d'Hero, ni ce qu'il avait
       déjà engagé, ni la relance minimale. On construit le contexte de sizing
       du moment et on borne — comme pour toute autre action. */
    const miseFace=roundBb(vact?.amount||0);
    const ctxReponse=sizingContext({
      street:spot.street,
      streetCommitted:{...streetContribRef.current,[spot.vpos]:Math.max(roundBb(streetContribRef.current?.[spot.vpos]||0),miseFace)},
      heroPos:spot.hpos,
      heroRemaining:seatRemainingStack(spot.hpos),
      potBefore:currentPotRef.current,
      toCall:Math.max(0,roundBb(miseFace-(streetContribRef.current?.[spot.hpos]||0))),
      opponentCapacity:handLedger.opponentCapacity,
    });
    const relance=clampRaiseTo(ctxReponse,Math.max(ctxReponse.minTo,roundStep(miseFace*2.5)));
    const replyAction={id:act,l:replyLabel,
      amount:act==="CALL"?ctxReponse.toCall:act==="RAISE"?relance.raiseTo:0,
      amountBb:act==="CALL"?ctxReponse.toCall:act==="RAISE"?relance.raiseTo:0};
    const replyCommit=commitTableAction({playerId:"hero",position:spot.hpos,action:replyAction,
      callAmount:act==="CALL"?ctxReponse.toCall:undefined,stackOverride:ctxReponse.maxTo});
    setHeroReply(act);
    setTl(t=>[...t,{pos:spot.hpos,act:act,lbl:replyLabel,hero:true,amt:replyCommit.amountBb}]);
    if(act!=="FOLD"&&act!=="CALL")fireHeroChip(act==="RAISE"?"Raise":"Bet");
    if(act==="FOLD"||act==="CALL"){
      // Hero call qui clôt le préflop → on enchaîne sur la main complète (Full Hand)
      const goFull=act==="CALL"&&!playingFull&&(autoFull.current||/^pre/i.test(spot?.street||""));
      if(goFull)fullPending.current=true;
      finishTable();
      if(goFull)setTimeout(()=>startFullHand(),1400);
      return;
    }
    // Hero a relancé → vilain répond une dernière fois avant fin de spot
    setThinking(true);triggerPhaseFlash();setPhase("villain_thinking");setActivePlayerId("villain");
    const delay=villainThinkDelay(spot.vtype,"RAISE",trainerMode);
    // Révélation via l'AnimationQueue (§62/63) : annulée si le spot change.
    animQRef.current.enqueue([
      {type:"VILLAIN_THINK",duration:delay},
      {type:"VILLAIN_ACT",duration:0,perform:()=>{
        const spr=handLedger.spr!=null?handLedger.spr:(seatRemainingStack(spot.hpos)/(currentPotRef.current||1.5));
        const v2=villainDecide(spot.street,"RAISE",spot.vtype,currentPotRef.current,trainerMode,platform,spr,seatRemainingStack(spot.vpos),spot.vpos,(spot.board||[]).length,field,
          {openTo:replyCommit.amountBb,callers:trainerExtraPlayers(spot).length,
           hand:spot.villainHand,board:spot.board||[]});
        const v2Commit=commitTableAction({playerId:"villain",position:spot.vpos,action:v2,callAmount:v2.action==="CALL"?aPayerPour(spot.vpos):undefined});
        setThinking(false);
        setTl(t=>[...t,{pos:spot.vpos,act:v2.action,lbl:v2.label,hero:false,amt:v2Commit.amountBb}]);
        if(v2.action!=="FOLD"&&v2.action!=="CHECK"&&v2.action!=="WIN"){
          fireVilChip(v2.label);fireChip(v2.label);
        }
        finishTable();
      }},
    ]);
  }

  function fhFireChip(lbl){fireChip(lbl);}

  /* ── MOTEUR DE MAIN COMPLÈTE (fullHandEngine) ──
     Le Héro joue TOUT le coup street par street contre le Villain, avec de vraies
     règles et un showdown réel (plus de résultat aléatoire). fhStateRef détient
     l'état autoritatif ; fhSync le projette vers les states de rendu. */
  function fhVillainPolicy(st,ctx){return defaultVillainPolicy(st,{...(ctx||{}),random:Math.random});}

  function fhSync(st){
    const prevStreet=fhStateRef.current?.street;
    const prevDone=!!fhStateRef.current?.done;
    /* Un tour se clôt soit par un changement de street, soit par la clôture de
       la river (pas de street suivante : seul `done` passe à vrai). Dans les
       deux cas, l'argent qui vient d'être engagé doit voler vers le pot. */
    const roundJustClosed=!!prevStreet&&(st.street!==prevStreet||(st.done&&!prevDone));
    // Capturé AVANT l'écrasement : `fhStateRef.current` porte encore
    // l'engagement de la street qui se clôt, jamais celui de la suivante.
    if(roundJustClosed){
      fhLastStreetContribRef.current={
        street:prevStreet,
        contrib:{...(fhStateRef.current?.seatContrib||fhStateRef.current?.contrib||{})},
      };
    }
    fhStateRef.current=st;
    if(roundJustClosed)setFhCollectGen(g=>g+1);
    // Cycle de feedback : à la nouvelle street, le badge de la street précédente
    // est nettoyé AVANT que la nouvelle carte s'installe (§ feedback temporaire).
    if(prevStreet&&st.street!==prevStreet){
      setFhFeedback(null);
      if(fhFeedbackTimer.current){clearTimeout(fhFeedbackTimer.current);fhFeedbackTimer.current=null;}
    }
    setFhBoardRef(st.board);
    /* §13 — LE POT AFFICHÉ VIENT DU MOTEUR, JAMAIS D'UN CALCUL LOCAL.
       `st.pot` est la comptabilité et vaut 0 dès que le coup est abattu ; c'est
       ce zéro qui peignait « POT 0bb » sous un bilan « Pot disputé 6bb ». Le
       moteur publie `potAffiche` pour cet usage précis (cf. fullHandEngine). */
    setFhPot(roundBb(st.potAffiche??st.pot));
    setFhStreet(st.street==="done"?(st.board.length>=5?"river":st.board.length>=4?"turn":"flop"):st.street);
    /* Le libellé d'un acteur n'est plus « Hero ou Villain » : au-delà de deux
       joueurs, un siège supplémentaire doit être nommé par SA position, sinon
       trois adversaires écrivent la même ligne d'historique. */
    setFhActs(st.history.map(h=>({street:h.street,actor:h.actor==="hero"?"Hero":(fhPosForId(h.actor)||"Villain"),action:h.action,amount:h.amount})));
    const lastVil=[...st.history].reverse().find(h=>h.actor!=="hero");
    if(st.done){
      fullPending.current=false;
      setFhPhase("done");
      /* ── UNE ÉGALITÉ N'EST PAS UNE VICTOIRE (C8) ────────────────────────
         Le moteur rend correctement `{winner:"split"}` ; le rendu écrivait
         `winner==="villain" ? "lose" : "win"`, donc le partage était porté au
         crédit du joueur. Les trois issues sont maintenant distinctes, et le
         résultat net en bb vient du ledger, pas d'une étiquette. */
      /* À plus de deux joueurs « gagné / perdu » ne se lit plus sur l'étiquette
         du vainqueur : c'est le résultat NET d'Hero qui tranche, et lui seul.
         Un partage de pot principal peut laisser Hero gagnant ou perdant selon
         le side pot — l'étiquette, elle, dirait « split » dans les deux cas. */
      const net=st.result.netBb?roundBb(st.result.netBb.hero):null;
      const gagne=st.result.winner==="hero"
        ||(st.result.winner==="split"&&(st.result.gagnants||[]).includes("hero"));
      setFhResult(net!=null?(net>0.001?"win":net<-0.001?"lose":"split"):(gagne?"win":"lose"));
      setFhNet(net);
      /* §14 — on projette la décision du moteur (qui abat) sur les POSITIONS,
         seul repère que connaît le rendu des sièges. Un coup gagné sur un fold
         rend `{}` : les dos de cartes restent, et c'est la règle du poker. */
      setFhRevealed(Object.keys(st.revealed||{}).length
        ?Object.fromEntries(Object.entries(st.revealed).map(([id,main])=>[fhPosForId(id)||id,main]))
        :null);
      setActivePlayerId(null);
    }else if(st.toAct==="hero"){
      const toCall=fhAmountToCall(st,"hero");
      setFhVilAct(lastVil&&toCall>0?{label:lastVil.action,amount:lastVil.amount,color:T.purple,pos:fhPosForId(lastVil.actor)}:null);
      setFhPhase(toCall>0?"hero_facing_bet":"hero");
      setActivePlayerId("hero");
    }else{
      /* L'adversaire qui réfléchit est celui dont c'est le tour — pas
         « le Vilain » par défaut. Son identifiant moteur EST sa position quand
         c'est un siège supplémentaire, ce qui allume le bon halo. */
      setFhPhase("villain_thinking");setActivePlayerId(st.toAct);
    }
    // §P0-C : remonte l'état Full Hand au parent (panneau droit : Street/Pot/SPR + analyse).
    const streetLabel=st.street==="done"?(st.board.length>=5?"River":st.board.length>=4?"Turn":"Flop"):(st.street.charAt(0).toUpperCase()+st.street.slice(1));
    onFhState&&onFhState({active:true,street:streetLabel,pot:roundBb(st.potAffiche??st.pot),heroStack:roundBb(st.heroStack),done:!!st.done});
  }

  /* Fait jouer l'ADVERSAIRE dont c'est le tour — pas « le Villain ». Le test
     était `st.toAct!=="villain"`, donc à trois joueurs la main se figeait dès
     qu'un siège supplémentaire devait parler : personne ne jouait, et Hero
     n'avait pas la main non plus. On avance tant que ce n'est pas au Héro. */
  function fhAdvanceVillain(){
    const st=fhStateRef.current;
    if(!st||st.done||!st.toAct||st.toAct==="hero")return;
    const acteur=st.toAct;
    setFhVilThink(true);setFhPhase("villain_thinking");setActivePlayerId(acteur);
    animQRef.current.enqueue([
      {type:"VILLAIN_THINK",duration:520+Math.random()*380},
      {type:"VILLAIN_ACT",duration:0,perform:()=>{
        setFhVilThink(false);
        const after=fhPlayVillain(fhStateRef.current,fhVillainPolicy);
        const dernier=[...after.history].reverse().find(h=>h.actor===acteur);
        if(dernier&&dernier.action!=="CHECK"&&dernier.action!=="FOLD"){fireVilChip(dernier.action);fireChip(dernier.action);}
        fhSync(after);
        fhAdvanceVillain(); // un adversaire peut reparler en premier sur la street suivante
      }},
    ]);
  }

  function startFullHand(){
    /* ── LE COUP COMPLET N'EST PLUS HEADS-UP PAR CONSTRUCTION (C8) ─────────
       Le moteur ne gérait qu'un tour d'enchères à deux : à trois joueurs
       encore en jeu il aurait fallu des side pots dans le DÉROULÉ, pas
       seulement à l'attribution. `potDistribution` savait les calculer, le
       moteur ne savait pas les jouer — donc la règle existait sans jamais
       être exercée, et le coup était refusé.

       `fullHandEngine` joue désormais N joueurs : paliers de contribution
       suivis pendant les enchères, relance complète qui rouvre la parole à
       tous, all-in incomplet qui ne la rouvre pour personne. Le refus qui
       subsiste (moins de deux joueurs, ou plus grand que la table) reste
       AFFICHÉ à l'écran, jamais subi en silence. */
    /* Qui est RÉELLEMENT dans le pot au moment où le coup complet démarre :
       Hero, le vilain désigné, et les éventuels suiveurs déclarés du spot. Un
       siège qui n'a pas encore parlé n'en fait PAS partie — le compter reviendrait
       à refuser presque tous les coups (mesuré : un « BTN vs open du CO » compte
       SB et BB comme vivants tant qu'ils n'ont pas parlé, donc 4 joueurs).

       Le ledger est lu par sa REF : cette fonction est appelée par un timer,
       donc depuis un rendu ANTÉRIEUR à la décision d'Hero. */
    const LG=handLedgerRef.current;
    const candidats=[...new Set([spot.hpos,spot.vpos,...trainerExtraPlayers(spot).map(p=>p.pos)])]
      .filter(p=>p&&!(LG.seats?.[p]||{}).folded);
    const heroHand=spot.hand||[];
    /* ── LE VILAIN GARDE LES CARTES QU'IL AVAIT AU PRÉFLOP (C12) ───────────
       Le coup complet lui en tirait de NOUVELLES : ses décisions préflop et
       postflop ne parlaient donc pas de la même main. On reprend celles du
       spot quand elles existent, et on distribue le board en les excluant. */
    const villHandSpot=Array.isArray(spot.villainHand)&&spot.villainHand.length===2?spot.villainHand:null;
    const fullBoard=genBoard([...heroHand,...(villHandSpot||[])]);    // 5 cartes (exclut Héro + Vilain)
    const villHand=villHandSpot||genBoard([...heroHand,...fullBoard]).slice(0,2);
    const profondeur=roundBb(LG.depthBb||parseFloat(spot.stack)||100);
    /* Cartes des sièges supplémentaires : tirées dans ce qui reste du paquet,
       jamais dupliquées. Un siège sans cartes ne peut ni décider, ni abattre. */
    const dejaVues=[...heroHand,...villHand,...fullBoard];
    const mains={[spot.hpos]:heroHand,[spot.vpos]:villHand};
    for(const p of candidats){
      if(mains[p])continue;
      const m=genBoard(dejaVues).slice(0,2);
      mains[p]=m;dejaVues.push(...m);
    }

    /* ══ LE TOUR D'ENCHÈRES PRÉFLOP DOIT ÊTRE CLOS AVANT LE FLOP (C12) ══════
       Un spot de squeeze pose un SUIVEUR au niveau de l'ouverture — « CO ouvre
       à 2.5, BTN suit, Hero squeeze à 12 » — et s'arrête là. Le BTN n'était
       jamais rappelé à parler. Le coup complet le faisait alors entrer au flop
       avec 2.5bb pendant que les deux autres y entraient à 12bb, ce qui
       produisait un side pot PARFAITEMENT CALCULÉ décrivant une situation
       impossible : au poker, le préflop se ferme quand tout le monde a égalé.
       Le palier était juste ; l'histoire était fausse.

       `resolveExtraCallers` fait parler ces sièges : ils complètent ou ils se
       couchent. Leur décision compare une ÉQUITÉ CALCULÉE à la cote du pot —
       heuristique, et nommée comme telle. Ils ne re-relancent pas : cela
       rouvrirait la parole à Hero, dont la décision est déjà notée
       (`EXTRA_CALLER_LIMITS` publie cette limite au lieu de la taire).

       La résolution est MÉMORISÉE par spot : « ↺ Rejouer » ne doit pas retirer
       une seconde décision à un siège qui a déjà parlé. */
    const niveau=roundBb(Math.max(
      roundBb(LG.seats?.[spot.hpos]?.total??0),
      roundBb(LG.seats?.[spot.vpos]?.total??0),
    ));
    const potAvant=roundBb(currentPotRef.current||spot.pot||15);
    let resolution=extrasResolvedRef.current;
    if(!resolution||resolution.spotId!==spot.id){
      const supp=trainerExtraPlayers(spot)
        .map(e=>e.pos)
        .filter(p=>p&&p!==spot.hpos&&p!==spot.vpos&&candidats.includes(p));
      const r=resolveExtraCallers({
        extras:supp,
        niveau,pot:potAvant,
        engagements:Object.fromEntries(supp.map(p=>[p,roundBb(LG.seats?.[p]?.total??0)])),
        tapis:Object.fromEntries(supp.map(p=>[p,roundBb(LG.seats?.[p]?.remaining??Math.max(0,profondeur-roundBb(LG.seats?.[p]?.total??0)))])),
        hands:Object.fromEntries(supp.map(p=>[p,mains[p]])),
        vpips:Object.fromEntries(trainerExtraPlayers(spot).map(e=>[e.pos,trainerProfileVpip(e.type||e.profile)])),
        raiserPct:niveau>=roundBb((spot.toCall||0)+2)?SQUEEZE_RANGE_PCT:OPEN_RANGE_PCT,
      });
      resolution={spotId:spot.id,...r,niveau};
      extrasResolvedRef.current=resolution;
    }
    /* Le pot du flop inclut ce que les suiveurs viennent de payer. Les jetons
       de ceux qui se couchent RESTENT au pot : c'est de l'argent mort, et le
       moteur sait le verser au gagnant du pot principal. */
    const startPot=roundBb(potAvant+resolution.totalPaye);
    currentPotRef.current=startPot;
    const encoreEnJeu=candidats.filter(p=>!resolution.couches.includes(p));
    const support=potDistributionSupport({players:encoreEnJeu,engine:"fullHand"});
    if(!support.supported){
      setFhUnsupported({raison:support.reason,joueurs:encoreEnJeu});
      finishTable();
      return;
    }
    setFhUnsupported(null);
    /* ── ORDRE DE PAROLE POSTFLOP, POUR N SIÈGES ───────────────────────────
       `trainerPostflopFirstActor` ne comparait que deux positions. L'ordre
       postflop réel est celui de la table : SB parle en premier, le bouton en
       dernier. On classe TOUS les joueurs encore en jeu, et le premier de la
       liste ouvre — ce qui redonne exactement l'ancien résultat à deux. */
    const ordre=[...encoreEnJeu].sort((a,b)=>TRAINER_POSTFLOP_ORDER.indexOf(a)-TRAINER_POSTFLOP_ORDER.indexOf(b));
    /* Identifiants moteur : `hero` et `villain` restent nommés ainsi (tout le
       rendu et les tests les lisent sous ce nom) ; un siège supplémentaire
       porte sa POSITION comme identifiant. La correspondance est mémorisée
       pour que le rendu sache à quel siège appartient chaque engagement. */
    const idDe=p=>p===spot.hpos?"hero":p===spot.vpos?"villain":p;
    const seats=ordre.map(idDe);
    fhSeatMapRef.current={
      byPos:Object.fromEntries(ordre.map(p=>[p,idDe(p)])),
      byId:Object.fromEntries(ordre.map(p=>[idDe(p),p])),
      ordre,
    };
    /* ── LES ENGAGEMENTS PRÉFLOP QUITTENT LES TAPIS (C3) ────────────────────
       Ici était écrit `heroStack:stackBb, villStack:stackBb` avec `stackBb` =
       profondeur de DÉPART, pendant que `startPot` contenait déjà les
       engagements préflop. Mesuré : deux joueurs à 20bb arrivaient au flop
       avec pot 8 + 20 + 20 = 48bb — 8bb créés à partir de rien.

       Le ledger connaît les tapis restants et les engagements de chacun : on
       les lui demande au lieu de les réinitialiser.

       Un suiveur qui vient de compléter entre au flop avec son engagement
       RELEVÉ au niveau et son tapis débité d'autant : la décision qu'on vient
       de lui faire prendre doit coûter des jetons, sinon elle est décorative. */
    const paiement=Object.fromEntries(resolution.decisions.map(d=>[d.pos,roundBb(d.aPayer)]));
    const players=ordre.map(p=>{
      const l=LG.seats?.[p];
      const paye=roundBb(paiement[p]||0);
      const engage=roundBb(roundBb(l?.total??0)+paye);
      const restant=roundBb(Math.max(0,roundBb(l?.remaining??Math.max(0,profondeur-engage))-paye));
      return {id:idDe(p),hand:mains[p]||[],stack:restant,committedBefore:engage};
    });
    const st=createFullHand({
      players,seats,fullBoard,startPot,
      firstToAct:seats[0],
    });
    /* La décision d'un suiveur doit se VOIR : sans ligne au journal, le siège
       se coucherait ou compléterait sans que rien ne l'explique à l'écran, et
       le badge Fold n'apparaîtrait pas. Les états sont posés dans le même bloc
       que `setPlayingFull` : React les regroupe, donc aucun rendu intermédiaire
       ne montre un journal enrichi avec un pot qui ne l'est pas encore. */
    if(resolution.decisions.length){
      setHandLog(h=>[...h,...resolution.decisions
        .filter(d=>d.aPayer>0||d.action==="FOLD")
        .map(d=>({
          street:spot.street,player:"Villain",position:d.pos,
          actionType:d.action,
          amountBb:roundBb(d.aPayer),
          displayAmount:roundBb(d.aPayer),
          committedAmount:roundBb(d.aPayer),
          totalStreetContributionAfterAction:roundBb(d.to),
          amountToCallBeforeAction:roundBb(niveau-roundBb(LG.seats?.[d.pos]?.total??0)),
          resultingPot:startPot,potAfterAction:startPot,
          isAllIn:!!d.allIn,
          displayLabel:d.action==="FOLD"?"Fold":`Call ${fmtNum(roundBb(d.aPayer),1)}bb`,
          provenance:EXTRA_CALLER_LIMITS.provenance,
          raison:d.raison,
          timestamp:new Date().toISOString(),
        }))]);
    }
    setPlayingFull(true);setFhVilAct(null);setFhResult(null);setFhNet(null);setFhRevealed(null);
    setFhFeedback(null);setFhReport([]); // reset feedback/rapport de la main précédente
    if(fhFeedbackTimer.current){clearTimeout(fhFeedbackTimer.current);fhFeedbackTimer.current=null;}
    fhStateRef.current=null; // force le prochain fhSync à ne pas croire à un changement de street
    fhSync(st);
    fhAdvanceVillain(); // si l'OOP est le Villain, il ouvre l'action
  }

  /* Héro agit quand rien à payer : CHECK · Bet ½ (BET) · PSB (bouton "RAISE") · FOLD. */
  /* Évalue la décision Héro de la street courante (§60) et affiche un feedback
     TEMPORAIRE (badge + EV estimée) qui se fade après ~1.6s, plus une ligne au
     rapport pour le bilan final. `actionType` = action normalisée pour l'estimation. */
  function fhEvaluate(st,actionType,facingBet){
    if(!st)return;
    const ev=evaluatePostflopDecision({heroHand:st.heroHand,board:st.board,street:st.street,pot:st.pot,facingBet,actionType});
    const fb={...ev,id:Date.now()+Math.random()};
    setFhFeedback(fb);
    setFhReport(r=>[...r,{street:st.street,action:ev.action,best:ev.bestAction,quality:ev.quality,evDelta:ev.evDelta,correct:ev.correct,note:ev.note}]);
    if(fhFeedbackTimer.current)clearTimeout(fhFeedbackTimer.current);
    fhFeedbackTimer.current=setTimeout(()=>{setFhFeedback(f=>(f&&f.id===fb.id)?null:f);fhFeedbackTimer.current=null;},1600);
    return ev;
  }

  /* ── Lot 4 bis · coup complet ───────────────────────────────────────────
     En Full Hand, l'avancement EST automatique : dès qu'Hero agit, le Villain
     joue et la street suivante s'ouvre. C'est donc ici — et pas au niveau du
     spot isolé — que la pause a un effet visible.

     Deux précautions :
     ① la décision est d'abord APPLIQUÉE et évaluée (le joueur doit voir son
        verdict et le pot à jour) ; seule la SUITE est retenue ;
     ② la continuation est gardée dans une ref et rejouée au « Continuer ». On ne
        rejoue pas l'action : on reprend le fil là où il s'est arrêté.
     Chaque street porte son propre `decisionId`, donc flop, turn et river
     peuvent mettre en pause à tour de rôle sur la même main. */
  const fhResumeRef=useRef(null);
  function fhAfterHeroDecision(ev,street,suite){
    const misEnPause=onPauseRequest?onPauseRequest({
      verdictClass:classFromPostflopQuality(ev&&ev.quality),
      decision:pauseDecisionId({street}),
      chosen:(ev&&ev.action)||null,
      best:(ev&&ev.bestAction)||null,
      evDiff:(ev&&typeof ev.evDelta==="number")?roundBb(ev.evDelta):null,
      provenance:"heuristic-postflop",
      fullHand:true,
    }):false;
    if(misEnPause){fhResumeRef.current=suite;return;}
    suite();
  }
  /* Reprise : le fil retenu repart UNE fois, puis la ref est vidée — un second
     « Continuer » ne doit pas faire jouer le Villain deux fois. */
  useEffect(()=>{
    if(pausedNow)return;
    const suite=fhResumeRef.current;
    if(!suite)return;
    fhResumeRef.current=null;
    suite();
  },[pausedNow]);

  /* ── LE BOUTON ANNONCE CE QUE LE MOTEUR ENGAGE (C4/C8) ──────────────────
     « Bet ½ » affichait `fmt(fhPot*.5|0)` — `|0` TRONQUE à l'entier — pendant
     que le moteur engageait `roundBb(pot*0.5)`, arrondi au demi-blind : pot
     7bb ⇒ bouton « 3bb », mise réelle 3.5bb. Une seule fonction produit
     maintenant les deux, et chaque montant est borné par les règles du moteur
     (minimum légal et tapis) AVANT d'être affiché. */
  function fhHeroAmounts(){
    const st=fhStateRef.current;
    if(!st||st.done)return null;
    const b=fhRaiseBounds(st,"hero");
    const borne=v=>Math.min(Math.max(roundStep(v),b.minTo),b.maxTo);
    const aPayer=Math.min(fhAmountToCall(st,"hero"),fhStackOf(st,"hero"));
    return {
      bounds:b,
      demiPot:borne(st.pot*0.5),
      pot:borne(st.pot),
      /* La relance se calcule sur la mise AFFRONTÉE, pas sur celle du vilain
         désigné : à trois joueurs, l'agresseur peut être un autre siège et
         `contrib.villain` vaudrait alors 0. */
      raiseTo:borne(Math.max(b.minTo,Math.max(...Object.values(st.seatContrib||{villain:st.contrib.villain||0}),0)*2.5)),
      aPayer:roundStep(aPayer),
      callAllIn:aPayer>=fhStackOf(st,"hero")-0.001&&fhStackOf(st,"hero")>0,
      peutRelancer:fhLegalActions(st,"hero").some(a=>a.type==="RAISE"),
    };
  }

  function fhHeroAct(ui,montant=null){
    const st=fhStateRef.current; if(!st||st.done||st.toAct!=="hero")return;
    vibrate(VIB.tap);
    const m=fhHeroAmounts();
    let action;
    if(ui==="FOLD")action={type:"FOLD"};
    else if(ui==="CHECK")action={type:"CHECK"};
    else if(ui==="BET")action={type:"BET",amount:montant!=null?montant:(m?m.demiPot:st.minBet)};
    else action={type:"BET",amount:montant!=null?montant:(m?m.pot:st.minBet)}; // bouton "PSB"
    const ev=fhEvaluate(st,ui==="RAISE"?"BET":ui,false); // PSB = BET pot ; évalue AVANT d'appliquer
    if(ui!=="CHECK"&&ui!=="FOLD")fhFireChip(ui==="BET"?"Bet ½":"Bet PSB");
    const after=fhApplyAction(st,"hero",action);
    fhSync(after);
    fhAfterHeroDecision(ev,st.street,()=>fhAdvanceVillain());
  }

  /* Héro répond à une mise Villain : FOLD · CALL · RAISE. */
  function fhHeroFaceBet(ui,montant=null){
    const st=fhStateRef.current; if(!st||st.done||st.toAct!=="hero")return;
    vibrate(VIB.tap);
    const m=fhHeroAmounts();
    let action;
    if(ui==="FOLD")action={type:"FOLD"};
    else if(ui==="CALL")action={type:"CALL"};
    else action={type:"RAISE",amount:montant!=null?montant:(m?m.raiseTo:undefined)};
    const ev=fhEvaluate(st,ui,true); // face à une mise
    if(ui!=="FOLD")fhFireChip(ui==="CALL"?"Call":"Raise");
    const after=fhApplyAction(st,"hero",action);
    fhSync(after);
    fhAfterHeroDecision(ev,st.street,()=>fhAdvanceVillain());
  }

  // Haptique fin de main complète (victoire/défaite)
  useEffect(()=>{if(fhResult)vibrate(fhResult==="win"?VIB.win:fhResult==="split"?VIB.tap:VIB.err);},[fhResult]);

  // ── Raccourcis clavier (rythme drill type GTO Wizard) — 1 table uniquement ──
  // F=Fold · C=Call/Check · B=Bet · R=Raise · A=All-in · Entrée=Spot suivant.
  // N'agit QUE si c'est à Hero de jouer ET que l'action existe dans le contexte
  // courant (sinon ignoré). En multi-table on n'attache aucun listener (sinon une
  // touche jouerait sur toutes les tables à la fois). Ref pour éviter les closures périmées.
  const keyHandlerRef=useRef(null);
  keyHandlerRef.current=(e)=>{
    const tag=(e.target?.tagName||"").toUpperCase();
    if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT"||e.target?.isContentEditable)return;
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
    const fire=(fn,arg)=>{e.preventDefault();fn&&fn(arg);};
    // Entrée → spot suivant (après une décision)
    if(e.key==="Enter"){
      if(!playingFull&&answered!==null){fire(callNext);}
      return;
    }
    // ── Raccourcis F1–F4 : positionnels sur les actions du spot (table active) ──
    const fk={F1:0,F2:1,F3:2,F4:3}[e.key];
    if(fk!==undefined){
      if(!playingFull&&phase==="hero_reply"&&vact){
        return fire(handleHeroReply,["FOLD","CALL","RAISE","RAISE"][fk]);
      }
      if(!playingFull&&phase==="hero"&&answered===null&&Array.isArray(spot?.acts)&&spot.acts[fk]){
        return fire(handleHeroAct,fk);
      }
      return;
    }
    const k=(e.key||"").toLowerCase();
    if(!["f","c","b","r","a"].includes(k))return;
    // ── Mode main complète (Full Hand) ──
    if(playingFull){
      if(fhPhase==="hero"){
        if(k==="f")return fire(fhHeroAct,"FOLD");
        if(k==="c")return fire(fhHeroAct,"CHECK");
        if(k==="b")return fire(fhHeroAct,"BET");
        if(k==="r")return fire(fhHeroAct,"RAISE");
      }else if(fhPhase==="hero_facing_bet"){
        if(k==="f")return fire(fhHeroFaceBet,"FOLD");
        if(k==="c")return fire(fhHeroFaceBet,"CALL");
        if(k==="r"||k==="b")return fire(fhHeroFaceBet,"RAISE");
      }
      return;
    }
    // ── Réponse à une mise du vilain (Fold/Call/Raise) ──
    if(phase==="hero_reply"&&vact){
      if(k==="f")return fire(handleHeroReply,"FOLD");
      if(k==="c")return fire(handleHeroReply,"CALL");
      if(k==="r"||k==="b"||k==="a")return fire(handleHeroReply,"RAISE");
      return;
    }
    // ── Décision initiale Hero : on mappe la touche vers l'action RÉELLEMENT disponible ──
    if(phase==="hero"&&answered===null&&Array.isArray(spot?.acts)){
      const wanted=k==="f"?["FOLD"]:k==="c"?["CALL","CHECK"]:k==="b"?["BET"]:k==="r"?["RAISE","3BET","4BET","5BET"]:["ALLIN"];
      const idx=spot.acts.findIndex(a=>wanted.includes(trainerActionType(a)));
      if(idx>=0)return fire(handleHeroAct,idx);
    }
  };
  useEffect(()=>{
    // 1T : toujours. Multi-table : seule la table ACTIVE écoute (raccourcis F1–F4).
    if(numTables!==1&&!isActive)return;
    const h=(e)=>keyHandlerRef.current&&keyHandlerRef.current(e);
    window.addEventListener("keydown",h);
    return()=>window.removeEventListener("keydown",h);
  },[numTables,isActive]);

  // ── Spot impossible : la main s'arrête, message clair, passage automatique ──
  if(spotImpossible){
    return(
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"100%",gap:12,background:"radial-gradient(ellipse at 50% 40%,#0B1430 0%,#020810 100%)",padding:24,textAlign:"center"}}>
        <div style={{fontSize:34}}>⚠</div>
        <div style={{fontFamily:T.brand,fontWeight:900,fontSize:16,color:T.amber,letterSpacing:".04em"}}>Spot incohérent ignoré</div>
        <div style={{fontFamily:T.stats,fontSize:11,color:T.text3,maxWidth:340,lineHeight:1.5}}>
          Cette situation ne pouvait pas se produire (action précédente manquante ou sizing incohérent). PokerForge la passe automatiquement et charge la main suivante.
        </div>
        <button className="gto-next-btn" style={{padding:"9px 18px",fontSize:12}} disabled={nextBusy} onClick={()=>{skipRef.current=true;callNext();}}>{nextLabel} ▶</button>
      </div>
    );
  }

  const is1T=numTables===1;
  // Board size augmente si sidebar repliée (1T) ou taille normale multi
  // ── Config d'affichage par nombre de tables ──
  // potFntB = pot font when board visible | potFnt = pot font preflop (no board)
  // heroCard = taille cartes hero sur le siège | vilCard = taille dos villain
  // board: 1T=2xl(76px) / 2T=xl(60px,+25%) / 3T=lg(48px,+41%) / 4T=md(34px,+42%)
  // heroCard: 1T=3xl / 2T=md(+42% vs sm) / 3T=sm(+26% vs xs) / 4T=smp(28px,+47% vs xs)
  const TRAINING_LAYOUT={
    1:{pb:"unused",    board:BOARD_CARD_SIZE_BY_TABLES[1], boardGap:8, seat:68, fpos:13,  fstk:12,  actFnt:15, actPad:"15px 12px 13px", heroCard:HERO_CARD_SIZE_BY_TABLES[1], vilCard:VILLAIN_CARD_SIZE_BY_TABLES[1],  cardSize:"xs", dbtnSz:22, compact:false, potFntB:14, potFnt:18},
    2:{pb:MT_TABLE_PB, board:BOARD_CARD_SIZE_BY_TABLES[2],  boardGap:5, seat:48, fpos:10.5, fstk:9.5, actFnt:13, actPad:"12px 10px 10px", heroCard:HERO_CARD_SIZE_BY_TABLES[2], vilCard:VILLAIN_CARD_SIZE_BY_TABLES[2],  cardSize:"sm", dbtnSz:17, compact:false, potFntB:13, potFnt:15},
    3:{pb:MT_TABLE_PB, board:BOARD_CARD_SIZE_BY_TABLES[3],  boardGap:3, seat:38, fpos:8,    fstk:7,   actFnt:11, actPad:"9px 7px 8px",   heroCard:HERO_CARD_SIZE_BY_TABLES[3], vilCard:VILLAIN_CARD_SIZE_BY_TABLES[3],  cardSize:"xs", dbtnSz:13, compact:true,  potFntB:12, potFnt:13},
    4:{pb:MT_TABLE_PB, board:BOARD_CARD_SIZE_BY_TABLES[4],  boardGap:3, seat:30, fpos:7,    fstk:6,   actFnt:10, actPad:"8px 6px 7px",   heroCard:HERO_CARD_SIZE_BY_TABLES[4], vilCard:VILLAIN_CARD_SIZE_BY_TABLES[4],  cardSize:"xs", dbtnSz:10, compact:true,  potFntB:12, potFnt:13},
  };
  const baseCfg=TRAINING_LAYOUT[numTables]||TRAINING_LAYOUT[2];
  const cfg=isMobile&&numTables>1
    ?{
      ...baseCfg,
      board:numTables===2?"lg":numTables===3?"md":"sm",
      boardGap:numTables===2?4:3,
      seat:numTables===2?40:numTables===3?32:26,
      fpos:numTables===2?9.5:numTables===3?7.5:6.5,
      fstk:numTables===2?8.5:numTables===3?6.8:6,
      heroCard:numTables===2?"md":numTables===3?"smp":"sm",
      vilCard:"xs",
      dbtnSz:numTables===2?15:12,
      compact:true,
      potFntB:numTables===2?11:10,
      potFnt:numTables===2?13:12,
    }
    :baseCfg;
  // 1T : layout HERO-CENTRIC dynamique (nb de joueurs = spot.nplayers, héros en bas).
  // Multi-tables (2T/3T/4T) : layout statique historique (inchangé pour l'instant).
  // HERO-CENTRIC dynamique : d'abord scopé au 1T MOBILE (desktop/multi-tables inchangés pour l'instant).
  // HERO-CENTRIC dynamique : le nb de joueurs (spot.nplayers) pilote réellement
  // les sièges. Actif sur : 1T (web + mobile) ET tout le WEB multi (2T/3T/4T).
  // Le MOBILE multi reste statique (hors périmètre : mobile = 1T uniquement).
  const heroCentric=numTables===1||!isMobile;
  const seatOrder=(heroCentric&&spot?.nplayers&&POSITIONS_BY_SIZE[spot.nplayers])?POSITIONS_BY_SIZE[spot.nplayers]:TRAINING_SEAT_ORDER;
  const trainingLayout=useMemo(()=>{
    if(!heroCentric)return getTrainingLayout(numTables,isMobile);
    // Sièges = rings hero-centric (% du conteneur → même source pour 1T et multi web) ;
    // géométrie du feutre = celle du mode courant (le multi a un feutre plus plat).
    const cfgVizBase=isMobile?TRAINER_VISUAL_1T_MOBILE
      :numTables===1?TRAINER_VISUAL_1T
      :numTables===2?TRAINER_VISUAL_2T
      :numTables===3?TRAINER_VISUAL_3T
      :TRAINER_VISUAL_4T;
    const positions=(spot?.nplayers&&POSITIONS_BY_SIZE[spot.nplayers])?POSITIONS_BY_SIZE[spot.nplayers]:POSITIONS_BY_SIZE[6];
    // Géométrie STANDARD (feutre étroit) : 1T WEB uniquement. En multi le
    // conteneur de chaque table est déjà petit → on garde la géométrie multi
    // (TRAINER_VISUAL_2T/3T/4T, plus large, qui remplit le conteneur) sinon
    // l'anneau devient minuscule et les avatars se chevauchent. Les sièges
    // restent calculés sur l'ellipse de CETTE géométrie (répartis, sur l'anneau).
    const geoByCount=(!isMobile&&numTables===1)?WEB_GEOMETRY_BY_COUNT[positions.length]:null;
    // anchorOverrides FORCÉ VIDE : les configs desktop (TRAINER_VISUAL_1T..4T)
    // portent des ancres SB/BB/dealer/mises CODÉES EN DUR pour le layout STATIQUE
    // à 6 sièges. En hero-centric dynamique, SB/BB ne sont plus à ces places →
    // les blinds/mises doivent être DÉRIVÉES du siège réel (pointTowardCenter),
    // pas prises dans ces overrides. Le mobile a toujours anchorOverrides:{}, d'où
    // ses blinds correctes ; on aligne le web dessus.
    const cfgViz={...cfgVizBase,...(geoByCount?{tableGeometry:geoByCount}:{}),anchorOverrides:{}};
    // "table" = vue canonique (Hero à sa position) ; "hero" = hero-centric (bas-centre).
    const canonical=heroLayout==="table";
    // Structures dont les sièges sont calculés sur l'anneau (ex. 7-max) — web only.
    const ellipseBase=(!isMobile&&!canonical)?WEB_ELLIPSE_BY_COUNT[positions.length]:null;
    // MULTI : le feutre de chaque table est plat → les sièges du haut, posés sur
    // l'ellipse, plongeaient leur plaque sur le pot (chevauchement 15-20px). On
    // remonte les sièges vers le rail (ringFactorY plus haut) : ça dégage le centre
    // (pot/board) ET rapproche les joueurs de l'anneau doré comme demandé (§2).
    /* MULTI : le HERO retrouve le rayon de tout le monde.
       `heroDrop` (0.665) existait parce que le siège était ancré par une fraction
       de la hauteur de son BLOC : celui du Hero est le plus haut de la table
       (cartes ouvertes grand format + plaque), il fallait donc le rentrer pour
       qu'il ne déborde pas. Depuis que l'ancrage se fait par le CENTRE DE
       L'AVATAR, cette compensation n'a plus d'objet — et elle devenait nuisible :
       elle laissait le Hero à ρ=0.665 quand ses voisins étaient à 0.93, soit
       visiblement « enfoncé dans le tapis », exactement le défaut du §1.
       On l'aligne donc sur `ringFactorY` : TOUS les avatars, Hero compris, sont
       sur l'anneau doré, quelle que soit la position du Hero (§12). */
    const ellipse=(ellipseBase&&numTables>=2)
      ?(()=>{const ry=Math.min(0.96,(ellipseBase.ringFactorY??0.84)+0.06);
             return {...ellipseBase,ringFactorY:ry,heroDrop:ry};})()
      :ellipseBase;
    const seats=computeHeroCentricSeats(positions,spot?.hpos,cfgViz.tableGeometry,{web:!isMobile,canonical,ellipse});
    const layout=createTrainingTableLayout(isMobile?"1T-mobile-dyn":`${numTables}T-web-dyn`,seats,cfgViz);
    // P1 (mission premium) : ZONE POT ≠ ZONE MISES. Les mises des sièges du HAUT
    // sont déportées en diagonale (jamais sur la colonne centrale x50 où vivent
    // le pot et la plaque) → plus aucun chevauchement pot/mise/board.
    Object.entries(layout.seatAnchors).forEach(([p,a])=>{
      const st=seats[p]; if(!st||st.y>22)return;
      const bx=st.x<=40?st.x+9:st.x>=60?st.x-9:st.x+14;
      const bpt={x:bx,y:st.y+16};
      a.betAnchor={...bpt};a.preflopBetAnchor={...bpt};a.postflopBetAnchor={...bpt};
      a.blindAnchor={x:bx,y:st.y+14};
      a.actionLabelAnchor={x:bx+4,y:st.y+22};
    });
    return layout;
  },[heroCentric,numTables,isMobile,spot?.nplayers,spot?.hpos,heroLayout]);
  // Mobile portrait : le board doit tenir dans ~360px → taille selon nb de cartes
  const boardCount=playingFull?fhVisBoard.length:(spot.board||[]).length;
  const hasVisibleBoard=boardCount>0;
  /* ── CENTRE DE LA TABLE ET TAILLE DE LA ZONE (§5) ────────────────────────
     La direction « vers le centre » d'un siège se calcule contre le centre du
     FEUTRE, pas contre celui du pot : le pot se déplace d'une street à l'autre
     (préflop il est plus bas, postflop il remonte au-dessus du board), et une
     grappe de siège qui pivoterait au changement de street serait illisible.
     Le feutre, lui, ne bouge pas.

     La taille de la zone en PIXELS est indispensable : un vecteur unitaire
     exprimé en pourcentages d'un conteneur non carré ne pointe pas là où on
     croit (piège déjà documenté dans trainerTableGeometry). */
  const feltCentrePct=useMemo(()=>{
    const g=trainingLayout.tableGeometry||{};
    return {x:((g.left||0)+(100-(g.right||0)))/2,y:((g.top||0)+(100-(g.bottom||0)))/2};
  },[trainingLayout.tableGeometry]);
  /* Largeur du FEUTRE en px — la grandeur à laquelle se rapportent les objets
     qu'on pose dessus (§22/§23 : des ratios, pas des pixels). */
  const feltWidthPx=useMemo(()=>{
    const g=trainingLayout.tableGeometry||{};
    const w=ringGeom?.areaW>0?ringGeom.areaW:0;
    return w>0?w*(100-(g.left||0)-(g.right||0))/100:0;
  },[ringGeom?.areaW,trainingLayout.tableGeometry]);
  /* Taille PEINTE du médaillon, telle qu'elle sera rendue. La géométrie doit
     décrire le même objet que le rendu : c'est le sens de §7/§23, et l'écart
     entre les deux se paie en mises repoussées vers le pot. En mosaïque le
     médaillon suit encore son jeton de densité, donc on ne passe rien. */
  const avatarPaintedPx=useMemo(()=>numTables===1?trainerAvatarPaintedPx({feltW:feltWidthPx}):0,[numTables,feltWidthPx]);
  const avatarHeroPaintedPx=useMemo(()=>numTables===1?trainerAvatarPaintedPx({feltW:feltWidthPx,hero:true}):0,[numTables,feltWidthPx]);
  const seatAreaPx=useMemo(()=>({
    w:ringGeom?.areaW>0?ringGeom.areaW:800,
    h:ringGeom?.areaH>0?ringGeom.areaH:800/trainerZoneAspect(numTables,trainingLayout.tableGeometry),
  }),[ringGeom?.areaW,ringGeom?.areaH,numTables,trainingLayout.tableGeometry]);
  /* Ancres du CENTRE — resolues une seule fois : le pot et le board sont peints
     ici, et la geometrie des mises vise exactement le meme point. Le couloir est
     calcule a partir du bloc du siege haut et de celui du Hero (cf.
     trainerCentreLayout) ; les tables historiques ne servent plus que de repli
     au tout premier rendu, avant la premiere mesure. */
  const centreAnchors=trainerCentreAnchorsFelt({
    seats:trainingLayout.seats,heroPos:spot?.hpos,numTables,hasBoard:hasVisibleBoard,
    ringGeom,geometry:trainingLayout.tableGeometry,isMobile,seatCount:seatOrder.length,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx,
    potYByCount:WEB_POT_Y_BY_COUNT,potYPreflopByCount:WEB_POT_Y_PREFLOP_BY_COUNT,boardYByCount:WEB_BOARD_Y_BY_COUNT,
  });
  /* Couloir libre entre le siège du haut et le Hero. Il ne dépend que des
     sièges, donc il se calcule AVANT le board — et c est lui qui borne la
     taille du board (§21). */
  const corridorPx=useMemo(()=>trainerCorridorPx({
    seats:trainingLayout.seats,heroPos:spot?.hpos,numTables,ringGeom,
    geometry:trainingLayout.tableGeometry,tight:tightViewport,
    avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx,
  }),[trainingLayout,spot?.hpos,numTables,ringGeom,tightViewport,avatarPaintedPx,avatarHeroPaintedPx]);
  /* ── BANDE CENTRALE DE RÉFÉRENCE POUR LE CHOIX DES AXES (§26) ────────────
     On la calcule TOUJOURS avec un board, même au préflop. Sinon l'axe d'un
     siège de flanc changerait à l'arrivée du flop — ses cartes sauteraient
     d'à-côté de lui à au-dessus de lui en pleine main. Une disposition de
     table se décide pour le COUP, pas pour la street. */
  const centreExclusion=useMemo(()=>trainerCentralExclusionZone({
    seats:trainingLayout.seats,heroPos:spot?.hpos,numTables,hasBoard:true,
    ringGeom,geometry:trainingLayout.tableGeometry,isMobile,seatCount:seatOrder.length,tight:tightViewport,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx,
    potYByCount:WEB_POT_Y_BY_COUNT,potYPreflopByCount:WEB_POT_Y_PREFLOP_BY_COUNT,boardYByCount:WEB_BOARD_Y_BY_COUNT,
  }),[trainingLayout,spot?.hpos,numTables,ringGeom,isMobile,seatOrder.length,tightViewport]);
  /* Encombrement de la PAIRE de cartes d'un siège, dérivé du même bloc que la
     zone de sécurité du joueur (trainerSeatBlockPx) : une seule description du
     siège sert au placement des marqueurs ET au choix de l'axe. */
  const seatCardsPx=useCallback(hero=>{
    const b=trainerSeatBlockPx(numTables,{hero,opts:{tight:tightViewport}});
    const z=density.seatZoom||1;
    const r=(density.avatarSize||40)/2*z, g=(density.seatGap||2)*z;
    return {w:2*b.halfW,h:Math.max(10,b.towardPot-r-g)};
  },[numTables,tightViewport,density]);
  const oneTableBoardSize=TRAINER_VISUAL_CONFIG.boardSize?.oneTable||"1t-hero";
  const boardSize=numTables===1?(isMobile?(boardCount>=5?"md":"lg"):oneTableBoardSize):cfg.board;
  const boardGap=numTables===1?(isMobile?(boardCount>=5?3:4):(boardCount>=5?5:6)):cfg.boardGap;
  const heroCardSize1T=isMobile?"1t-hero-mobile":"1t-hero";
  const villainCardSize1T=isMobile?"xs":"1t-villain-back";
  const visualStreet=playingFull?fhStreet:(spot.street||"Preflop");
  const isVisualPreflop=/^pre/i.test(visualStreet);
  const postedBlinds={SB:TRAINER_BLINDS.SB,BB:TRAINER_BLINDS.BB};
  const showStaticBlindMarkers=isVisualPreflop&&!playingFull;
  /* UN SEUL TAS PAR JOUEUR. La blinde postée n'est pas un jeton à part : c'est le
     début de l'engagement du joueur sur la street. Un SB qui ouvre à 2.5bb a 2.5bb
     devant lui, pas « 0.5bb + 2.5bb ». Le rendu montrait pourtant les deux, ce qui
     doublait le montant à l'œil et — depuis que l'anneau place les deux tas au même
     point — les superposait. On masque donc la blinde dès que le siège affiche son
     engagement. */
  /* ── UNE SEULE RÉPONSE À « QUE MONTRE CE SIÈGE ? » (§3/§25/§37) ───────────
     `seatShowsChips` répondait par des CONDITIONS (« est-ce le siège qu'on
     affronte ? », « Hero a-t-il répondu ? ») pendant que le rendu, lui,
     calculait un MONTANT avec d'autres conditions. Les deux divergeaient : le
     marqueur de blinde s'effaçait pour un siège qui, finalement, ne peignait
     aucun jeton. Mesuré en 4T : « POT 4.5bb » avec 1bb de jetons sur la table,
     et « POT 16bb » avec 0.5bb.

     Désormais le montant est la seule réponse, et le marqueur de blinde n'est
     que sa conséquence : au-dessus de sa blinde le siège montre son engagement,
     sinon il montre sa blinde. Un seul tas par joueur, jamais deux, jamais
     zéro. */
  /* La part d'engagement DÉJÀ peinte par le marqueur de blinde. Elle n'existe
     qu'au préflop et seulement là où le marqueur est dessiné : postflop, une
     mise de 0.5bb de la SB est un vrai tas, pas une blinde. */
  const seatBlindPainted=(p)=>showStaticBlindMarkers?(TRAINER_BLINDS[p]||0):0;
  const seatStreetChip=(p)=>{
    if(!p||spotChipsPerimes)return 0;
    /* Un siège supplémentaire tombait sur la clé "_" — donc 0bb peint, quel
       que soit ce qu'il venait de miser. fhContribOf lit le moteur via la
       correspondance siège → joueur établie au lancement du coup. */
    const raw=playingFull?fhContribOf(p):roundBb(streetContributions[p]||0);
    // Un seul tas par joueur : ce que le marqueur de blinde dit déjà ne se répète pas.
    return raw>seatBlindPainted(p)+0.001?raw:0;
  };
  const seatShowsChips=(p)=>seatStreetChip(p)>0;
  // Pendant la collecte (§27) le tas quitte son ancre — mais le marqueur de
  // blinde ne revient pas pour autant : le siège a bien engagé, il n'est plus
  // « en attente ».
  const seatChipAmount=(p)=>collectingSeats.has(p)?0:seatStreetChip(p);
  const mainPotBb=roundBb(playingFull?fhPot:(currentPotBb||spot.pot||postedBlinds.SB+postedBlinds.BB));
  /* Le panneau de droite decrit UNE table : il doit lire l etat VIVANT de
     celle-ci, pas le spot d origine. `onFhState` n etait emis qu en coup
     complet ; pour un spot ordinaire le panneau retombait sur `spot.pot`, la
     valeur d OUVERTURE, alors que la table affiche le pot courant. Mesure a
     l ecran en 4T : panneau « Pot 13bb » quand les quatre tables affichaient
     36 / 6.7 / 17.3 / 1.5 — un pot qui n existait nulle part, et dont
     decoulaient les cotes du pot et le SPR lus par le joueur. */
  /* mainPotBb reste la VERITE (SPR, cotes, solveur le lisent). `potAffiche` est
     la projection visuelle : elle attend les jetons (§12/§26). */
  const [potAffiche,potCollecting]=useDisplayedPot(mainPotBb,numTables,playingFull?fhCollectGen:null);
  /* Ce qui part vers le pot pendant la collecte. En coup complet, le moteur
     tient l'engagement de la street courante pour les deux joueurs : c'est la
     source, pas une relecture du DOM. `potCollecting` n'est désormais vrai
     qu'à une vraie clôture de street (cf. `useDisplayedPot`) — au moment où ce
     memo tourne, le moteur a déjà remis l'engagement de street à 0 pour la
     NOUVELLE street ; `fhContribOf` lirait donc des zéros. `fhLastContribOf`
     lit l'instantané pris juste avant cette remise à zéro (cf.
     `fhLastStreetContribRef`). */
  const collectChips=useMemo(()=>{
    if(!potCollecting)return [];
    if(playingFull&&fhStateRef.current){
      /* La collecte ne concernait que deux sièges nommés en dur : à trois
         joueurs, la mise du troisième restait à son ancre pendant que les deux
         autres partaient vers le pot. On collecte TOUS les sièges du moteur. */
      const ordre=fhSeatMapRef.current?.ordre||[spot?.hpos,spot?.vpos].filter(Boolean);
      return collectContributions(Object.fromEntries(ordre.map(p=>[p,fhLastContribOf(p)])));
    }
    return collectContributions(Object.fromEntries(seatOrder.map(p=>[p,(seatStates[p]||{}).invested||0])));
  },[potCollecting,playingFull,spot?.hpos,spot?.vpos,seatOrder,seatStates]);
  /* Rang de street REELLEMENT peint. Il sert de garde anti-ghost-chips (§28) :
     un engagement releve au preflop n'a rien a faire sur une table qui montre
     deja un flop. Mesure avant correction : « UTG:call10bb » et « HJ:3-bet10bb »
     encore affiches apres que le board avait change. */
  const visibleStreetRank=streetRankFromBoard(boardCount);
  const spotStreetRank=streetRankFromBoard((spot.board||[]).length);
  const spotChipsPerimes=!playingFull&&visibleStreetRank!==spotStreetRank;
  const collectingSeats=useMemo(()=>new Set(collectChips.map(c=>c.pos)),[collectChips]);
  /* ── SIGNATURE DU SPOT, LISIBLE DEPUIS LE DOM (§37) ───────────────────────
     L'audit navigateur mesure « pot peint == somme des montants peints ». Quand
     l'égalité tombe, il faut savoir de QUEL spot il s'agit : sans ça on mesure
     un écart sans pouvoir le reproduire. Une seule chaîne JSON sur la zone de
     table suffit, et elle ne coûte rien au rendu. */
  const spotProbe=useMemo(()=>JSON.stringify({
    cat:spot?.cat,street:spot?.street,hpos:spot?.hpos,vpos:spot?.vpos,
    toCall:spot?.toCall,potSpot:spot?.pot,potMoteur:mainPotBb,
    /* Les sièges DÉCLARÉS en plus d'Hero et du vilain : sans eux, un audit ne
       peut pas savoir si le spot qu'il vient de jouer était multiway. */
    extras:trainerExtraPlayers(spot).map(p=>p.pos),
    kindLigne:spot?.line?.kind||null,potLigne:spot?.line?.pot??null,
    engagements:spot?.line?.committed||null,
    heroCommitted:spotCtx?.heroCommitted??null,facing:spotCtx?.facing?.amount??null,
    answered,vact:vact?.action||null,plein:!!playingFull,perimes:!!spotChipsPerimes,
    contribs:streetContributions,phase,coups:(handLog||[]).map(a=>a.position+":"+a.actionType+":"+(a.totalStreetContributionAfterAction??a.displayAmount)),
  }),[spot,mainPotBb,spotCtx,answered,vact,playingFull,spotChipsPerimes,streetContributions,phase,handLog]);
  /* ── LE LEDGER, LISIBLE DEPUIS LE DOM (C2) ────────────────────────────────
     L'audit navigateur vérifiait « les tapis adverses sont-ils tous égaux ? » —
     un PROXY du défaut (la constante 60bb), qui se déclenche aussi quand deux
     sièges ont légitimement le même tapis. On expose donc l'état canonique :
     l'instrument peut alors contrôler l'égalité EXACTE
     `tapis peint == profondeur − engagement du siège`, siège par siège, au
     lieu de deviner. Une chaîne JSON sur la zone de table, sans coût de rendu. */
  const ledgerProbe=useMemo(()=>JSON.stringify({
    hero:spot?.hpos||null,vilain:spot?.vpos||null,street:visualStreet,
    profondeur:handLedger.depthBb,
    pot:handLedger.pot,potStreet:handLedger.potStreet,potCarried:handLedger.potCarried,
    tapisEffectif:handLedger.effectiveStack,capaciteAdverse:handLedger.opponentCapacity,
    spr:handLedger.spr,cotes:handLedger.potOdds,
    aPayer:handLedger.toCall,
    sieges:Object.fromEntries(Object.entries(handLedger.seats||{}).map(([p,s])=>[p,{
      initial:s.initial,rue:s.street,report:s.carried,total:s.total,restant:s.remaining,capacite:s.capacity,
      statut:(seatStates[p]||{}).status||null,couche:!!s.folded,tapis:!!s.allIn,
    }])),
    ecarts:handLedger.problems,
  }),[handLedger,seatStates,spot?.hpos,spot?.vpos,visualStreet]);
  /* ── LE COUP COMPLET, LISIBLE DEPUIS LE DOM ───────────────────────────────
     Le ledger publié décrit le SPOT (profondeurs, engagements préflop). Il ne
     dit rien de la table réellement assise au flop : combien de joueurs, qui
     parle, quels paliers ont été disputés. Sans cela, un audit ne peut pas
     distinguer un coup heads-up d'un coup à trois — c'est exactement pourquoi
     « les side pots sont joués » n'était vérifiable qu'en test unitaire.
     Calculé au rendu (pas mémoïsé) : l'état vit dans une ref, et chaque
     synchronisation du moteur provoque déjà un rendu. */
  const fullHandProbe=(()=>{
    const st=playingFull?fhStateRef.current:null;
    if(!st)return null;
    const ids=st.seats||[];
    const parSiege=f=>Object.fromEntries(ids.map(id=>[fhPosForId(id)||id,f(id)]));
    return JSON.stringify({
      actif:true,
      joueurs:ids.map(id=>fhPosForId(id)||id),
      nb:ids.length,
      aParler:st.toAct?(fhPosForId(st.toAct)||st.toAct):null,
      street:st.street,
      pot:roundBb(st.pot),
      /* Le pot PEINT, publié à côté de la comptabilité : c'est la seule façon
         de vérifier au navigateur que les deux ne divergent pas (§13). */
      potAffiche:roundBb(st.potAffiche??st.pot),
      totalJetons:st.totalChips,
      engagements:parSiege(id=>roundBb((st.seatContrib||{})[id]||0)),
      /* Engagement TOTAL du coup, préflop compris : c'est lui qui définit les
         paliers, donc lui qu'un audit doit pouvoir relire. */
      engageTotal:parSiege(id=>roundBb((st.players?.[id]?.committedBefore||0)+(st.players?.[id]?.committed||0))),
      /* Engagement PRÉFLOP seul : l état d entrée au flop, indépendant du moment
         où la sonde est lue. Le tour d enchères préflop étant clos, il doit être
         le MÊME pour tous les joueurs encore assis. */
      engagePreflop:parSiege(id=>roundBb(st.players?.[id]?.committedBefore||0)),
      tapis:parSiege(id=>roundBb((st.seatStacks||{})[id]||0)),
      couches:ids.filter(id=>st.players?.[id]?.folded).map(id=>fhPosForId(id)||id),
      /* Ce que les sièges supplémentaires ont décidé face à la relance d'Hero,
         avec la raison. Sans cela, un audit voit bien que le préflop est clos
         mais pas COMMENT il s'est fermé — donc pas si un suiveur a réellement
         parlé ou s'il a simplement disparu. */
      suiveurs:extrasResolvedRef.current?{
        niveau:extrasResolvedRef.current.niveau,
        totalPaye:extrasResolvedRef.current.totalPaye,
        decisions:extrasResolvedRef.current.decisions.map(d=>({pos:d.pos,action:d.action,aPayer:d.aPayer,raison:d.raison})),
      }:null,
      fini:!!st.done,
      sidePots:st.result?.sidePots??null,
      argentMort:st.result?.argentMort??null,
      nonSuivi:st.result?.nonSuivi??null,
      paliers:st.result?.pots?.map(p=>({
        nom:p.nom,montant:p.montant,
        disputePar:(p.disputePar||[]).map(id=>fhPosForId(id)||id),
      }))||null,
      versements:st.result?Object.fromEntries(ids.map(id=>[fhPosForId(id)||id,roundBb(st.result.payout?.[id]||0)])):null,
      net:st.result?.netBb?roundBb(st.result.netBb.hero):null,
    });
  })();
  const anchorForSeat=useCallback(pos=>{
    if(!pos)return null;
    return getSeatRelativeMarkerPosition({layout:trainingLayout,pos,markerType:"BET",hasBoard:hasVisibleBoard,numTables,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
  },[trainingLayout,hasVisibleBoard,numTables,ringGeom,spot?.hpos]);
  /* Le panneau de droite décrit CETTE table : il doit recevoir les mêmes
     nombres qu'elle peint — tapis restant d'Hero, tapis effectif, SPR et cotes
     issus du ledger. Sans cela il rejouait `spot.stack`, la profondeur de
     départ, et affichait un SPR que la table contredisait. */
  useEffect(()=>{
    if(!onTableLive)return;
    onTableLive({
      pot:mainPotBb,street:visualStreet,
      heroStack:handLedger.seats?.[spot?.hpos]?.remaining??null,
      effectiveStack:handLedger.effectiveStack,
      spr:handLedger.spr,potOdds:handLedger.potOdds,toCall:handLedger.toCall,
      /* « RÉPONDU » N'EST PAS « TERMINÉ », suite (§10) : le correctif d'origine
         ne couvrait que le coup complet (`fhT.done`). Hors coup complet, une
         relance du vilain fait rejouer Hero une seconde fois — `onAnswer` a
         pourtant déjà tiré sur SA PREMIÈRE action (elle doit être notée tout de
         suite pour le score), donc `tableAns[t]` est vrai pendant que `phase`
         vaut encore "villain_thinking" puis "hero_reply". La tuile se
         désature et sa pastille se pose alors que des boutons d'action vont
         réapparaître. `phase` ne devient "done" qu'au véritable point de
         clôture (`finishTable`) : on le publie pour que le parent distingue
         « noté » de « clos ». */
      phase,
    });
  },[onTableLive,mainPotBb,visualStreet,handLedger,spot?.hpos,phase]);
  const heroSize=numTables>=3?"md":numTables===2?"lg":"3xl";
  const chipSize=numTables>=3?30:numTables===2?38:68;
  const seatFontPos=7;
  const seatFontStk=7.5;
  const seatsLayout=SEATS6;

  /* ── HUD values — partagées 1T + multi-table ──────────────────────────────
     TOUTES lues sur le ledger canonique (C2). Le SPR se calculait avec le
     tapis d'Hero au DÉPART du spot alors que la table peignait autre chose :
     29 mains sur 60 affichaient un SPR incohérent avec les tapis peints (« SPR
     2.7 » pour une table à 1.62). Le tapis effectif est le plus court des
     tapis RESTANTS encore actifs, et c'est lui qui divise le pot. */
  const heroStackRemaining=roundBb(handLedger.seats?.[spot.hpos]?.remaining??handLedger.depthBb);
  const effectiveStackBb=roundBb(handLedger.effectiveStack);
  const stackBBn=heroStackRemaining;
  const potBBn=mainPotBb;
  const spr=handLedger.spr!=null?fmtNum(handLedger.spr,1):"—";
  const potOddsStr=handLedger.potOdds!=null?`${handLedger.potOdds}%`:null;
  const diffLabel=spot.diff===1?"Débutant":spot.diff===2?"Intermédiaire":spot.diff===3?"Avancé":spot.diff===4?"Expert":"Intermédiaire";
  const diffCol=spot.diff===1?T.green:spot.diff===2?T.amber:spot.diff===3?T.red:spot.diff===4?"#9B5CFF":T.amber;

  /* ══════════════════════════════════════════════════
     SOLUTION PLEIN ÉCRAN MOBILE — partagée 1T + multi
     Ouverture via FAB · Fermeture swipe-down ou ✕
  ══════════════════════════════════════════════════ */
  function solTStart(e){solTouch.current={y:e.touches[0].clientY,dy:0};}
  function solTMove(e){
    const dy=e.touches[0].clientY-solTouch.current.y;
    solTouch.current.dy=dy;
    if(dy>0&&solRef.current)solRef.current.style.transform=`translateY(${dy}px)`;
  }
  function solTEnd(){
    const dy=solTouch.current.dy;
    if(solRef.current)solRef.current.style.transform="";
    if(dy>80){vibrate(VIB.tap);setSolOpen(false);}
    solTouch.current={y:0,dy:0};
  }
  function resetSpot(){
    setAnswered(null);setTl([]);setVact(null);setHeroReply(null);setPhase("hero");
    setDk(k=>k+1);setErrorFlash(false);setErrorBtn(null);setTimerPct(100);setSolOpen(false);
    const basePot=roundBb(spot?.pot||1.5);
    currentPotRef.current=basePot;settledRef.current=false;
    setCurrentPotBb(basePot);setPotDelta(null);setChipMove(null);
    setActivePlayerId("hero");setTableAction(null);setHandLog([]);setHeroFeedback(null);
  }
  function renderMobileSolution(){
    if(answered===null)return null;
    const bestAct=spot.acts[spot.ok];
    const bestEv=spot.ev[bestAct?.id]||0;
    const myEv=spot.ev[spot.acts[answered]?.id]||0;
    const evDiff=myEv-bestEv;
    const isBest=answered===spot.ok;
    const bestFreq=spot.freq[bestAct?.id]||0;
    /* §2 — libellé et classe viennent de spotVerdict : une seule définition des

       seuils d EV pour les quatre rendus (1T, solution, mosaïque, mobile). */

    const _v=spotVerdict(spot,answered)||{};

    const qualityLabel=_v.label;
    const qualityCls=_v.cls;
    const accentCols=["#FF4560","#10D87A","#1F8BFF","#FFC247","#9B5CFF"];
    return(
      <>
        <div className="pf-solfull-backdrop" onClick={()=>setSolOpen(false)}/>
        <div className="pf-solfull" ref={solRef}>
          {/* Header — swipe vers le bas pour fermer */}
          <div className="pf-solfull-hdr" style={{position:"relative"}} onTouchStart={solTStart} onTouchMove={solTMove} onTouchEnd={solTEnd}>
            <div className="pf-solfull-grip"/>
            <div style={{minWidth:0,flex:1}}>
              <div style={{display:"flex",alignItems:"center",gap:6}}>
                <div className="pf-solfull-title">💡 SOLUTION</div>
                {/* Provenance (§2/§28) : d'où vient la solution ? */}
                {spot.strategySource&&(()=>{
                  const cfrExp=spot.strategyProvenance==="cfr-experimental";
                  const pf=spot.strategyProvenance==="pfase";
                  const sv=spot.strategySource==="solver"&&!pf;
                  const ch=spot.strategySource==="chart";
                  const col=ch?"#FFB020":pf?"#9B5CFF":cfrExp?"#20CFFF":sv?"#10D87A":T.text4;
                  return(
                  <>
                  <span title={spot.strategyNote||""} style={{fontFamily:T.stats,fontSize:7.5,fontWeight:800,letterSpacing:".03em",padding:"1px 6px",borderRadius:20,whiteSpace:"nowrap",
                    color:col,background:ch?"rgba(255,176,32,.12)":pf?"rgba(155,92,255,.14)":cfrExp?"rgba(32,207,255,.12)":sv?"rgba(16,216,122,.12)":"rgba(255,255,255,.05)",
                    border:`1px solid ${ch?"rgba(255,176,32,.35)":pf?"rgba(155,92,255,.4)":cfrExp?"rgba(32,207,255,.35)":sv?"rgba(16,216,122,.35)":"rgba(255,255,255,.12)"}`}}>
                    {ch?"📊 Chart"
                      :pf?(spot.pfase?.strategyKind==="EXPLOIT"
                        ? `🎯 Exploit · vs ${spot.pfase?.exploitLabel||"profil"}`
                        : `⚖️ Adaptive Sizing · ${spot.pfase?.complexity||""}`)
                      :cfrExp?"🦈 CFR (exp.)":sv?"🦈 Solveur":"≈ Heuristique"}
                  </span>
                  {/* §14/§110 — ce que la simplification coûte, AVEC son plancher
                      de mesure. Un « 0.00 bb » sans plancher laisserait croire à
                      une gratuité démontrée. */}
                  {pf&&spot.pfase?.strategyKind==="EXPLOIT"&&(
                    /* Sans cette ligne, un joueur pourrait travailler des heures
                       une stratégie d'exploitation en croyant apprendre l'équilibre.
                       Le modèle exploité est une ESTIMATION : c'est dit ici, pas
                       enterré dans une infobulle. */
                    <span title={spot.pfase.exploitModelNote||""}
                      style={{marginLeft:6,padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:800,
                        color:"#FFC247",background:"rgba(255,194,71,.12)",border:"1px solid rgba(255,194,71,.35)"}}>
                      exploitation — pas un équilibre
                    </span>
                  )}
                  {pf&&spot.pfase&&spot.pfase.evLossBb!=null&&(
                    <span title={`Sizings retenus : ${(spot.pfase.selected||[]).join(" · ")} — comparés à ${(spot.pfase.reference||[]).join(" · ")}`}
                      style={{fontFamily:T.stats,fontSize:7.5,fontWeight:700,padding:"1px 6px",borderRadius:20,whiteSpace:"nowrap",
                        color:spot.pfase.distinguishable?"#FFC247":T.text4,background:"rgba(255,255,255,.05)",border:"1px solid rgba(255,255,255,.12)"}}>
                      {spot.pfase.distinguishable
                        ? `perte ${spot.pfase.evLossBb} bb`
                        : `perte non mesurable (< ${spot.pfase.measurementFloorBb} bb)`}
                    </span>
                  )}
                  </>);
                })()}
              </div>
              <div style={{fontFamily:"'Inter',sans-serif",fontSize:9,color:"#6F81A8",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{spot.desc}</div>
            </div>
            <span className={`gto-quality ${qualityCls}`} style={{flexShrink:0,fontSize:9,padding:"3px 8px"}}>{qualityLabel}</span>
            <button className="pf-solfull-x" onClick={()=>setSolOpen(false)}>✕</button>
          </div>
          <div className="pf-solfull-body">
            {!showSol?(
              /* Mode hard : solution verrouillée jusqu'à révélation explicite */
              <div style={{textAlign:"center",padding:"44px 16px",display:"flex",flexDirection:"column",alignItems:"center",gap:13}}>
                <span style={{fontSize:40}}>🔒</span>
                <div style={{fontFamily:T.stats,fontSize:13.5,fontWeight:700,color:T.text}}>Solution masquée — mode hard</div>
                <div style={{fontFamily:T.stats,fontSize:11,color:T.text3,lineHeight:1.65,maxWidth:300}}>
                  Tu as joué <strong style={{color:isBest?T.green:T.red}}>{spot.acts[answered]?.l}</strong> — {isBest?"c'était la bonne action.":"ce n'était pas l'action optimale."} Révèle la solution pour l'analyse GTO complète.
                </div>
                {onToggleSol&&<button className="btn btng" style={{fontSize:12,padding:"12px 24px"}} onClick={()=>{vibrate(VIB.tap);onToggleSol();}}>👁 Révéler la solution</button>}
              </div>
            ):(
              <>
                {/* ── ACTION OPTIMALE + EV ── */}
                <div className="pf-sol-opt">
                  <div className="pf-sol-opt-lbl">⭐ ACTION OPTIMALE</div>
                  <div className="pf-sol-opt-act">
                    {bestAct?.l}
                    {bestAct?.s&&/^\d|bb$|\$/.test(bestAct.s)&&<span style={{fontSize:13,color:"#9FB0CC",fontWeight:600}}> · {bestAct.s}</span>}
                  </div>
                  <div className="pf-sol-opt-row">
                    <div className="pf-sol-kv"><span className="k">EV</span><span className="v" style={{color:T.green}}>{bestEv>=0?"+":""}{fmtNum(bestEv,2)} bb</span></div>
                    <div className="pf-sol-kv"><span className="k">FRÉQ. GTO</span><span className="v" style={{color:"#34D8FF"}}>{bestFreq}%</span></div>
                    <div className="pf-sol-kv"><span className="k">TON CHOIX</span><span className="v" style={{color:isBest?T.green:T.red}}>{spot.acts[answered]?.l}</span></div>
                    {!isBest&&<div className="pf-sol-kv"><span className="k">EV PERDUE</span><span className="v" style={{color:T.red}}>{fmtNum(evDiff,2)} bb</span></div>}
                  </div>
                </div>

                {/* ── FRÉQUENCES PAR ACTION ── */}
                <div className="pf-sol-sec-title">📊 FRÉQUENCES GTO</div>
                <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:4}}>
                  {spot.acts.map((a,i)=>{
                    const freq=spot.freq[a.id]||0;
                    const ev=spot.ev[a.id]||0;
                    const isc=i===spot.ok,isa=i===answered;
                    const col=accentCols[i%accentCols.length];
                    return(
                      <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 11px",borderRadius:10,background:isc?"rgba(16,216,122,.07)":isa?"rgba(255,69,96,.06)":"#071B44",border:`1px solid ${isc?"rgba(16,216,122,.35)":isa?"rgba(255,69,96,.3)":"#152D6E"}`}}>
                        <span style={{width:62,fontSize:11,fontFamily:T.stats,fontWeight:700,color:isc?T.green:isa?T.red:T.text2,flexShrink:0}}>{isc?"✓ ":isa?"✗ ":""}{a.l}</span>
                        <div style={{flex:1,height:7,background:"rgba(255,255,255,.05)",borderRadius:4,overflow:"hidden"}}>
                          <div style={{height:"100%",width:`${freq}%`,background:col,borderRadius:4,transition:"width .6s cubic-bezier(.4,0,.2,1)"}}/>
                        </div>
                        <span style={{width:34,textAlign:"right",fontSize:11,fontFamily:T.mono,fontWeight:700,color:isc?T.green:T.text3}}>{freq}%</span>
                        <span style={{width:48,textAlign:"right",fontSize:10,fontFamily:T.mono,color:ev>=0?T.green:T.red,flexShrink:0}}>{ev>=0?"+":""}{ev.toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>
                {/* Barre fréquence globale */}
                <div style={{display:"flex",height:7,borderRadius:4,overflow:"hidden",margin:"2px 1px 4px"}}>
                  {spot.acts.map((a,i)=>{const freq=spot.freq[a.id]||0;return freq>0?<div key={i} style={{flex:freq,background:accentCols[i%accentCols.length],opacity:.75}}/>:null;})}
                </div>

                {/* ── EXPLICATION ── */}
                <div className="pf-sol-sec-title">🧠 EXPLICATION</div>
                <div style={{padding:"11px 13px",borderRadius:12,background:isBest?"rgba(16,216,122,.06)":"rgba(255,69,96,.05)",border:`1px solid ${isBest?"rgba(16,216,122,.25)":"rgba(255,69,96,.22)"}`,fontFamily:"'Inter',sans-serif",fontSize:11.5,color:"#C9D4E8",lineHeight:1.6}}>
                  {spot.expl}
                </div>

                {/* ── ARBRE SIMPLIFIÉ ── */}
                {spot.detail?.length>0&&(
                  <>
                    <div className="pf-sol-sec-title">🌳 MEILLEURE LIGNE — {spot.best}</div>
                    <div className="pf-sol-tree">
                      {spot.detail.map((d,i)=>(
                        <div key={i} className="pf-sol-tree-row">
                          <span className="pf-sol-tree-ico">{d.i}</span>
                          <span className="pf-sol-tree-txt">{d.t.replace(/<[^>]*>/g,"")}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* ── LEAKS ── */}
                {spot.leaks?.length>0&&(
                  <>
                    <div className="pf-sol-sec-title" style={{color:"#FF4560"}}>⚠ LEAKS FRÉQUENTS</div>
                    <div style={{display:"flex",flexDirection:"column",gap:5}}>
                      {spot.leaks.map((l,i)=>(
                        <div key={i} style={{padding:"8px 11px",borderRadius:10,background:"rgba(255,69,96,.05)",border:"1px solid rgba(255,69,96,.18)",fontFamily:"'Inter',sans-serif",fontSize:11,color:"#E8B4BC",lineHeight:1.5}}>• {l}</div>
                      ))}
                    </div>
                  </>
                )}

                {/* ── RÉACTION VILAIN ── */}
                {vact&&(
                  <>
                    <div className="pf-sol-sec-title" style={{color:"#c090ff"}}>🎭 RÉACTION DU VILAIN</div>
                    <div style={{display:"flex",alignItems:"center",gap:8,padding:"9px 12px",borderRadius:11,background:`${vact.color}0A`,border:`1px solid ${vact.color}30`}}>
                      <span style={{fontSize:10,fontWeight:700,color:"#9FB0CC",fontFamily:T.stats}}>{spot.vpos} · {spot.vtype}</span>
                      <span style={{padding:"2px 9px",borderRadius:14,background:`${vact.color}18`,border:`1px solid ${vact.color}44`,fontSize:11,fontWeight:700,color:vact.color}}>{vact.label}</span>
                      {vact.amount>0&&<span style={{fontSize:10,color:T.text4,fontFamily:T.mono}}>→ {fmt(vact.amount)}</span>}
                    </div>
                  </>
                )}

                {/* ── RANGE OPTIMALE ── */}
                <div className="pf-sol-sec-title" style={{color:"#FFC247"}}>🃏 RANGE {spot.hpos} — {bestAct?.l||"Optimal"}</div>
                <RangeGrid pos={spot.hpos} action={bestAct?.id?.toLowerCase()||"open"} stackBB={parseFloat(spot.stack)||100} label={`RANGE ${spot.hpos} — ${bestAct?.l||"Optimal"}`}/>
              </>
            )}
          </div>
          {/* Footer : rejouer + suivante */}
          <div className="pf-solfull-foot">
            <button className="gto-btn-secondary" style={{padding:"12px 16px",fontSize:15}} title="Rejouer ce spot" onClick={resetSpot}>↺</button>
            <button className="gto-next-btn" style={{flex:1}} disabled={nextBusy} onClick={()=>{vibrate(VIB.next);setSolOpen(false);callNext();}}>
              {`${numTables===1?nextLabel:nextShortLabel} ▶`}
            </button>
          </div>
        </div>
      </>
    );
  }

  /* ══════════════════════════════════════════════════
     MODE 1 TABLE — layout immersif style GTO Wizard
  ══════════════════════════════════════════════════ */
  // ── Helpers de rendu (définis inconditionnellement : le panneau droit 1T est
  //    réutilisé tel quel par les tables multi via portal — cf. renderRightPanel) ──
    // Positions des sièges autour de la table (% du conteneur externe)
    // Positions recalibrées : HJ/CO poussés à y:12 pour dégager le HUD (+9% vs avant)
    // Positions recalibrées avec safe-area : sièges du haut descendus (y:19) pour que
    // l'avatar + badge « À toi de jouer » des Hero CO/HJ ne soient jamais rognés en haut.
    const seats1T=trainingLayout.seats;
    const errorStyle=errorFlash?{boxShadow:"inset 0 0 60px rgba(255,69,96,.35),0 0 80px rgba(255,69,96,.25)"}:{};
    const heroGlow=phase==="hero"?{boxShadow:"inset 0 0 80px rgba(255,194,71,.08),0 0 60px rgba(0,0,0,.8),0 0 0 2px #0a1a0e"}:{};

    // ── RENDU EV RÉSULTATS — style GTO Wizard ──
    const renderEvResults=()=>{
      const bestEv=spot.ev[spot.acts[spot.ok]?.id]||0;
      const myEv=spot.ev[spot.acts[answered]?.id]||0;
      const evDiff=myEv-bestEv;
      const isBest=answered===spot.ok;
      const bestFreq=spot.freq[spot.acts[spot.ok]?.id]||0;
      /* §2 — libellé et classe viennent de spotVerdict : une seule définition des

         seuils d EV pour les quatre rendus (1T, solution, mosaïque, mobile). */

      const _v=spotVerdict(spot,answered)||{};

      const qualityLabel=_v.label;
      const qualityCls=_v.cls;
      const accentCols=["#FF4560","#10D87A","#1F8BFF","#FFC247","#9B5CFF"];

      /* ══ MODE SOLUTION MASQUÉE ══
         → Feedback minimal : ton choix + bouton suivant. AUCUNE info GTO.  */
      if(!showSol){
        return(
          <div style={{
            background:"linear-gradient(180deg,#040B1F,#030D2A)",
            borderTop:"1px solid #152D6E",
            flexShrink:0,animation:"slideUp .3s cubic-bezier(.22,.68,.36,1) forwards"
          }}>
            {/* Verdict coloré simple */}
            <div style={{
              padding:"10px 16px 8px",
              background:"linear-gradient(90deg,#071B44,#040B1F)",
              borderBottom:"1px solid #152D6E",
              display:"flex",alignItems:"center",gap:10,
            }}>
              <span className={`gto-quality ${qualityCls}`}>{qualityLabel}</span>
              <span style={{fontFamily:T.stats,fontSize:11,color:T.text3}}>
                Tu as joué : <span style={{color:isBest?T.green:T.red,fontWeight:700}}>{spot.acts[answered]?.l}</span>
              </span>
              {/* Indicateur visuel discret sans révéler GTO */}
              <span style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:6}}>
                <div style={{
                  width:28,height:28,borderRadius:"50%",
                  background:isBest?"rgba(16,216,122,.15)":"rgba(255,69,96,.12)",
                  border:`2px solid ${isBest?"rgba(16,216,122,.5)":"rgba(255,69,96,.4)"}`,
                  display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,
                  boxShadow:`0 0 12px ${isBest?"rgba(16,216,122,.3)":"rgba(255,69,96,.25)"}`,
                }}>{isBest?"✓":"✗"}</div>
              </span>
            </div>
            {/* Next zone — Main suivante PAR TABLE (§44) : chaque table avance
                indépendamment, y compris en multi-table. */}
            <div className="gto-next-zone">
              <button className="gto-next-btn" disabled={nextBusy} onClick={callNext}>{numTables===1?nextLabel:nextShortLabel} ▶</button>
              <button className="gto-btn-secondary" style={{padding:"12px 14px",fontSize:16}} title="Rejouer ce spot"
                onClick={resetSpot}>↺</button>
            </div>
          </div>
        );
      }

      /* ══ MODE SOLUTION VISIBLE ══
         → Panel complet avec max-height pour ne pas écraser la table. */
      return(
        <div className="gto-panel" style={{
          overflowY:"auto",
          flex:"0 0 auto",
          maxHeight:"52vh",  /* ← clé : limite la hauteur pour préserver la table */
        }}>
          {/* ── En-tête verdict ── */}
          <div className="gto-panel-header">
            <span className={`gto-quality ${qualityCls}`}>{qualityLabel}</span>
            <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
              {!isBest&&(
                <span style={{display:"flex",alignItems:"center",gap:5,fontFamily:T.mono,fontSize:11}}>
                  <span style={{color:T.text4}}>EV loss</span>
                  <span style={{color:T.red,fontWeight:700}}>{fmtNum(evDiff,2)}bb</span>
                </span>
              )}
              {isBest&&(
                <span style={{display:"flex",alignItems:"center",gap:5,fontFamily:T.mono,fontSize:11}}>
                  <span style={{color:T.text4}}>Fréquence GTO</span>
                  <span style={{color:T.green,fontWeight:700}}>{bestFreq}%</span>
                </span>
              )}
              <span style={{display:"flex",alignItems:"center",gap:5,fontFamily:T.mono,fontSize:11}}>
                <span style={{color:T.text4}}>Ton choix</span>
                <span style={{color:isBest?T.green:T.red,fontWeight:700}}>{spot.acts[answered]?.l}</span>
              </span>
            </div>
            {/* Barre fréquence globale */}
            <div className="gto-freq-summary" style={{width:"100%",marginTop:4}}>
              {spot.acts.map((a,i)=>{
                const freq=spot.freq[a.id]||0;
                return freq>0?<div key={i} className="gto-freq-seg" style={{flex:freq,background:accentCols[i],opacity:.7}}/>:null;
              })}
            </div>
          </div>

          {/* ── Grille EV par action ── */}
          <div className="gto-ev-grid" style={{gridTemplateColumns:`repeat(${Math.min(spot.acts.length,2)},1fr)`}}>
            {spot.acts.map((a,i)=>{
              const freq=spot.freq[a.id]||0, ev=spot.ev[a.id]||0;
              const isc=i===spot.ok, isa=i===answered;
              const cardCls=isc&&isa?"gto-ev-card best chosen correct":isc?"gto-ev-card best":isa?"gto-ev-card chosen":"gto-ev-card neutral";
              return(
                <div key={i} className={cardCls}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
                    <span style={{fontFamily:T.brand,fontSize:13,fontWeight:700,color:isc?T.green:isa?T.red:T.text3}}>{a.l}</span>
                    <div style={{display:"flex",alignItems:"center",gap:6}}>
                      {isc&&!isa&&<span style={{fontSize:9,padding:"1px 7px",borderRadius:20,background:"rgba(16,216,122,.15)",color:T.green,fontFamily:T.stats,fontWeight:700}}>GTO</span>}
                      {isa&&!isc&&<span style={{fontSize:9,padding:"1px 7px",borderRadius:20,background:"rgba(255,69,96,.12)",color:T.red,fontFamily:T.stats,fontWeight:700}}>TON CHOIX</span>}
                      {isa&&isc&&<span style={{fontSize:9,padding:"1px 7px",borderRadius:20,background:"rgba(16,216,122,.15)",color:T.green,fontFamily:T.stats,fontWeight:700}}>✓ OPTIMAL</span>}
                    </div>
                  </div>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:6}}>
                    <span style={{fontFamily:T.mono,fontSize:16,fontWeight:700,color:isc?T.green:isa?T.red:T.text2}}>
                      {ev>=0?"+":""}{ev.toFixed(2)}<span style={{fontSize:9,opacity:.6}}> EV</span>
                    </span>
                    <span style={{fontFamily:T.mono,fontSize:13,fontWeight:700,color:freq>40?T.green:freq>15?T.amber:T.text4}}>{freq}%</span>
                  </div>
                  <div className="gto-freq-bar">
                    <div className="gto-freq-fill" style={{width:freq+"%",background:isc?T.green:isa?T.red:"rgba(31,139,255,.4)"}}/>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── Insight GTO + Analyse exploit ── */}
          {(()=>{const cv=coachView(coachLevel);return(
          <div className="gto-insight">
            <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:4,flexWrap:"wrap"}}>
              <div className="gto-insight-title" style={{marginBottom:0}}>💡 ANALYSE DU SPOT</div>
              {trainerMode==="exploit"&&(
                <span style={{padding:"1px 7px",borderRadius:20,background:"rgba(255,138,61,.12)",border:"1px solid rgba(255,138,61,.3)",fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:700,color:"#FF8A3D"}}>
                  🦈 Mode Exploit
                </span>
              )}
              {cv.badge&&<span style={{padding:"1px 7px",borderRadius:20,background:`${cv.col}18`,border:`1px solid ${cv.col}44`,fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:700,color:cv.col}}>🧠 Coach {cv.badge}</span>}
            </div>
            {cv.verbose&&(
              <div style={{margin:"0 0 6px",padding:"6px 9px",borderRadius:7,background:"rgba(16,216,122,.07)",border:"1px solid rgba(16,216,122,.2)",fontFamily:"'Inter',sans-serif",fontSize:10,color:"#10D87A",lineHeight:1.6}}>
                🔰 En clair : la meilleure action ici est <strong>« {spot.best} »</strong>. Lis l'explication ci-dessous pour comprendre pourquoi, sans te presser.
              </div>
            )}
            <div className="gto-insight-text">{cv.concise?firstSentence(spot.expl):spot.expl}</div>
            {/* §18 — remarque adaptée au Style Hero choisi dans le bandeau gauche. */}
            {(()=>{const n=heroStyleCoachNote(heroStyle,spot);if(!n)return null;return(
              <div style={{marginTop:6,padding:"6px 9px",borderRadius:7,background:`${n.col}12`,border:`1px solid ${n.col}3a`,fontFamily:"'Inter',sans-serif",fontSize:9.5,color:n.col,lineHeight:1.6}}>
                🎭 <b>Style {heroStyle}</b> — {n.text}
              </div>
            );})()}
          </div>
          );})()}

          {spot.aiMeta&&(()=>{const ai=describeCoachSpot(spot);return(
            <div style={{margin:"0 14px 10px",padding:"10px 13px",borderRadius:10,border:"1px solid rgba(155,92,255,.32)",background:"linear-gradient(135deg,rgba(155,92,255,.12),rgba(31,139,255,.06))"}}>
              <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:10,fontWeight:800,color:"#C8A8FF",letterSpacing:".08em",marginBottom:5}}>MOTEUR IA EVOLUTIF</div>
              <div style={{fontFamily:"'Inter',sans-serif",fontSize:10,color:T.text2,lineHeight:1.55,marginBottom:5}}>{ai.why}</div>
              {ai.adaptation&&<div style={{fontFamily:"'Inter',sans-serif",fontSize:9.5,color:T.gold,lineHeight:1.5,marginBottom:8}}>{ai.adaptation}</div>}
              {ai.prompts?.length>0&&(
                <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                  {ai.prompts.slice(0,4).map(p=>(
                    <button key={p} className="btn btns" style={{fontSize:9,padding:"5px 9px",borderColor:"rgba(155,92,255,.35)",color:"#C8A8FF"}}
                      onClick={()=>setShowToast(`Coach AI - ${p}`)}>{p}</button>
                  ))}
                </div>
              )}
            </div>
          );})()}

          {/* ── Feedback ICM / Push-Fold (si applicable) ── */}
          <PushFoldFeedbackCard spot={spot}/>

          {/* ── RÉACTION DU VILAIN ── */}
          {vact&&(()=>{
            const isFold=vact.action==="FOLD";
            const isCheck=vact.action==="CHECK";
            const isWin=vact.action==="WIN";
            const stackNum=parseFloat(spot.stack)||100;
            const termMsg=isFold
              ?`Spot termine : ${spot.vpos} fold -> vous remportez le pot de ${currentPotBb}bb. Pas de decision ${spot.street==="Preflop"?"flop":spot.street==="Flop"?"turn":spot.street==="Turn"?"river":"suivante"}.`
              :isWin?`Spot terminé : ${spot.vpos} gagne le pot (votre main est battue).`
              :null;
            return(
              <div style={{margin:"0 14px 10px",borderRadius:10,border:`1px solid ${vact.color}33`,background:`${vact.color}08`,overflow:"hidden"}}>
                <div style={{padding:"8px 13px",borderBottom:`1px solid ${vact.color}1a`,display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:9,fontWeight:700,color:vact.color,letterSpacing:".08em"}}>🎭 RÉACTION {spot.vpos} ({spot.vtype})</span>
                  <span style={{padding:"1px 8px",borderRadius:20,background:`${vact.color}18`,border:`1px solid ${vact.color}44`,fontSize:9,fontWeight:700,color:vact.color}}>{vact.label}</span>
                  {vact.amount>0&&<span style={{fontSize:9,color:"#9FB0CC",fontFamily:"'JetBrains Mono',monospace"}}>→ {vact.amount}bb</span>}
                  {/* ── DIRE CE QUE CETTE RÉACTION EST (C12) ────────────────────
                      Le Vilain regarde désormais SES CARTES : sa décision est
                      infléchie par la force réelle de sa main sur cette street,
                      en plus du profil, de la position et du SPR. Ce n'est pas
                      pour autant une stratégie résolue — c'est une décision
                      cohérente, pas une décision d'équilibre. La réserve reste
                      donc affichée, mais elle dit maintenant la bonne chose. */}
                  <span title="Le vilain joue une vraie main, tirée dans la range de son profil : sa décision tient compte de ses cartes, de sa position et du SPR. Ce n'est pas une stratégie résolue — l'issue du coup n'évalue pas votre décision, c'est le verdict du spot qui le fait."
                    style={{marginLeft:"auto",fontFamily:T.stats,fontSize:8,fontWeight:700,color:T.text4,background:"rgba(255,255,255,.05)",border:"1px solid rgba(255,255,255,.12)",borderRadius:20,padding:"2px 7px",whiteSpace:"nowrap"}}>
                    ≈ Simulation de ligne
                  </span>
                </div>
                <div style={{padding:"8px 13px"}}>
                  {termMsg?(
                    <div style={{display:"flex",gap:8,alignItems:"flex-start",padding:"6px 8px",background:"rgba(255,138,0,.06)",borderRadius:7,border:"1px solid rgba(255,138,0,.2)"}}>
                      <span style={{fontSize:13,flexShrink:0}}>⚡</span>
                      <span style={{fontSize:10,color:"#FFC247",fontFamily:"'Inter',sans-serif",lineHeight:1.6}}>{termMsg}</span>
                    </div>
                  ):(
                    <span style={{fontSize:10,color:"#9FB0CC",fontFamily:"'Inter',sans-serif",lineHeight:1.6}}>
                      {isCheck?"Le vilain passe. La décision appartient maintenant au Hero pour la suite.":
                       vact.action==="CALL"?`${spot.vpos} suit. Le pot monte a ${currentPotBb}bb. Hero est IP.`:
                       vact.action==="RAISE"||vact.action==="3BET"?`${spot.vpos} relance à ${vact.amount||"?"}bb. Le Hero doit décider de call/fold/4-bet.`:
                       vact.action==="ALLIN"?`${spot.vpos} shouve all-in. Hero doit call ou fold pour ${stackNum}bb.`:
                       `${spot.vpos} ${vact.label.toLowerCase()}.`}
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ── Explication Exploit si mode Exploit actif ── */}
          {trainerMode==="exploit"&&(()=>{
            const profile=VILLAIN_PROFILES[spot.vtype]||VILLAIN_PROFILES["Reg"];
            const pl=PLATFORM_PROFILES[platform];
            return(
              <div style={{
                margin:"0 14px 10px",borderRadius:12,overflow:"hidden",
                border:"1px solid rgba(255,138,61,.25)",
                background:"linear-gradient(135deg,rgba(255,138,61,.07),rgba(255,138,61,.03))",
              }}>
                {/* Header */}
                <div style={{padding:"8px 14px",borderBottom:"1px solid rgba(255,138,61,.15)",display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:9.5,fontWeight:700,color:"#FF8A3D",letterSpacing:".08em"}}>
                    🦈 ADAPTATION EXPLOIT
                  </span>
                  <span style={{padding:"1px 8px",borderRadius:20,background:`${profile.col}15`,border:`1px solid ${profile.col}33`,fontFamily:"'Inter',sans-serif",fontSize:8,fontWeight:700,color:profile.col}}>
                    {spot.vtype}
                  </span>
                  {pl&&<span style={{marginLeft:"auto",fontFamily:"'Inter',sans-serif",fontSize:8,color:"#6F81A8"}}>{pl.flag} {pl.name}</span>}
                </div>
                {/* Contenu */}
                <div style={{padding:"10px 14px"}}>
                  {/* Stats profil */}
                  <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
                    {[
                      {l:"VPIP",v:profile.vpip+"%",c:"#1F8BFF"},
                      {l:"Fold/Cbet",v:profile.foldToCbet+"%",c:"#FF4560"},
                      {l:"Bluff",v:profile.bluffFreq+"%",c:"#9B5CFF"},
                      {l:"Agg",v:profile.agg.toFixed(1),c:"#FFC247"},
                    ].map(({l,v,c})=>(
                      <div key={l} style={{padding:"4px 8px",borderRadius:7,background:"rgba(26,58,128,.3)",border:"1px solid #1A3A80",textAlign:"center"}}>
                        <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:11,fontWeight:700,color:c}}>{v}</div>
                        <div style={{fontFamily:"'Inter',sans-serif",fontSize:7.5,color:"#6F81A8"}}>{l}</div>
                      </div>
                    ))}
                  </div>
                  {/* Conseil exploit */}
                  <div style={{fontFamily:"'Inter',sans-serif",fontSize:11,color:"#D6E2F5",lineHeight:1.7,marginBottom:8}}>
                    <span style={{color:"#FF8A3D",fontWeight:700}}>Face à {spot.vtype} :</span> {profile.exploitTip}
                  </div>
                  {/* Déviation GTO */}
                  <div style={{padding:"6px 10px",background:"rgba(155,92,255,.07)",borderRadius:7,border:"1px solid rgba(155,92,255,.15)",fontFamily:"'Inter',sans-serif",fontSize:10,color:"#9FB0CC",lineHeight:1.6}}>
                    <span style={{color:"#9B5CFF",fontWeight:700}}>Déviation GTO : </span>{profile.gtoDeviation}
                  </div>
                  {/* Leaks */}
                  {profile.leaks&&(
                    <div style={{marginTop:8}}>
                      <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:8.5,color:"#FF4560",letterSpacing:".08em",fontWeight:700,marginBottom:4}}>⚠ LEAKS EXPLOITABLES</div>
                      {profile.leaks.map((l,i)=>(
                        <div key={i} style={{fontFamily:"'Inter',sans-serif",fontSize:9.5,color:"#FF8090",marginBottom:2}}>• {l}</div>
                      ))}
                    </div>
                  )}
                  {/* Note population */}
                  {pl&&(
                    <div style={{marginTop:8,padding:"5px 9px",background:"rgba(52,216,255,.05)",borderRadius:6,border:"1px solid rgba(52,216,255,.15)",fontFamily:"'Inter',sans-serif",fontSize:9,color:"#34D8FF",lineHeight:1.5}}>
                      🌐 {pl.note}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
          {spot.detail?.length>0&&(()=>{const cv=coachView(coachLevel);return(
            <div style={{margin:"0 14px 10px",background:"#071B44",borderRadius:10,border:"1px solid #1A3A80",overflow:"hidden"}}>
              <div style={{padding:"7px 13px",background:"rgba(255,194,71,.06)",borderBottom:"1px solid #152D6E",fontFamily:T.brand,fontSize:9.5,color:T.gold,letterSpacing:".08em"}}>🏆 MEILLEURE LIGNE : {spot.best}</div>
              <div style={{padding:"10px 13px"}}>
                {spot.detail.slice(0,cv.detailMax).map((d,i)=>(
                  <div key={i} style={{display:"flex",gap:9,marginBottom:8,alignItems:"flex-start"}}>
                    <span style={{fontSize:15,flexShrink:0}}>{d.i}</span>
                    <span style={{fontSize:11,color:T.text2,fontFamily:T.stats,lineHeight:1.7}}
                      dangerouslySetInnerHTML={{__html:d.t}}/>
                  </div>
                ))}
                {cv.detailMax<spot.detail.length&&<div style={{fontSize:8.5,color:T.text4,fontFamily:T.stats,fontStyle:"italic",marginBottom:4}}>Mode concis ({coachLevel}) — détails resserrés. Passe en Débutant/Standard pour l'explication complète.</div>}
                {cv.showLeaks&&spot.leaks?.length>0&&(
                  <div style={{marginTop:8,padding:"7px 10px",background:"rgba(255,69,96,.06)",borderRadius:7,border:"1px solid rgba(255,69,96,.15)"}}>
                    <div style={{fontSize:8.5,color:T.red,fontFamily:T.stats,fontWeight:700,letterSpacing:".1em",marginBottom:4}}>⚠ LEAKS COMMUNS</div>
                    {spot.leaks.map((l,i)=><div key={i} style={{fontSize:10,color:"#FF8090",fontFamily:T.stats}}>• {l}</div>)}
                  </div>
                )}
              </div>
            </div>
          );})()}
          <div style={{padding:"0 14px 10px"}}>
            <RangeGrid
              pos={spot.hpos}
              action={spot.acts[spot.ok]?.id?.toLowerCase()||"open"}
              stackBB={parseFloat(spot.stack)||100}
              label={`RANGE ${spot.hpos} — ${spot.acts[spot.ok]?.l||"Optimal"} · ${spot.stack}`}
              spot={spot}
              showToggle={true}
            />
          </div>

          {/* ── Bouton Solver ── */}
          <div style={{margin:"0 14px 10px",display:"flex",gap:8,alignItems:"center",padding:"10px 12px",background:"rgba(52,216,255,.05)",border:"1px solid rgba(52,216,255,.15)",borderRadius:10}}>
            <div style={{flex:1}}>
              <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:10,fontWeight:700,color:"#34D8FF",marginBottom:2}}>🦈 Travailler dans le Solver</div>
              <div style={{fontFamily:"'Inter',sans-serif",fontSize:9,color:"#6F81A8"}}>{spot.hpos} vs {spot.vpos} · {spot.stack} · {spot.street}</div>
            </div>
            {onGoSolver&&(
              <button onClick={()=>onGoSolver&&onGoSolver({heroPos:spot.hpos,vsPos:spot.vpos,stack:parseFloat(spot.stack)||100,street:spot.street,acts:spot.acts})}
                style={{padding:"7px 14px",borderRadius:8,border:"1px solid rgba(52,216,255,.4)",background:"rgba(52,216,255,.12)",color:"#34D8FF",fontSize:10,fontWeight:700,cursor:"pointer",fontFamily:"'Inter',sans-serif",transition:"all .15s",whiteSpace:"nowrap"}}>
                Ouvrir le Solver →
              </button>
            )}
          </div>

          {/* ── Next zone (collante) — Main suivante PAR TABLE (§44) ── */}
          <div className="gto-next-zone" style={{position:"sticky",bottom:0,background:"#030D2A"}}>
            <button className="gto-next-btn" disabled={nextBusy} onClick={callNext}>{numTables===1?nextLabel:nextShortLabel} ▶</button>
            {spot.hand?.length>=2&&(
              <button className="gto-btn-secondary" onClick={startFullHand} title="River">▶ River</button>
            )}
            <button className="gto-btn-secondary" style={{padding:"12px 14px",fontSize:16}} title="Rejouer"
              onClick={resetSpot}>↺</button>
          </div>

        </div>
      );
    };

    /* ── ZONES D'ACTION partagées desktop (colonne droite) + mobile (t1-mob) ── */
    const renderHeroReply=()=>(
      <div style={{flexShrink:0,background:"linear-gradient(180deg,rgba(255,194,71,.06),#040B1F)",borderTop:"2px solid rgba(255,194,71,.35)",padding:"8px 10px 10px"}} className="mtr-actions">
        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:7}}>
          <div style={{padding:"2px 9px",borderRadius:20,background:"rgba(255,194,71,.12)",border:"1px solid rgba(255,194,71,.4)",fontFamily:"'Space Grotesk',sans-serif",fontSize:8.5,fontWeight:800,color:T.gold}}>🎮 TON ACTION</div>
          <div style={{padding:"2px 8px",borderRadius:20,background:`${vact.color}14`,border:`1px solid ${vact.color}44`,fontFamily:"'Inter',sans-serif",fontSize:8.5,fontWeight:700,color:vact.color}}>{spot.vpos} {vact.label}</div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6}}>
          {/* Les trois boutons de réponse annoncent le MONTANT qui sera joué —
              « 2.5× » ne disait pas ce qui allait quitter le tapis (C5). */}
          {(()=>{
            const miseFace=roundBb(vact.amount||0);
            const ctxR=sizingContext({
              street:spot.street,
              streetCommitted:{...streetContributions,[spot.vpos]:Math.max(roundBb(streetContributions?.[spot.vpos]||0),miseFace)},
              heroPos:spot.hpos,heroRemaining:seatRemainingStack(spot.hpos),
              potBefore:currentPotBb,
              toCall:Math.max(0,roundBb(miseFace-(streetContributions?.[spot.hpos]||0))),
              opponentCapacity:handLedger.opponentCapacity,
            });
            const rel=clampRaiseTo(ctxR,Math.max(ctxR.minTo,roundStep(miseFace*2.5)));
            return [
              {id:"FOLD",l:"Fold",s:"Abandon",cls:"FOLD"},
              {id:"CALL",l:`Call ${fmtBbNum(ctxR.toCall)}bb`,s:`${fmtBbNum(ctxR.toCall)}bb`,cls:"CALL"},
              {id:"RAISE",l:`${rel.allIn?"Tapis":"Relancer à"} ${fmtBbNum(rel.raiseTo)}bb`,s:`${fmtBbNum(rel.raiseTo)}bb`,cls:"RAISE"},
            ];
          })().map(btn=>(
            <button key={btn.id} className={`gto-btn gto-btn-${btn.cls}`} onClick={()=>handleHeroReply(btn.id)}>
              <div className="gto-btn-inner"><span className="gto-btn-label">{btn.l}</span><span className="gto-btn-sizing">{btn.s}</span></div>
            </button>
          ))}
        </div>
      </div>
    );
    const renderActionZone=()=>{
      /* ── LES PRÉRÉGLAGES ET LES INDICES VIENNENT DU MODÈLE (C4/C5/C6/C7) ──
         Ici vivaient : `Math.round(currentPotBb * sp.mult * 10)/10` — qui
         multipliait le POT alors que « 3× » désigne un multiple de la GROSSE
         BLINDE au préflop — et `neutralHints`, une table qui associait
         « 33% pot » à l'IDENTIFIANT `BET33`, y compris quand le générateur
         réutilisait cet identifiant pour un bouton libellé « Bet 50% ».
         Les deux sont remplacés par `sizePresets` et `resolvedActs`, calculés
         depuis le montant réellement exécutable et bornés au tapis. */
      // MÊME DISPOSITION sur toutes les tables (info · boutons · sizing · stepper).
      // 1T = pleine taille ; multi = compact dérivé de cfg (adapté à la taille de
      // chaque table). Corrige le chevauchement au niveau du stack Hero : les actions
      // vivent dans un bandeau dédié sous le feutre, jamais sur la table.
      const multi=numTables>1;
      /* ── BARRE DE COMMANDE (§5) ──
         En 3T/4T ce bandeau pesait 105 à 116px pour une tuile de 361px : 29 à 32 %
         de la hauteur, alors que la priorité est TABLE > CARTES > ACTION. Toutes
         ses dimensions viennent maintenant de la densité, donc elles décroissent
         avec le mode au lieu d'être figées. Les POLICES, elles, ne suivent pas la
         même pente que les espacements : on rend de la place sur le padding et les
         gouttières, pas sur la lisibilité des libellés. */
      const az=multi
        ?{pad:density.actionPad,hdrMb:numTables>=3?1:2,chip:Math.max(7,cfg.actFnt-4),htxt:Math.max(7,cfg.actFnt-4),
          bgap:density.actionGap,bmb:density.actionGap,lbl:density.actionLabelFs,siz:density.actionSizingFs,
          /* Plancher de lisibilité 7px (§3/§12, PR #31) : `chip`/`htxt` juste au-dessus
             le respectent déjà, `hint` plafonnait seul à 6 — mesuré par audit:lisibilite
             en 4T, « min 4bb · max 30 » peint à 6px. */
          hint:Math.max(7,cfg.actFnt-4),
          szMb:numTables>=3?2:3,stepFs:Math.max(9,cfg.actFnt-2),grid:`repeat(${spot.acts.length},minmax(0,1fr))`}
        :{pad:"8px 10px 10px",hdrMb:7,chip:8,htxt:8.5,bgap:5,bmb:7,lbl:13,siz:10,hint:8,szMb:5,stepFs:11,grid:null};
      return(
        <div className={`mtr-actions${multi?" mtr-actions-multi":""}`} style={{flexShrink:0,background:"linear-gradient(180deg,#040B22,#030912)",borderTop:"1px solid rgba(255,194,71,.18)",padding:az.pad}}>
          <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:az.hdrMb}}>
            <div style={{padding:"2px 9px",borderRadius:20,background:"rgba(255,194,71,.1)",border:"1px solid rgba(255,194,71,.3)",fontFamily:"'Space Grotesk',sans-serif",fontSize:az.chip,fontWeight:800,color:T.gold}}>🎮 {spot.hpos} vs {spot.vpos}</div>
            {spotCtx.facing
              ?<span style={{fontSize:az.htxt,fontFamily:T.stats,color:"#c090ff",fontWeight:700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>Face à {spotCtx.facing.label} {fmt(spotCtx.facing.amount)}{spot.toCall>0&&<span style={{color:T.amber}}> · à payer {fmt(spot.toCall)}</span>}</span>
              :<span style={{fontSize:az.htxt,fontFamily:T.stats,color:T.green,fontWeight:700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{/^pre/i.test(spot.street||"")?"Premier à parler — ouvre ou fold":`${spot.vpos} check — à toi`}</span>}
          </div>
          <div style={{display:multi?"grid":"flex",...(multi?{gridTemplateColumns:az.grid}:{}),gap:az.bgap,marginBottom:az.bmb}}>
            {spot.acts.map((a,i)=>{
              /* UN SEUL NOMBRE PAR BOUTON (C5) : le libellé et la ligne de
                 sizing sortent du MÊME `resolvedActs[i]`. Avant, le libellé
                 disait « Squeeze 12bb » et le sélecteur « 19.5 » — deux mises
                 sur un seul bouton, mesuré sur 15 mains sur 60. */
              const r=resolvedActs[i];
              const dynSizing=r?(r.sized?r.sizingText:(r.family==="CALL"?r.sizingText:"")):"";
              return(
                <button key={i} className={`gto-btn gto-btn-${a.id}${errorBtn===i?" btn-error":""}`} onClick={()=>handleHeroAct(i)} style={multi?{minWidth:0}:{flex:1,minWidth:0}}>
                  <div className="gto-btn-inner">
                    <span className="gto-btn-label" style={{fontSize:az.lbl}}>{r?r.label:a.l}</span>
                    {dynSizing&&<span className="gto-btn-sizing" style={{fontSize:az.siz}}>{dynSizing}</span>}
                  </div>
                  {/* L'indice est CALCULÉ à partir du montant exécutable, plus
                      lu dans une table indexée par l'identifiant de l'action. */}
                  {r&&r.hint&&<div className="gto-btn-hint" style={{fontSize:az.hint}}>{r.hint}</div>}
                </button>
              );
            })}
          </div>
          {/* Le sélecteur ne s'affiche que s'il peut changer le montant joué. */}
          {showSizingSelector&&(
            <>
              <div style={{display:"grid",gridTemplateColumns:`repeat(${sizePresets.length},1fr)`,gap:3,marginBottom:az.szMb}}>
                {sizePresets.map(p=>(
                  <button key={p.id} title={p.unite}
                    className={`sizing-btn${p.id===sizePresetId&&customRaiseTo===null?" sz-active":""}${p.id==="ALLIN"?" sz-allin":""}`}
                    onClick={()=>{setSizePresetId(p.id);setCustomRaiseTo(null);}}>{p.label}</button>
                ))}
              </div>
              <div className="sizing-custom">
                <button className="sizing-step-btn" disabled={stepperRaiseTo<=sizeCtx.minTo+0.001}
                  onClick={()=>setCustomRaiseTo(stepRaiseTo(sizeCtx,stepperRaiseTo,-1,TRAINER_BB_STEP).raiseTo)}>−</button>
                <span style={{flex:1,textAlign:"center",fontFamily:T.mono,fontSize:az.stepFs,color:selectedRaiseTo!=null?T.gold:T.text3,fontWeight:700}}>
                  {fmtBbNum(stepperRaiseTo)}bb
                  {stepperRaiseTo>=sizeCtx.maxTo-0.001&&<span style={{color:T.red,fontSize:az.hint,marginLeft:5}}>tapis</span>}
                </span>
                <button className="sizing-step-btn" disabled={stepperRaiseTo>=sizeCtx.maxTo-0.001}
                  onClick={()=>setCustomRaiseTo(stepRaiseTo(sizeCtx,stepperRaiseTo,1,TRAINER_BB_STEP).raiseTo)}>+</button>
              </div>
              {/* Bornes légales dites à l'écran : le joueur voit POURQUOI le
                  pas s'arrête, au lieu d'un bouton qui ne répond plus. */}
              <div style={{textAlign:"center",fontFamily:T.stats,fontSize:az.hint,color:T.text4,marginTop:2}}>
                min {fmtBbNum(sizeCtx.minTo)}bb · max {fmtBbNum(sizeCtx.maxTo)}bb
                {sizeCtx.capaciteAdverse!=null&&sizeCtx.capaciteAdverse<sizeCtx.capaciteHero-0.011&&
                  <span style={{color:T.text4}}> (tapis effectif — l'adversaire ne couvre que {fmtBbNum(sizeCtx.capaciteAdverse)}bb)</span>}
                {sizeCtx.allInOnly&&<span style={{color:T.amber}}> · relance complète impossible : tapis uniquement</span>}
              </div>
            </>
          )}
          {/* ── Indice raccourcis clavier (1T) — rythme drill type GTO Wizard ── */}
          {numTables===1&&(
            <div className="mtr-kbd-hints" style={{display:"flex",justifyContent:"center",gap:7,marginTop:7,flexWrap:"wrap",fontFamily:T.stats,fontSize:7.5,color:T.text4}}>
              {[["F","Fold"],["C","Call/Check"],["B","Bet"],["R","Raise"],["A","All-in"],["⏎","Suivant"]].map(([k,l])=>(
                <span key={k} style={{display:"flex",alignItems:"center",gap:3}}>
                  <kbd style={{display:"inline-flex",alignItems:"center",justifyContent:"center",minWidth:13,height:13,padding:"0 3px",borderRadius:3,background:"rgba(255,255,255,.06)",border:"1px solid rgba(255,255,255,.14)",color:T.text3,fontFamily:T.mono,fontSize:7,fontWeight:700,lineHeight:1}}>{k}</kbd>
                  <span>{l}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      );
    };
    /* Actions full-hand (flop→river) — rendues hors du panneau solution
       pour rester accessibles en mode hard ET sur mobile.
       Multi-table : mêmes contrôles, densité réduite (fhC) pour tenir dans une
       tuile de mosaïque. Le rendu est identique en 1T/2T/3T/4T — seule la taille
       change, jamais la disponibilité des actions. */
    const fhC=numTables>1;                     // densité compacte (mosaïque)
    /* Même barème que le bandeau GTO (§5) : la barre Full Hand est le SEUL
       contrôle visible pendant un coup complet, elle ne doit pas être la seule à
       garder sa taille de 1T quand la tuile est divisée par quatre. */
    const fhPad=fhC?density.actionPad:"8px 14px 14px";
    const fhBtnPad=fhC?`${density.actionBtnPadY}px 3px`:"12px 4px";
    const fhHdrFs=fhC?(numTables>=3?7:8):9;
    const fhGap=fhC?density.actionGap:6;
    /* Les montants des boutons Full Hand — même source que l'exécution. */
    const fhAmt=playingFull?fhHeroAmounts():null;
    const renderFhActions=()=>(
      <>
        {/* ── LE REFUS EST AFFICHÉ, AVEC SA RAISON (C8) ─────────────────────
            « Bloquer par construction » revenait à ne rien lancer et à ne rien
            dire : le joueur voyait le coup s'arrêter sans explication. Ici le
            Trainer nomme la limite et ce qu'elle implique. */}
        {fhUnsupported&&(
          <div className="mtr-actions" style={{flexShrink:0,padding:fhPad,background:"linear-gradient(180deg,#2A1206,#1A0B04)",borderTop:"1px solid rgba(255,138,61,.35)"}}>
            <div style={{fontFamily:T.brand,fontSize:fhHdrFs,color:"#FF8A3D",letterSpacing:".1em",marginBottom:fhGap+2,textAlign:"center"}}>
              COUP COMPLET INDISPONIBLE
            </div>
            <div style={{fontFamily:T.stats,fontSize:fhC?8:9.5,color:T.text2,lineHeight:1.6,textAlign:"center"}}>
              {fhUnsupported.raison}.<br/>
              Le spot reste noté ; seule la suite du coup est indisponible.
            </div>
          </div>
        )}
        {playingFull&&fhPhase==="hero"&&fhAmt&&(
          <div className="mtr-actions" style={{flexShrink:0,padding:fhPad,background:"linear-gradient(180deg,#040B22,#030912)",borderTop:"1px solid rgba(52,216,255,.18)"}}>
            <div style={{fontFamily:T.brand,fontSize:fhHdrFs,color:T.cyan,letterSpacing:".12em",marginBottom:fhGap+2,textAlign:"center"}}>{fhStreet.toUpperCase()} — ACTION HERO</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:fhGap}}>
              <button className="ab ab-CHECK" style={{padding:fhBtnPad}} onClick={()=>fhHeroAct("CHECK")}>Check<span className="ab-sub">0bb</span></button>
              <button className="ab ab-CALL" style={{padding:fhBtnPad}} onClick={()=>fhHeroAct("BET",fhAmt.demiPot)}>
                {fhAmt.demiPot>=fhAmt.bounds.maxTo-0.001?"Tapis":"Bet ½"}<span className="ab-sub">{fmtBbNum(fhAmt.demiPot)}bb</span></button>
              <button className="ab ab-RAISE" style={{padding:fhBtnPad}} onClick={()=>fhHeroAct("RAISE",fhAmt.pot)}>
                {fhAmt.pot>=fhAmt.bounds.maxTo-0.001?"Tapis":"PSB"}<span className="ab-sub">{fmtBbNum(fhAmt.pot)}bb</span></button>
              <button className="ab ab-FOLD" style={{padding:fhBtnPad}} onClick={()=>fhHeroAct("FOLD")}>Fold<span className="ab-sub">abandon</span></button>
            </div>
          </div>
        )}
        {playingFull&&fhPhase==="hero_facing_bet"&&fhVilAct&&(
          <div className="mtr-actions" style={{flexShrink:0,padding:fhPad,background:"linear-gradient(180deg,#040B22,#030912)",borderTop:"1px solid rgba(155,92,255,.2)"}}>
            <div style={{fontFamily:T.brand,fontSize:fhHdrFs,color:T.purple,letterSpacing:".12em",marginBottom:fhGap+2,textAlign:"center"}}>
              {spot.vpos} <span style={{color:fhVilAct.color,fontWeight:800}}>{fhVilAct.label}</span> — ta réponse ?
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:fhGap}}>
              <button className="ab ab-FOLD" style={{padding:fhBtnPad}} onClick={()=>fhHeroFaceBet("FOLD")}>Fold<span className="ab-sub">abandon</span></button>
              {/* Le montant à payer vient du moteur, plus d'une reconstitution
                  approximative (`fhVilAct.amount || pot/2`). */}
              <button className="ab ab-CALL" style={{padding:fhBtnPad}} onClick={()=>fhHeroFaceBet("CALL")}>
                {fhAmt&&fhAmt.callAllIn?"Call tapis":"Call"}<span className="ab-sub">{fhAmt?`${fmtBbNum(fhAmt.aPayer)}bb`:"—"}</span></button>
              {/* Une relance illégale ne doit pas être proposée : quand le
                  moteur ne l'autorise pas (all-in incomplet en face), le bouton
                  disparaît au lieu d'accepter puis d'ignorer le clic. */}
              {(!fhAmt||fhAmt.peutRelancer)&&(
                <button className="ab ab-RAISE" style={{padding:fhBtnPad}} onClick={()=>fhHeroFaceBet("RAISE",fhAmt?fhAmt.raiseTo:null)}>
                  {fhAmt&&fhAmt.raiseTo>=fhAmt.bounds.maxTo-0.001?"Tapis":"Raise"}<span className="ab-sub">{fhAmt?`${fmtBbNum(fhAmt.raiseTo)}bb`:"—"}</span></button>
              )}
            </div>
          </div>
        )}
        {playingFull&&fhPhase==="done"&&fhResult&&(()=>{
          const recap=fhBuildRecap(fhActs,spot,fhResult,fhReport);
          return(
          <div style={{flexShrink:0,padding:fhC?"8px 8px 10px":"10px 14px 14px",background:"linear-gradient(180deg,#040B22,#030912)",borderTop:"1px solid rgba(52,216,255,.18)",maxHeight:fhC?"38vh":"46vh",overflowY:"auto"}}>
            {/* En-tête : verdict + score main */}
            {/* ── §14 — L ESSENTIEL NE SE MÉRITE PAS AU DÉFILEMENT ──────────
                Mesuré en 4T : le bilan réclame 230 px pour 118 réservés à la
                zone de décision. La moitié était donc hors champ, et le verdict
                lui-même pouvait sortir de vue dès qu on faisait défiler pour
                lire l analyse. On épingle l en-tête — verdict et score — en
                haut du bloc : il reste lu sans manipulation, le détail se
                déroule dessous. Aucune hauteur n est prise à la table. */}
            <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,marginBottom:fhC?6:8,position:"sticky",top:fhC?-8:-10,zIndex:2,background:"linear-gradient(180deg,#040B22 72%,rgba(4,11,34,0))",paddingBottom:4}}>
              {(()=>{
                /* Trois issues, trois libellés. Le partage était compté comme
                   une victoire ; il a désormais sa couleur et son mot. */
                const col=fhResult==="win"?T.green:fhResult==="split"?T.amber:T.red;
                const glow=fhResult==="win"?T.greenGlow:fhResult==="split"?"rgba(255,194,71,.45)":T.redGlow;
                const txt=fhResult==="win"?"🏆 MAIN GAGNÉE":fhResult==="split"?"🤝 POT PARTAGÉ":"❌ MAIN PERDUE";
                return <div style={{fontFamily:T.brand,fontSize:fhC?16:17,fontWeight:900,color:col,textShadow:`0 0 18px ${glow}`}}>{txt}</div>;
              })()}
              <span style={{fontFamily:T.mono,fontSize:fhC?11.5:12,fontWeight:800,color:recap.scoreCol,background:`${recap.scoreCol}1a`,border:`1px solid ${recap.scoreCol}55`,borderRadius:7,padding:"3px 9px"}}>{recap.score}/100</span>
            </div>
            {/* Analyse street par street (EV estimée par décision Héro) */}
            {/* En mosaïque, ce titre coûte 20 px de hauteur pour ne rien
                apprendre : les lignes qui suivent portent déjà le nom de leur
                street. Il reste en 1T, où la place existe. */}
            {!fhC&&<div style={{fontFamily:T.brand,fontSize:8.5,color:T.text4,letterSpacing:".12em",marginBottom:6,textAlign:"center"}}>ANALYSE PAR STREET <span style={{color:T.text4,opacity:.7}}>(≈ estimation)</span></div>}
            <div style={{display:"flex",flexDirection:"column",gap:fhC?3:5,marginBottom:fhC?6:10}}>
              {recap.streets.map((st,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:fhC?6:8,padding:fhC?"3px 7px":"6px 9px",background:"rgba(255,255,255,.025)",border:`1px solid ${st.col}33`,borderLeft:`3px solid ${st.col}`,borderRadius:7}}>
                  <span style={{fontFamily:T.brand,fontSize:fhC?9.5:9,fontWeight:800,color:st.col,minWidth:40,letterSpacing:".06em"}}>{st.label}</span>
                  <span style={{fontFamily:T.mono,fontSize:9.5,color:T.text2,flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{st.line}{st.best&&<span style={{color:T.text4}}> · opt: {st.best}</span>}</span>
                  {st.evTxt&&<span style={{fontFamily:T.mono,fontSize:fhC?9.5:8.5,fontWeight:700,color:st.col,whiteSpace:"nowrap"}}>{st.evTxt}</span>}
                  <span style={{fontFamily:T.stats,fontSize:fhC?9.5:8.5,fontWeight:700,color:st.col,whiteSpace:"nowrap"}}>{st.verdict}</span>
                </div>
              ))}
            </div>
            {/* Synthèse : meilleure / pire décision + EV totale */}
            <div style={{display:"flex",gap:6,marginBottom:10,flexWrap:"wrap",justifyContent:"center"}}>
              {recap.best&&<span style={{fontFamily:T.stats,fontSize:9,color:T.green,background:"rgba(16,216,122,.1)",border:"1px solid rgba(16,216,122,.3)",borderRadius:6,padding:"3px 8px"}}>✦ Meilleure : {recap.best}</span>}
              {recap.worst&&<span style={{fontFamily:T.stats,fontSize:9,color:T.red,background:"rgba(255,69,96,.1)",border:"1px solid rgba(255,69,96,.3)",borderRadius:6,padding:"3px 8px"}}>⚠ À revoir : {recap.worst}</span>}
              {recap.decisions>0&&<span style={{fontFamily:T.stats,fontSize:9,color:recap.totalEvLost<0?T.red:T.green,background:recap.totalEvLost<0?"rgba(255,69,96,.1)":"rgba(16,216,122,.1)",border:`1px solid ${recap.totalEvLost<0?"rgba(255,69,96,.3)":"rgba(16,216,122,.3)"}`,borderRadius:6,padding:"3px 8px"}}>EV totale {recap.totalEvLost>=0?"+":""}{fmtNum(recap.totalEvLost,2)}bb</span>}
              {(()=>{
                /* Le pot est VERSÉ à la fin du coup : `fhPot` vaut donc 0 et
                   « Pot final 0bb » n'apprenait plus rien. Ce qui compte est le
                   pot remporté et le résultat net, tous deux dérivés du ledger
                   — jamais d'une étiquette visuelle. */
                const st=fhStateRef.current;
                const potGagne=st?.result?.potAwarded;
                const col=fhNet==null?T.gold:fhNet>0?T.green:fhNet<0?T.red:T.amber;
                return(<>
                  {potGagne!=null&&<span style={{fontFamily:T.stats,fontSize:9,color:T.gold,background:"rgba(255,194,71,.08)",border:"1px solid rgba(255,194,71,.25)",borderRadius:6,padding:"3px 8px"}}>Pot disputé {fmt(roundBb(potGagne))}</span>}
                  {fhNet!=null&&<span style={{fontFamily:T.stats,fontSize:9,color:col,background:`${col}14`,border:`1px solid ${col}44`,borderRadius:6,padding:"3px 8px"}}>Résultat {fhNet>=0?"+":""}{fmtNum(fhNet,1)}bb</span>}
                </>);
              })()}
            </div>
            {/* §1 — UN SEUL CTA « Main suivante » à l'écran. Quand le panneau
                d'analyse est monté (desktop), c'est LUI qui porte la CTA : en
                ajouter une seconde ici produisait deux boutons au même libellé,
                à deux endroits, avec deux nettoyages différents. Sans panneau
                (mobile), le récap reste le seul point de sortie et garde donc
                sa CTA. Le doublon est supprimé à la source, pas masqué en CSS. */}
            <div style={{display:"flex",gap:7,justifyContent:"center"}}>
              {!hasPrimaryNext&&(
                <button className="btn btng" disabled={nextBusy} onClick={callNext}>{numTables===1?nextLabel:nextShortLabel} ►</button>
              )}
              <button className="btn btns" onClick={startFullHand}>↺ Rejouer</button>
            </div>
          </div>
          );
        })()}
      </>
    );

    /* ══ TIMELINE — bas du bandeau droit (maquette v2). Progression de session
       + navigation. Ne chevauche jamais les actions (désormais sous la table). ══ */
    const renderTimeline=()=>{
      const total=spotTotal||20;
      const done=Math.min(spotIndex+(answered!==null?1:0),total);
      const tbtn={width:24,height:24,borderRadius:7,cursor:"pointer",border:"1px solid #16305f",background:"#081527",color:"#cfe0ff",fontSize:10,display:"flex",alignItems:"center",justifyContent:"center"};
      return(
        <div className="mtr-timeline-panel" style={{flexShrink:0,borderTop:"1px solid #152D6E",background:"linear-gradient(180deg,#040B22,#030912)",padding:"5px 10px 6px"}}>
          <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:4}}>
            <span style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:800,letterSpacing:".12em",color:"#54b8ff"}}>TIMELINE</span>
            <div style={{flex:1,height:4,borderRadius:20,background:"#0c1e3e",overflow:"hidden"}}>
              <div style={{height:"100%",width:`${total?done/total*100:0}%`,background:"linear-gradient(90deg,#1F8BFF,#34D8FF)",borderRadius:20,boxShadow:"0 0 8px rgba(52,180,255,.5)",transition:"width .3s"}}/>
            </div>
            <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8,color:T.text3,minWidth:30,textAlign:"right"}}>{done}/{total}</span>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:4,justifyContent:"center"}}>
            <button style={{...tbtn,opacity:.4,cursor:"not-allowed"}} disabled title="Début">⏮</button>
            <button style={{...tbtn,opacity:.4,cursor:"not-allowed"}} disabled title="Précédent">⏪</button>
            <button style={{...tbtn,width:28,height:28,fontSize:12,background:"linear-gradient(135deg,#1F8BFF,#7c3cff)",border:"none",color:"#fff",boxShadow:"0 0 12px rgba(80,120,255,.34)",opacity:nextBusy?.65:1,cursor:nextBusy?"wait":"pointer"}} disabled={nextBusy} onClick={()=>{if(phase==="done")callNext();}} title={phase==="done"?nextLabel:"En cours"}>▶</button>
            <button style={{...tbtn,opacity:nextBusy?.65:1,cursor:nextBusy?"wait":"pointer"}} disabled={nextBusy} onClick={callNext} title={nextLabel}>⏩</button>
            <button style={{...tbtn,opacity:(isLast||nextBusy)?.4:1,cursor:(isLast||nextBusy)?"not-allowed":"pointer"}} disabled={isLast||nextBusy} onClick={callNext} title="Passer">⏭</button>
            <span style={{marginLeft:5,fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:T.text4,border:"1px solid #16305f",borderRadius:5,padding:"2px 6px"}}>1×</span>
            <button style={{...tbtn,marginLeft:1}} onClick={onFocusToggle} title="Focus / plein écran">⛶</button>
          </div>
        </div>
      );
    };

      const renderRightPanel=()=>(
        <div className="t1-right" style={{flex:"0 0 32%",display:"flex",flexDirection:"column",background:"linear-gradient(180deg,#030D2A,#020810)",borderLeft:"1px solid #152D6E",overflow:"hidden",minWidth:0}}>

          {/* HUD compact */}
          <div style={{flexShrink:0,background:"linear-gradient(90deg,#040B1F,#030D2A)",borderBottom:"1px solid #152D6E",padding:"5px 10px",display:"flex",flexWrap:"wrap",gap:4,alignItems:"center"}}>
            <span className="hud-chip hud-pos" style={{fontSize:8.5,padding:"2px 7px"}}>📍 {spot.hpos}</span>
            <span className="hud-chip hud-stack" style={{fontSize:8.5,padding:"2px 7px"}} title="Tapis restant d'Hero">📊 {fmt(heroStackRemaining)}</span>
            <span className="hud-chip hud-spr" style={{fontSize:8.5,padding:"2px 7px"}}>SPR {spr}</span>
            {potOddsStr&&<span className="hud-chip hud-odds" style={{fontSize:8.5,padding:"2px 7px"}}>Odds {potOddsStr}</span>}
            <span style={{marginLeft:"auto",padding:"2px 7px",borderRadius:5,fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:700,background:trainerMode==="gto"?"rgba(52,216,255,.08)":"rgba(255,138,61,.08)",color:trainerMode==="gto"?"#34D8FF":"#FF8A3D",border:`1px solid ${trainerMode==="gto"?"rgba(52,216,255,.2)":"rgba(255,138,61,.2)"}`}}>{trainerMode==="gto"?"GTO":PLATFORM_PROFILES[platform]?.flag||"🦈"}</span>
            <div className="hud-diff" style={{fontSize:8,padding:"1px 6px"}}><span style={{width:5,height:5,borderRadius:"50%",background:diffCol,flexShrink:0}}/>{diffLabel}</div>
          </div>

          {/* ── ZONE SCROLLABLE ── */}
          <div style={{flex:1,overflowY:"auto",overflowX:"hidden",display:"flex",flexDirection:"column",minHeight:0}}>

            {/* VILLAIN THINKING dans la colonne droite */}
            {phase==="villain_thinking"&&(()=>{
              const vp=VILLAIN_PROFILES[spot.vtype];
              return(
                <div style={{flexShrink:0,background:"linear-gradient(135deg,rgba(155,92,255,.1),rgba(155,92,255,.03))",borderBottom:"1px solid rgba(155,92,255,.2)",padding:"10px 12px"}}>
                  <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
                    <div style={{width:38,height:38,borderRadius:"50%",flexShrink:0,background:vp?`${vp.col}18`:"rgba(155,92,255,.15)",border:`2px solid ${vp?vp.col+"66":"rgba(155,92,255,.5)"}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,boxShadow:`0 0 16px ${vp?vp.col+"44":"rgba(155,92,255,.3)"}`,animation:"seatVilActive 1.5s ease-in-out infinite"}}>🤔</div>
                    <div style={{flex:1}}>
                      <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:10,fontWeight:800,color:vp?vp.col:"#9B5CFF",marginBottom:2}}>⚡ {spot.vpos} · {spot.vtype}</div>
                      <div style={{fontSize:8,color:T.text4,fontFamily:T.stats}}>{trainerMode==="exploit"&&vp?`Profil ${spot.vtype} — VPIP ${vp.vpip}%, Agg ${vp.agg}…`:"Calcule la stratégie GTO optimale…"}</div>
                    </div>
                    <span style={{padding:"2px 7px",borderRadius:20,background:"rgba(155,92,255,.08)",border:"1px solid rgba(155,92,255,.2)",fontSize:7.5,fontWeight:700,color:"rgba(155,92,255,.8)"}}>🤖 IA</span>
                  </div>
                  <div style={{overflow:"hidden",borderRadius:2,background:"rgba(155,92,255,.1)"}}>
                    <div className="think-bar" style={{background:`linear-gradient(90deg,${vp?vp.col+"66":"rgba(155,92,255,.5)"},${vp?vp.col:"#9B5CFF"})`}}/>
                  </div>
                </div>
              );
            })()}

            {/* VILLAIN IA HUD — style GTO Wizard moderne */}
            {(()=>{
              const vp=VILLAIN_PROFILES[spot.vtype];
              if(!vp)return null;
              return(
                <div style={{flexShrink:0,padding:"9px 11px 8px",borderBottom:"1px solid #152D6E",background:"rgba(155,92,255,.03)"}}>
                  <div style={{fontSize:7.5,color:"#9B5CFF",fontFamily:T.stats,fontWeight:800,letterSpacing:".1em",marginBottom:6}}>VILLAIN IA</div>
                  <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:7}}>
                    <div style={{width:38,height:38,borderRadius:"50%",flexShrink:0,background:`${vp.col}18`,border:`2px solid ${vp.col}55`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:19,boxShadow:`0 0 14px ${vp.col}33`}}>{vp.ico||"🤖"}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:11,fontWeight:800,color:vp.col,marginBottom:1}}>{spot.vtype}</div>
                      <div style={{fontSize:7.5,color:T.text4,fontFamily:T.stats,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{spot.vpos} · {vp.desc}</div>
                    </div>
                  </div>
                  {[["VPIP",vp.vpip,50,"#34D8FF"],["PFR",vp.pfr,40,"#10D87A"],["Agg",Math.round(vp.agg*20),100,"#FF8A3D"]].map(([lbl,val,max,col])=>(
                    <div key={lbl} style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
                      <span style={{width:24,fontSize:7.5,fontFamily:T.stats,color:T.text4,flexShrink:0}}>{lbl}</span>
                      <div style={{flex:1,height:4,background:"rgba(255,255,255,.06)",borderRadius:2,overflow:"hidden"}}>
                        <div style={{height:"100%",width:`${(val/max)*100}%`,background:col,borderRadius:2,transition:"width .6s"}}/>
                      </div>
                      <span style={{width:26,textAlign:"right",fontSize:7.5,fontFamily:T.mono,color:col,flexShrink:0}}>{lbl==="Agg"?vp.agg:val+"%"}</span>
                    </div>
                  ))}
                  {trainerMode==="exploit"&&vp.exploitTip&&(
                    <div style={{marginTop:5,padding:"4px 7px",borderRadius:5,background:`${vp.col}0C`,border:`1px solid ${vp.col}28`,fontSize:7.5,color:vp.col,fontFamily:T.stats,lineHeight:1.45}}>{vp.exploitTip}</div>
                  )}
                </div>
              );
            })()}

            {/* ── §15 — UN VERDICT NE SURVIT PAS À SA STREET ────────────────
                `heroFeedback` est le verdict de la décision NOTÉE, posée une
                fois pour le spot. En coup complet, cette décision est la
                première d'une série : le badge vert ou rouge du préflop restait
                collé au panneau pendant le flop, le turn et la river, à côté
                d'un en-tête qui annonce pourtant « ANALYSE — RIVER ». Deux
                lectures contradictoires au même endroit.
                Le coup complet a son propre retour par street (`fhFeedback`,
                remis à zéro à chaque changement de street) et son bilan à la
                fin. L'autre point de rendu de ce même bloc porte déjà cette
                garde : on l'aligne. */}
            {answered!==null&&!playingFull&&renderHeroFeedback()}

            {/* ANALYSE GTO */}
            {(()=>{
              const solBlurred=!showSol;
              const accentCols=["#FF4560","#10D87A","#1F8BFF","#FFC247","#9B5CFF"];
              const bestEv=spot.ev[spot.acts[spot.ok]?.id]||0;
              return(
                <div style={{flexShrink:0,padding:"9px 11px 8px",borderBottom:"1px solid #152D6E",position:"relative",overflow:"hidden"}}>
                  <div style={{fontSize:7.5,color:"#34D8FF",fontFamily:T.stats,fontWeight:800,letterSpacing:".1em",marginBottom:6}}>ANALYSE GTO</div>
                  <div style={{display:"flex",flexDirection:"column",gap:4}}>
                    {spot.acts.map((a,i)=>{
                      const freq=spot.freq[a.id]||0;
                      if(freq===0)return null;
                      const isB=i===spot.ok;
                      const col=accentCols[i%accentCols.length];
                      return(
                        <div key={i} style={{display:"flex",alignItems:"center",gap:5}}>
                          <span style={{width:34,fontSize:8,fontFamily:T.stats,fontWeight:700,color:isB?T.green:T.text3,flexShrink:0}}>{a.l}</span>
                          <div style={{flex:1,height:5,background:"rgba(255,255,255,.05)",borderRadius:3,overflow:"hidden"}}>
                            <div style={{height:"100%",width:`${freq}%`,background:col,borderRadius:3,transition:"width .7s"}}/>
                          </div>
                          <span style={{width:24,textAlign:"right",fontSize:8,fontFamily:T.mono,color:isB?T.green:T.text4}}>{freq}%</span>
                          {spot.ev[a.id]!==undefined&&<span style={{width:38,textAlign:"right",fontSize:8,fontFamily:T.mono,color:spot.ev[a.id]>=0?T.green:T.red,flexShrink:0}}>{spot.ev[a.id]>=0?"+":""}{spot.ev[a.id]?.toFixed(1)}</span>}
                        </div>
                      );
                    })}
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:5,marginTop:5}}>
                    <span style={{fontSize:7.5,color:T.text4,fontFamily:T.stats}}>EV optimal :</span>
                    <span style={{fontSize:9,fontFamily:T.mono,fontWeight:700,color:bestEv>=0?T.green:T.amber}}>{bestEv>0?"+":""}{fmtNum(bestEv,2)}bb</span>
                  </div>
                  {solBlurred&&(
                    <div className="sol-lock">
                      <span style={{fontSize:16}}>🔒</span>
                      <span style={{fontSize:8,fontFamily:T.stats,fontWeight:700,color:T.text3,letterSpacing:".05em"}}>Solution masquée</span>
                      <button onClick={onToggleSol} className="sol-toggle-btn sol-hidden" style={{marginTop:5,fontSize:8,padding:"3px 10px"}}>Révéler</button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ANALYSE EXPLOIT */}
            {(()=>{
              const solBlurred=!showSol;
              const vp=VILLAIN_PROFILES[spot.vtype];
              return(
                <div style={{flexShrink:0,padding:"8px 11px",borderBottom:"1px solid #152D6E",position:"relative",overflow:"hidden"}}>
                  <div style={{fontSize:7.5,color:"#FF8A3D",fontFamily:T.stats,fontWeight:800,letterSpacing:".1em",marginBottom:5}}>ANALYSE EXPLOIT</div>
                  <div style={{fontSize:8,color:T.text3,fontFamily:"'Inter',sans-serif",lineHeight:1.5,marginBottom:4}}>{spot.expl||"Analysez la range villain et choisissez l'action exploitative optimale."}</div>
                  {vp&&<div style={{padding:"4px 7px",borderRadius:5,background:`${vp.col}10`,border:`1px solid ${vp.col}28`,fontSize:7.5,color:vp.col,fontFamily:T.stats}}>Agg: {vp.agg} · {vp.desc}</div>}
                  {solBlurred&&(
                    <div className="sol-lock">
                      <span style={{fontSize:16}}>🔒</span>
                      <span style={{fontSize:8,fontFamily:T.stats,fontWeight:700,color:T.text3,letterSpacing:".05em"}}>Solution masquée</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* HISTORIQUE — chemin d'action complet jusqu'à Hero (préflop reconstruit) + actions live */}
            {(()=>{
              const fullLog=[...(spotCtx.preActions||[]),...handLog];
              return(
            <div style={{flexShrink:0,padding:"8px 11px",borderBottom:"1px solid #152D6E"}}>
              <div style={{fontSize:7.5,color:"#FFC247",fontFamily:T.stats,fontWeight:800,letterSpacing:".1em",marginBottom:5}}>HISTORIQUE</div>
              {fullLog.length>0?(
                <div style={{display:"flex",flexDirection:"column",gap:3}}>
                  {fullLog.map((t,i)=>{
                    const isHeroRow=t.position===spot.hpos;
                    return(
                    <div key={i} style={{display:"flex",alignItems:"center",gap:4,opacity:t.actionType==="FOLD"?.55:1}}>
                      <span style={{width:26,fontSize:7.5,fontFamily:T.stats,fontWeight:700,color:isHeroRow?T.gold:T.text3,padding:"1px 4px",borderRadius:3,background:isHeroRow?"rgba(255,194,71,.1)":"rgba(255,255,255,.04)",border:`1px solid ${isHeroRow?"rgba(255,194,71,.25)":"rgba(255,255,255,.06)"}`,flexShrink:0}}>{t.position}</span>
                      <span className={`tlact ${tlCls(t.actionType)}`} style={{fontSize:7.5,padding:"1px 5px"}}>{trainerActionVerb(t.actionType)}</span>
                      {(t.displayAmount??t.amountBb)>0&&<span style={{fontSize:7.5,fontFamily:T.mono,color:T.amber,marginLeft:"auto"}}>{fmt(t.displayAmount??t.amountBb)}</span>}
                      {t.potAfterAction>0&&<span style={{fontSize:7.5,fontFamily:T.mono,color:T.text4,marginLeft:(t.displayAmount??t.amountBb)>0?0:"auto"}}>P {fmt(t.potAfterAction)}</span>}
                    </div>
                    );
                  })}
                  {answered===null&&<div style={{display:"flex",alignItems:"center",gap:4,marginTop:1}}>
                    <span style={{width:26,fontSize:7.5,fontFamily:T.stats,fontWeight:800,color:T.gold,padding:"1px 4px",borderRadius:3,background:"rgba(255,194,71,.14)",border:"1px solid rgba(255,194,71,.35)",flexShrink:0}}>{spot.hpos}</span>
                    <span style={{fontSize:7.5,color:T.gold,fontFamily:T.stats,fontStyle:"italic"}}>à toi de jouer{spotCtx.facing?` — face à ${spotCtx.facing.label.toLowerCase()} ${fmt(spotCtx.facing.amount)}`:(/^pre/i.test(spot.street||"")?" — premier à parler":` — ${spot.vpos} check`)}</span>
                  </div>}
                </div>
              ):(
                <div style={{fontSize:8.5,color:T.text4,fontFamily:T.stats,fontStyle:"italic"}}>Pas encore d'actions</div>
              )}
            </div>
              );
            })()}

            {/* INFORMATIONS */}
            <div style={{flexShrink:0,padding:"8px 11px",borderBottom:"1px solid #152D6E"}}>
              <div style={{fontSize:7.5,color:"#10D87A",fontFamily:T.stats,fontWeight:800,letterSpacing:".1em",marginBottom:5}}>INFORMATIONS</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"3px 8px"}}>
                {[
                  ["Street",spot.street,"#34D8FF"],
                  ["Pot",fmt(currentPotBb||1.5),T.gold],
                  ["Stack",fmt(parseFloat(spot.stack)||100)+" bb",T.amber],
                  ["SPR",spr,T.text3],
                  ...(spot.toCall>0?[["Pot odds",potOddsStr,"#FF8A3D"]]:[] ),
                  ["Difficulté",spot.diff===1?"Débutant":spot.diff===2?"Inter.":spot.diff===3?"Avancé":"Expert",spot.diff===1?T.green:spot.diff===2?T.amber:spot.diff===3?T.red:"#9B5CFF"],
                ].map(([lbl,val,col])=>(
                  <div key={lbl} style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <span style={{fontSize:7.5,color:T.text4,fontFamily:T.stats}}>{lbl}</span>
                    <span style={{fontSize:8.5,fontFamily:T.mono,fontWeight:700,color:col}}>{val}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* EV RÉSULTATS */}
            {phase==="done"&&answered!==null&&(
              <div style={{flexShrink:0}}>{renderEvResults()}</div>
            )}

            {/* FULL-HAND : actions accessibles même solution masquée */}
            {renderFhActions()}

            {/* ══ AIDE MULTI-TABLE — contenu de l'ex-bandeau bas, intégré ici quand
               la solution est affichée (numTables>1). Piloté par le spot de la table active. ══ */}
            {numTables>1&&showSol&&(()=>{
              const acts=Array.isArray(spot?.acts)?spot.acts:[];
              const sk=(i,f)=>acts[i]?.l||f;
              return(
                <div className="pf-mtp-help">
                  <div className="pf-mtp-title" style={{color:"#54b8ff"}}>INSTRUCTIONS</div>
                  <div className="pf-mtp-help-instr">
                    <strong>{(spot?.street||"PREFLOP").toUpperCase()} · {spot?.hpos||"Hero"}</strong>
                    <span>{spot?.desc||"Prends la meilleure décision sur cette table."}</span>
                  </div>
                  <div className="pf-mtp-title" style={{color:"#54b8ff",marginTop:8}}>RACCOURCIS</div>
                  <div className="pf-mtp-help-keys">
                    {[["F1",sk(0,"Fold")],["F2",sk(1,"Check/Call")],["F3",sk(2,"Bet/Raise")],["F4",sk(3,"Bet Pot/All-in")]].map(([k,l])=>(
                      <div key={k} className="pf-mtp-help-key"><span className="kk">{k}</span><span className="kl">{l}</span></div>
                    ))}
                  </div>
                  <div className="pf-mtp-title" style={{color:"#54b8ff",marginTop:8}}>RAPPELS · ACTIONS RAPIDES</div>
                  <ul className="pf-mtp-help-list">
                    <li>La table active (halo bleu) reçoit les raccourcis F1–F4.</li>
                    <li>Clique une autre table pour la rendre active.</li>
                    <li>Min = mise minimale · 2.5x/3x/3.5x/4x = multiplier · All-in = tapis.</li>
                    <li>+/- = ajuster le montant.</li>
                  </ul>
                </div>
              );
            })()}

          </div>{/* ── fin zone scrollable ── */}

          {/* ══ TIMELINE — bas du bandeau droit (maquette v2). Les actions Héro
             sont désormais centrées sous la table : plus aucun chevauchement. ══ */}
          {renderTimeline()}

        </div>
      );

    if(is1T) return(
      <div style={{display:"flex",flexDirection:"column",height:"100%",background:"#030712",overflow:"hidden"}}>

        {/* ── BARRE TOP : streets + timeline (desktop) ── */}
        <div className="trainer-topstrip" style={{flexShrink:0,background:"linear-gradient(90deg,#030D2A,#040B1F)",borderBottom:"1px solid #152D6E",padding:"5px 14px",display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",minHeight:34}}>
          {/* Streets pills */}
          {STREETS.map(s=>{
            const done=STREETS.indexOf(s)<STREETS.indexOf(spot.street);
            const cur=s===spot.street;
            return <span key={s} style={{
              padding:"2px 10px",borderRadius:20,fontSize:9.5,fontFamily:T.stats,fontWeight:700,letterSpacing:".05em",
              background:cur?"rgba(255,194,71,.14)":done?"rgba(16,216,122,.08)":"rgba(255,255,255,.03)",
              color:cur?T.gold:done?T.green:T.text4,
              border:`1px solid ${cur?"rgba(255,194,71,.35)":done?"rgba(16,216,122,.18)":"transparent"}`,
              boxShadow:cur?"0 0 10px rgba(255,194,71,.15)":"none",
            }}>{s}</span>;
          })}
          <span style={{width:1,height:14,background:"#152D6E",margin:"0 3px"}}/>
          {/* Timeline actions */}
          {tl.map((t,i)=>(
            <span key={i} style={{display:"flex",alignItems:"center",gap:3}}>
              <span style={{fontSize:9,color:T.text4,fontFamily:T.stats,fontWeight:700}}>{t.pos}</span>
              <span className={`tlact ${tlCls(t.act)}`} style={{fontSize:9}}>{t.lbl}</span>
              {i<tl.length-1&&<span style={{color:T.text4,fontSize:9}}>›</span>}
            </span>
          ))}
          {thinking&&<span className="think" style={{marginLeft:4}}><span>·</span><span>·</span><span>·</span></span>}
          {/* Timer */}
          {phase==="hero"&&answered===null&&(
            <span style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:6}}>
              <span style={{fontFamily:T.mono,fontSize:9,color:timerPct<25?T.red:T.text4,fontWeight:timerPct<25?700:400}}>{timerSec>0?Math.ceil(timerPct/100*timerSec)+"s":"∞"}</span>
              <div className="action-timer" style={{width:64,borderRadius:2}}>
                <div className={`action-timer-bar${timerPct<20?" urgent":""}`} style={{width:timerPct+"%"}}/>
              </div>
            </span>
          )}
        </div>

        {/* ── MOBILE : streets + timer compacts (sous la barre Zone 1) ── */}
        <div className="mtr-spothead">
          {STREETS.map(s=>{
            const done=STREETS.indexOf(s)<STREETS.indexOf(spot.street);
            const cur=s===spot.street;
            return <span key={s} className={`mtr-street${cur?" cur":done?" done":""}`}>{s.slice(0,4)}</span>;
          })}
          {phase==="hero"&&answered===null&&(
            <span style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:5,flexShrink:0}}>
              <span style={{fontFamily:T.mono,fontSize:10,fontWeight:700,color:timerPct<25?T.red:T.text3}}>{timerSec>0?Math.ceil(timerPct/100*timerSec)+"s":"∞"}</span>
              <span className="mtr-timer-track"><span className="mtr-timer-fill" style={{width:timerPct+"%",background:timerPct<25?"#FF4560":"linear-gradient(90deg,#FFC247,#FF9800)"}}/></span>
            </span>
          )}
          {phase!=="hero"&&tl.length>0&&(
            <span style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:3,flexShrink:0}}>
              <span style={{fontSize:8,color:T.text4,fontFamily:T.stats,fontWeight:700}}>{tl[tl.length-1].pos}</span>
              <span className={`tlact ${tlCls(tl[tl.length-1].act)}`} style={{fontSize:8,padding:"1px 6px"}}>{tl[tl.length-1].lbl}</span>
            </span>
          )}
        </div>

        {/* ── HUD ── (mobile : masqué ici, re-rendu sous l'historique — cf. .pf-spot-info-bottom) */}
        <div className="trainer-hud trainer-hud-top">
          <span className="hud-chip hud-pos">📍 {spot.hpos}</span>
          <span className="hud-chip hud-stack" title="Tapis restant d'Hero">📊 {fmt(heroStackRemaining)}</span>
          <span className="hud-chip hud-spr">SPR {spr}</span>
          {potOddsStr&&<span className="hud-chip hud-odds">Pot Odds {potOddsStr}</span>}
          <span className="hud-chip hud-eff" style={{background:"rgba(155,92,255,.08)",color:"#9B5CFF",border:"1px solid rgba(155,92,255,.15)"}}>🃏 {spot.fmt}</span>
          {/* Mode badge dans le HUD */}
          <span style={{
            padding:"2px 7px",borderRadius:5,
            fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:700,
            background:trainerMode==="gto"?"rgba(52,216,255,.08)":"rgba(255,138,61,.08)",
            color:trainerMode==="gto"?"#34D8FF":"#FF8A3D",
            border:`1px solid ${trainerMode==="gto"?"rgba(52,216,255,.2)":"rgba(255,138,61,.2)"}`,
          }}>{trainerMode==="gto"?"GTO":PLATFORM_PROFILES[platform]?.flag||"🦈"}</span>
          <div className="hud-diff">
            <span style={{width:6,height:6,borderRadius:"50%",background:diffCol,flexShrink:0}}/>
            {diffLabel}
          </div>
        </div>

        {/* ── TOAST ── */}
        {showToast&&<div className="error-toast"><span className="error-toast-icon">⚠</span>{showToast}</div>}

        {/* ── ZONE PRINCIPALE : 2 COLONNES desktop / pile verticale mobile ── */}
        <div className="t1-row" style={{flex:1,display:"flex",minHeight:0,overflow:"hidden"}}>

        {/* ══ COLONNE GAUCHE : TABLE (68% desktop · plein écran mobile) ══ */}
        {/* Refonte V2 : la table occupe toute la largeur — le panneau droit est
           désormais la colonne partagée V2 rendue par le parent (même logique
           que le multi). */}
        <div className="t1-left" data-nplayers={seatOrder.length} style={{flex:"1 1 auto",minWidth:0,display:"flex",flexDirection:"column",background:"radial-gradient(ellipse at 50% 40%,#050F28 0%,#020810 100%)",overflow:"hidden"}}>

         {/* Le 1T RESPIRAIT : la zone de table prend la hauteur que lui laisse le
             bandeau de décision, si bien que le feutre passait de 606x454 (ar 1.34)
             à 606x393 (ar 1.54) selon la street — mesuré. Les sièges, posés sur
             l'ellipse en %, se déplaçaient donc à chaque changement d'état. Même
             conteneur de proportion que la mosaïque : la forme est constante, seule
             la taille suit la place disponible. */}
         <div className="t1-zone-fit" style={isMobile?undefined:(()=>{
           const ar=trainerZoneAspect(1,trainingLayout.tableGeometry).toFixed(4);
           return{"--pf-zone-ar-min":ar,"--pf-zone-ar-max":ar};
         })()}>
         <div className="t1-table-area" ref={ringScaleRef} data-pf-spot={spotProbe} data-pf-ledger={ledgerProbe} data-pf-fullhand={fullHandProbe} style={{
           position:"relative",minHeight:0,overflow:"hidden",
           "--pf-d-board-zoom":trainerBoardZoom(1,{feltH:feltHeightPx(ringGeom,1,trainingLayout.tableGeometry),tight:tightViewport,corridorPx}),
           /* §23/§36 — plafond du badge de mise, en fraction de la table. La
              géométrie borne ses dégagements avec la MÊME valeur : décrire un
              badge plus large que celui qu'on peint, ou l'inverse, remet le tas
              sur le board. */
           "--pf-bet-max-w":`${betBadgeMaxWidthPx(1,feltWidthPx)}px`,
         }}>

          {/* Focus Mode button */}
          {onFocusToggle&&<div className={`focus-mode-btn${focusMode?" on":""}`} title={focusMode?"Quitter le focus":"Mode focus"} onClick={onFocusToggle}>{focusMode?"⊡":"⊠"}</div>}

          {/* ── Post-Decision Feedback overlay (§8) — macaron ✓/✕ de LA décision de spot.
               Strictement temporaire : masqué dès qu'on enchaîne en Main complète
               (playingFull) → le ✓ préflop ne persiste plus sur le board du flop
               (bug §8). Réinitialisé au spot suivant via setAnswered(null). ── */}
          {phase==="done"&&answered!==null&&!playingFull&&showSpotMacaron&&(()=>{
            const bestEv=spot.ev[spot.acts[spot.ok]?.id]||0;
            const myEv=spot.ev[spot.acts[answered]?.id]||0;
            const evDiff=myEv-bestEv;
            const isBest=answered===spot.ok;
            const ico=isBest?"✔":evDiff>=-0.3?"≈":"✖";
            const col=isBest?"#10D87A":evDiff>=-0.3?"#FFC247":"#FF4560";
            const glw=isBest?"rgba(16,216,122,.4)":evDiff>=-0.3?"rgba(255,194,71,.4)":"rgba(255,69,96,.4)";
            const fbPt=feedbackPointFor(seatOrder.length,isMobile);
            return(
              <div className="post-decision-feedback" key={answered} style={{top:`${fbPt.y}%`,left:`${fbPt.x}%`}}>
                <div style={{width:54,height:54,borderRadius:"50%",background:`radial-gradient(circle,${col}25,${col}08)`,border:`2.5px solid ${col}`,display:"flex",alignItems:"center",justifyContent:"center",boxShadow:`0 0 20px ${glw},0 0 40px ${glw.replace(".4",".2")}`}}>
                  <span style={{fontSize:24,fontWeight:900,color:col,textShadow:`0 0 14px ${col}`}}>{ico}</span>
                </div>
                {evDiff!==0&&<span style={{fontSize:9.5,fontFamily:"'JetBrains Mono',monospace",fontWeight:700,color:col,background:`${col}15`,padding:"2px 7px",borderRadius:8,border:`1px solid ${col}30`}}>{evDiff>=0?"+":""}{fmtNum(evDiff,2)} bb EV</span>}
              </div>
            );
          })()}

          {/* ── Feedback TEMPORAIRE de décision Full Hand (§60) — ✓/✗ + EV estimée,
               se fade après ~1.6s, nettoyé avant la carte suivante. ── */}
          {playingFull&&fhFeedback&&(()=>{
            const q=fhFeedback.quality;
            const ico=q==="best"?"✔":q==="ok"?"✓":q==="imprecise"?"≈":"✖";
            const col=(q==="best"||q==="ok")?"#10D87A":q==="imprecise"?"#FFC247":"#FF4560";
            const glw=`${col}66`;
            const fbPt=feedbackPointFor(seatOrder.length,isMobile);
            return(
              <div className="post-decision-feedback" key={fhFeedback.id} style={{top:`${fbPt.y}%`,left:`${fbPt.x}%`}}>
                <div style={{width:54,height:54,borderRadius:"50%",background:`radial-gradient(circle,${col}25,${col}08)`,border:`2.5px solid ${col}`,display:"flex",alignItems:"center",justifyContent:"center",boxShadow:`0 0 20px ${glw}`}}>
                  <span style={{fontSize:24,fontWeight:900,color:col,textShadow:`0 0 14px ${col}`}}>{ico}</span>
                </div>
                {fhFeedback.evDelta!==0&&<span style={{fontSize:9.5,fontFamily:"'JetBrains Mono',monospace",fontWeight:700,color:col,background:`${col}15`,padding:"2px 7px",borderRadius:8,border:`1px solid ${col}30`}}>{fhFeedback.evDelta>=0?"+":""}{fmtNum(fhFeedback.evDelta,2)} bb EV</span>}
              </div>
            );
          })()}

          {/* ── FEUTRE OVALE PREMIUM ── */}
          <div className={`felt-oval${errorFlash?" pf27-err":phase==="hero"?" pf27-turn":""}`} style={trainerFeltStyle(1,{phase,errorFlash,geometry:trainingLayout.tableGeometry})}>
            {/* Rail intérieur — double ring premium */}
            <div style={feltRailStyle(1,"outer",trainingLayout.tableGeometry)}/>
            <div style={feltRailStyle(1,"inner",trainingLayout.tableGeometry)}/>

            {/* POT */}
            {(()=>{
              const hasBoard=(!playingFull&&spot.board.length>0)||(playingFull&&fhVisBoard.length>0);
              const potVal=potAffiche;
              /* Ancre UNIQUE (trainerTableGeometry) : le rendu et la cible des
                 mises lisent le meme %, sinon la mise ne vise pas le pot reel. */
              const potPt=centreAnchors.pot;
              return hasBoard?(
                /* Pot compact au-dessus du board */
                <div className={`pf-pot-readout compact${potAnim?" pot-val-pop":""}`} style={{position:"absolute",top:`${potPt.y}%`,left:`${potPt.x}%`,transform:"translate(-50%,-50%)",zIndex:TABLE_Z.pot}}>
                  <TrainingPotStack value={potVal} compact themeKey={effChipTheme} colorKey={chipColor} sizeMode={chipSizeMode} tableMode={1}/>
                  <span className="pf-pot-label">POT</span>
                  <span className="pf-pot-value">{fmt(potVal)}</span>
                </div>
              ):(
                /* Pot centré quand pas de board (preflop). Mobile : descendu à 37%
                   (le pot non-compact est plus haut → à 32% il chevauchait la plaque
                   du siège du haut, §8). Sans board, l'espace sous le pot est libre. */
                <div className={`pf-pot-readout${potAnim?" pot-val-pop":""}`} style={{position:"absolute",top:`${potPt.y}%`,left:`${potPt.x}%`,transform:"translate(-50%,-50%)",zIndex:TABLE_Z.pot}}>
                  <TrainingPotStack value={potVal} themeKey={effChipTheme} colorKey={chipColor} sizeMode={chipSizeMode} tableMode={1}/>
                  <span className="pf-pot-label">POT</span>
                  <span className="pf-pot-value">{fmt(potVal)}</span>
                </div>
              );
            })()}

            {/* BOARD — centré, taille contractuelle 1T pour éviter les collisions avec sièges/mises */}
            {((!playingFull&&spot.board.length>0)||(playingFull&&fhVisBoard.length>0))&&(
              <div className="pf-board-zone" key={`board-${boardKey}`} style={{position:"absolute",top:`${(centreAnchors.board||{y:49}).y}%`,left:`${boardPointFor(1).x}%`,transform:"translate(-50%,-50%)",display:"flex",gap:boardGap,zIndex:TABLE_Z.board,alignItems:"center",
                filter:"drop-shadow(0 4px 16px rgba(0,0,0,.7))"}}>
                {(!playingFull?spot.board:fhVisBoard).map((c,i)=>(
                  <div key={i} className="board-card-in" style={{animationDelay:`${i*.09}s`}}>
                    <Card r={c.r} s={c.s} size={boardSize} delay={0}/>
                  </div>
                ))}
              </div>
            )}
            {/* Phase flash overlay */}
            {phaseFlash&&<div className="phase-flash"/>}
            {potDelta&&<div className="pot-delta" style={{top:`${centreAnchors.pot.y-7}%`,left:`${centreAnchors.pot.x}%`}}>+{fmt(potDelta.amount)}</div>}
            <ChipAnimation event={chipMove} compact={false}/>
            {/* CHIP HERO → POT */}
            <CollectChips chips={collectChips} pot={centreAnchors.pot} anchorOf={anchorForSeat} numTables={numTables}/>
            {heroChip&&<div className="chip-hero-fly"><span>{heroChip}</span></div>}
            {/* CHIP VILLAIN → POT */}
            {vilChip&&<div className="chip-vil-fly"><span>{vilChip}</span></div>}
            {/* CHIP ANIMATION legacy */}
            {chipAnim&&<div className="chip-fly"><span>{chipAnim}</span></div>}
          </div>

          {/* ══ SIÈGES 1T — Seat cards concept premium ══ */}
          {seatOrder.map(pos=>{
            const coord=seats1T[pos];
            if(!coord)return null;
            const isH=pos===spot.hpos, isV=pos===spot.vpos;
            const seatState=seatStates[pos]||{};
            const seatFolded=isH?heroFolded:!!seatState.folded;
            const seatMultiway=!!seatState.multiway&&!isH&&!isV&&!seatFolded;
            /* §14 — main abattue de ce siège, s'il y en a une. Un joueur couché ne
               montre jamais : la garde reste ici même si le moteur est déjà d'accord. */
            const seatRevealedHand=(!isH&&!seatFolded&&fhRevealed)?(fhRevealed[pos]||null):null;
            const isActive=(activePlayerId==="hero"&&isH)||(activePlayerId==="villain"&&isV)||(!!activePlayerId&&activePlayerId===pos);
            const isDone=answered!==null;
            const col=isH?T.gold:isV?"#c090ff":T.text3;
            const seatLiveAction=tableAction?.position===pos?tableAction:null;
            const seatLoggedAction=[...handLog].reverse().find(a=>a.position===pos);
            const seatActionSource=seatLiveAction||seatLoggedAction||null;
            const lastAct=isH&&isDone
              ?{...spot.acts[answered],id:seatActionSource?.actionType||spot.acts[answered]?.id,l:seatActionSource?.displayLabel||spot.acts[answered]?.l}
              :isV&&vact?{id:seatActionSource?.actionType||vact.action,l:seatActionSource?.displayLabel||vact.label}:null;
            const actCls=lastAct?
              lastAct.id==="FOLD"?"action-fold":
              lastAct.id==="CALL"?"action-call":
              lastAct.id==="CHECK"||lastAct.id==="CHECK_BACK"?"action-check":
              lastAct.id==="RAISE"||lastAct.id==="3BET"||lastAct.id==="4BET"||lastAct.id==="5BET"?"action-raise":
              lastAct.id==="ALLIN"?"action-allin":"action-bet":"";
            const vp=isV?(VILLAIN_PROFILES[spot.vtype]||{vpip:22,pfr:18}):SEAT_DEFAULT_STATS[pos]||{vpip:22,pfr:18};
            /* ── LE TAPIS DU SIÈGE EST LU, PLUS ÉCRIT EN DUR (C2) ────────────
               Ici vivait `const displayStack = isH ? spot.stack : 60`. Le tapis
               adverse ne dépendait ni du spot, ni du filtre « STACK EFFECTIF »,
               ni de ce que le vilain venait d'engager. Il descend maintenant du
               ledger : profondeur du spot moins engagement du siège. */
            const displayStack=seatRemainingStack(pos);
            // Densité : sur les grandes tables mobiles (7-9 joueurs) on réduit les avatars pour les désengorger.
            const nSeats=seatOrder.length;
            const denseScale=!isMobile||nSeats<=6?1:nSeats===7?0.9:nSeats===8?0.82:0.76;
            // Tables DENSES sur DESKTOP : la réduction n'existait que sur mobile, donc
            // les 9 grappes du 9-max se percutaient sur les flancs — mesuré : plaque MP
            // recouverte par les cartes de LJ (47x25px). L'anneau ne peut pas s'élargir
            // (les sièges sont déjà posés sur le rail), c'est donc le bloc qui maigrit.
            // Le Hero garde sa taille pleine : sa grappe est seule en bas-centre et
            // c'est la main qu'on doit lire.
            const webDense=isMobile||isH||nSeats<=6?1:nSeats===7?0.94:nSeats===8?0.88:0.82;
            /* §7/§23 — taille du médaillon : une FRACTION du feutre, plus un nombre
               de pixels corrigé par point de rupture. Voir trainerAvatarPaintedPx. */
            const avSz=isMobile?Math.round((isH?41:35)*denseScale):trainerAvatarSizeVar({feltW:feltWidthPx,hero:isH,dense:webDense});
            const hasBet=isH&&isDone&&!["FOLD","CHECK","CHECK_BACK","WIN"].includes(lastAct?.id);
            const hasVilBet=isV&&vact&&!["FOLD","CHECK","WIN"].includes(lastAct?.id||vact.action);
            const eventAmount=roundBb(seatActionSource?.actionEvent?.displayAmount??seatActionSource?.displayAmount??seatActionSource?.committedAmount??seatActionSource?.amountBb??0);
            const heroBetAmt=hasBet?eventAmount:0;
            const vilBetAmt=hasVilBet?eventAmount:0;
            // ── Jetons « pré-décision » : ce que chacun a engagé AVANT que Hero agisse ──
            // (open/3-bet/c-bet du vilain + open déjà investi par Hero) — indispensable
            // pour comprendre pourquoi Hero doit call/3-bet/defend.
            /* ── UN ENGAGEMENT POSÉ NE S'EFFACE PAS PARCE QU'UN AUTRE A PARLÉ ──
               Ces jetons n'étaient peints que TANT QUE personne n'avait agi
               (`!isDone && !vact`). Dès que Hero répondait, l'open du vilain —
               ou sa propre relance — disparaissait de la table alors qu'il était
               toujours dans le pot : mesuré en 4T, « POT 16bb » avec pour tout
               jeton la blinde de la SB. Un engagement quitte le siège quand il
               est COLLECTÉ vers le pot (§27), pas avant. */
            const preDecision=!playingFull&&!spotChipsPerimes;
            let preChipAmt=0,preChipLabel=null;
            if(preDecision){
              if(isV&&spotCtx.facing&&spotCtx.facing.position===pos){preChipAmt=spotCtx.facing.amount;preChipLabel=spotCtx.facing.label;}
              else if(isH&&spotCtx.heroCommitted>(TRAINER_BLINDS[pos]||0)){preChipAmt=spotCtx.heroCommitted;}
              else if(!isH&&!isV&&seatState.invested>0){preChipAmt=seatState.invested;preChipLabel=seatState.lastLabel||"Call";}
            }
            // Le montant vient de l'engagement de street (source unique, cf. seatChipAmount).
            const betAmt=seatChipAmount(pos);
            const chipLabel=trainerChipVerb((hasBet||hasVilBet)
              ?(seatActionSource?.actionLabel||trainerActionDisplayVerb(seatActionSource?.actionType,lastAct))
              :(preChipLabel||seatState.lastLabel||null));
            const actionPt=getSeatRelativeMarkerPosition({layout:trainingLayout,pos,markerType:"BET",hasBoard:hasVisibleBoard,numTables:1,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
            const cpx=actionPt.x;
            const cpy=actionPt.y;
            const isTopSeat1T=coord.y<=24;
            const isBottomSeat1T=coord.y>=68;
            /* ── §4/§5/§6 — LE CÔTÉ INTÉRIEUR D'UN SIÈGE SE CALCULE ──────────
               Il était décidé par un seuil vertical (`coord.y<=40`), qui ne
               connaît que « en haut » et « en bas ». Un joueur de FLANC recevait
               donc ses cartes AU-DESSUS de sa tête alors que le centre est à son
               côté — c'est le défaut signalé sur le BB. Mesuré, écart angulaire
               entre l'axe siège→pot et l'axe avatar→cartes : moyenne 29.6°,
               maximum 81.8°, SB à 60.6°.
               `seatAxis` rend la direction du centre, quantifiée sur quatre axes
               (cf. trainerSeatAnchors pour l'arbitrage diagonale). */
            const axis1T=seatAxisClear({seat:coord,centre:feltCentrePct,area:seatAreaPx,forbidden:centreExclusion,cardsPx:seatCardsPx(isH),avatarPx:avSz,gapPx:isMobile?2:5});
            const heroCardSizeForSeat1T=isMobile?heroCardSize1T:isTopSeat1T?"1t-hero-top":isBottomSeat1T?"1t-hero-bottom":heroCardSize1T;
            const heroCardGapForSeat1T=isMobile?3:(isTopSeat1T?5:isBottomSeat1T?5:8);
            /* Écart avatar ↔ cartes. Il n'est plus une marge du flux (les cartes
               sont hors flux) mais l'écart de la zone intérieure, publié en
               variable CSS : une seule valeur, quel que soit l'axe. */
            const inwardGap1T=isMobile?2:(isH?((seatOrder.length===7||seatOrder.length===6)?7:5):5);
            /* Le zoom des cartes du Hero doit partir du bord COLLÉ à l'avatar,
               sinon réduire les cartes ouvre un trou entre elles et lui. */
            const inwardOrigin1T=axis1T==="up"?"bottom center":axis1T==="down"?"top center":axis1T==="left"?"right center":"left center";
            return(
              <React.Fragment key={pos}>

                {/* ── LE SIÈGE EST UN POINT, ET CE POINT EST L'AVATAR (§3/§8) ──
                    Trois zones, indépendantes entre elles et toutes liées au même
                    point d'anneau :
                      · EN FLUX      le slot avatar, et lui seul → la boîte du
                                     siège se réduit au médaillon, si bien qu'un
                                     translate(-50%,-50%) pose son CENTRE sur
                                     l'anneau doré quels que soient le contenu,
                                     la street et la structure de table ;
                      · HORS FLUX    la zone INTÉRIEURE (les cartes), du côté du
                                     centre de la table ;
                      · HORS FLUX    la zone EXTÉRIEURE (identité, statut,
                                     action), à l'opposé — donc jamais entre le
                                     joueur et le board (§19).
                    Avant, le point d'anneau positionnait le BLOC entier et un
                    `translate(…,-40%)` réglé à la main tentait de rattraper le
                    décalage. Il ne pouvait pas : la hauteur du bloc change avec
                    la street. Mesuré, rayon normalisé du centre d'avatar sur
                    l'ellipse (ρ=1 ⇒ sur l'anneau) : moyenne 0.88, minimum 0.64 —
                    CO 0.68, BTN 0.69, BB 0.71, soit un tiers du rayon À
                    L'INTÉRIEUR du tapis. C'est la mesure du défaut « SB et BB
                    trop centrés ».
                    La mosaïque avait déjà cette architecture ; le 1T la rejoint,
                    et les deux passent d'un axe vertical à un axe RADIAL. */}
                <PlayerSeat pos={pos} mode="1T" radial={axis1T}
                  className={`pf-seat-avatar-anchored${axis1T==="down"?" pf-seat-inverted":""}`}
                  style={{left:`${coord.x}%`,top:`${coord.y}%`,zIndex:TABLE_Z.seat,"--pf-seat-gap":`${inwardGap1T}px`}}>

                  {/* ── ZONE INTÉRIEURE : les cartes, entre le joueur et le board ── */}
                  <div className="pf-seat-inward pf-seat-above">
                    {isV&&!seatFolded&&(
                      <div style={{position:"relative"}}>
                        <SeatOpponentCards revealed={seatRevealedHand} size={villainCardSize1T} animated={isV&&(thinking||fhVilThink)&&!seatFolded} gap={3}/>
                        {(thinking||(playingFull&&fhVilThink))&&(
                          <div className="pf-seat-think" style={{position:"absolute",top:-14,left:"50%",transform:"translateX(-50%)"}}>
                            <span className="think" style={{fontSize:10}}><span>·</span><span>·</span><span>·</span></span>
                          </div>
                        )}
                      </div>
                    )}
                    {!isH&&!isV&&denseScale>=1&&!seatFolded&&(
                      <SeatOpponentCards revealed={seatRevealedHand} size={villainCardSize1T} gap={2} muted={!seatMultiway}/>
                    )}
                    {isH&&(
                      <HeroHoleCards cards={spot.hand} size={heroCardSizeForSeat1T} folded={seatFolded} gap={heroCardGapForSeat1T} style={{transform:heroCardScale<1?`scale(${heroCardScale})`:undefined,transformOrigin:inwardOrigin1T,filter:"drop-shadow(0 8px 22px rgba(0,0,0,.86)) drop-shadow(0 0 16px rgba(0,191,255,.34))"}}/>
                    )}
                  </div>

                  {/* ── EN FLUX : le slot avatar. C'est la boîte du siège. ── */}
                  <div className={`player-card-1t pf-seat-avatar-slot${isH?" hero":isV?" villain":""}${isActive?(isH?" active-hero":" active-vil"):""}${seatFolded?" seat-folded":""}${seatMultiway?" seat-multiway":""}`} data-dense={denseScale<1?"1":undefined} data-webdense={webDense<1?String(nSeats):undefined} data-profile={isH?"hero":isV?trainerAvatarKey(spot.vtype):trainerAvatarKey(seatState.profile||trainerSeatAvatarProfile(pos))}>
                    <PlayerAvatarPremium isHero={isH} isVillain={isV} profile={isV?spot.vtype:isH?"Hero":seatState.profile||trainerSeatAvatarProfile(pos)} size={avSz} active={isActive||seatMultiway}/>
                    {/* Range button */}
                    {(isH||isV)&&(
                      <div className={`seat-range-btn${isV?" vil":""}`}
                        title={isH?"Voir ma range":"Voir range Villain"}
                        onClick={()=>setRangePopup({heroPos:spot.hpos,vilPos:spot.vpos,heroAction:spot.acts[spot.ok]?.id?.toLowerCase()||"open",stackBB:parseFloat(spot.stack)||100})}>
                        R
                      </div>
                    )}

                    {/* ── ZONE EXTÉRIEURE : identité, statut, action. Elle vit DANS
                        `.player-card-1t` pour que les règles de style qui la
                        ciblent par descendance (plaque compacte des non-Hero,
                        échelle « dense ») continuent de s'appliquer. Hors flux,
                        elle ne compte donc pas dans la boîte du siège. */}
                    <div className="pf-seat-outward pf-seat-below">
                      {isH&&<span className="pf-seat-hero-chip">HERO</span>}
                      <div className="pf-seat-nameplate">
                        <span className="seat-card-pos" style={{fontSize:isH?13:11.5,color:col}}>{pos}</span>
                        <span className="seat-card-stack" style={{fontSize:isH?11:9.5,color:isH?T.gold:T.text3}}>{fmt(displayStack)}</span>
                      </div>
                      <div className="seat-card-stats">
                        <span>VPIP {vp.vpip}</span>
                        <span style={{color:"rgba(111,129,168,.4)"}}>·</span>
                        <span>PFR {vp.pfr}</span>
                      </div>
                      {isV&&isActive&&(
                        <div className="pf-seat-thinking-badge" style={{
                          padding:"2px 10px",borderRadius:20,
                          background:"rgba(155,92,255,.16)",border:"1px solid rgba(155,92,255,.42)",
                          fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:800,
                          color:"#c090ff",letterSpacing:".06em",whiteSpace:"nowrap",
                          boxShadow:"0 0 10px rgba(155,92,255,.28)",
                        }}>Vilain reflechit...</div>
                      )}
                      {/* Le VILAIN aussi : son repli n était dit que par les cartes en « muck »,
                          qui viennent de disparaître. Sans ce badge, il ne resterait que
                          la dégradation du siège pour le signaler. */}
                      {seatFolded&&!isH&&<span className="pf-fold-chip">Fold</span>}
                      {seatMultiway&&<span className="pf-multiway-chip">In pot</span>}
                      {/* Action badge */}
                      {lastAct&&!playingFull&&!(betAmt>0)&&(
                        <span className={`seat-action-badge ${actCls}`} style={{fontSize:9,maxWidth:150,overflow:"hidden",textOverflow:"ellipsis"}}>{lastAct.l}</span>
                      )}
                      {playingFull&&isV&&fhVilAct&&(
                        <span className={`seat-action-badge ${trainerActionCssClass(fhVilAct.action)}`}>
                          {fhVilAct.label||trainerActionDisplayVerb(fhVilAct.action,fhVilAct)}
                        </span>
                      )}
                      {/* Badge action Hero en main complète (street courante) — symétrie avec le vilain */}
                      {playingFull&&isH&&(()=>{
                        const ha=[...fhActs].reverse().find(a=>a.actor==="Hero"&&a.street===fhStreet);
                        if(!ha)return null;
                        return(
                          <span className={`seat-action-badge ${trainerActionCssClass(ha.action)}`}>
                            {trainerActionDisplayVerb(ha.action)}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </PlayerSeat>

                {/* §3 — Jetons de mise Full Hand : la mise engagée sur la street
                    courante (contrib du moteur, remise à 0 à chaque street) doit
                    RESTER visible au bet anchor jusqu'à la collecte vers le pot.
                    Avant, SeatActionZone recevait amount=0 en Full Hand → aucune
                    pile de jetons au repos, seul le fling passait. */}
                {(()=>{
                  let fhSeatBet=0, fhSeatLabel=null;
                  if(playingFull&&fhStateRef.current&&fhIdForPos(pos)){
                    /* Ce bloc ne connaissait que deux sièges : un troisième
                       joueur ne recevait ni montant ni verbe, donc aucune pile
                       au repos et aucune étiquette d'action. Le montant vient
                       du moteur, l'étiquette de l'historique du siège. */
                    fhSeatBet=fhContribOf(pos);
                    const cle=isH?"Hero":pos;
                    const ha=[...fhActs].reverse().find(a=>a.actor===cle&&a.street===fhStreet);
                    fhSeatLabel=ha?trainerActionDisplayVerb(ha.action)
                      :(!isH&&fhVilAct&&(fhVilAct.pos==null||fhVilAct.pos===pos)
                        ?(fhVilAct.label||trainerActionDisplayVerb(fhVilAct.action)):null);
                  }
                  // Source unique du montant, coup complet compris (seatChipAmount).
                  const zoneAmount=seatChipAmount(pos);
                  const zoneLabel=trainerChipVerb(!playingFull?chipLabel:fhSeatLabel)||trainerActionVerb(trainerActionType(lastAct?.id||"BET"));
                  return(
                <SeatActionZone
                  pos={pos}
                  x={cpx}
                  y={cpy}
                  markerMode={actionPt.mode}
                  markerDeg={actionPt.deviationDeg}
                  amount={zoneAmount}
                  label={zoneLabel}
                  type={trainerVisualActionType((!playingFull?chipLabel:fhSeatLabel)||lastAct?.id||"BET")}
                  compact={isMobile}
                  kind={isH?"hero":seatMultiway?"multiway":"villain"}
                  themeKey={effChipTheme}
                  colorKey={chipColor}
                  sizeMode={chipSizeMode}
                  tableMode={1}
                  allIn={!!seatActionSource?.isAllIn}
                />
                  );
                })()}

              </React.Fragment>
            );
          })}

          {/* DEALER BUTTON — entre le siège BTN et le centre de la table */}
          {showStaticBlindMarkers&&["SB","BB"].filter(bp=>!seatShowsChips(bp)).map(bp=>{
            const p=getSeatRelativeMarkerPosition({layout:trainingLayout,pos:bp,markerType:"BLIND",numTables:1,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
            return(
              <div key={`blind-1t-${bp}`} data-seat={bp} className="pf-blind-anchor" style={{left:`${p.x}%`,top:`${p.y}%`}}>
                <BlindChipStack amount={postedBlinds[bp]} label={bp} themeKey={effChipTheme} colorKey={chipColor} sizeMode={chipSizeMode} tableMode={1}/>
              </div>
            );
          })}

          {(()=>{
            const d=getSeatRelativeMarkerPosition({layout:trainingLayout,markerType:"DEALER",numTables:1,hasBoard:hasVisibleBoard,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
            return <div className="dealer-btn dealer-btn-v2" style={{left:`${d.x}%`,top:`${d.y}%`}}><img src={dealerSvgUrl} alt="D" draggable="false" style={{width:"100%",height:"100%",display:"block"}}/></div>;
          })()}

          {compactActionLine()&&<div className="table-action-line"><strong>{spot.street}</strong> {compactActionLine()}</div>}

          {spot.toCall>0&&(
            <div className="pf-facing-label" style={{position:"absolute",bottom:"1%",left:"50%",transform:"translateX(-50%)",fontSize:9,color:T.amber,fontFamily:T.mono,whiteSpace:"nowrap",zIndex:31,fontWeight:700,background:"rgba(255,138,0,.12)",padding:"1px 8px",borderRadius:10,border:"1px solid rgba(255,138,0,.25)",display:"flex",gap:6,alignItems:"center"}}>
              {answered===null&&!vact&&spotCtx.facing&&<span style={{color:"#c090ff"}}>Face à {spotCtx.facing.label} {fmt(spotCtx.facing.amount)}</span>}
              <span>À payer : {fmt(spot.toCall)}</span>
            </div>
          )}

         </div>{/* ── fin ZONE TABLE ── */}
         </div>{/* ── fin t1-zone-fit ── */}

          {/* ══ ACTIONS HÉRO — centrées sous la table (maquette v2 : actions puis sizings) ══
              La hauteur réservée est MESURÉE (cf. `reserveActionsPx`) : sans elle,
              répondre rend ~13 px à la zone de table et fait descendre tous les
              sièges de ~9 px en pleine main. */}
          <div ref={actionsUnderRef} className="t1-actions-under"
            style={{flexShrink:0,padding:"0 14px 12px",background:"linear-gradient(180deg,rgba(3,7,18,0),#020810 22%)",
              /* Variable, et non `minHeight` : la règle CSS porte un !important,
                 qui bat tout style inline. Elle consomme donc cette variable. */
              "--pf-t1-actions-reserve":reserveActionsPx?`${reserveActionsPx}px`:undefined}}>
            {phase==="hero_reply"&&vact&&renderHeroReply()}
            {phase==="hero"&&renderActionZone()}
            {/* Main complète (Full Hand) : le Héro joue flop→turn→river sur DESKTOP
                aussi (auparavant seulement dans la zone mobile → boutons invisibles). */}
            {playingFull&&renderFhActions()}
          </div>

        </div>{/* ── fin COLONNE GAUCHE ── */}

        {/* Refonte V2 : renderRightPanel() (panneau 1T historique) n'est plus
           rendu — le panneau droit V2 partagé est rendu par le parent. */}

        </div>{/* ── fin ZONE PRINCIPALE 2 COLONNES ── */}

        {/* ══ ZONE 3 MOBILE : actions toujours visibles en bas ══ */}
        <div className="t1-mob">
          {/* Vilain réfléchit — bandeau compact */}
          {phase==="villain_thinking"&&(
            <div style={{padding:"8px 12px",display:"flex",alignItems:"center",gap:8,background:"linear-gradient(90deg,rgba(155,92,255,.12),rgba(155,92,255,.03))",borderTop:"1px solid rgba(155,92,255,.3)"}}>
              <span style={{fontSize:16}}>🤔</span>
              <span style={{fontFamily:T.stats,fontSize:10.5,fontWeight:700,color:"#c090ff"}}>{spot.vpos} · {spot.vtype}</span>
              <span className="think"><span>·</span><span>·</span><span>·</span></span>
              <div style={{marginLeft:"auto",flex:"0 1 90px",overflow:"hidden",borderRadius:2}}>
                <div className="think-bar" style={{height:3,background:"linear-gradient(90deg,rgba(155,92,255,.4),#9B5CFF)"}}/>
              </div>
            </div>
          )}
          {/* Réponse héro face au bet vilain */}
          {phase==="hero_reply"&&vact&&renderHeroReply()}
          {/* Verdict compact après réponse — la solution complète vit dans le FAB */}
          {phase==="done"&&answered!==null&&!playingFull&&(()=>{
            const isBest=answered===spot.ok;
            const bestEv=spot.ev[spot.acts[spot.ok]?.id]||0;
            const myEv=spot.ev[spot.acts[answered]?.id]||0;
            const evDiff=myEv-bestEv;
            return(
              <div style={{padding:"6px 10px calc(8px + env(safe-area-inset-bottom,0px))",background:"linear-gradient(180deg,#071B44,#030912)",borderTop:`2px solid ${isBest?"rgba(16,216,122,.5)":"rgba(255,69,96,.45)"}`}}>
                {/* Hiérarchie (§4) : verdict · EV perdue · action jouée · solution optimale */}
                <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:4}}>
                  <div style={{width:26,height:26,borderRadius:"50%",flexShrink:0,background:isBest?"rgba(16,216,122,.15)":"rgba(255,69,96,.12)",border:`2px solid ${isBest?"rgba(16,216,122,.55)":"rgba(255,69,96,.45)"}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,color:isBest?T.green:T.red,boxShadow:`0 0 14px ${isBest?"rgba(16,216,122,.3)":"rgba(255,69,96,.25)"}`}}>{isBest?"✓":"✗"}</div>
                  <div style={{fontFamily:T.stats,fontSize:13,fontWeight:800,color:isBest?T.green:T.red,flex:1,minWidth:0}}>{isBest?"Bonne décision !":"Sous-optimal"}</div>
                  {!isBest&&evDiff<0&&<div style={{textAlign:"right",flexShrink:0}}>
                    <div style={{fontFamily:T.stats,fontSize:7.5,color:T.text4,letterSpacing:".04em"}}>EV PERDUE</div>
                    <div style={{fontFamily:T.mono,fontSize:12,fontWeight:800,color:T.red,lineHeight:1}}>{fmtNum(evDiff,2)}bb</div>
                  </div>}
                </div>
                <div style={{display:"flex",gap:12,marginBottom:5,fontFamily:T.stats,fontSize:9.5,flexWrap:"wrap"}}>
                  <span style={{color:T.text3}}>Joué : <strong style={{color:isBest?T.green:T.text}}>{spot.acts[answered]?.l}</strong></span>
                  {showSol&&!isBest&&<span style={{color:T.text3}}>Optimal : <strong style={{color:T.green}}>{spot.acts[spot.ok]?.l}</strong></span>}
                </div>
                <div style={{display:"flex",gap:6}}>
                  <button className="gto-next-btn" style={{flex:1}} disabled={nextBusy} onClick={()=>{vibrate(VIB.next);callNext();}}>{nextLabel} ▶</button>
                  {spot.hand?.length>=2&&<button className="gto-btn-secondary" style={{padding:"12px 13px",fontSize:13}} title="Jouer jusqu'à la river" onClick={startFullHand}>▶R</button>}
                  <button className="gto-btn-secondary" style={{padding:"12px 13px",fontSize:15}} title="Rejouer" onClick={resetSpot}>↺</button>
                </div>
              </div>
            );
          })()}
          {/* Full-hand : actions mobiles */}
          {renderFhActions()}
          {/* Zone d'action principale */}
          {phase==="hero"&&renderActionZone()}
        </div>

        {/* ── FAB « Voir la solution » (mobile) ── */}
        {isMobile&&phase==="done"&&answered!==null&&!playingFull&&!solOpen&&(
          <button className={`pf-fab${showSol?"":" locked"}`} onClick={()=>{vibrate(VIB.tap);setSolOpen(true);}}>
            {showSol?"💡 Voir la solution":"🔒 Solution"}
          </button>
        )}
        {/* ── Solution plein écran (mobile) ── */}
        {isMobile&&solOpen&&renderMobileSolution()}

        {/* ── RANGE POPUP ── */}
        {rangePopup&&<RangePopup {...rangePopup} onClose={()=>setRangePopup(null)}/>}

      </div>
    );

  return(
    <div className="tw" data-density={trainerDensityName(numTables)} style={{background:"#040B1F",...densityVars}}>
      {/* Multi-table : la table ACTIVE projette le VRAI panneau 1T dans la colonne partagée */}
      {/* multi-table : panneau droit rendu par le parent (renderMultiPanel) */}
      {/* ── BARRE TOP compacte : streets + timeline + timer ── */}
      <div className="pf-tw-head" style={{display:"flex",alignItems:"center",gap:4,padding:"4px 8px",background:"#0a0a14",borderBottom:"1px solid #181825",flexWrap:"nowrap",minHeight:28,flexShrink:0,overflow:"hidden"}}>
        {/* ── LE TITRE DE TABLE VIT ICI (workspace §6) ──────────────────────
            Il occupait sa PROPRE bande de 28 px juste au-dessus de celle-ci.
            Deux bandes de chrome empilées, pour 28 px pris à la zone de table
            de CHAQUE tuile — et en 3T/4T la zone est justement bornée par la
            hauteur : ces 28 px valaient ~40 px de largeur de feutre en moins
            sur chaque table.
            Aucune information n'est perdue : le numéro de table, l'état
            « terminée » et le point de table active sont tous là, à gauche des
            streets. */}
        {titleNode}
        {STREETS.map(s=>{
          const done=STREETS.indexOf(s)<STREETS.indexOf(spot.street);
          const cur=s===spot.street;
          return <span key={s} style={{
            padding:"1px 7px",borderRadius:20,fontSize:8,fontFamily:T.stats,fontWeight:700,letterSpacing:".05em",
            background:cur?"var(--pf27-accent-soft)":"transparent",
            color:cur?"var(--pf27-accent)":done?"var(--pf27-tx-2)":"var(--pf27-tx-3)",
            border:`1px solid ${cur?"var(--pf27-accent-line)":"transparent"}`
          }}>{s}</span>;
        })}
        <span style={{width:1,height:10,background:"#152D6E",margin:"0 2px"}}/>
        {tl.map((t,i)=>(
          <span key={i} style={{display:"flex",alignItems:"center",gap:2}}>
            <span style={{fontSize:8,color:T.text4,fontFamily:T.stats,fontWeight:700}}>{t.pos}</span>
            <span className={`tlact ${tlCls(t.act)}`} style={{fontSize:7.5,padding:"1px 5px"}}>{t.lbl}</span>
            {i<tl.length-1&&<span style={{color:T.text4,fontSize:7}}>›</span>}
          </span>
        ))}
        {thinking&&<span className="think" style={{marginLeft:2}}><span>·</span><span>·</span><span>·</span></span>}
        {phase==="hero"&&answered===null&&(
          <span style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:4}}>
            <span style={{fontFamily:T.mono,fontSize:8,color:timerPct<25?T.red:T.text4,fontWeight:timerPct<25?700:400}}>{timerSec>0?Math.ceil(timerPct/100*timerSec)+"s":"∞"}</span>
            <div style={{width:40,height:3,background:"#1a1a2e",borderRadius:2,overflow:"hidden"}}>
              <div style={{height:"100%",width:timerPct+"%",background:timerPct<25?T.red:T.gold,borderRadius:2,transition:"width .08s"}}/>
            </div>
          </span>
        )}
      </div>

      {/* ── ZONE TABLE — multi-table : le feutre garde EXACTEMENT la proportion de
           PokerForge, quel que soit le nombre de tables (§6/§19).

           Ce qui existait avant : une FOURCHETTE de proportions par mode. Elle
           laissait le 2T atteindre sa borne la plus haute et l'ovale y devenait un
           CERCLE — mesuré, largeur/hauteur du feutre : 1T 1.34…1.54 · 2T 1.16 ·
           3T 1.71…1.95 · 4T 1.79. Une table qui change de forme change les angles
           des sièges et les distances au pot : plus aucune ancre ne peut tenir sur
           les quatre modes à la fois, et c'est exactement ce que montrait la vidéo.

           On PINCE donc les deux bornes sur la même valeur : la cellule décide
           encore de la TAILLE, jamais de la FORME. ── */}
      <div className="mt-zone-fit" style={isMobile?undefined:(()=>{
        const ar=trainerZoneAspect(numTables,trainingLayout.tableGeometry).toFixed(4);
        return{"--pf-zone-ar-min":ar,"--pf-zone-ar-max":ar};
      })()}>
      <div className="training-table-zone" ref={ringScaleRef} data-pf-spot={spotProbe} data-pf-ledger={ledgerProbe} data-pf-fullhand={fullHandProbe} style={{
        /* Le board suit la hauteur REELLE du feutre (§21/§34). La densite seule
           ne suffit pas : a 1366x768 la mosaique 4T tombe a 133px de feutre et
           un board de 37px y repassait sur les cartes du Hero (mesure -18.6px).
           La variable est posee ICI parce que c'est le seul noeud qui connait la
           mesure ; elle est heritee, donc elle prime sur celle de la tuile. */
        "--pf-d-board-zoom":trainerBoardZoom(numTables,{feltH:feltHeightPx(ringGeom,numTables,trainingLayout.tableGeometry),tight:tightViewport,corridorPx}),
        "--pf-bet-max-w":`${betBadgeMaxWidthPx(numTables,feltWidthPx)}px`,
        ...(isMobile?{paddingBottom:cfg.pb}:null),
      }}>

        {/* FEUTRE OVALE PREMIUM — multi-table (bleu-nuit, cohérent avec le 1T figé) */}
        <div className={`felt-oval${errorFlash?" pf27-err":phase==="hero"?" pf27-turn":""}`} style={{
          position:"absolute",top:`${trainingLayout.tableGeometry.top}%`,left:`${trainingLayout.tableGeometry.left}%`,right:`${trainingLayout.tableGeometry.right}%`,bottom:`${trainingLayout.tableGeometry.bottom}%`,
          background:"radial-gradient(ellipse at 50% 25%,rgba(26,62,115,.95) 0%,rgba(13,38,78,.99) 38%,rgba(6,20,46,.998) 70%,#030b1e 100%)",
          border:"1px solid rgba(255,214,121,.58)",
          borderRadius:"50%",
          boxShadow:errorFlash
            ?`inset 0 0 118px rgba(0,0,0,.62),inset 0 20px 48px rgba(255,255,255,.04),0 0 0 3px rgba(5,15,12,.95),0 0 0 5px rgba(255,69,96,.62),0 0 34px rgba(255,69,96,.28)`
            :phase==="hero"
              ?`inset 0 0 118px rgba(0,0,0,.58),inset 0 20px 48px rgba(255,255,255,.045),0 0 0 3px rgba(5,15,12,.95),0 0 0 5px rgba(218,156,48,.7),0 0 0 8px rgba(0,191,255,.16),0 20px 54px rgba(0,0,0,.82),0 0 38px rgba(0,140,255,.18)`
              :`inset 0 0 118px rgba(0,0,0,.58),inset 0 20px 48px rgba(255,255,255,.04),0 0 0 3px rgba(5,15,12,.95),0 0 0 5px rgba(31,139,255,.26),0 0 0 8px rgba(255,194,71,.07),0 20px 54px rgba(0,0,0,.82),0 0 34px rgba(0,140,255,.14)`,
          transition:"box-shadow .25s",
          overflow:"hidden",
          filter:"drop-shadow(0 0 24px rgba(0,191,255,.1))",
        }} key={dk}>
          {/* Rail intérieur */}
          <div style={feltRailStyle(numTables,"outer",trainingLayout.tableGeometry)}/>
          <div style={feltRailStyle(numTables,"inner",trainingLayout.tableGeometry)}/>

          {/* POT + BOARD — multi-table */}
          {(()=>{
            const hasBoard=(!playingFull&&spot.board.length>0)||(playingFull&&fhVisBoard.length>0);
            const boardCards=!playingFull?spot.board:fhVisBoard;
            const potPt=centreAnchors.pot;
            const boardPt=centreAnchors.board||boardPointFor(numTables);
            // STANDARD 1T propagé au multi : pot sous le siège du haut, board dessous,
            // pot préflop dégagé — mêmes ancres % que le 1T (calées sur l'ellipse).
            const n=seatOrder.length;
            // Multi : le feutre est plus court → on ESPACE davantage pot et board
            // (pot un poil plus bas pour dégager le siège du haut, board nettement
            // plus bas pour la marge de 16px demandée par la maquette §5/§11).
            // 3T/4T : le couloir central (bas du siège haut → haut de la grappe Hero)
            // est trop court pour descendre le board de +13 comme en 2T ; mesuré, il
            // finissait SOUS les cartes du Hero. On le remonte donc au ras du pot.
            /* 3T/4T — BUDGET DU COULOIR CENTRAL, mesuré et non estimé.
               Entre le bas du bloc du siège du haut (rel. 75px de la zone) et le
               haut des cartes du Hero (rel. 135px) il y a 60px. Il faut y loger
               le pot (18px) ET le board (33px) + deux écarts de 4px = 59px.
               Les offsets d'origine (+9 pour le pot, +7 pour le board) les
               posaient tous les deux 20px trop bas : le board passait sous les
               cartes du Hero et le pot mordait le board (mesuré 306px² de
               recouvrement board↔pot, 280px² board↔cartes). */
            /* Les decalages par mode vivent desormais DANS trainerPotAnchorPoint /
               trainerBoardAnchorPoint : le rendu et le placement des mises ne peuvent
               plus diverger (defaut d'origine : la mise visait y=50 quand le pot
               etait dessine a y=44). */
            const potYboard=potPt.y,potYpre=potPt.y,boardY=boardPt.y;
            return(
              <>
                {/* Pot : compact inline si board, centré gros si pas board */}
                {hasBoard?(
                  <div className={`pf-pot-readout compact${potAnim?" pot-val-pop":""}`} style={{position:"absolute",top:`${potYboard}%`,left:`${potPt.x}%`,transform:"translate(-50%,-50%)",zIndex:TABLE_Z.pot}}>
                    <TrainingPotStack value={potAffiche} compact themeKey={effChipTheme} colorKey={chipColor} sizeMode={chipSizeMode} tableMode={numTables}/>
                    <span className="pf-pot-label">POT</span>
                    <span className="pf-pot-value">{fmt(potAffiche)}</span>
                  </div>
                ):(
                  <div className={`pf-pot-readout${numTables>=2?" compact":""}${potAnim?" pot-val-pop":""}`} style={{position:"absolute",top:`${potYpre}%`,left:`${potPt.x}%`,transform:"translate(-50%,-50%)",zIndex:TABLE_Z.pot}}>
                    <TrainingPotStack value={potAffiche} compact={numTables>=2} themeKey={effChipTheme} colorKey={chipColor} sizeMode={chipSizeMode} tableMode={numTables}/>
                    <span className="pf-pot-label">POT</span>
                    <span className="pf-pot-value">{fmt(potAffiche)}</span>
                  </div>
                )}
                {/* Board centré — taille cfg.board adaptée par numTables (zoom ×0.5 via .mt-board-zone) */}
                {hasBoard&&(
                  <div key={`board-mt-${boardKey}`} className="mt-board-zone" style={{position:"absolute",top:`${boardY}%`,left:`${boardPt.x}%`,transform:"translate(-50%,-50%)",display:"flex",gap:cfg.boardGap,zIndex:TABLE_Z.board,alignItems:"center",filter:"drop-shadow(0 4px 18px rgba(0,0,0,.8)) drop-shadow(0 0 12px rgba(0,0,0,.5))"}}>
                    {boardCards.map((c,i)=>(
                      <div key={i} className="board-card-in" style={{animationDelay:`${i*.07}s`}}>
                        <Card r={c.r} s={c.s} size={cfg.board} delay={0}/>
                      </div>
                    ))}
                    {/* Largeur du board complet réservée (script §7) : emplacements
                       turn/river en attente → aucun recentrage brutal des cartes */}
                    {Array.from({length:Math.max(0,5-boardCards.length)},(_,i)=>(
                      <span key={`ph${i}`} className={`mt-board-ph card-${cfg.board}`} aria-hidden="true"/>
                    ))}
                  </div>
                )}
              </>
            );
          })()}

          {/* Phase flash overlay */}
          {phaseFlash&&<div className="phase-flash"/>}
          {potDelta&&<div className="pot-delta" style={{top:`${centreAnchors.pot.y-9}%`,left:`${centreAnchors.pot.x}%`,fontSize:numTables>=3?7:9,padding:numTables>=3?"1px 5px":"2px 7px"}}>+{fmt(potDelta.amount)}</div>}
          <ChipAnimation event={chipMove} compact={numTables>=3}/>
          {/* Chips animations directionnels */}
          {/* COLLECTE — un jeton par contributeur, partant de SON ancre de mise
              vers le pot (§9/§27). Rendu ici, dans le feutre, pour partager le
              repere des ancres avec les tas au repos. */}
          <CollectChips chips={collectChips} pot={centreAnchors.pot} anchorOf={anchorForSeat} numTables={numTables}/>
          {heroChip&&<div className="chip-hero-fly"><span>{heroChip}</span></div>}
          {vilChip&&<div className="chip-vil-fly"><span>{vilChip}</span></div>}
          {/* CHIP ANIM legacy */}
          {chipAnim&&<div className="chip-fly"><span>{chipAnim}</span></div>}
        </div>

        {/* DEALER BUTTON — taille cfg.dbtnSz (aligné sur le siège BTN multi-table) */}
        {(()=>{
          const d=getSeatRelativeMarkerPosition({layout:trainingLayout,markerType:"DEALER",numTables,hasBoard:hasVisibleBoard,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
          /* Taille pilotée par la DENSITÉ (§3). `cfg.dbtnSz` était du code mort :
             `.dealer-btn{width:22px!important}` gagnait sur l'inline, si bien que
             le bouton D mesurait 22px sur les quatre modes — 13 % de la hauteur du
             feutre en 3T/4T contre 3 % en 1T. La règle CSS lit désormais la même
             variable de densité que cette valeur. */
          const sz=density.dealerSize;
          return <div className="dealer-btn dealer-btn-v2" style={{left:`${d.x}%`,top:`${d.y}%`,width:sz,height:sz}}><img src={dealerSvgUrl} alt="D" draggable="false" style={{width:"100%",height:"100%",display:"block"}}/></div>;
        })()}

        {/* SIÈGES — tailles 100% basées sur cfg */}
        {compactActionLine()&&<div className="table-action-line compact"><strong>{spot.street.slice(0,3)}</strong> {compactActionLine()}</div>}

        {showStaticBlindMarkers&&["SB","BB"].filter(pos=>!seatShowsChips(pos)).map(pos=>{
          const {x,y}=trainingLayout.seats[pos]||{x:50,y:50};
          const p=getSeatRelativeMarkerPosition({layout:trainingLayout,pos,markerType:"BLIND",numTables,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
          const bp=y>=76?0.62:0.34; // marqueurs blinds au-dessus des cartes (sièges bas)
          const bx=x+(50-x)*bp;
          const by=y+(50-y)*bp;
          return(
            <div key={`blind-mt-${pos}`} data-seat={pos} className="pf-blind-anchor" style={{left:`${p.x}%`,top:`${p.y}%`}}>
              <BlindChipStack amount={postedBlinds[pos]} label={pos} compact={numTables>=3} themeKey={effChipTheme} colorKey={chipColor} sizeMode={chipSizeMode} tableMode={numTables}/>
            </div>
          );
        })}

        {seatOrder.map(pos=>{
          const coord=trainingLayout.seats[pos];
          if(!coord)return null;
          const {x,y}=coord;
          const isH=pos===spot.hpos, isV=pos===spot.vpos;
          const seatState=seatStates[pos]||{};
          const seatFolded=isH?heroFolded:!!seatState.folded;
          const seatMultiway=!!seatState.multiway&&!isH&&!isV&&!seatFolded;
          /* §14 — main abattue de ce siège, s'il y en a une. Un joueur couché ne
             montre jamais : la garde reste ici même si le moteur est déjà d'accord. */
          const seatRevealedHand=(!isH&&!seatFolded&&fhRevealed)?(fhRevealed[pos]||null):null;
          const isActive=(activePlayerId==="hero"&&isH)||(activePlayerId==="villain"&&isV)||(!!activePlayerId&&activePlayerId===pos);
          const sz=cfg.seat;
          const col=isH?T.gold:isV?"#c090ff":T.text3;
          const bg=isH?"rgba(255,194,71,.12)":isV?"rgba(155,92,255,.1)":"rgba(31,139,255,.04)";
          const bord=isH?T.gold:isV?"#9B5CFF":"rgba(26,58,128,.6)";
          const shadow=isActive
            ?(isH?`0 0 0 2px rgba(255,194,71,.6),0 0 ${sz*.4}px rgba(255,194,71,.4)`:`0 0 0 2px rgba(155,92,255,.5),0 0 ${sz*.35}px rgba(155,92,255,.3)`)
            :`0 2px 8px rgba(0,0,0,.5)`;
          const seatLiveAction=tableAction?.position===pos?tableAction:null;
          const seatLoggedAction=[...handLog].reverse().find(a=>a.position===pos);
          const seatActionSource=seatLiveAction||seatLoggedAction||null;
          const lastAct=isH&&answered!==null
            ?{id:seatActionSource?.actionType||spot.acts[answered]?.id,l:seatActionSource?.displayLabel||spot.acts[answered].l}
            :isV&&vact?{id:seatActionSource?.actionType||vact.action,l:seatActionSource?.displayLabel||vact.label}:null;
          const hasVilBet=isV&&vact&&!["FOLD","CHECK","WIN"].includes(lastAct?.id||vact.action);
          // Pré-décision : jetons engagés par le vilain (open/3-bet/c-bet) AVANT que Hero agisse
          /* Ces trois drapeaux etaient conditionnes a « personne n a encore
             parle » (answered===null && !vact). Des que Hero repondait, l open
             du vilain et sa propre relance disparaissaient de la table alors
             qu ils etaient toujours dans le pot — mesure en 4T : « POT 16bb »
             avec pour tout jeton la blinde de la SB. Un engagement quitte le
             siege quand il est COLLECTE vers le pot (§27), pas avant. */
          const mtChipsVivants=!playingFull&&!spotChipsPerimes;
          const mtPreFacing=mtChipsVivants&&isV&&spotCtx.facing&&spotCtx.facing.position===pos;
          const mtPreExtra=mtChipsVivants&&!isH&&!isV&&seatState.invested>0;
          /* ── L'ENGAGEMENT DÉJÀ POSÉ PAR HERO (§3/§25) ──
             Il manquait en mosaïque, alors que le 1T le dessinait (preChipAmt).
             Résultat mesuré en 4T : « POT 12bb » avec 0.5bb à la SB et un 3-Bet
             7.5bb à la BB — l'open de Hero, qui complète la somme, n'était nulle
             part. Le pot n'était donc pas reconstructible depuis la table, ce que
             la mission interdit explicitement. Le seuil est le MÊME que celui de
             seatShowsChips : au-dessus de sa blinde, le siège montre son
             engagement et le marqueur de blinde s'efface — un seul tas par
             joueur, jamais deux. */
          const mtPreHero=mtChipsVivants&&isH&&(spotCtx.heroCommitted||0)>(TRAINER_BLINDS[pos]||0);
          // Ce que Hero a posé se lit dans ce à quoi il fait face : un 3-bet en
          // face signifie qu'il a ouvert, un 4-bet qu'il a 3-bet.
          const mtPreHeroLabel=spotCtx.facing?.kind==="4bet"?"3-Bet":spotCtx.facing?.kind==="3bet"?"Open":"Mise";
          const eventAmount=roundBb(seatActionSource?.actionEvent?.displayAmount??seatActionSource?.displayAmount??seatActionSource?.committedAmount??seatActionSource?.amountBb??0);
          // Le dernier coup RENCHERIT sur l engagement deja pose, il ne le remplace pas.
          const vilPreAmt=roundBb(mtPreFacing?spotCtx.facing.amount:(mtPreExtra?seatState.invested:0));
          const vilBetAmt=roundBb(Math.max(hasVilBet?eventAmount:0,vilPreAmt));
          const vilPreLabel=mtPreFacing?spotCtx.facing.label:(mtPreExtra?seatState.lastLabel||"Call":null);
          const vilChipLabel=(hasVilBet&&vilBetAmt>vilPreAmt-0.011)?(seatActionSource?.actionLabel||trainerActionDisplayVerb(seatActionSource?.actionType,lastAct)):(vilPreLabel||(hasVilBet?trainerActionDisplayVerb(seatActionSource?.actionType,lastAct):null));
          const heroAnsweredAction=isH&&answered!==null?spot.acts[answered]:null;
          // ── Action Hero la plus récente (audit libellé) ──
          // Si Hero a répondu à une mise (call/fold/raise via hero_reply), `tableAction`
          // porte ce dernier coup réel. On l'utilise comme source de vérité pour que le
          // jeton affiche « Call 10bb » et non « bet 10bb » (le type de la décision initiale).
          const heroLiveAction=isH&&seatActionSource?.playerId==="hero"?seatActionSource:null;
          const heroLiveType=heroLiveAction?(heroLiveAction.actionType||"").toUpperCase()
            :(heroAnsweredAction?trainerActionType(heroAnsweredAction):null);
          const hasHeroBet=!!heroLiveType&&!["FOLD","CHECK","CHECK_BACK","WIN"].includes(heroLiveType);
          const heroBetAmt=hasHeroBet?roundBb(heroLiveAction?.actionEvent?.displayAmount??heroLiveAction?.displayAmount??heroLiveAction?.committedAmount??heroLiveAction?.amountBb??0):0;
          const heroChipLabel=hasHeroBet
            ?(heroLiveAction
                ?(heroLiveAction.actionLabel||trainerActionDisplayVerb(heroLiveType,heroAnsweredAction))
                :heroAnsweredAction?.l)
            :null;
          const heroPreAmt=roundBb(mtPreHero?spotCtx.heroCommitted:0);
          // Le montant vient de l'engagement de street (source unique, cf. seatChipAmount).
          const seatActionAmountRaw=seatChipAmount(pos);
          // Le tas part vers le pot : il quitte son ancre, il n y reste pas.
          const seatActionAmount=collectingSeats.has(pos)?0:seatActionAmountRaw;
          /* Le libellé suit le DERNIER coup connu du siège ; à défaut, il dit ce
             que l'engagement déjà posé raconte (« Open » quand on affronte un
             3-bet). Un tas sans libellé reste un tas : c'est le montant qui
             porte l'information (§36). */
          const seatActionLabel=trainerChipVerb(isH
            ?(heroChipLabel||(mtPreHero?mtPreHeroLabel:seatState.lastLabel||null))
            :(vilChipLabel||seatState.lastLabel||null));
          const seatActionType=hasHeroBet
            ?(heroLiveType==="3BET"||heroLiveType==="4BET"||heroLiveType==="5BET"?"RAISE":heroLiveType)
            :trainerVisualActionType(vilChipLabel||vact?.action||seatState.lastAction||"BET");
          // Jetons poussés vers le centre (au-dessus des cartes) — sièges bas plus loin (anti-chevauchement)
          const actionPt=getSeatRelativeMarkerPosition({layout:trainingLayout,pos,markerType:"BET",hasBoard:hasVisibleBoard,numTables,ringGeom,heroPos:spot?.hpos,avatarPx:avatarPaintedPx,avatarHeroPx:avatarHeroPaintedPx});
          const cpx=actionPt.x, cpy=actionPt.y;
          const isTopSeatMt=y<=24;
          const isBottomSeatMt=y>=74;
          /* §8 — LE SIÈGE DOIT SAVOIR DE QUEL CÔTÉ EST « DEHORS ».
             Le code ne connaissait que haut/bas : les labels recevaient donc
             EXACTEMENT le même décalage vertical partout (mesuré : plaque
             +19.9px, pastille +26.3px, dx=0 sur les six sièges). Pour un siège
             HAUT, « en dessous » pointe vers le board — et la pastille du siège
             haut le CHEVAUCHAIT (distance mesurée : 0px).
             La bande morte de ±8 % évite qu'un siège quasi centré bascule d'un
             flanc à l'autre au moindre changement de structure. */
          const isLeftSeatMt=x<42;
          const isRightSeatMt=x>58;
          /* §4/§5 — l'AXE RADIAL remplace le couple haut/bas pour disposer les
             zones du siège. Les quatre flags ci-dessus restent : ils servent
             encore aux tailles de carte et aux règles héritées. */
          const axisMt=seatAxisClear({seat:{x,y},centre:feltCentrePct,area:seatAreaPx,forbidden:centreExclusion,cardsPx:seatCardsPx(isH),avatarPx:Math.max(24,sz),gapPx:density.seatGap||2});
          /* ── ANCRAGE PAR LE CENTRE DE L'AVATAR (§1) ──
             Ce qu'on pose sur l'anneau est un BLOC (cartes ▸ avatar ▸ plaque), pas
             un avatar. L'ancrer par une fraction arbitraire de sa propre hauteur
             (-22% en haut, -36% en bas, -50% sur les flancs) laissait donc le
             médaillon tomber où la composition du bloc voulait bien — et elle
             diffère selon le siège (cartes fermées du Hero ≫ dos de cartes) et
             selon la street. Mesuré avant correction, rayon normalisé du CENTRE
             de l'avatar sur l'ellipse du feutre (ρ=1 ⇒ pile sur l'anneau) :
               3T ρ = 0.643 … 0.949  (écart-type 0.116)
               4T ρ = 0.637 … 0.952  (écart-type 0.119)
             — le siège du HAUT flottait 36 % à l'intérieur du tapis.
             Correction : le bloc se réduit en flux au SLOT AVATAR, les cartes et
             la plaque passent hors flux (au-dessus / au-dessous). Un simple
             translate(-50%,-50%) met alors le centre du médaillon exactement sur
             le point d'anneau, quels que soient le siège, la street et le contenu.
             Le transform vit en CSS (bloc DENSITÉ) — plus de valeur par siège. */
          const mtHeroCardSize=isTopSeatMt?(numTables===2?"md":numTables===3?"smp":"sm"):cfg.heroCard;
          const mtHeroGap=isTopSeatMt?Math.max(1,(numTables>=3?1:2)):(numTables>=3?2:4);
          return(
            <React.Fragment key={pos}>
            <PlayerSeat pos={pos} mode={`${numTables}T`} radial={axisMt} className={`pf-mt-seat pf-seat-avatar-anchored${seatFolded&&!isH?" pf-mt-seat-folded":""}${seatMultiway?" pf-mt-seat-multiway":""}${isTopSeatMt?" pf-mt-seat-top":""}${isBottomSeatMt?" pf-mt-seat-bottom":""}${isLeftSeatMt?" pf-mt-seat-left":""}${isRightSeatMt?" pf-mt-seat-right":""}`} style={{left:`${x}%`,top:`${y}%`,zIndex:TABLE_Z.seat}}>

              {/* HORS FLUX — au-dessus de l'avatar : cartes du siège */}
              <div className="pf-seat-inward pf-seat-above">
                {isH&&(
                  <HeroHoleCards cards={spot.hand} size={mtHeroCardSize} folded={seatFolded} gap={mtHeroGap} compact={numTables>=3}/>
                )}
                {/* §4 — UN SIÈGE COUCHÉ NE PORTE PLUS DE MAIN.
                    La mosaïque peignait un « muck » : deux dos grisés, tournés,
                    avec un tampon FOLD. Le 1T, lui, les retirait. Deux réponses
                    au même état, et la mosaïque gardait à l écran des cartes
                    qui ne sont plus dans le coup — mesuré, 179 relevés sur une
                    session 4T, jusque dans les streets suivantes.
                    L information n est pas perdue : le siège entier est dégradé
                    (.pf-mt-seat-folded) et porte son badge « Fold ». */}
                {!isH&&!seatFolded&&(
                  <SeatOpponentCards revealed={seatRevealedHand} size={cfg.vilCard} animated={isV&&(thinking||fhVilThink)&&!seatFolded} gap={numTables>=3?1:2} compact={numTables>=3} muted={!isV&&!seatMultiway}/>
                )}
              </div>

              {/* EN FLUX — le slot avatar, et lui seul : c'est la boîte du siège,
                  donc c'est son centre qui se pose sur l'anneau doré. */}
              <div
                className={`pf-seat-avatar-slot${isH?(isActive?" seat-active-hero seat-hero-halo":" seat-hero-halo"):""}${seatFolded&&isH?" seat-folded":""}`}
                style={{
                  width:isH?sz+12:sz+10,height:sz+2,borderRadius:"50%",
                  background:"transparent",
                  border:0,
                  boxShadow:"none",
                  display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
                  position:"relative",transition:"box-shadow .2s",
                }}>
                {isH&&isActive&&<div className="hero-seat-badge" style={{fontSize:numTables>=3?"5.5px":"6px",padding:"1px 5px",top:"-16px"}}>{numTables>=3?"TOI":"A toi"}</div>}
                {isV&&isActive&&<div className="hero-seat-badge" style={{fontSize:numTables>=3?"5px":"6px",padding:"1px 5px",top:"-16px",background:"rgba(155,92,255,.18)",borderColor:"rgba(155,92,255,.45)",color:"#c090ff"}}>{numTables>=3?"IA...":"Reflechit"}</div>}
                <PlayerAvatarPremium isHero={isH} isVillain={isV} profile={isV?spot.vtype:isH?"Hero":seatState.profile||trainerSeatAvatarProfile(pos)} size={Math.max(24,sz)} active={isActive||seatMultiway} compact={numTables>=3}/>

                {/* Active indicator */}
                {isActive&&isH&&<div style={{position:"absolute",top:-6,right:-6,width:Math.round(sz*.22),height:Math.round(sz*.22),borderRadius:"50%",background:T.gold,display:"flex",alignItems:"center",justifyContent:"center",fontSize:Math.round(sz*.12),fontWeight:900,color:"#030712",boxShadow:"0 0 8px rgba(255,194,71,.8)"}}>{numTables<=2?"▶":""}</div>}
                {/* Thinking dots */}
                {(thinking||fhVilThink)&&isV&&<div style={{position:"absolute",bottom:-Math.round(sz*.3)}}><span className="think"><span>·</span><span>·</span><span>·</span></span></div>}
              </div>

              {/* HORS FLUX — sous l'avatar : plaque, statut, badge d'action */}
              <div className={`pf-seat-outward pf-seat-below${seatFolded&&isH?" seat-folded":""}`}>
              <div className="pf-mt-nameplate" style={{fontSize:cfg.fstk-1,color:isH?T.gold:isV?"#c090ff":T.text4}}>
                {isH&&<span className="pf-seat-hero-chip" style={{fontSize:numTables>=3?5:6,padding:"1px 5px",margin:0}}>HERO</span>}
                <span style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:900,lineHeight:1}}>{pos}</span>
                {/* Même source qu'en 1T (C2) : le tapis restant du ledger. La
                    mosaïque affichait « 60bb » sur les quatre tables. */}
                <span className="seat-card-stack" style={{fontFamily:"'JetBrains Mono',monospace",fontWeight:800,lineHeight:1,color:isH?T.gold:T.text3}}>{fmt(seatRemainingStack(pos))}</span>
              </div>
              {seatFolded&&!isH&&<span className="pf-fold-chip" style={{fontSize:numTables>=3?5.5:6.5,padding:numTables>=3?"1px 5px":"2px 6px",marginTop:1}}>Fold</span>}
              {seatMultiway&&<span className="pf-multiway-chip" style={{fontSize:numTables>=3?5.5:6.5,padding:numTables>=3?"1px 5px":"2px 6px",marginTop:1}}>In pot</span>}
              {/* Badge action */}
              {lastAct&&!playingFull&&!(seatActionAmount>0)&&(()=>{
                // Type réel le plus récent (audit libellé) : la réponse Hero (fold/call/raise)
                // prime sur l'acte de décision initial pour la couleur du badge.
                const aId=isH?(heroLiveAction?heroLiveType:spot.acts[answered]?.id):vact?.action;
                const aCls=aId==="FOLD"?"action-fold":aId==="CALL"?"action-call":aId==="CHECK"||aId==="CHECK_BACK"?"action-check":aId==="RAISE"||aId==="3BET"||aId==="4BET"||aId==="5BET"?"action-raise":aId==="ALLIN"?"action-allin":"action-bet";
                return <span className={`seat-action-badge ${aCls}`} style={{fontSize:cfg.fstk-2,padding:"2px 5px",marginTop:1,maxWidth:numTables>=3?82:118,overflow:"hidden",textOverflow:"ellipsis"}}>{lastAct.l}</span>;
              })()}
              </div>{/* ── fin pf-seat-below ── */}
            </PlayerSeat>
            <SeatActionZone
              pos={pos}
              x={cpx}
              y={cpy}
              markerMode={actionPt.mode}
              markerDeg={actionPt.deviationDeg}
              amount={seatActionAmount}
              label={seatActionLabel||trainerActionVerb(seatActionType)}
              type={seatActionType}
              /* ── LE TAS SE MESURE EN PART DE FEUTRE, PAS EN PIXELS (§21/§34) ──
                 Le format compact ne s'appliquait qu'à partir de 3 tables. Le 2T
                 gardait donc le tas PLEINE TAILLE sur un feutre deux fois plus
                 petit : mesuré à 1600×950, 88.6px de tas pour 357px de feutre —
                 24.8 % de la largeur, contre 14 à 16.5 % partout ailleurs. C'est
                 ce surdimensionnement qui poussait le tas du Hero sur le board
                 (30 chevauchements relevés en coup complet). */
              compact={isMobile||numTables>=2}
              kind={isH?"hero":seatMultiway?"multiway":"villain"}
              themeKey={effChipTheme}
              colorKey={chipColor}
              sizeMode={chipSizeMode}
              tableMode={numTables}
              allIn={!!seatActionSource?.isAllIn}
            />
            </React.Fragment>
          );
        })}
      </div>
      </div>{/* ── fin mt-zone-fit ── */}

      {/* ══ SOUS LA TABLE — RÉGION BORNÉE ══════════════════════════════════
         Tout ce qui vit sous le feutre (bandeau de décision, réaction du
         vilain, verdict, bilan de coup complet, ranges) est un frère de la
         zone de table dans un flex column. Chacun de ces blocs prend donc sa
         hauteur naturelle SUR le feutre, qui est le seul élément élastique.
         Mesuré en 4T, quatre tables au même instant : celles qui affichaient
         leur bilan de coup complet (maxHeight 38vh, soit 346px) tombaient à
         180px de zone contre 224px pour les autres — 20 % de feutre en moins,
         et le retour des chevauchements pot↔board (les positions sont en % du
         conteneur, les objets en pixels). C'est aussi ce qui faisait « bouger »
         les éléments d'une street à l'autre.
         On borne donc la région entière : elle défile en interne au lieu de
         manger la table, et la géométrie du feutre devient indépendante de ce
         qui se passe dessous. ══════════════════════════════════════════════ */}
      <div className="mt-under">

      {/* ── TOAST ── */}
      {showToast&&<div className="error-toast"><span className="error-toast-icon">⚠</span>{showToast}</div>}

      {/* ── VILLAIN ZONE compacte ── */}
      {phase==="villain_thinking"&&(
        <div className="vil-decision-banner" style={{padding:"5px 8px",background:"linear-gradient(90deg,rgba(155,92,255,.1),rgba(155,92,255,.03))",borderTop:"1px solid rgba(155,92,255,.25)",display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
          <span style={{fontSize:8,color:"#c090ff",fontFamily:T.stats,fontWeight:700,padding:"1px 6px",borderRadius:10,background:"rgba(155,92,255,.12)",border:"1px solid rgba(155,92,255,.25)"}}>{spot.vpos} · {spot.vtype}</span>
          <span className="think"><span>·</span><span>·</span><span>·</span></span>
          <span style={{fontSize:7.5,color:"rgba(155,92,255,.6)",fontFamily:T.stats,fontStyle:"italic"}}>IA joue…</span>
          <div style={{marginLeft:"auto",flex:"1 0 40px",overflow:"hidden",borderRadius:1}}>
            <div className="think-bar" style={{height:2,background:"linear-gradient(90deg,rgba(155,92,255,.4),#9B5CFF)"}}/>
          </div>
        </div>
      )}
      {/* Réaction Villain PRÉFLOP — masquée dès que le coup complet démarre :
          l'action courante du Villain est alors portée par la table elle-même
          (jetons + badge) et par le bandeau d'actions Full Hand. */}
      {vact&&phase!=="hero"&&phase!=="villain_thinking"&&!playingFull&&(
        <div className="vil-decision-banner" style={{padding:"5px 8px",background:"rgba(155,92,255,.05)",borderTop:"1px solid rgba(155,92,255,.18)",display:"flex",flexDirection:"column",gap:3,flexShrink:0}}>
          <div style={{display:"flex",alignItems:"center",gap:6}}>
            <span style={{fontSize:8,color:"#c090ff",fontFamily:T.stats,fontWeight:700}}>{spot.vpos}</span>
            <span style={{padding:"2px 7px",borderRadius:6,fontSize:9,fontWeight:700,fontFamily:T.stats,background:`${vact.color}18`,color:vact.color,border:`1px solid ${vact.color}33`}}>{vact.label}</span>
            {vact.amount&&<span style={{fontSize:8.5,color:T.text3,fontFamily:T.stats}}>→ Pot {fmt(currentPotBb)}</span>}
            {/* Même réserve qu'en 1T (C12) : hors coup complet, cette réaction
                est un tirage pondéré, pas une décision de poker. */}
            <span title="Le vilain joue une vraie main, tirée dans la range de son profil — mais sa stratégie n'est pas résolue."
              style={{fontSize:7.5,color:T.text4,fontFamily:T.stats,fontWeight:700}}>≈ simulation</span>
          </div>
          {vact.action==="FOLD"&&(
            <span style={{fontSize:7.5,color:"#FFC247",fontFamily:T.stats,fontStyle:"italic",paddingLeft:2}}>
              ⚡ Spot termine - vous remportez {fmt(currentPotBb)}
            </span>
          )}
          {vact.action==="ALLIN"&&(
            <span style={{fontSize:7.5,color:"#FF4560",fontFamily:T.stats,fontStyle:"italic",paddingLeft:2}}>
              ⚡ All-in — stacks à tapis, pas de décision suivante
            </span>
          )}
        </div>
      )}

      {/* ── HERO REPLY (multi-table) ── */}
      {phase==="hero_reply"&&vact&&(
        <div className="hero-reply-zone" style={{padding:"6px 8px 8px",background:"linear-gradient(180deg,rgba(255,194,71,.06),#0a0a14)",borderTop:"2px solid rgba(255,194,71,.35)",flexShrink:0}}>
          <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:5}}>
            <div className="hero-turn-glow" style={{
              padding:"1px 7px",borderRadius:20,
              background:"rgba(255,194,71,.1)",border:"1px solid rgba(255,194,71,.4)",
              fontFamily:"'Space Grotesk',sans-serif",fontSize:8,fontWeight:800,color:T.gold,
            }}>🎮 HERO</div>
            <span style={{fontSize:9,color:vact.color,fontWeight:700,fontFamily:T.stats}}>face au {vact.label}</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:4}}>
            <button className="ab ab-FOLD" style={{padding:"8px 3px",borderRadius:7,fontSize:9}} onClick={()=>handleHeroReply("FOLD")}>Fold<span className="ab-sub">Abandon</span></button>
            <button className="ab ab-CALL" style={{padding:"8px 3px",borderRadius:7,fontSize:9}} onClick={()=>handleHeroReply("CALL")}>Call<span className="ab-sub">{vact.amount?fmt(vact.amount):"0bb"}</span></button>
            <button className="ab ab-RAISE" style={{padding:"8px 3px",borderRadius:7,fontSize:9}} onClick={()=>handleHeroReply("RAISE")}>Raise<span className="ab-sub">2.5x</span></button>
          </div>
        </div>
      )}

      {/* ── ACTIONS HERO multi-table — MÊME bandeau que le 1T (disposition unifiée :
             info · boutons · sizing presets · stepper), taille adaptée par cfg.
             Rendu par renderActionZone() → plus de chevauchement au stack Hero. ── */}
      {phase==="hero"&&renderActionZone()}

      {/* ── ACTIONS COUP COMPLET (Full Hand / Session) — multi-table ──
             Rendues HORS du panneau solution : elles doivent rester accessibles
             en « solution masquée » (mode hard) comme en solution visible. Avant
             cette correction elles ne vivaient que dans la branche showSol du bloc
             EV ci-dessous → une table 2T/3T/4T en mode hard n'avait aucun bouton
             flop/turn/river. ── */}
      {playingFull&&renderFhActions()}

      {/* ── EV RÉSULTATS MULTI-TABLE ──
             Pendant un coup complet, le verdict PRÉFLOP est masqué dans la tuile :
             il a déjà eu son moment, et en 3T/4T ces ~90px pris sous la table
             écrasaient le feutre (sièges qui se chevauchent, board illisible).
             L'analyse reste accessible : panneau droit partagé pendant le coup,
             puis bilan par street au showdown. En 1T rien ne change (le panneau
             vit dans la colonne de droite, pas dans la tuile). ── */}
      {answered!==null&&!playingFull&&renderHeroFeedback()}

      {phase==="done"&&answered!==null&&!playingFull&&(()=>{
        const bestEv=spot.ev[spot.acts[spot.ok]?.id]||0;
        const myEv=spot.ev[spot.acts[answered]?.id]||0;
        const evDiff=myEv-bestEv;
        const isBest=answered===spot.ok;
        /* §2 — libellé et classe viennent de spotVerdict : une seule définition des

           seuils d EV pour les quatre rendus (1T, solution, mosaïque, mobile). */

        const _v=spotVerdict(spot,answered)||{};

        const qualityLabel=_v.label;
        const qualityCls=_v.cls;

        /* ── Solution MASQUÉE ou MOBILE : feedback minimal — le détail vit dans l'overlay 💡 ── */
        if(!showSol||isMobile){
          return(
            <div style={{padding:"6px 8px",background:"linear-gradient(90deg,#071B44,#040B1F)",borderTop:"1px solid #152D6E",display:"flex",alignItems:"center",gap:8,flexShrink:0,flexWrap:"wrap"}}>
              <span className={`gto-quality ${qualityCls}`} style={{fontSize:10,padding:"3px 9px"}}>{qualityLabel}</span>
              <span style={{fontSize:10,color:T.text3,fontFamily:T.stats}}>
                Joué : <span style={{color:isBest?T.green:T.red,fontWeight:700}}>{spot.acts[answered]?.l}</span>
              </span>
              <div style={{marginLeft:"auto",display:"flex",gap:5,alignItems:"center"}}>
                {isMobile&&(
                  <button className="btn btns" style={{fontSize:10,padding:"5px 10px",color:showSol?T.gold:T.text3,borderColor:showSol?"rgba(255,194,71,.4)":undefined}}
                    onClick={()=>{vibrate(VIB.tap);setSolOpen(true);}}>{showSol?"💡 Solution":"🔒"}</button>
                )}
                {numTables===1
                  ?<button className="btn btng" style={{fontSize:10,padding:"5px 12px"}} disabled={nextBusy} onClick={callNext}>{nextShortLabel} ▶</button>
                  :<span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8.5,color:T.green,padding:"4px 10px",background:"rgba(16,216,122,.1)",borderRadius:5,border:"1px solid rgba(16,216,122,.25)"}}>✓ OK</span>
                }
                <button className="btn btns" style={{fontSize:11,padding:"5px 8px"}}
                  onClick={resetSpot}>↺</button>
              </div>
            </div>
          );
        }

        /* ── Solution VISIBLE : grille EV complète ── */
        return(
        <>
          {/* Header verdict */}
          <div style={{padding:"5px 8px",display:"flex",alignItems:"center",gap:8,background:"linear-gradient(90deg,#071B44,#040B1F)",borderTop:"1px solid #152D6E",flexShrink:0,flexWrap:"wrap"}}>
            <span className={`gto-quality ${qualityCls}`} style={{fontSize:10,padding:"3px 9px"}}>{qualityLabel}</span>
            {!isBest&&<span style={{fontSize:9,color:T.text3,fontFamily:T.stats}}>EV loss : <span style={{color:T.red,fontWeight:700}}>{fmtNum(evDiff,2)}bb</span></span>}
            {isBest&&<span style={{fontSize:9,color:T.green,fontFamily:T.stats}}>Fréquence GTO : <span style={{color:T.green,fontWeight:700}}>{spot.freq[spot.acts[answered]?.id]||0}%</span></span>}
          </div>
          {/* Grille EV */}
          <div className={`evgrid ${spot.acts.length>=3?"evg3":"evg2"}`}>
            {spot.acts.map((a,i)=>{
              const freq=spot.freq[a.id]||0,ev=spot.ev[a.id]||0;
              const isc=i===spot.ok,isa=i===answered;
              const cls=isc?"ev-ok":freq>=20?"ev-warn":"ev-bad";
              return(
                <div key={i} className={`evcell ${cls}`} style={{outline:isa?`2px solid ${isc?T.green:T.red}`:"none",padding:numTables>=3?"5px":"7px",borderRadius:9}}>
                  <div className="evrow">
                    <span style={{fontSize:9,color:isc?T.green:isa?T.red:T.text3,fontWeight:700}}>{isc?"✓ ":isa?"⚠ ":"  "}</span>
                    <span className="evlbl" style={{color:isc?T.green:isa?T.red:T.text2,fontSize:numTables>=3?8:9.5,fontWeight:700}}>{a.l}</span>
                    <span className="evfreq" style={{color:isc?T.green:freq>15?T.amber:T.text4,fontSize:numTables>=3?8:9,fontFamily:T.mono}}>{freq}%</span>
                  </div>
                  <div style={{fontFamily:T.mono,fontSize:8,color:isc?T.green:isa?T.red:T.text3,textAlign:"right",marginBottom:3}}>{ev>=0?"+":""}{ev.toFixed(2)} EV</div>
                  <div className="evbar" style={{height:5}}><div className="evbarfill" style={{width:freq+"%",background:isc?T.green:isa?"rgba(255,69,96,.6)":freq>=20?T.amber:"rgba(26,58,128,.5)"}}/></div>
                </div>
              );
            })}
          </div>
          {/* Barre fréquence */}
          <div className="freqbar" style={{margin:"0 8px 4px",height:6,borderRadius:3}}>
            {spot.acts.map((a,i)=>{const freq=spot.freq[a.id]||0;const cols=[T.red,T.green,T.blue,T.amber,T.purple];return freq>0?<div key={i} className="freqseg" style={{flex:freq,background:cols[i],opacity:.8}}/>:null;})}
          </div>
          {/* Solution détaillée (toujours visible dans ce bloc car showSol=true) */}
          <div className={`solbox ${answered===spot.ok?"sol-ok":"sol-ko"}`} style={{margin:"0 8px 6px"}}>
            <div className="solhdr">
              <span style={{fontSize:12}}>{answered===spot.ok?"✅":"❌"}</span>
              <span style={{color:answered===spot.ok?T.green:T.red,fontSize:10.5,fontWeight:700}}>{answered===spot.ok?"Correct !":"Incorrect — voir GTO ci-dessus"}</span>
            </div>
            <div className="solbody" style={{fontSize:10}}>{spot.expl}</div>
          </div>
          <div className="blbox" style={{margin:"0 8px 6px"}}>
            <div className="blhdr" style={{fontSize:9.5}}>🏆 Meilleure ligne : {spot.best}</div>
            <div className="blbody">
              {spot.detail.map((d,i)=><div key={i} className="blrow"><div className="blico" style={{fontSize:8}}>{d.i}</div><div className="bltxt" style={{fontSize:10}}>{d.t.replace(/<[^>]*>/g,"")}</div></div>)}
              {spot.leaks?.length>0&&<div className="leakbox"><div className="leaklbl">Leaks fréquents</div>{spot.leaks.map((l,i)=><div key={i} className="leakitem" style={{fontSize:9.5}}>• {l}</div>)}</div>}
            </div>
          </div>
          {/* ── Feedback ICM / Push-Fold (si applicable) ── */}
          <PushFoldFeedbackCard spot={spot} compact/>
          {/* ── RÉACTION DU VILAIN compacte (multi-table) ── */}
          {vact&&(()=>{
            const isFold=vact.action==="FOLD";
            const isWin=vact.action==="WIN";
            const isAllin=vact.action==="ALLIN";
            const termMsg=isFold
              ?`${spot.vpos} fold -> vous remportez ${fmt(currentPotBb)}`
              :isWin?`⚡ ${spot.vpos} gagne le pot (votre main est battue).`
              :isAllin?`⚡ All-in — stacks à tapis, pas de décision suivante.`
              :null;
            return(
              <div style={{margin:"0 8px 6px",borderRadius:7,border:`1px solid ${vact.color}33`,background:`${vact.color}07`,padding:"5px 9px",display:"flex",flexDirection:"column",gap:3}}>
                <div style={{display:"flex",alignItems:"center",gap:6}}>
                  <span style={{fontSize:8,fontWeight:700,color:"#9FB0CC",fontFamily:T.stats}}>🎭 {spot.vpos}</span>
                  <span style={{padding:"1px 7px",borderRadius:20,background:`${vact.color}18`,border:`1px solid ${vact.color}44`,fontSize:8.5,fontWeight:700,color:vact.color}}>{vact.label}</span>
                  {vact.amount>0&&<span style={{fontSize:8,color:T.text4,fontFamily:T.mono}}>→ {vact.amount}bb</span>}
                </div>
                {termMsg&&<span style={{fontSize:8.5,color:"#FFC247",fontFamily:T.stats,fontStyle:"italic"}}>{termMsg}</span>}
              </div>
            );
          })()}
          <div style={{padding:"0 8px 8px"}}><RangeGrid pos={spot.hpos} action={spot.acts[spot.ok]?.id?.toLowerCase()||"open"} stackBB={parseFloat(spot.stack)||100} label={`RANGE ${spot.hpos} — ${spot.acts[spot.ok]?.l||"Optimal"}`}/></div>
          {/* Pied de panneau — masqué pendant un coup complet : les contrôles
              Full Hand (et le bilan par street) sont rendus plus haut par
              renderFhActions(), identiques en 1T et en multi-table. */}
          {!playingFull&&<div className="nextrow">
            {numTables===1
              ?<button className="btn btng" style={{flex:1,fontSize:10}} disabled={nextBusy} onClick={callNext}>{nextShortLabel} ►</button>
              :<span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8.5,color:T.green,padding:"4px 10px",background:"rgba(16,216,122,.1)",borderRadius:5,border:"1px solid rgba(16,216,122,.25)"}}>✓ OK</span>
            }
            {spot.hand?.length>=2&&<button className="btn btnx" style={{fontSize:9}} onClick={startFullHand}>▶ River</button>}
            <button className="btn btns" style={{fontSize:9}} onClick={resetSpot}>↺</button>
          </div>}
        </>
        );
      })()}
      </div>{/* ── fin mt-under ── */}
      {/* ── Solution plein écran mobile (multi-table) ── */}
      {isMobile&&solOpen&&renderMobileSolution()}
    </div>
  );
}

/* ═══════════════════════════════════════
   FULL HAND PLAY (multi-street vs IA)
═══════════════════════════════════════ */
const RANKS_FH=["2","3","4","5","6","7","8","9","T","J","Q","K","A"];
const SUITS_FH=["♠","♥","♦","♣"];
function rndCard(exclude){
  const used=new Set((exclude||[]).map(c=>c.r+c.s));
  let c,tries=0;
  do{c={r:RANKS_FH[Math.random()*13|0],s:SUITS_FH[Math.random()*4|0]};tries++;}while(used.has(c.r+c.s)&&tries<60);
  return c;
}
function genBoard(hole){
  const used=[...hole];
  const cards=[];
  for(let i=0;i<5;i++){const c=rndCard(used);cards.push(c);used.push(c);}
  return cards;
}

/* FullHandPlay (ancien moteur probabiliste Math.random) SUPPRIMÉ — remplacé par
   le vrai moteur src/fullHandEngine.js + fhStateRef/fhHeroAct dans SingleTable.
   Composant jamais monté (0 usage). Helpers rndCard/genBoard ci-dessus conservés
   (utilisés par startFullHand). */
function fmt2(v){return `${v}bb`;}

/* ═══════════════════════════════════════
   SESSION END
═══════════════════════════════════════ */
function SessionEnd({results,mode,stoppedEarly=false,onRestart,onResume,onSave}){
  const total=results.length,correct=results.filter(r=>r.correct).length;
  const approx=results.filter(r=>!r.correct&&(r.spot.freq[r.spot.acts[r.ua]?.id]||0)>=20).length;
  const errors=total-correct-approx;
  const pct=Math.round(correct/Math.max(1,total)*100);
  const grade=pct>=90?"S":pct>=75?"A":pct>=60?"B":pct>=45?"C":"D";
  const gc=pct>=90?T.green:pct>=75?T.blue:pct>=60?T.accent:pct>=45?T.accent:T.red;
  const mistakes=results.filter(r=>!r.correct);
  const targetLabel=mode===999?"∞":mode;

  // EV delta vs optimal
  const evDelta=results.reduce((s,r)=>{
    const best=r.spot.ev[r.spot.acts[r.spot.ok]?.id]||0;
    const chosen=r.spot.ev[r.spot.acts[r.ua]?.id]||0;
    return s+(chosen-best);
  },0);

  // Leaks détectés (mains incorrectes)
  const leakMap={};
  results.filter(r=>!r.correct).forEach(r=>{(r.spot.leaks||[]).forEach(l=>{leakMap[l]=(leakMap[l]||0)+1;});});
  const topLeaks=Object.entries(leakMap).sort((a,b)=>b[1]-a[1]).slice(0,3);

  // Précision par catégorie (≥2 spots)
  const catMap={};
  results.forEach(r=>{const c=r.spot.cat||"Autre";if(!catMap[c])catMap[c]={ok:0,tot:0};catMap[c].tot++;if(r.correct)catMap[c].ok++;});
  const catArr=Object.entries(catMap).filter(([,v])=>v.tot>=2).map(([c,v])=>({c,pct:Math.round(v.ok/v.tot*100)}));
  const best3=[...catArr].sort((a,b)=>b.pct-a.pct).slice(0,3);
  const worst3=[...catArr].sort((a,b)=>a.pct-b.pct).filter(c=>c.pct<100).slice(0,3);

  // Heatmap précision par position Hero
  const hposMap={};
  results.forEach(r=>{const p=r.spot.hpos;if(!p)return;if(!hposMap[p])hposMap[p]={ok:0,tot:0};hposMap[p].tot++;if(r.correct)hposMap[p].ok++;});
  const posOrder=["UTG","UTG+1","MP","HJ","CO","BTN","SB","BB"];
  const posArr=posOrder.filter(p=>hposMap[p]?.tot>=1).map(p=>({p,pct:Math.round(hposMap[p].ok/hposMap[p].tot*100),tot:hposMap[p].tot}));

  // Précision par street (Preflop/Flop/Turn/River) → street la plus faible
  const streetOrder=["Preflop","Flop","Turn","River"];
  const streetMap={};
  results.forEach(r=>{const s=r.spot.street||"Preflop";if(!streetMap[s])streetMap[s]={ok:0,tot:0};streetMap[s].tot++;if(r.correct)streetMap[s].ok++;});
  const streetArr=streetOrder.filter(s=>streetMap[s]?.tot>=1).map(s=>({s,pct:Math.round(streetMap[s].ok/streetMap[s].tot*100),tot:streetMap[s].tot}));
  const weakStreet=[...streetArr].filter(s=>s.tot>=2&&s.pct<100).sort((a,b)=>a.pct-b.pct)[0]||null;
  const weakPosObj=[...posArr].filter(p=>p.tot>=2&&p.pct<100).sort((a,b)=>a.pct-b.pct)[0]||null;

  // Recommandations d'entraînement concrètes (synthèse street + catégorie + position + leak)
  const recoDrills=[];
  if(worst3[0])recoDrills.push(`un drill « ${worst3[0].c} » (${worst3[0].pct}%)`);
  if(weakStreet&&recoDrills.length<2)recoDrills.push(`des spots ${weakStreet.s} (${weakStreet.pct}%)`);
  if(weakPosObj&&recoDrills.length<2)recoDrills.push(`la position ${weakPosObj.p} (${weakPosObj.pct}%)`);
  if(topLeaks[0]&&recoDrills.length<2)recoDrills.push(`« ${topLeaks[0][0]} »`);
  const recoText=recoDrills.length>0
    ?`Relance en priorité ${recoDrills.slice(0,2).join(" et ")}.`
    :(pct>=85?"Excellent — monte d'un cran en difficulté ou élargis les positions/stacks.":"Continue : enchaîne une nouvelle session pour consolider.");

  useEffect(()=>{onSave({date:new Date().toLocaleString("fr-FR"),total,correct,approx,errors,pct,grade,mode,stopped:stoppedEarly});},[]);
  return(
    <div className="se">
      {/* Badge statut */}
      <div style={{padding:"5px 14px",borderRadius:20,fontFamily:"'Space Grotesk',sans-serif",fontSize:10,fontWeight:700,marginBottom:4,
        background:stoppedEarly?"rgba(255,194,71,.1)":"rgba(16,216,122,.1)",
        border:`1px solid ${stoppedEarly?"rgba(255,194,71,.35)":"rgba(16,216,122,.3)"}`,
        color:stoppedEarly?T.gold:T.green,
      }}>{stoppedEarly?"⏹ Session interrompue":"✓ Session terminée"}</div>

      {/* Spots joués */}
      <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:11,color:T.text3,marginBottom:6}}>
        Spots joués : <span style={{color:T.text,fontWeight:700}}>{total}</span> / {targetLabel}
      </div>

      <div style={{fontSize:36}}>{pct>=90?"🏆":pct>=75?"🎯":pct>=60?"📈":"📉"}</div>
      <div className="sescore" style={{color:gc}}>{pct}%</div>
      <div className="segrade" style={{color:gc}}>Grade {grade}</div>

      {/* Stats grid */}
      <div className="segrid">
        <div className="sebox"><div className="sev" style={{color:T.green}}>{correct}</div><div className="sel">Corrects</div></div>
        <div className="sebox"><div className="sev" style={{color:T.accent}}>{approx}</div><div className="sel">Approx.</div></div>
        <div className="sebox"><div className="sev" style={{color:T.red}}>{errors}</div><div className="sel">Erreurs</div></div>
      </div>

      {/* EV delta */}
      <div style={{display:"flex",gap:10,padding:"8px 14px",background:evDelta>=0?"rgba(16,216,122,.07)":"rgba(255,69,96,.07)",borderRadius:8,border:`1px solid ${evDelta>=0?"rgba(16,216,122,.2)":"rgba(255,69,96,.2)"}`,marginBottom:8,alignItems:"center",width:"100%",maxWidth:500,boxSizing:"border-box"}}>
        <span style={{fontSize:18}}>{evDelta>=0?"💰":"📉"}</span>
        <div>
          <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:8.5,color:T.text4,letterSpacing:".08em",marginBottom:1}}>EV VS OPTIMAL</div>
          <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:14,fontWeight:700,color:evDelta>=0?T.green:T.red}}>{evDelta>=0?"+":""}{fmtNum(evDelta,2)} bb</div>
        </div>
        <div style={{marginLeft:"auto",textAlign:"right"}}>
          <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:8.5,color:T.text4,letterSpacing:".08em",marginBottom:1}}>PRÉCISION</div>
          <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:14,fontWeight:700,color:gc}}>{pct}%</div>
        </div>
      </div>

      {/* ── RÉCOMPENSES : XP gagnée · série · niveau ── */}
      {(()=>{
        const xpGain=Math.round(correct*10+total*2+(pct>=80?50:pct>=60?20:0));
        const stx=loadStats();
        const lvlXp=(stx.xp||0)%500;
        return(
          <div style={{display:"flex",gap:8,width:"100%",maxWidth:500,marginBottom:10,flexWrap:"wrap"}}>
            <div style={{flex:"1 1 130px",padding:"9px 12px",borderRadius:10,background:"rgba(255,194,71,.08)",border:"1px solid rgba(255,194,71,.3)",textAlign:"center"}}>
              <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:16,fontWeight:800,color:T.gold}}>+{xpGain} XP</div>
              <div style={{fontFamily:"'Inter',sans-serif",fontSize:8,color:T.text4,fontWeight:700,letterSpacing:".06em"}}>RÉCOMPENSE{pct>=80?" · BONUS 80%+":pct>=60?" · BONUS 60%+":""}</div>
            </div>
            <div style={{flex:"1 1 110px",padding:"9px 12px",borderRadius:10,background:"rgba(255,138,61,.07)",border:"1px solid rgba(255,138,61,.25)",textAlign:"center"}}>
              <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:16,fontWeight:800,color:"#FF8A3D"}}>🔥 {stx.streak||1}j</div>
              <div style={{fontFamily:"'Inter',sans-serif",fontSize:8,color:T.text4,fontWeight:700,letterSpacing:".06em"}}>SÉRIE QUOTIDIENNE</div>
            </div>
            <div style={{flex:"1 1 130px",padding:"9px 12px",borderRadius:10,background:"rgba(31,139,255,.07)",border:"1px solid rgba(31,139,255,.25)",textAlign:"center"}}>
              <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:16,fontWeight:800,color:T.blue}}>Lv {stx.level||1}</div>
              <div style={{height:3,background:"#0B2150",borderRadius:2,margin:"4px 8px 2px",overflow:"hidden"}}>
                <div style={{height:"100%",width:`${Math.round(lvlXp/500*100)}%`,background:"linear-gradient(90deg,#1F8BFF,#34D8FF)",borderRadius:2}}/>
              </div>
              <div style={{fontFamily:"'Inter',sans-serif",fontSize:8,color:T.text4,fontWeight:700,letterSpacing:".06em"}}>{lvlXp}/500 XP</div>
            </div>
          </div>
        );
      })()}

      {/* Leaks — top 3 mis en avant */}
      {topLeaks.length>0&&(
        <div style={{width:"100%",maxWidth:500,marginBottom:12}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
            <span style={{fontSize:13}}>🔴</span>
            <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:9,color:T.red,letterSpacing:".12em",textTransform:"uppercase",fontWeight:800}}>Top Fuites Détectées</div>
            <div style={{flex:1,height:1,background:"rgba(255,69,96,.25)"}}/>
          </div>
          {topLeaks.map(([l,n],i)=>{
            const medals=["🥇","🥈","🥉"];
            const maxN=topLeaks[0][1];
            const barPct=Math.round(n/maxN*100);
            const bgAlpha=i===0?".2":i===1?".12":".07";
            const brd=i===0?"rgba(255,69,96,.45)":i===1?"rgba(255,110,70,.28)":"rgba(255,69,96,.15)";
            return(
              <div key={i} style={{
                padding:"8px 12px",background:`rgba(255,69,96,${bgAlpha})`,borderRadius:8,
                marginBottom:5,border:`1px solid ${brd}`,position:"relative",overflow:"hidden",
              }}>
                <div style={{position:"absolute",bottom:0,left:0,height:3,width:`${barPct}%`,
                  background:`rgba(255,69,96,${i===0?".55":".3"})`,borderRadius:"0 3px 3px 0",transition:"width .4s"}}/>
                <div style={{display:"flex",gap:8,alignItems:"center"}}>
                  <span style={{fontSize:14,flexShrink:0,lineHeight:1}}>{medals[i]||`#${i+1}`}</span>
                  <span style={{fontFamily:"'Inter',sans-serif",fontSize:10,color:i===0?"#FF8090":"#FF9BA9",flex:1,lineHeight:1.3}}>{l}</span>
                  <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:10,color:T.red,fontWeight:800,flexShrink:0,background:"rgba(255,69,96,.22)",borderRadius:10,padding:"1px 7px"}}>{n}×</span>
                </div>
              </div>
            );
          })}
          <div style={{padding:"6px 10px",background:"rgba(16,216,122,.05)",borderRadius:6,border:"1px solid rgba(16,216,122,.15)",marginTop:4,display:"flex",alignItems:"center",gap:5}}>
            <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8.5,color:T.green,flexShrink:0}}>💡 Focus :</span>
            <span style={{fontFamily:"'Inter',sans-serif",fontSize:8.5,color:T.text2}}>Travailler en priorité « {topLeaks[0][0]} »</span>
          </div>
        </div>
      )}

      {/* Catégories */}
      {catArr.length>0&&(
        <div style={{width:"100%",maxWidth:500,marginBottom:10,display:"flex",gap:8}}>
          {best3.length>0&&(
            <div style={{flex:1}}>
              <div style={{fontSize:8,color:T.green,letterSpacing:".08em",fontWeight:700,marginBottom:4}}>✦ POINTS FORTS</div>
              {best3.map((c,i)=>(
                <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"3px 7px",background:"rgba(16,216,122,.05)",borderRadius:4,marginBottom:2,border:"1px solid rgba(16,216,122,.1)"}}>
                  <span style={{fontSize:8.5,color:T.text2,fontFamily:"'Inter',sans-serif"}}>{c.c}</span>
                  <span style={{fontSize:8.5,color:T.green,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{c.pct}%</span>
                </div>
              ))}
            </div>
          )}
          {worst3.length>0&&(
            <div style={{flex:1}}>
              <div style={{fontSize:8,color:T.red,letterSpacing:".08em",fontWeight:700,marginBottom:4}}>⚠ À TRAVAILLER</div>
              {worst3.map((c,i)=>(
                <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"3px 7px",background:"rgba(255,69,96,.05)",borderRadius:4,marginBottom:2,border:"1px solid rgba(255,69,96,.1)"}}>
                  <span style={{fontSize:8.5,color:T.text2,fontFamily:"'Inter',sans-serif"}}>{c.c}</span>
                  <span style={{fontSize:8.5,color:T.red,fontFamily:"'JetBrains Mono',monospace",fontWeight:700}}>{c.pct}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Heatmap précision par position */}
      {posArr.length>=2&&(
        <div style={{width:"100%",maxWidth:500,marginBottom:10}}>
          <div style={{fontSize:8.5,color:T.text4,letterSpacing:".1em",textTransform:"uppercase",marginBottom:6,fontWeight:600}}>Précision par position</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"3px 12px"}}>
            {posArr.map(({p,pct,tot})=>{
              const col=pct>=75?T.green:pct>=50?T.amber:T.red;
              return(
                <div key={p} style={{display:"flex",alignItems:"center",gap:5}}>
                  <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:T.text3,minWidth:32,flexShrink:0}}>{p}</span>
                  <div style={{flex:1,height:4,background:"rgba(255,255,255,.06)",borderRadius:2,overflow:"hidden"}}>
                    <div style={{width:`${pct}%`,height:"100%",background:col,borderRadius:2}}/>
                  </div>
                  <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:col,minWidth:28,textAlign:"right",fontWeight:700}}>{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Précision par street + street la plus faible */}
      {streetArr.length>=2&&(
        <div style={{width:"100%",maxWidth:500,marginBottom:10}}>
          <div style={{fontSize:8.5,color:T.text4,letterSpacing:".1em",textTransform:"uppercase",marginBottom:6,fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
            <span>Précision par street</span>
            {weakStreet&&<span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:T.red,background:"rgba(255,69,96,.12)",borderRadius:10,padding:"1px 7px",fontWeight:700,letterSpacing:0,textTransform:"none"}}>plus faible : {weakStreet.s} {weakStreet.pct}%</span>}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"3px 12px"}}>
            {streetArr.map(({s,pct,tot})=>{
              const col=pct>=75?T.green:pct>=50?T.amber:T.red;
              return(
                <div key={s} style={{display:"flex",alignItems:"center",gap:5}}>
                  <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:T.text3,minWidth:46,flexShrink:0}}>{s}</span>
                  <div style={{flex:1,height:4,background:"rgba(255,255,255,.06)",borderRadius:2,overflow:"hidden"}}>
                    <div style={{width:`${pct}%`,height:"100%",background:col,borderRadius:2}}/>
                  </div>
                  <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:col,minWidth:28,textAlign:"right",fontWeight:700}}>{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recommandation d'entraînement */}
      <div style={{width:"100%",maxWidth:500,marginBottom:10,padding:"9px 12px",borderRadius:9,background:"rgba(52,216,255,.06)",border:"1px solid rgba(52,216,255,.22)",display:"flex",gap:9,alignItems:"flex-start"}}>
        <span style={{fontSize:16,flexShrink:0,lineHeight:1.2}}>🎯</span>
        <div>
          <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:8.5,color:"#34D8FF",letterSpacing:".08em",fontWeight:800,marginBottom:2}}>RECOMMANDATION D'ENTRAÎNEMENT</div>
          <div style={{fontFamily:"'Inter',sans-serif",fontSize:9.5,color:T.text2,lineHeight:1.5}}>{recoText}</div>
        </div>
      </div>

      {/* Erreurs détaillées */}
      {mistakes.length>0&&(
        <div style={{width:"100%",maxWidth:500,marginBottom:10}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
            <span style={{fontSize:8.5,color:T.text3,letterSpacing:".1em",textTransform:"uppercase",fontWeight:600}}>À retravailler</span>
            <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8.5,color:T.red,background:"rgba(255,69,96,.12)",borderRadius:10,padding:"1px 7px",fontWeight:700}}>{mistakes.length}</span>
          </div>
          {mistakes.slice(0,8).map((m,i)=>{
            const evDiff=(m.spot.ev[m.spot.acts[m.ua]?.id]||0)-(m.spot.ev[m.spot.acts[m.spot.ok]?.id]||0);
            return(
              <div key={i} className="errit">
                <span style={{color:T.red,fontSize:12,flexShrink:0}}>✗</span>
                <div style={{flex:1}}>
                  <div style={{color:T.text,marginBottom:3,fontSize:9.5,lineHeight:1.35}}>{m.spot.desc}</div>
                  <div style={{display:"flex",gap:3,flexWrap:"wrap",alignItems:"center"}}>
                    <span className="tag tag-r">Joué: {m.spot.acts[m.ua]?.l}</span>
                    <span className="tag tag-g">Optimal: {m.spot.best}</span>
                    {m.spot.hpos&&<span className="tag" style={{background:"rgba(31,139,255,.08)",border:"1px solid rgba(31,139,255,.2)",color:T.blue,fontSize:7.5}}>{m.spot.hpos}</span>}
                    {evDiff!==0&&<span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:7.5,color:T.red,marginLeft:"auto"}}>EV {evDiff.toFixed(1)}bb</span>}
                  </div>
                </div>
              </div>
            );
          })}
          {mistakes.length>8&&<div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8,color:T.text4,textAlign:"center",padding:"4px 0",marginTop:2}}>+ {mistakes.length-8} autres — clique « Retravailler erreurs » pour tout revoir</div>}
        </div>
      )}

      {/* Boutons d'action */}
      <div style={{display:"flex",gap:7,flexWrap:"wrap",justifyContent:"center"}}>
        {stoppedEarly&&onResume&&(
          <button className="btn btng" onClick={onResume} style={{background:"rgba(16,216,122,.15)",borderColor:"rgba(16,216,122,.4)",color:T.green}}>▶ Reprendre la session</button>
        )}
        <button className="btn btng" onClick={()=>onRestart(false)}>↺ Nouvelle session</button>
        {mistakes.length>0&&<button className="btn btns" onClick={()=>onRestart(true)}>⚠ Retravailler erreurs</button>}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════
   TRAINER TAB
═══════════════════════════════════════ */
/* ── Groupe de pills réutilisable (mono ou multi-sélection) — réglages Trainer pro ── */
function PillGroup({label,options,value,onChange,disabled,multi=false,color="#34D8FF",hint}){
  const on=v=>multi?(value||[]).includes(v):value===v;
  return(
    <div className="sb">
      <div className="sblbl">{label}</div>
      <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
        {options.map(o=>{
          const val=typeof o==="object"?o.id:o;
          const lab=typeof o==="object"?(o.l||o.id):o;
          const act=on(val);
          return(
            <button key={String(val)} disabled={disabled} onClick={()=>{
              if(disabled)return;
              if(multi){const arr=value||[];onChange(arr.includes(val)?arr.filter(x=>x!==val):[...arr,val]);}
              else onChange(val);
            }} style={{
              padding:"5px 9px",borderRadius:7,fontFamily:"'Space Grotesk',sans-serif",fontSize:9,fontWeight:700,
              cursor:disabled?"not-allowed":"pointer",border:`1px solid ${act?color+"66":"#152D6E"}`,
              background:act?color+"1e":"#030D2A",color:act?color:"#6F81A8",
              opacity:disabled&&!act?.45:1,transition:"all .15s",boxShadow:act?`0 0 8px ${color}25`:"none",
            }}>{lab}</button>
          );
        })}
      </div>
      {hint&&<div style={{marginTop:5,fontSize:8,color:"#6F81A8",fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>{hint}</div>}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   PauseAfterControl (Lot 4 bis) — contrôle segmenté « Pause après ».

   Choix d'implémentation, et pourquoi :
   · `role="radiogroup"` + `role="radio"` plutôt que des <button> : c'est ce qui
     fait annoncer « 2 sur 4, sélectionné » par un lecteur d'écran. Une rangée de
     boutons ne dit rien de l'exclusivité du choix.
   · Navigation ← → / Début / Fin, un seul arrêt de tabulation (roving tabindex) :
     c'est le comportement attendu d'un groupe de radios, et il évite de faire
     traverser quatre arrêts au clavier dans un bandeau déjà long.
   · L'option retenue est marquée par un POINT plein et une graisse, pas
     seulement par la couleur — le réglage reste lisible en vision des couleurs
     déficiente et en niveaux de gris.
   · L'aide est disponible au survol ET au focus (title + texte affiché sous le
     groupe), condition pour qu'elle existe pour qui navigue au clavier.
   ══════════════════════════════════════════════════════════════════════════ */
function PauseAfterControl({value,onChange,disabled=false,compact=false}){
  const val=normalizePauseAfter(value);
  const idx=Math.max(0,PAUSE_AFTER_OPTIONS.findIndex(o=>o.id===val));
  const courante=PAUSE_AFTER_OPTIONS[idx];
  const refs=useRef([]);
  const bouger=(next)=>{
    if(disabled)return;
    const n=(next+PAUSE_AFTER_OPTIONS.length)%PAUSE_AFTER_OPTIONS.length;
    onChange(PAUSE_AFTER_OPTIONS[n].id);
    refs.current[n]?.focus();
  };
  const onKey=(e)=>{
    if(disabled)return;
    if(e.key==="ArrowRight"||e.key==="ArrowDown"){e.preventDefault();bouger(idx+1);}
    else if(e.key==="ArrowLeft"||e.key==="ArrowUp"){e.preventDefault();bouger(idx-1);}
    else if(e.key==="Home"){e.preventDefault();bouger(0);}
    else if(e.key==="End"){e.preventDefault();bouger(PAUSE_AFTER_OPTIONS.length-1);}
  };
  return(
    <div className="sb pf-pause-after">
      <div className="sblbl" style={{display:"flex",alignItems:"center",gap:5}}>
        <span>⏸ Pause après</span>
        <span className="pf-pause-help" tabIndex={0} role="img" aria-label={PAUSE_AFTER_HELP} title={PAUSE_AFTER_HELP}>?</span>
      </div>
      <div className="pf-seg" role="radiogroup" aria-label="Pause après" onKeyDown={onKey}>
        {PAUSE_AFTER_OPTIONS.map((o,i)=>{
          const on=o.id===val;
          return(
            <button key={o.id} ref={el=>{refs.current[i]=el;}} type="button"
              role="radio" aria-checked={on} aria-label={`${o.l} — ${o.hint}`} title={o.hint}
              tabIndex={on?0:-1} disabled={disabled}
              className={`pf-seg-item${on?" on":""}`}
              onClick={()=>{if(!disabled){vibrate(VIB.tap);onChange(o.id);}}}>
              {/* Marqueur non chromatique : plein = sélectionné, creux = non sélectionné. */}
              <span className="pf-seg-dot" aria-hidden="true">{on?"●":"○"}</span>
              {compact&&o.id===PAUSE_AFTER.INACCURACY?"Imprécis.+":o.l}
            </button>
          );
        })}
      </div>
      <div className="pf-seg-hint">{courante?.hint}</div>
    </div>
  );
}

/* ── Leak Hunter : agrège les stats (positions, catégories, formats) → leak principal ── */
function buildTrainerLeak(stats){
  if(!stats)return null;
  const posAcc=stats.posAcc||{},catAcc=stats.catAcc||{};
  const POS_NAMES={RFI:"Open Raise","Vs Open":"Défense (vs open)","Vs 3-bet":"Défense vs 3-bet","Vs 4-bet":"4-bet pot",Flop:"C-bet / Flop",Turn:"Turn",River:"River",ICM:"ICM"};
  const weakPos=Object.entries(posAcc).filter(([,v])=>v.total>=3).map(([p,v])=>({p,acc:Math.round(v.ok/v.total*100),n:v.total})).sort((a,b)=>a.acc-b.acc)[0];
  const weakCat=Object.entries(catAcc).filter(([,v])=>v.total>=3).map(([c,v])=>({c,acc:Math.round(v.ok/v.total*100),n:v.total})).sort((a,b)=>a.acc-b.acc)[0];
  if(!weakPos&&!weakCat)return null;
  const main=(!weakCat||(weakPos&&weakPos.acc<=weakCat.acc))?
    {kind:"pos",label:`Position ${weakPos.p}`,acc:weakPos.acc,n:weakPos.n,pos:weakPos.p}:
    {kind:"cat",label:POS_NAMES[weakCat.c]||weakCat.c,acc:weakCat.acc,n:weakCat.n,cat:weakCat.c};
  const evLost=Math.max(0.4,((72-main.acc)*0.09)).toFixed(1); // bb / 100 spots (estimé)
  const errFreq=100-main.acc;
  return{...main,evLost,errFreq,weakPos,weakCat};
}
const TRAINER_CFG_DEFAULT={
  cat:"Tous",fmt:"Tous",vt:"Tous",hp:"Tous",vp:"Tous",diff:"Tous",
  nplayers:6,stackEff:"",spotTypes:[],phase:"Toutes",icm:"Désactivée",
  fmtDetail:"Tous",vilainAdv:"Tous",field:"Standard",heroStyle:"GTO",
  adaptiveMode:"balanced",
  heroLayout:"hero",/* placement Hero : "hero" = bas-centre (rotation) · "table" = vue canonique */
  diffLvl:0,objectives:[],objective:null,timer:0,coachLevel:"Intermédiaire",
  pauseAfter:PAUSE_AFTER_DEFAULT, /* Lot 4 bis — cf. src/trainerPausePolicy.js */
};
/* ── Types de session d'entraînement (indépendant de GTO/Exploit) ── */
const TRAIN_MODES=[
  {id:"spot",   l:"Spot",      ic:"🎯", col:"#34D8FF", desc:"Une décision isolée — correction rapide."},
  {id:"street", l:"Street",    ic:"🎚",  col:"#10D87A", desc:"Travaille une street précise (flop/turn/river)."},
  {id:"full",   l:"Full Hand", ic:"🃏", col:"#FFC247", desc:"Joue le coup complet — plusieurs décisions."},
  {id:"session",l:"Session",   ic:"🎬", col:"#9B5CFF", desc:"Suite de mains complètes — simulateur MTT."},
  {id:"mix",    l:"Mix",       ic:"🔀", col:"#FF8A3D", desc:"Mélange Spot · Street · Full Hand."},
];
const TRAIN_STREETS=["Flop","Turn","River"];
export default function TrainerTab({unit,onGoSolver:onGoSolverProp,chipTheme="neon_modern",chipColor="blue",chipSizeMode="auto",seed=null,onSeedApplied,onGoCoach}){
  const[f,setF]=useState(()=>{
    try{const s=JSON.parse(localStorage.getItem("pf_trainer_cfg")||"null");return s?{...TRAINER_CFG_DEFAULT,...s}:TRAINER_CFG_DEFAULT;}
    catch{return TRAINER_CFG_DEFAULT;}
  });
  const[smode,setSmode]=useState(20);
  const[ntables,setNtables]=useState(1);
  /* §90 — quand une solution PFASE demandée n'est pas chargeable, on l'affiche.
     Un repli silencieux vers un spot générique ferait croire à l'utilisateur
     qu'il s'entraîne contre sa solution alors qu'il joue un template. */
  const[pfaseNotice,setPfaseNotice]=useState(null);
  const[mobSidebar,setMobSidebar]=useState(false);
  // ── Mode GTO / Exploit ──
  const[trainerMode,setTrainerMode]=useState("gto"); // "gto" | "exploit"
  const[platform,setPlatform]=useState("pokerstars");
  // ── Type de session : spot | street | full | session | mix ──
  const[trainMode,setTrainMode]=useState(()=>{try{return localStorage.getItem("pf_train_mode")||"spot";}catch{return "spot";}});
  const[streetStart,setStreetStart]=useState("Flop"); // street de départ pour le mode Street
  useEffect(()=>{try{localStorage.setItem("pf_train_mode",trainMode);}catch{}},[trainMode]);
  /* Full Hand / Session : coup complet joué street par street. Ces types de
     session tournent désormais en 1T **comme en 2T/3T/4T** — chaque table
     possède son propre moteur `fullHandEngine` (état, board, pot, stacks,
     historique) et progresse indépendamment (§44). Le drapeau ne sert plus qu'à
     l'affichage de l'aide contextuelle : AUCUN verrouillage du nombre de tables
     n'en découle (la seule limite restante est le mobile, cf.
     `mobileTrainingSingleTableOnly`, qui est une contrainte d'affichage). */
  const fullSolo=trainMode==="full"||trainMode==="session";
  // ── Sidebar collapsible ──
  const[collapsed,setCollapsed]=useState(()=>{
    try{return localStorage.getItem("pf_sidebar_collapsed")==="true";}catch{return false;}
  });
  function toggleSidebar(){
    const next=!collapsed;
    setCollapsed(next);
    try{localStorage.setItem("pf_sidebar_collapsed",String(next));}catch{}
  }
  /* ── Panneau droit partagé (multi-table) : escamotable ──
     Le multi-table vivait entre DEUX colonnes fixes : filtres (228 px) et
     panneau droit (320 px). Sous ~1450 px de large, ce qui restait à la
     mosaïque tombait sous ~300 px par table, et on repliait les deux.

     ── LE SEUIL A CHANGÉ PARCE QUE LA COLONNE DE GAUCHE N'EXISTE PLUS ───────
     Pendant la session, les filtres ne prennent plus aucune largeur : la
     mosaïque dispose de 228 px de plus à fenêtre égale. Le calcul qui donnait
     1450 donne maintenant, à marge identique, 1450 − 228 ≈ 1220. Laisser 1450
     replierait le panneau d'analyse sur des fenêtres qui ont largement de quoi
     l'afficher — on retirerait à l'utilisateur une information qu'il peut voir.
     ── RECALIBRAGE ESSAYÉ PUIS REJETÉ, ET VOICI LA MESURE ──────────────
     On a baissé le seuil à 1220, en se disant que 228 px rendus à la mosaïque
     rendaient le repli moins nécessaire. Le critère « ≥ 300 px par table »
     était bien respecté — et le résultat pire. Mesuré à 1366x768 en 2T :
         panneau replié   : feutre 541.9 x 318.8
         panneau affiché  : feutre ~394 x 232      (−27 %)
     Parce qu à cette taille le 2T est borné par la LARGEUR : lui reprendre
     320 px se paie directement en feutre, quel que soit le seuil théorique.
     Le seuil reste donc à 1450, qui est une valeur MESURÉE. */
  const[panelHidden,setPanelHidden]=useState(false);
  /* ── §2/§3 — PENDANT LA SESSION, L'ESPACE APPARTIENT AUX TABLES ──────────
     Le panneau de configuration sort du FLUX (il devient un drawer hors flux) :
     il ne réserve donc plus aucune largeur. `drawerOpen` ne pilote que sa
     visibilité — jamais la géométrie du workspace, qui est figée au lancement
     de la session (addendum §3/§10). */
  const[drawerOpen,setDrawerOpen]=useState(false);
  const narrowStage=useMaxWidth(1450);
  const[showSol,setShowSol]=useState(false);
  const[started,setStarted]=useState(false);
  const[done,setDone]=useState(false);
  const[stoppedEarly,setStoppedEarly]=useState(false);
  const[reviewOpen,setReviewOpen]=useState(false); // Review + Leak Hunter (slice 1)
  const[queue,setQueue]=useState([]);
  const[idx,setIdx]=useState(0);
  const[results,setResults]=useState([]);
  const[tableAns,setTableAns]=useState({});
  const[tableSettled,setTableSettled]=useState({});
  /* Chargement de la main suivante, PAR PORTÉE : `all` ou `t<index>`.
     Un état (pas une ref) : c'est lui qui pilote l'attribut `disabled` des
     boutons, et une ref ne redéclenche aucun rendu. */
  const[nextLoading,setNextLoading]=useState({});
  const[nextError,setNextError]=useState(null);
  const[history,setHistory]=useState(()=>loadHistory());
  /* ══ MOBILE v9 — états ══ */
  const isMobile=useIsMobile();
  const[sheetTab,setSheetTab]=useState(null);          // null | villain | stats | notes | history
  const[mobFocus,setMobFocus]=useState(false);          // mode focus immersif
  const[expandedT,setExpandedT]=useState(null);         // table agrandie (double-tap)
  const[activeTable,setActiveTable]=useState(0);        // multi-table : table active (panneau droit + raccourcis F1-F4)
  /* État Full Hand remonté par CHAQUE table (§ P0-C · multi-table).
     Carte { [indexDeTable]: {active,street,pot,heroStack,done} | null } : le
     panneau droit partagé lit la table active, et « Table N suivante » sait si
     un coup complet est encore en cours sur cette table précise. */
  const[fhLive,setFhLive]=useState({});
  /* Etat VIVANT par table (pot, street, tapis), pour que le panneau de droite
     ne decrive jamais autre chose que la table qu il pretend decrire (§22).
     Distinct de `fhLive`, qui porte une SEMANTIQUE de coup complet (il decide
     aussi si l on peut passer a la main suivante) : les melanger ferait croire
     a un coup complet en cours sur un spot ordinaire. */
  const[tableLive,setTableLive]=useState({});
  const setTableLiveFor=useCallback((t,st)=>{
    setTableLive(m=>{
      const p=m[t];
      if(p&&st&&p.pot===st.pot&&p.street===st.street&&p.heroStack===st.heroStack)return m;
      return {...m,[t]:st};
    });
  },[]);
  const setFhLiveFor=useCallback((t,st)=>{
    setFhLive(m=>{
      if(!st&&!m[t])return m;                 // rien à faire (évite un re-render inutile)
      const n={...m};
      if(st)n[t]=st;else delete n[t];
      return n;
    });
  },[]);
  const[cfrPanelTick,setCfrPanelTick]=useState(0);      // §28 CFR : nudge de re-render du panneau quand le solve postflop remonte
  void cfrPanelTick;
  const[mtRangePopup,setMtRangePopup]=useState(null);   // multi-table : popup ranges GTO plein écran
  const[panelEl,setPanelEl]=useState(null);             // conteneur DOM du panneau droit partagé (cible du portal 1T)
  const[zoomed,setZoomed]=useState(false);              // pincement zoom actif
  const sheetRef=useRef(null);
  const sheetTouch=useRef({y:0,dy:0});
  const gridRef=useRef(null);
  const tapRef=useRef({t:0,id:-1,y:0,moved:false});
  const curDotRef=useRef(null);
  const mobileTrainingSingleTableOnly=isMobile;
  useEffect(()=>{
    if(!mobileTrainingSingleTableOnly||ntables===1)return;
    setNtables(1);
    setExpandedT(null);
    setZoomed(false);
  },[mobileTrainingSingleTableOnly,ntables]);
  // Multi-table : au changement de lot (idx) ou de nombre de tables, la table 1 redevient active
  useEffect(()=>{setActiveTable(a=>a>=ntables?0:a);},[idx,ntables]);
  /* ══════════════════════════════════════════════════════════════════
     PAUSE PÉDAGOGIQUE — état, déclenchement, levée. (Lot 4 bis)

     Une pause est LOCALE à une table. Les autres tables continuent leur vie ;
     ce qui est empêché, c'est l'avancement automatique de CETTE table (fin de
     coup complet, bascule du focus) et le décompte de son timer.

     Idempotence : `pauseFiredRef` mémorise les clés `tableId|handId|decisionId`
     déjà déclenchées. Sans elle, un simple re-rendu React aurait remis en pause
     une table que le joueur venait de relancer. La ref est purgée avec l'état de
     main de la table (voir `clearTableHandState`), donc elle ne grossit pas
     indéfiniment au fil d'une session illimitée.
     ══════════════════════════════════════════════════════════════════ */
  const[pausedTables,setPausedTables]=useState({});   // {tid: {key, verdictClass, …}}
  const pauseFiredRef=useRef(new Set());
  const pausePolicy=normalizePauseAfter(f.pauseAfter);
  /* Le rendu lit une ref pour éviter de recréer les callbacks des tables à
     chaque changement de réglage (une table en cours d'animation serait
     remontée). La règle, elle, est toujours lue au moment du verdict. */
  const pausePolicyRef=useRef(pausePolicy);
  useEffect(()=>{pausePolicyRef.current=pausePolicy;},[pausePolicy]);

  const requestPause=useCallback((tid,spot,info)=>{
    const policy=pausePolicyRef.current;
    const veutPause=shouldPauseAfter(policy,info.verdictClass);
    const key=pauseKey(tid,spot?.id,info.decision);
    const dejaVue=pauseFiredRef.current.has(key);
    /* Toute décision est tracée, pause ou pas : c'est ce qui permet à l'audit de
       vérifier la règle dans les deux sens — s'est arrêté quand il fallait, ET
       ne s'est pas arrêté quand il ne fallait pas. */
    try{recordPauseDiag({tableId:tid,handId:spot?.id??null,decision:info.decision,
      policy,verdictClass:info.verdictClass,paused:veutPause&&!dejaVue,duplicate:veutPause&&dejaVue});}catch{}
    if(!veutPause||dejaVue)return false;
    pauseFiredRef.current.add(key);
    setPausedTables(p=>({...p,[tid]:{key,tableId:tid,handId:spot?.id??null,at:Date.now(),...info}}));
    vibrate(VIB.tap);
    return true;
  },[]);

  const resumeTable=useCallback(tid=>{
    setPausedTables(p=>{if(!(tid in p))return p;const n={...p};delete n[tid];return n;});
  },[]);
  const resumeAllTables=useCallback(()=>{setPausedTables({});},[]);
  const pausedIds=useMemo(()=>Object.keys(pausedTables).map(Number).sort((a,b)=>a-b),[pausedTables]);
  const isTablePaused=useCallback(t=>Object.prototype.hasOwnProperty.call(pausedTables,t),[pausedTables]);

  /* Le panneau decrit la table focalisee ; le focus ne changeait QUE sur un clic.
     Sur une mosaique ou les tables avancent de facon asynchrone, on se retrouvait
     donc a decider sur une table pendant que le panneau en decrivait une autre.
     Regle : on ne DEPLACE jamais le focus tant que la table focalisee a encore
     quelque chose a demander — sinon on arracherait la lecture sous les yeux du
     joueur. On ne bouge que lorsqu elle n attend plus rien. */
  useEffect(()=>{
    if(ntables<2)return;
    /* Une table « attend » quand elle a encore quelque chose à demander. En coup
       complet, avoir répondu au premier choix ne clôt rien : le flop, le turn et
       la river restent à jouer. Sans cette seconde condition, le focus ne
       migrerait jamais vers une table qui réclame une décision de turn (§10/§11). */
    const attend=t=>(!tableAns[t]&&!tableSettled[t])||(fhLive[t]?!fhLive[t].done:(fullSolo&&!!tableAns[t]));
    /* ── Lot 4 / Lot 4 bis — priorité au verdict qu'on vient de produire ──
       Mesuré le 2026-08-21 en 2T : après une réponse sur la table 1, le focus
       partait aussitôt sur la table 2 et le panneau droit — seul endroit où la
       solution complète existe — décrivait la table 2. Le joueur venait de
       décider sur la 1 et lisait l'analyse de la 2. Une table EN PAUSE demande
       explicitement l'attention : elle garde le focus, et l'attire si elle ne
       l'a pas. Elle passe donc AVANT la recherche d'une table qui attend. */
    if(pausedTables[activeTable])return;
    const enPause=Object.keys(pausedTables).map(Number).filter(t=>t<ntables).sort((a,b)=>a-b)[0];
    if(enPause!=null){setActiveTable(enPause);return;}
    /* Une table qui vient de répondre a un VERDICT À LIRE. Le panneau droit est
       unique : le lui retirer à cet instant précis, c'est afficher l'analyse
       d'une autre main que celle qu'on vient de jouer. Mesuré le 2026-08-21 en
       2T/3T/4T : table 1 = BB 120bb, panneau = BTN 65bb.
       Le verdict cesse d'être « à lire » quand le joueur fait avancer la table
       (`clearTableHandState` efface `tableAns`), et le focus peut alors migrer.
       Le clic direct sur une tuile reste prioritaire dans tous les cas. */
    const aUnVerdictALire=t=>!!tableAns[t];
    if(attend(activeTable)||aUnVerdictALire(activeTable))return;
    const suivante=Array.from({length:ntables},(_,i)=>i).find(i=>i!==activeTable&&attend(i));
    if(suivante!=null)setActiveTable(suivante);
  },[ntables,activeTable,tableAns,tableSettled,pausedTables,fhLive,fullSolo]);
  /* Écran étroit + mosaïque : on rend la largeur des deux colonnes fixes à la
     table. Le repli ne se déclenche qu'au FRANCHISSEMENT de la condition (ref),
     pas à chaque rendu : rouvrir un panneau à la main pendant la session reste
     possible. À la sortie du multi (ou en fenêtre large), le panneau droit
     revient et la sidebar retrouve sa préférence enregistrée. */
  /* ── CE REPLI AUTOMATIQUE N'A PLUS DE PANNEAU À REPLIER ───────────────────
     Il mettait la sidebar à 58 px et masquait le panneau droit dès qu'on entrait
     en mosaïque sur écran étroit. Depuis que le panneau de configuration sort
     ENTIÈREMENT du flux pendant la session (0 px, pas 58), la moitié « sidebar »
     de cette règle est sans objet : elle ne rendrait plus que les 58 px d'un
     panneau déjà parti. Reste la moitié utile — replier le panneau d'ANALYSE
     quand la fenêtre est trop étroite pour loger mosaïque + 320 px. */
  const autoFoldedRef=useRef(false);
  useEffect(()=>{
    if(isMobile)return;
    const shouldFold=narrowStage&&started&&!done&&ntables>1;
    if(shouldFold&&!autoFoldedRef.current){
      autoFoldedRef.current=true;
      setPanelHidden(true);
    }else if(!shouldFold&&autoFoldedRef.current){
      autoFoldedRef.current=false;
      setPanelHidden(false);
    }
  },[narrowStage,started,done,ntables,isMobile]);
  /* Le drawer se ferme à Échap, et il ne survit jamais à la fin d'une session :
     hors session le panneau redevient une colonne, un drawer resté « ouvert »
     n'aurait plus de sens. */
  useEffect(()=>{
    if(!drawerOpen)return;
    const onKey=e=>{if(e.key==="Escape"){e.stopPropagation();setDrawerOpen(false);}};
    window.addEventListener("keydown",onKey,true);
    return()=>window.removeEventListener("keydown",onKey,true);
  },[drawerOpen]);
  useEffect(()=>{if(!(started&&!done)&&drawerOpen)setDrawerOpen(false);},[started,done,drawerOpen]);
  const upd=(k,v)=>setF(x=>({...x,[k]:v}));
  /* ── SOURCE UNIQUE DE VÉRITÉ (Mission Master §3) ──
     Assemble le TrainingConfig canonique à partir de `f` + des states frères.
     Tout le pipeline de génération lit désormais CET objet (via les mappers
     purs de trainingConfig.js), et non plus les sources éparses. */
  const trainingConfig=useMemo(()=>buildTrainingConfig({
    f,smode,ntables,trainerMode,platform,trainMode,streetStart,
  }),[f,smode,ntables,trainerMode,platform,trainMode,streetStart]);
  /* Génère une queue à partir d'un TrainingConfig canonique (point d'entrée
     unique §3 : les options passent toutes par le config, jamais par un
     assemblage ad-hoc). `overrideFilters` permet aux drills de patcher `f`
     sans reconstruire tout le config ; `extraOpts` porte le contexte seed. */
  const lastConstraintsRef=useRef(null); // dernière résolution de contraintes (§25)
  // Tag §28 : applique la solution solveur (ou marque heuristique) à chaque spot.
  // Utilisé par TOUS les chemins de queue (start, resume, import HH, similaires).
  /* Point de passage UNIQUE de toutes les queues (start, resume, import HH,
     spots similaires). C'est donc le seul endroit où tracer la résolution : une
     trace posée ailleurs raterait forcément un chemin. */
  const stampStrategy=useCallback((arr)=>{(arr||[]).forEach(s=>{
    if(!s)return;
    const t0=(typeof performance!=="undefined"?performance.now():Date.now());
    try{applySolverStrategy(s);}catch{}
    try{recordSolutionDiag(s,{durationMs:Math.round(((typeof performance!=="undefined"?performance.now():Date.now())-t0)*100)/100});}catch{}
  });return arr;},[]);
  // ── AI Training Orchestrator (§57) : demande en langage naturel → config ──
  const[aiRequest,setAiRequest]=useState("");
  const[aiUnderstanding,setAiUnderstanding]=useState(null); // {text, ok}
  const buildQFromConfig=useCallback((cfg,{overrideFilters=null,extraOpts={}}={})=>{
    // ConstraintEngine (§25) : détecte + AUTO-RÉSOUT les incompatibilités
    // (positions impossibles, phase×structure, cash×ICM, type de spot…) AVANT
    // toute génération. Le générateur ne reçoit qu'un config jouable (§72).
    const res=resolveTrainingConstraints(cfg);
    const rc=res.resolved;
    if(res.hadConflicts){
      lastConstraintsRef.current=res;
      if(typeof console!=="undefined")console.debug("PF Trainer — contraintes auto-résolues:",res.conflicts.map(c=>c.message));
    }
    const filters=overrideFilters||trainingConfigToFilters(rc);
    const opts={...trainingConfigToEngineOpts(rc),...extraOpts};
    const q=buildQ(filters,rc.sessionLength,opts);
    // StrategyProvider (§28) : brancher le SOLVEUR pour la solution des spots
    // résolubles (push/fold préflop HU) — « le solveur calcule, l'IA explique »
    // (§6). Les spots non résolubles gardent leur solution template (provenance
    // honnête). Solve = lookup instantané (table pré-solvée 1-25bb).
    stampStrategy(q);
    // SpotGenerator (§26) : chaque spot émis porte le contrat canonique complet
    // (spotId, generationSeed, schema §26) — sans retirer aucun champ legacy.
    return finalizeTrainingSpots(q,{config:rc,meta:res.meta});
  },[]);
  /* ══ MULTI-TABLE : pointeurs INDÉPENDANTS par table (Mission Master §44) ══
     Chaque table possède son propre index dans la queue. « Main suivante »
     n'agit QUE sur la table concernée et ne réinitialise jamais les autres.
     `tableIdx[t]` = index de queue affiché par la table t. Un curseur monotone
     (`spotCursorRef`) distribue les prochains spots sans collision. */
  const[tableIdx,setTableIdx]=useState([0]);
  const[sessionEpoch,setSessionEpoch]=useState(0); // incrémenté à chaque (re)démarrage de session
  const sessionBaseRef=useRef(0);             // index de queue de départ (0, ou resume.idx)
  const spotCursorRef=useRef(1);              // prochain index de queue à distribuer
  /* Les verrous d'avance vivent avec le contrôleur `nextHand` (plus bas) : un
     seul endroit décide, un seul endroit verrouille. */
  const recoveryRef=useRef(createSpotRecoveryManager()); // SpotRecoveryManager (§42)
  // Signale un nouveau lot/session : réinitialise les pointeurs par table.
  const bumpSession=useCallback((base=0)=>{sessionBaseRef.current=base;setSessionEpoch(e=>e+1);},[]);
  // (Ré)initialise les pointeurs à chaque nouvelle session ou changement du nb de
  // tables. NE dépend PAS de `queue` (l'ajout à la demande ne doit pas réinitialiser
  // les pointeurs) ni de `idx` (idx est désormais DÉRIVÉ de tableIdx).
  useEffect(()=>{
    const base=sessionBaseRef.current||0;
    setTableIdx(Array.from({length:ntables},(_,t)=>base+t));
    spotCursorRef.current=base+ntables;
    nextLockRef.current={};setNextLoading({});  // aucun verrou d'avance ne survit à un changement de session
    setFhLive({});   // aucun coup complet ne survit à un changement de session / de nb de tables
    setTableLive({});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[sessionEpoch,ntables]);
  // `idx` (curseur de session, utilisé par tous les affichages) = plancher des
  // pointeurs par table. Garde la compatibilité avec le code existant basé sur idx.
  useEffect(()=>{
    if(!tableIdx.length)return;
    const m=Math.min(...tableIdx.filter(v=>typeof v==="number"));
    if(Number.isFinite(m))setIdx(v=>v!==m?m:v);
  },[tableIdx]);
  const tblIdx=useCallback((t)=>{const v=tableIdx[t];return typeof v==="number"?v:idx+t;},[tableIdx,idx]);
  /* Génère UN spot valide à la demande (§26/§42) — utilisé quand la queue est
     épuisée ou qu'un spot doit être remplacé. Retourne le spot finalisé ou null. */
  const generateReplacementSpot=useCallback(()=>{
    try{
      const cfg=buildTrainingConfig({f,smode,ntables,trainerMode,platform,trainMode,streetStart});
      const fresh=buildQFromConfig(cfg);
      const rec=recoveryRef.current;
      for(const s of (fresh||[])){
        if(!s)continue;
        const g=rec.guard(s,s.ctx||{},{status:RECOVERY_STATUS.INVALID});
        if(g.playable)return s;
      }
      return (fresh&&fresh[0])||null;
    }catch(err){if(typeof console!=="undefined")console.error("PF Trainer — génération à la demande échouée",err);return null;}
  },[f,smode,ntables,trainerMode,platform,trainMode,streetStart,buildQFromConfig]);
  /* Alloue le prochain index de queue pour une table ; régénère à la demande si
     la queue pré-générée est épuisée (session jamais bloquée §42). */
  const allocNextSpotIndex=useCallback(()=>{
    const cursor=spotCursorRef.current;
    if(cursor<queue.length){spotCursorRef.current=cursor+1;return cursor;}
    // Queue épuisée → génération à la demande : on l'ajoute en fin de queue.
    const spot=generateReplacementSpot();
    if(!spot)return -1;
    const newIndex=queue.length;            // le spot ajouté occupe cet index
    setQueue(q=>[...q,spot]);
    spotCursorRef.current=newIndex+1;
    return newIndex;
  },[queue,generateReplacementSpot]);
  // Persiste la config Trainer (réglages pro) entre les sessions — persistance
  // UNIFIÉE : écrit le snapshot canonique `pf_training_config` ET les clés
  // legacy (`pf_trainer_cfg`, `pf_train_mode`) pour compatibilité descendante.
  useEffect(()=>{saveTrainingConfig(trainingConfig);},[trainingConfig]);
  // Décision time tracking (temps moyen par spot)
  const spotStartRef=useRef(Date.now());
  const[decisionTimes,setDecisionTimes]=useState([]);
  const sc=results.filter(r=>r.correct).length,st=results.length;
  const approx=results.filter(r=>!r.correct&&(r.spot.freq[r.spot.acts[r.ua]?.id]||0)>=20).length;
  const pct=st>0?Math.round(sc/st*100):0;
  const prog=smode===999?0:Math.round(idx/smode*100);
  // État de session : true = session en cours → filtres verrouillés
  const sessionActive=started&&!done;
  const curSpot=queue[idx]||null;
  // Spot affiché par la table active (pointeurs par table §44).
  // Multi-table : spot de la table active (panneau droit partagé + raccourcis)
  const activeSpot=queue[tblIdx(ntables>1?activeTable:0)]||curSpot;

  /* ══ Leak Hunter — basé sur les stats persistées (sessions précédentes) ══ */
  const trainerStats=useMemo(()=>loadStats(),[done,started]);
  const leak=useMemo(()=>buildTrainerLeak(trainerStats),[trainerStats]);

  /* ══ Stats session avancées (EV, scores, temps, positions, street) ══ */
  const sessAdv=useMemo(()=>{
    let evGain=0,evLoss=0;const posM={},strM={};
    results.forEach(r=>{
      const acts=r.spot.acts||[],ev=r.spot.ev||{};
      const chosen=acts[r.ua]?.id;
      const evVals=Object.values(ev).map(Number).filter(v=>!isNaN(v));
      const bestEv=evVals.length?Math.max(...evVals):0;
      const chEv=Number(ev[chosen]||0);
      if(r.correct)evGain+=Math.max(0,chEv);
      else evLoss+=Math.max(0,bestEv-chEv);
      const p=r.spot.hpos;if(p){posM[p]=posM[p]||{ok:0,t:0};posM[p].t++;if(r.correct)posM[p].ok++;}
      const s=r.spot.street;if(s){strM[s]=strM[s]||{ok:0,t:0};strM[s].t++;if(r.correct)strM[s].ok++;}
    });
    const posArr=Object.entries(posM).map(([p,v])=>({p,acc:Math.round(v.ok/v.t*100),t:v.t}));
    const bestPos=[...posArr].sort((a,b)=>b.acc-a.acc)[0]||null;
    const worstPos=[...posArr].sort((a,b)=>a.acc-b.acc)[0]||null;
    const strArr=Object.entries(strM).map(([s,v])=>({s,acc:Math.round(v.ok/v.t*100),t:v.t}));
    const weakStreet=[...strArr].sort((a,b)=>a.acc-b.acc)[0]||null;
    const avgTime=decisionTimes.length?(decisionTimes.reduce((a,b)=>a+b,0)/decisionTimes.length):0;
    const prevPct=history[0]?.pct;
    return{
      evGain:Math.round(evGain*10)/10,evLoss:Math.round(evLoss*10)/10,
      gtoScore:trainerMode==="gto"?pct:null,exploitScore:trainerMode==="exploit"?pct:null,
      avgTime:Math.round(avgTime*10)/10,bestPos,worstPos,weakStreet,
      progression:prevPct!=null?pct-prevPct:null,
    };
  },[results,decisionTimes,trainerMode,pct,history]);

  /* Démarre une session ciblée sur le leak principal */
  function startFromLeak(){
    if(!leak)return;
    const patch={...f,spotTypes:[],objectives:[]};
    if(leak.kind==="pos"){patch.hp=leak.pos;patch.cat="Tous";}
    else{patch.cat=leak.cat;patch.hp="Tous";}
    setF(patch);
    setTimeout(()=>start(),0);
  }
  /* Applique un objectif d'entraînement aux filtres */
  function applyObjective(objId){
    const o=TRAIN_OBJECTIVES.find(x=>x.id===objId);
    if(!o)return;
    if(o.leak){startFromLeak();return;}
    if(o.hh){upd("objective","hh");return;} // signalé "en développement" dans l'UI
    const patch={...f,objective:objId};
    if(o.cat){patch.cat=o.cat;patch.spotTypes=[];}
    if(o.fmt){patch.fmt=o.fmt;}
    if(o.stack){patch.stackEff=o.stack;}
    setF(patch);
  }

  /* ══ SAUVEGARDE AUTOMATIQUE DE LA PROGRESSION ══
     La session en cours survit à un refresh / fermeture d'app (24h). */
  useEffect(()=>{
    if(!started||done)return;
    try{
      localStorage.setItem("pf_trainer_autosave",JSON.stringify({
        ts:Date.now(),smode,ntables:mobileTrainingSingleTableOnly?1:ntables,f,trainerMode,trainMode,streetStart,platform,showSol,
        queue:queue.map(s=>({...s,ctx:undefined})),
        queueIds:queue.map(s=>s.id),idx,
        results:results.map(r=>({id:r.spot.id,correct:r.correct,ua:r.ua,qi:r.qi})),
      }));
    }catch{}
  },[started,done,idx,results,queue,smode,ntables,mobileTrainingSingleTableOnly,trainerMode,trainMode,streetStart,platform,showSol]);
  useEffect(()=>{if(done){try{localStorage.removeItem("pf_trainer_autosave");}catch{}}},[done]);
  const[resume,setResume]=useState(()=>{
    try{
      const d=JSON.parse(localStorage.getItem("pf_trainer_autosave")||"null");
      const qLen=d?.queue?.length||d?.queueIds?.length||0;
      if(d&&Date.now()-d.ts<86400000&&qLen>0&&d.idx<qLen)return d;
    }catch{}
    return null;
  });
  function resumeAutosave(){
    if(!resume)return;
    const byId=Object.fromEntries(SPOTS.map(s=>[s.id,s]));
    const storedQueue=Array.isArray(resume.queue)?resume.queue:[];
    const q=storedQueue.length
      ?storedQueue.map(s=>{
        const v=validateTrainerSpot(s);
        return v.valid?{...s,ctx:v.ctx}:null;
      }).filter(Boolean)
      :(resume.queueIds||[]).map(id=>byId[id]).filter(Boolean);
    if(q.length===0){setResume(null);try{localStorage.removeItem("pf_trainer_autosave");}catch{}return;}
    const byQueueId=Object.fromEntries(q.map(s=>[s.id,s]));
    const res=(resume.results||[]).map(r=>({spot:byQueueId[r.id]||byId[r.id],correct:r.correct,ua:r.ua,qi:r.qi})).filter(r=>r.spot);
    if(resume.f)setF(resume.f);
    setSmode(resume.smode||20);setNtables(mobileTrainingSingleTableOnly?1:Math.min(4,resume.ntables||1));
    setTrainerMode(resume.trainerMode||"gto");setPlatform(resume.platform||"pokerstars");
    if(resume.trainMode)setTrainMode(resume.trainMode);if(resume.streetStart)setStreetStart(resume.streetStart);
    setShowSol(!!resume.showSol);
    // §26 : garantir le contrat canonique sur la queue reprise (mutation en place,
    // les références de byQueueId/res restent valides).
    stampStrategy(q); // §28 : provenance solveur/heuristique sur la queue reprise
    setQueue(finalizeTrainingSpots(q,{config:trainingConfig,meta:{}}));setIdx(Math.min(resume.idx,q.length-1));setResults(res);setTableAns({});setTableSettled({});
    bumpSession(Math.min(resume.idx,q.length-1)); // pointeurs par table depuis l'index repris (§44)
    setStarted(true);setDone(false);setStoppedEarly(false);setResume(null);
    vibrate(VIB.next);
  }
  function dismissResume(){setResume(null);try{localStorage.removeItem("pf_trainer_autosave");}catch{}}

  /* ══ MODE FOCUS — masque header / nav / hud pour immersion totale ══ */
  useEffect(()=>{
    const on=isMobile&&mobFocus&&started&&!done;
    try{document.body.classList.toggle("pf-focus",on);}catch{}
    return()=>{try{document.body.classList.remove("pf-focus");}catch{}};
  },[isMobile,mobFocus,started,done]);

  /* ══ PINCEMENT POUR ZOOM (multi-tables) — listeners natifs non-passifs ══ */
  useEffect(()=>{
    const el=gridRef.current;
    if(!el||!isMobile||ntables<2||!started||done)return;
    const pr={d:0,base:1,scale:1};
    const dist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
    const inner=()=>el.querySelector(".mt-zoom-wrap");
    const onStart=e=>{if(e.touches.length===2){pr.d=dist(e.touches);pr.base=pr.scale;}};
    const onMove=e=>{
      if(e.touches.length===2&&pr.d>0){
        e.preventDefault();
        pr.scale=Math.min(2.4,Math.max(1,pr.base*dist(e.touches)/pr.d));
        const w=inner();
        if(w)w.style.transform=pr.scale>1.02?`scale(${pr.scale})`:"";
        setZoomed(pr.scale>1.05);
      }
    };
    const onEnd=e=>{if(e.touches.length<2)pr.d=0;};
    el.addEventListener("touchstart",onStart,{passive:true});
    el.addEventListener("touchmove",onMove,{passive:false});
    el.addEventListener("touchend",onEnd,{passive:true});
    return()=>{el.removeEventListener("touchstart",onStart);el.removeEventListener("touchmove",onMove);el.removeEventListener("touchend",onEnd);};
  },[isMobile,ntables,started,done]);
  function resetZoom(){
    const el=gridRef.current;const w=el&&el.querySelector(".mt-zoom-wrap");
    if(w)w.style.transform="";
    setZoomed(false);
  }

  /* Multi-table geometry guard: tables in the same row stay symmetric, and each
     table must respect the CSS aspect-ratio declared for its current layout mode. */
  useEffect(()=>{
    const el=gridRef.current;
    if(!el||ntables<2||!started||done)return;
    const check=()=>{
      const zones=[...el.querySelectorAll(".training-table-zone")];
      if(zones.length<2)return;
      const rects=zones.map(z=>z.getBoundingClientRect());
      rects.forEach((r,i)=>{
        if(r.width<=0)return;
        const expectedRatio=parseCssAspectRatio(getComputedStyle(zones[i]).aspectRatio)??MT_TABLE_RATIO_FALLBACK;
        const ratio=r.height/r.width;
        if(Math.abs(ratio-expectedRatio)>0.01){
          console.warn(`[PokerForge] Table ${i+1} ne respecte pas son aspect-ratio declare (${(ratio*100).toFixed(1)}% vs ${(expectedRatio*100).toFixed(1)}%) en mode ${ntables}T.`);
        }
      });
      const rows={};
      rects.forEach((r,i)=>{const y=Math.round(r.y);(rows[y]=rows[y]||[]).push({i,r});});
      Object.values(rows).forEach(group=>{
        if(group.length<2)return;
        const ref=group[0].r;
        group.slice(1).forEach(({i,r})=>{
          if(Math.abs(r.width-ref.width)>1||Math.abs(r.height-ref.height)>1){
            console.warn(`[PokerForge] Asymétrie détectée entre la table ${group[0].i+1} (${ref.width.toFixed(1)}×${ref.height.toFixed(1)}px) et la table ${i+1} (${r.width.toFixed(1)}×${r.height.toFixed(1)}px) en mode ${ntables}T.`);
          }
        });
      });
    };
    const ro=new ResizeObserver(check);
    el.querySelectorAll(".training-table-zone").forEach(z=>ro.observe(z));
    check();
    return()=>ro.disconnect();
  },[ntables,started,done,idx]);

  /* ══ DOUBLE-TAP : agrandir une table (multi) ══ */
  function slotTouchStart(e){tapRef.current.y=e.touches[0].clientY;tapRef.current.moved=false;}
  function slotTouchMove(e){if(Math.abs(e.touches[0].clientY-tapRef.current.y)>12)tapRef.current.moved=true;}
  function slotTouchEnd(t){
    if(tapRef.current.moved)return;
    const now=Date.now();
    if(tapRef.current.id===t&&now-tapRef.current.t<320){
      vibrate(VIB.tap);
      setExpandedT(e=>e===t?null:t);
      tapRef.current={t:0,id:-1,y:0,moved:false};
    }else{tapRef.current.t=now;tapRef.current.id=t;}
  }

  /* ══ NOTES PAR SPOT (bottom sheet) ══ */
  function loadNote(id){try{return (JSON.parse(localStorage.getItem("pf_spot_notes")||"{}"))[id]||"";}catch{return "";}}
  function saveNote(id,txt){
    try{
      const n=JSON.parse(localStorage.getItem("pf_spot_notes")||"{}");
      if(txt&&txt.trim())n[id]=txt;else delete n[id];
      localStorage.setItem("pf_spot_notes",JSON.stringify(n));
    }catch{}
  }

  /* ══ Timeline : centre le spot courant ══ */
  useEffect(()=>{
    if(curDotRef.current&&curDotRef.current.scrollIntoView){
      try{curDotRef.current.scrollIntoView({behavior:"smooth",inline:"center",block:"nearest"});}catch{}
    }
  },[idx,started]);

  /* ══ Bottom sheet : swipe-down pour fermer ══ */
  function shStart(e){sheetTouch.current={y:e.touches[0].clientY,dy:0};}
  function shMove(e){
    const dy=e.touches[0].clientY-sheetTouch.current.y;
    sheetTouch.current.dy=dy;
    if(dy>0&&sheetRef.current)sheetRef.current.style.transform=`translateY(${dy}px)`;
  }
  function shEnd(){
    const dy=sheetTouch.current.dy;
    if(sheetRef.current)sheetRef.current.style.transform="";
    if(dy>70){vibrate(VIB.tap);setSheetTab(null);}
    sheetTouch.current={y:0,dy:0};
  }

  /* Redistribue un TrainingConfig canonique (§3) vers les states fragmentés —
     inverse de buildTrainingConfig. Utilisé par l'AI Orchestrator (§57). */
  function applyTrainingConfig(cfg){
    if(!cfg)return;
    setSmode(cfg.sessionLength);
    setNtables(cfg.tableCount);
    setTrainerMode(cfg.trainingMode);
    setPlatform(cfg.platform);
    setTrainMode(cfg.sessionType);
    if(cfg.streetStart)setStreetStart(cfg.streetStart);
    setF(prev=>({...prev,...trainingConfigToFilters(cfg)}));
  }
  /* AI Training Orchestrator (§57) : demande NL → TrainingConfig → contraintes,
     puis applique aux filtres. Ne lance pas la session (l'utilisateur relit puis
     clique « Lancer »). N'invente jamais de solution GTO (§6/§28). */
  function runOrchestrator(){
    const text=(aiRequest||"").trim();
    if(!text||sessionActive)return;
    const r=orchestrateTrainingRequest(text,trainingConfig);
    applyTrainingConfig(r.config);
    setAiUnderstanding({text:describeUnderstanding(r.matched),ok:r.understood});
    vibrate(VIB.tap);
  }

  function start(retry=false){
    if(mobileTrainingSingleTableOnly&&ntables!==1)setNtables(1);
    let q;
    if(retry){const pool=results.filter(r=>!r.correct).map(r=>r.spot);if(pool.length){let a=[];while(a.length<smode)a=[...a,...shuffle(pool)];q=a.slice(0,smode);}}
    // Génération pilotée par la SOURCE UNIQUE (§3) : les options de queue
    // (onlyPreflop/preferFlop/onlyStreet) et le contexte moteur sont dérivés du
    // TrainingConfig canonique, plus aucun assemblage ad-hoc ici.
    if(!q)q=buildQFromConfig(trainingConfig);
    setQueue(q);setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);setStarted(true);setDone(false);setStoppedEarly(false);
    setDecisionTimes([]);spotStartRef.current=Date.now();
    setMobSidebar(false);setExpandedT(null);setSheetTab(null);setResume(null);
    vibrate(VIB.next);
  }
  // ── Review + Leak Drill (slice 1) ──
  function launchDrill(patchF,opts){
    if(mobileTrainingSingleTableOnly&&ntables!==1)setNtables(1);
    const ef={...f,...patchF,spotTypes:[],objectives:[]};
    setF(ef);
    // Config canonique dérivé de la config de drill (§3) ; les opts seed
    // (onlyStreet/onlyPreflop) sont fusionnés par-dessus le contexte moteur.
    const cfg=buildTrainingConfig({f:ef,smode,ntables,trainerMode,platform,trainMode,streetStart});
    const q=buildQFromConfig(cfg,{overrideFilters:ef,extraOpts:opts||{}});
    setQueue(q);setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);
    setStarted(true);setDone(false);setStoppedEarly(false);setDecisionTimes([]);
    spotStartRef.current=Date.now();setMobSidebar(false);setExpandedT(null);setSheetTab(null);setResume(null);
    setReviewOpen(false);vibrate(VIB.next);
  }
  function startErrorDrill(patch={}){
    setReviewOpen(false);
    if(patch.errors){
      // 1) rejouer les spots ratés de la session courante si dispo
      const pool=results.filter(r=>!r.correct).map(r=>r.spot);
      if(pool.length){
        let a=[];while(a.length<smode)a=[...a,...shuffle(pool)];
        setQueue(a.slice(0,smode));setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);
        setStarted(true);setDone(false);setStoppedEarly(false);setDecisionTimes([]);spotStartRef.current=Date.now();vibrate(VIB.next);return;
      }
      // 2) sinon : cibler les leaks dominants de l'historique
      const rv=buildTrainerReview(loadPlayedSpots()||[]);
      const pf={};if(rv.byPotType[0])pf.cat=rv.byPotType[0].k;if(rv.byPosition[0])pf.hp=rv.byPosition[0].k;
      launchDrill(pf,{});return;
    }
    const pf={};const opts={};
    if(patch.hp)pf.hp=patch.hp;
    if(patch.cat)pf.cat=patch.cat;
    if(patch.street&&/flop|turn|river/i.test(patch.street))opts.onlyStreet=patch.street;
    if(patch.mode&&(patch.mode==="gto"||patch.mode==="exploit"))setTrainerMode(patch.mode);
    launchDrill(pf,opts);
  }
  function replaySpot(entry){ startErrorDrill({cat:entry.cat,hp:entry.hero}); }
  // ── Handoff entrant : un spot envoyé depuis le Replayer ou Coach AI configure et lance un drill ──
  function applyTrainerSeed(sd){
    /* ══ §87 — S'ENTRAÎNER CONTRE UNE SOLUTION PRODUITE DANS SHARKSOLVER ══
       « Le Trainer est terminé uniquement si une solution produite dans
       SharkSolver peut être immédiatement saved / loaded / opened / trained
       against SANS RECOPIER MANUELLEMENT SES SIZINGS. »

       Le sens du flux compte : on ne cherche pas une solution qui ressemblerait
       au spot courant, on CONSTRUIT le spot à partir de la solution. Board, pot,
       tapis, positions, actions et fréquences en sortent tous — donc le spot
       joué est exactement celui qui a été résolu. */
    /* ── §67/§69 — PLUSIEURS SOLUTIONS, PLUSIEURS TABLES ────────────────────
       `pfaseSolutionIds` (au pluriel) ouvre une table par solution : quatre
       spots résolus séparément, ou les quatre NIVEAUX du même état joués côte à
       côte. Le second cas est le plus parlant — c'est la seule façon de SENTIR
       ce qu'une simplification coûte, plutôt que de lire une perte d'EV que le
       plancher de mesure déclare indistinguable. */
    if(sd&&Array.isArray(sd.pfaseSolutionIds)&&sd.pfaseSolutionIds.length){
      const sols=sd.pfaseSolutionIds.map(id=>getPfaseSolution(id)).filter(Boolean);
      if(!sols.length){
        /* Même raison qu'au singulier : un magasin non encore hydraté n'est pas
           un magasin vide. */
        if(!pfaseStoreStatus.hydrated){
          setPfaseNotice("Lecture des solutions enregistrées…");
          hydrateStore().then(()=>applyTrainerSeed(sd))
            .catch(()=>setPfaseNotice("Lecture des solutions enregistrées impossible sur cet appareil."));
          return;
        }
        setPfaseNotice("Aucune des solutions demandées n'a été retrouvée — relance le solve dans SharkSolver.");
        return;
      }
      const built=spotsFromSolutions(sols,{handClass:sd.handClass||null});
      if(!built.ok){setPfaseNotice("Solutions inexploitables pour l'entraînement : "+built.reason);return;}
      const valides=[];
      for(const sp of built.spots){
        const v=validateTrainerSpot(sp);
        if(v.valid)valides.push({...sp,ctx:v.ctx});
      }
      if(!valides.length){setPfaseNotice("Spots issus des solutions refusés par le validateur.");return;}
      const q=finalizeTrainingSpots(valides,{config:trainingConfig,meta:{}});
      setQueue(q);setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);
      setSmode(valides.length);setNtables(Math.min(4,valides.length));
      setTrainMode("spot");setStarted(true);setDone(false);setStoppedEarly(false);
      setDecisionTimes([]);spotStartRef.current=Date.now();setMobSidebar(false);setExpandedT(null);setSheetTab(null);setResume(null);
      setPfaseNotice(
        valides.length<sd.pfaseSolutionIds.length
          /* Ce qui manque est DIT. Ouvrir trois tables au lieu de quatre sans
             rien signaler laisserait croire à une solution en moins. */
          ?`${valides.length} table(s) ouverte(s) sur ${sd.pfaseSolutionIds.length} solution(s) demandée(s) — les autres n'étaient pas exploitables.`
          :null);
      vibrate(VIB.next);
      return;
    }
    if(sd&&sd.pfaseSolutionId){
      const sol=getPfaseSolution(sd.pfaseSolutionId);
      if(!sol){
        /* ── LE MAGASIN N'EST PEUT-ÊTRE PAS ENCORE RELU ────────────────────
           Les solutions vivent dans IndexedDB ; après un rechargement de page,
           le magasin en mémoire est VIDE tant que l'hydratation n'a pas eu lieu.
           Conclure « introuvable » à cet instant est faux : la solution existe,
           on ne l'a simplement pas encore lue.

           Le défaut était masqué par la QA elle-même, qui appelait `hydrateStore()`
           avant de vérifier — elle faisait le travail de l'application, et
           prouvait donc quelque chose que l'application ne faisait pas. */
        if(!pfaseStoreStatus.hydrated){
          setPfaseNotice("Lecture des solutions enregistrées…");
          hydrateStore().then(()=>{
            const relu=getPfaseSolution(sd.pfaseSolutionId);
            if(relu)applyTrainerSeed(sd);
            else setPfaseNotice("Solution introuvable ou produite par un moteur périmé — relance le solve dans SharkSolver.");
          }).catch(()=>setPfaseNotice("Lecture des solutions enregistrées impossible sur cet appareil."));
          return;
        }
        /* §90 — pas de repli silencieux vers un spot générique : on le dit. */
        setPfaseNotice("Solution introuvable ou produite par un moteur périmé — relance le solve dans SharkSolver.");
        return;
      }
      const built=spotFromSolution(sol,{handClass:sd.handClass||null});
      if(!built.ok){
        setPfaseNotice("Solution inexploitable pour l'entraînement : "+built.reason);
        return;
      }
      const v=validateTrainerSpot(built.spot);
      if(!v.valid){
        setPfaseNotice("Spot issu de la solution refusé par le validateur : "+(v.errors||[]).join(" · "));
        return;
      }
      /* PAS de stampStrategy ici : la solution EST la stratégie. La repasser au
         provider heuristique écraserait des fréquences calculées par des
         fréquences de template — exactement ce que §29 interdit. */
      const q=finalizeTrainingSpots([{...built.spot,ctx:v.ctx}],{config:trainingConfig,meta:{}});
      setQueue(q);setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);
      setSmode(1);setNtables(1);setTrainMode("spot");setStarted(true);setDone(false);setStoppedEarly(false);
      setDecisionTimes([]);spotStartRef.current=Date.now();setMobSidebar(false);setExpandedT(null);setSheetTab(null);setResume(null);
      setPfaseNotice(null);
      vibrate(VIB.next);
      return;
    }
    if(!sd||typeof sd!=="object")return;
    // ── §51/§52 : « Générer des spots similaires » / « Créer une session depuis
    // cette main » → variantes pédagogiques d'une vraie main, transformées en
    // spots valides puis finalisées (§26). ──
    if(sd.similar||sd.mode==="similar"||sd.session==="similar"){
      const variants=sd.session==="similar"||sd.fullSession
        ? buildSimilarSession(sd,{perGroup:5})
        : generateSimilarSpots(sd,{count:sd.count||10,mode:sd.similarMode||"similar"});
      const built=variants
        .map(v=>{const spot=createTrainingSpotFromHand(v);const val=validateTrainerSpot(spot);return val.valid?{...spot,ctx:val.ctx}:null;})
        .filter(Boolean);
      if(built.length){
        stampStrategy(built); // §28
        const q=finalizeTrainingSpots(built,{config:trainingConfig,meta:{}});
        setQueue(q);setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);
        setSmode(q.length>=20?50:20);setNtables(1);setTrainMode("spot");setStarted(true);setDone(false);setStoppedEarly(false);
        setDecisionTimes([]);spotStartRef.current=Date.now();setMobSidebar(false);setExpandedT(null);setSheetTab(null);setResume(null);
        vibrate(VIB.next);
        return;
      }
    }
    const importedSpot=createTrainingSpotFromHand(sd);
    const looksLikeHand=!!(sd.hand||sd.actions||sd.handId||sd.rawHand||sd.board||sd.toCall!=null);
    if(looksLikeHand&&importedSpot){
      const v=validateTrainerSpot(importedSpot);
      if(v.valid){
        // §12/§26 : le spot importé d'une main réelle porte aussi le contrat canonique.
        const importedQ=stampStrategy(finalizeTrainingSpots([{...importedSpot,ctx:v.ctx}],{config:trainingConfig,meta:{}}));
        setQueue(importedQ);setIdx(0);setResults([]);setTableAns({});setTableSettled({});bumpSession(0);
        setSmode(1);setNtables(1);setTrainMode("spot");setStarted(true);setDone(false);setStoppedEarly(false);
        setDecisionTimes([]);spotStartRef.current=Date.now();setMobSidebar(false);setExpandedT(null);setSheetTab(null);setResume(null);
        vibrate(VIB.next);
        return;
      }
    }
    const valid=p=>p&&p!=="?"&&p!=="Tous";
    // Drill ciblé sur la POSITION + la street : on rend les autres filtres permissifs pour garantir des spots
    // (sinon les filtres sauvegardés cat/diff/vt combinés à hp vident le pool → fallback générique).
    const patch={vp:"Tous",cat:sd.cat||"Tous",fmt:"Tous",vt:"Tous",diff:"Tous",diffLvl:0,vilainAdv:"Tous",fmtDetail:"Tous"};
    if(valid(sd.hpos))patch.hp=sd.hpos;
    if(sd.tableSize>=2&&sd.tableSize<=9)patch.nplayers=sd.tableSize;
    const opts={};
    const st=(sd.street||(sd.patch&&sd.patch.streetStart)||"").toString();
    const stCap=st?st.charAt(0).toUpperCase()+st.slice(1).toLowerCase():"";
    const mode=sd.trainerMode||(/flop|turn|river/i.test(st)?"street":"spot");
    if(mode==="street"&&/flop|turn|river/i.test(st)){setTrainMode("street");setStreetStart(stCap);opts.onlyStreet=stCap;}
    else if(mode==="full"||mode==="session"){setTrainMode(mode);opts.onlyPreflop=true;opts.preferFlop=true;}
    else setTrainMode("spot");
    launchDrill(patch,opts);
  }
  useEffect(()=>{
    if(seed){try{applyTrainerSeed(seed);}catch{}onSeedApplied&&onSeedApplied();}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[seed]);
  // Arrêter la session manuellement (résumé partiel)
  function stopSession(){
    if(results.length===0){setStarted(false);setDone(false);setStoppedEarly(false);return;}
    setDone(true);setStoppedEarly(true);
  }
  // Reprendre une session interrompue (queue + idx préservés)
  function resumeSession(){
    setDone(false);setStoppedEarly(false);setStarted(true);setTableAns({});setTableSettled({});
  }
  function handleAns(tid,correct,ua){
    const qi=tblIdx(tid);
    const spot=queue[qi];if(!spot)return;
    const dt=(Date.now()-spotStartRef.current)/1000;
    if(dt>0&&dt<120)setDecisionTimes(d=>[...d,dt]);
    setTableAns(a=>({...a,[tid]:{correct,ua}}));
    /* ── Lot 4 bis — « Pause après » ──
       L'ÉVALUATION EST TERMINÉE À CE POINT : le verdict, l'action optimale et
       l'EV perdue sont connus. On ne fige donc jamais une table avant d'avoir de
       quoi expliquer pourquoi. Un spot non évaluable ne produit pas de verdict
       et n'est pas comptabilisé comme une faute du joueur (cf. isEvaluableSpot). */
    requestPause(tid,spot,{
      verdictClass: isEvaluableSpot(spot)?classFromSpotVerdict(spotVerdict(spot,ua)):"unevaluated",
      decision: pauseDecisionId({street:spot.street}),
      chosen: spot.acts?.[ua]?.l||null,
      best: spot.acts?.[spot.ok]?.l||null,
      evDiff: (()=>{const b=spot.acts?.[spot.ok],c=spot.acts?.[ua];
        if(!b||!c||spot.ev?.[b.id]==null||spot.ev?.[c.id]==null)return null;
        return roundBb(Number(spot.ev[c.id])-Number(spot.ev[b.id]));})(),
      provenance: spot.strategySource||null,
    });
    setResults(r=>[...r,{spot,correct,ua,qi}]); // qi = position dans la queue (timeline)
    appendPlayedSpot(spot,correct,ua,trainerMode); // sauvegarde dans pf_played_spots
    try{
      const chosen=spot.acts?.[ua];
      const best=spot.acts?.[spot.ok];
      const evLoss=Math.max(0,Number(spot.ev?.[best?.id]||0)-Number(spot.ev?.[chosen?.id]||0));
      recordAdaptiveDecision({
        spot,
        actionChosen:chosen?.id,
        recommendedAction:best?.id,
        result:correct?"ok":"err",
        evLoss,
        mistakeType:spot.cat,
        confidence:correct?0.9:0.55,
      });
    }catch{}
  }
  function handleTableSettled(tid){
    setTableSettled(s=>({...s,[tid]:true}));
  }

  /* ══════════════════════════════════════════════════════════════════
     CONTRÔLEUR UNIQUE « MAIN SUIVANTE »

     Il n'existait pas UNE façon d'avancer, mais DEUX, avec chacune sa
     logique, son verrou et son allocateur de spot :
       • `handleNext`      — lot entier, curseur `spotCursorRef` avancé « en
                             bloc », verrou `nextTransitionRef` ;
       • `handleNextTable` — une table, allocateur `allocNextSpotIndex`,
                             verrou `nextTableLockRef`.
     Les deux étaient exposées SIMULTANÉMENT à l'écran en multi-table
     (« Table N suivante » dans le panneau droit, « Tables suivantes » sous
     les tables). Deux verrous indépendants ne se protègent pas l'un
     l'autre : enchaîner les deux sautait des mains et désynchronisait le
     compteur. C'est le doublon signalé.

     Désormais : UNE fonction décide, l'UI se contente de demander une
     PORTÉE. Un seul allocateur, donc un seul curseur de queue.

     Deux défauts corrigés au passage :
       ① `fhLive[t]` n'était PAS remis à zéro par l'avance par table. L'état
          du coup complet précédent survivait à la nouvelle main ; un coup
          laissé `active && !done` gardait le bouton du panneau droit
          désactivé indéfiniment — « visible mais ne fonctionne pas ».
       ② les verrous vivaient dans des `useRef` LUS PENDANT LE RENDU. Muter
          une ref ne redéclenche aucun rendu : l'état `disabled` du bouton
          était périmé. Ils vivent maintenant dans un état React.
  ══════════════════════════════════════════════════════════════════ */
  /* Verrou synchrone (les mises à jour d'état sont asynchrones : deux clics
     dans la même frame passeraient tous les deux). L'AFFICHAGE, lui, lit
     `nextLoading` — un état, donc réactif. */
  const nextLockRef=useRef({});
  const nextLoadingTimers=useRef({});
  useEffect(()=>()=>{Object.values(nextLoadingTimers.current).forEach(clearTimeout);},[]);

  /* Purge tout ce qui appartient à la main écoulée d'une table. Les
     informations de SESSION (résultats, historique, stats) ne sont jamais
     touchées ici. */
  const clearTableHandState=useCallback(t=>{
    setTableAns(a=>{const n={...a};delete n[t];return n;});
    setTableSettled(s=>{const n={...s};delete n[t];return n;});
    setFhLive(f=>{const n={...f};delete n[t];return n;});
    setTableLive(m=>{const n={...m};delete n[t];return n;});
    /* Une main qui s'en va emporte sa pause ET les clés qui la protégeaient du
       double déclenchement : la main suivante doit pouvoir mettre en pause à son
       tour, et le jeu de clés ne doit pas croître sans fin en session illimitée. */
    setPausedTables(p=>{const n={...p};delete n[t];return n;});
    const prefixe=`t${t}|`;
    for(const k of [...pauseFiredRef.current]) if(k.startsWith(prefixe)) pauseFiredRef.current.delete(k);
  },[]);

  /**
   * Charge la main suivante. SEUL point d'entrée : aucun composant ne décide
   * lui-même quel spot afficher.
   * @param scope {table:number} une table · {all:true} toutes les tables
   */
  const nextHand=useCallback(scope=>{
    const all=!!scope?.all;
    const tables=all?Array.from({length:ntables},(_,i)=>i):[scope?.table??activeTable];
    const key=all?"all":`t${tables[0]}`;
    if(nextLockRef.current[key])return;                       // double-clic
    /* Une avance globale ne doit pas passer par-dessus une avance de table
       déjà en cours, et réciproquement : un seul mouvement à la fois. */
    if(Object.values(nextLockRef.current).some(Boolean))return;
    nextLockRef.current[key]=true;
    setNextLoading(l=>({...l,[key]:true}));
    setNextError(null);
    try{
      // Fin de session atteinte (hors illimité) → écran de résultats.
      const effLimit=smode===999?Infinity:smode;
      if(results.length>=effLimit){setDone(true);setStoppedEarly(false);vibrate(VIB.win);return;}
      /* UN SEUL allocateur pour les deux portées : c'est lui qui garantit
         qu'aucun spot n'est distribué deux fois ni sauté, et il régénère à
         la demande quand la queue est épuisée (§42) — jamais bloquant. */
      const alloc=tables.map(()=>allocNextSpotIndex());
      if(alloc.some(i=>i<0)){setNextError("Génération impossible. Réessayez.");return;}
      setTableIdx(arr=>{
        const a=[...arr];
        tables.forEach((t,i)=>{a[t]=alloc[i];});
        return a;
      });
      tables.forEach(clearTableHandState);
      if(all||tables.includes(activeTable)||ntables===1)spotStartRef.current=Date.now();
      setExpandedT(null);                                    // referme la table agrandie (mobile)
      vibrate(VIB.next);
    }catch(err){
      setNextError("Génération impossible. Réessayez.");
      if(typeof console!=="undefined")console.error("PF Trainer — main suivante impossible",err);
    }finally{
      clearTimeout(nextLoadingTimers.current[key]);
      nextLoadingTimers.current[key]=setTimeout(()=>{
        nextLockRef.current[key]=false;
        setNextLoading(l=>{const n={...l};delete n[key];return n;});
      },260);
    }
  },[ntables,activeTable,smode,results.length,allocNextSpotIndex,clearTableHandState]);

  /* SEUL point d'entrée de l'UI. La portée `{all:true}` existe toujours dans le
     contrôleur (fin de session, usage futur) mais n'est plus exposée à
     l'écran : deux CTA d'avance simultanées, c'était le doublon. */
  const handleNextTable=useCallback(t=>nextHand({table:t}),[nextHand]);
  /* Une avance est-elle en cours pour cette table ? (portée globale incluse) */
  const isNextLoading=useCallback(t=>!!(nextLoading.all||nextLoading[`t${t}`]),[nextLoading]);
  function handleSave(sess){
    const h=[{...sess,id:Date.now()},...history];
    setHistory(h);saveHistory(h);
    updateStatsAfterSession(results,smode);
  }
  const allAns=Object.keys(tableAns).length>=ntables;
  const allSettled=Object.keys(tableSettled).length>=ntables;
  const gridClass=ntables===1?"grid1":ntables===2?"grid2":ntables===3?"grid3":ntables===4?"grid4":ntables<=6?"grid6":"grid8";
  // Callback: ouvrir le Shark Solver avec le spot en cours
  const onGoSolverFn=onGoSolverProp||null;

  /* ══════════════════════════════════════════════════════════════════
     PANNEAU DROIT MULTI-TABLE V2 — refonte lisibilité (retour utilisateur).
     Typographie confortable, hiérarchie claire, ranges en plein écran.
     Piloté par activeSpot + tableAns[activeTable] (données parent). Le 1T
     figé conserve son propre panneau (renderRightPanel), non modifié.
     ══════════════════════════════════════════════════════════════════ */
  const renderMultiPanel=()=>{
    const s=activeSpot; if(!s) return null;
    const vp=VILLAIN_PROFILES[s.vtype]||null;
    const ans=tableAns[activeTable]||null;
    // §P0-C : en Full Hand, le panneau lit l'état LIVE du coup (pas le spot préflop).
    const fhCur=fhLive[activeTable]||null;
    const inFh=!!(fhCur&&fhCur.active);
    /* Ordre des sources, du plus vivant au plus fige : coup complet, puis etat
       courant de la table, puis le spot d origine. Ne jamais commencer par le
       spot : c est la valeur d ouverture, et elle est fausse des la premiere
       action. */
    const live=tableLive[activeTable]||null;
    const potN=inFh?fhCur.pot:(live&&live.pot!=null?live.pot:(parseFloat(s.pot)||0));
    const stackN=inFh?fhCur.heroStack:(live&&live.heroStack!=null?live.heroStack:(parseFloat(s.stack)||100));
    /* ── LE PANNEAU NE RECALCULE PLUS (C2) ─────────────────────────────────
       Il divisait le tapis d'Hero par le pot pendant que la table peignait des
       tapis débités : « Stack Hero 200bb · SPR 5.3 » face à une table dont le
       plus court valait 60bb pour un pot de 38 (SPR réel 1.6). Le SPR et les
       cotes viennent maintenant du ledger de la table. */
    const effN=inFh?(live&&live.effectiveStack!=null?live.effectiveStack:stackN):(live&&live.effectiveStack!=null?live.effectiveStack:stackN);
    const spr=(live&&live.spr!=null&&!inFh)?fmtNum(live.spr,1):fmtSpr(effN,potN);
    const toCall=inFh?0:(Number(s.toCall)||0);
    const odds=(live&&live.potOdds!=null&&!inFh)?`${live.potOdds}%`
      :(toCall>0?Math.round(toCall/(toCall+potN)*100)+"%":"—");
    const diffLbl=s.diff===1?"Débutant":s.diff===2?"Intermédiaire":s.diff===3?"Avancé":s.diff===4?"Expert":"Intermédiaire";
    const diffCol=s.diff===1?"#00E889":s.diff===2?"#FFC247":s.diff===3?"#FF7A45":s.diff===4?"#B85CFF":"#FFC247";
    const acts=Array.isArray(s.acts)?s.acts:[];
    const best=s.ok!=null?s.acts?.[s.ok]:null;
    const bestEv=best?Number(s.ev?.[best.id]||0):0;
    /* ── Lot 4 — « Masquer la solution » doit MASQUER ──
       La condition était `showSol || !!ans` : dès qu'une table avait répondu, le
       panneau ouvrait la solution complète même avec la bascule sur « masquée ».
       Le mode difficile ne tenait donc qu'une seule main, et le bouton global
       n'avait plus d'effet observable après la première décision. La bascule
       globale est désormais la SEULE autorité sur la révélation ; le verdict de
       la décision, lui, reste visible (il n'expose ni fréquences ni EV
       optimale). */
    const revealed=showSol;
    const chosen=ans?s.acts?.[ans.ua]:null;
    const chosenEv=chosen?Number(s.ev?.[chosen.id]||0):0;
    const isGto=trainerMode==="gto";
    // Barre GTO : freq + EV par action
    const actRows=acts.map((a,i)=>({a,i,freq:Math.round(Number(s.freq?.[a.id]||0)),ev:Number(s.ev?.[a.id]||0),best:i===s.ok,chosen:ans&&i===ans.ua}));
    /* Code couleur 2027 : le même que les boutons d'action de la table. */
    const barCol=(a)=>{const t=trainerActionType(a);return t==="FOLD"?"var(--pf27-fold)":t==="ALLIN"?"var(--pf27-allin)":t==="CALL"||t==="CHECK"||t==="CHECK_BACK"||t==="LIMP"?"var(--pf27-call)":t==="RAISE"||/BET(75|100)|^[345]BET/.test(t)?"var(--pf27-raise)":"var(--pf27-bet)";};
    const streetNow=inFh?fhCur.street:(live&&live.street?live.street:(s.street||"Preflop"));
    const isPreflopNow=/^pre/i.test(String(streetNow));
    /* La matrice décrit le NŒUD (ouvrir, défendre, répondre au 3-bet), pas
       l'action conseillée : « Range SB · Fold » ne voulait rien dire. */
    const facingKind=s.ctx?.facing?.kind||null;
    const matrixNode=s.cat==="Vs 3-bet"||s.cat==="Vs 4-bet"||facingKind==="3bet"||facingKind==="4bet"?{action:"facing3bet",label:"face au 3-bet"}
      :s.cat==="Vs Open"||facingKind?{action:"defend",label:"défense"}
      :{action:"open",label:"ouverture"};
    const isLastBatch=idx+ntables>=Math.min(smode===999?queue.length:smode,queue.length);
    /* Section Stratégie : verdict, provenance, barre de fréquences empilée,
       lignes d'action, puis la range indicative (préflop seulement). */
    const renderStrategySection=()=>(
        <section className="pf-p2-sec">
          <div className="pf-p2-h">{inFh?`ANALYSE — ${fhCur.street.toUpperCase()}`:(isGto?"STRATÉGIE GTO":"STRATÉGIE")}</div>
          {inFh?(
            /* §P0-C : en Full Hand, l'analyse préflop n'a plus de sens — chaque
               décision est évaluée sous la table (badge + bilan par street). */
            <div style={{padding:"8px 10px",borderRadius:7,background:"rgba(52,216,255,.06)",border:"1px solid rgba(52,216,255,.2)",fontFamily:T.stats,fontSize:9.5,color:T.text2,lineHeight:1.5}}>
              🃏 <b style={{color:T.cyan}}>Main complète en cours</b> — {fhCur.done?"coup terminé, voir le bilan par street sous la table.":`street ${fhCur.street}. Chaque décision est analysée sous la table (≈ estimation).`}
            </div>
          ):!revealed?(
            <div className="pf-p2-locked">
              <span>🔒 Solution masquée</span>
              <button className="pf-p2-reveal" onClick={()=>setShowSol(true)}>Révéler</button>
            </div>
          ):(
            <>
              {ans&&best&&(
                <div className={`pf-p2-verdict ${ans.correct?"ok":"ko"}`}>
                  <strong>{chosen?.l||"—"} {ans.correct?"✓ correct":"✕ à revoir"}</strong>
                  <span>EV {chosenEv>=0?"+":""}{fmtNum(chosenEv,2)}bb · Meilleure : {best.l}</span>
                </div>
              )}
              {/* Provenance de la solution (§2/§28) : solveur exact (push/fold) · CFR
                  postflop EXPÉRIMENTAL (ranges heuristiques) · ou heuristique template. */}
              {s.strategySource&&(()=>{
                const cfr=s.strategyProvenance==="cfr-experimental";
                /* ⚖️ Adaptive Sizing — provenance PROPRE. Sans cette branche, une
                   solution PFASE tombait dans le cas « solver » et s'affichait
                   « SOLVEUR PUSH/FOLD — heads-up chip-EV » : un modèle qui n'a rien
                   à voir avec elle. C'est précisément le défaut que le commentaire
                   ci-dessus décrit (« le mot exact sans domaine »), reproduit une
                   rue plus loin. */
                const pf=s.strategyProvenance==="pfase";
                const chart=s.strategySource==="chart";
                const solver=s.strategySource==="solver"&&!pf;
                const col=chart?"#FFB020":pf?"#9B5CFF":cfr?"#20CFFF":solver?"#10D87A":T.text3;
                const dim=chart?"rgba(255,176,32,.1)":pf?"rgba(155,92,255,.12)":cfr?"rgba(32,207,255,.1)":solver?"rgba(16,216,122,.1)":"rgba(255,255,255,.04)";
                const bd=chart?"rgba(255,176,32,.3)":pf?"rgba(155,92,255,.35)":cfr?"rgba(32,207,255,.3)":solver?"rgba(16,216,122,.3)":"rgba(255,255,255,.1)";
                /* Le libellé DÉCRIT LE MODÈLE APPLIQUÉ, il ne se contente pas de dire
                   « exact ». Le mot « exact » sans domaine est ce qui a permis à un
                   BTN de Cash 6-max de porter le badge du solveur heads-up. Le
                   périmètre voyage maintenant avec le spot (strategyScope), et la
                   raison du repli avec lui (strategyLimits). */
                const sc=s.strategyScope||null;
                const pfSel=(s.pfase?.selected||[]).join(" · ");
                const label=chart?"CHART PRÉFLOP — fréquences lues (non calculées ici)"
                  :pf?`ADAPTIVE SIZING — ${s.pfase?.complexity||"?"} · sizings retenus ${pfSel||"—"}`
                  :cfr?"SOLUTION CFR POSTFLOP — expérimental (ranges heuristiques)"
                  :solver?`SOLVEUR PUSH/FOLD — heads-up chip-EV${sc?.depthBb?` · ${sc.depthBb}bb`:""}`
                  :"ESTIMATION HEURISTIQUE — non résolue en interne";
                /* §14/§110 — ce que la simplification coûte, TOUJOURS accompagné de
                   son plancher de mesure. */
                const pfCost=pf&&s.pfase&&s.pfase.evLossBb!=null
                  ? (s.pfase.distinguishable
                      ? `perte ${s.pfase.evLossBb} bb face à l'arbre complet (${(s.pfase.reference||[]).join(" · ")})`
                      : `perte ${s.pfase.evLossBb} bb — non mesurable : sous le plancher de ${s.pfase.measurementFloorBb} bb`)
                  : null;
                const why=pf?pfCost:(!solver&&!chart&&!cfr?(s.strategyLimits||[])[0]:null);
                const tip=[s.strategyNote||"",...(s.strategyLimits||[]).map(l=>"· "+l)].filter(Boolean).join("\n");
                return(
                  <div title={tip} style={{margin:"4px 0 2px",padding:"4px 8px",borderRadius:6,background:dim,border:`1px solid ${bd}`}}>
                    <div style={{display:"flex",alignItems:"center",gap:6}}>
                      <span style={{fontSize:11}}>{chart?"📊":pf?"⚖️":solver?"🦈":"≈"}</span>
                      <span style={{fontFamily:T.stats,fontSize:8.5,fontWeight:800,letterSpacing:".03em",color:col}}>{label}</span>
                    </div>
                    {why&&<div style={{fontFamily:T.stats,fontSize:8,color:T.text4,lineHeight:1.5,marginTop:2,paddingLeft:17}}>{why}</div>}
                  </div>
                );
              })()}
              {/* Barre empilée : la stratégie entière en un coup d'œil. */}
              <div className="pf27-freqstack" role="img" aria-label={actRows.map(r=>`${r.a.l} ${r.freq}%`).join(", ")}>
                {actRows.filter(r=>r.freq>0).map(r=>(
                  <i key={r.i} className={r.chosen?"chosen":undefined} style={{flex:r.freq,background:barCol(r.a)}} title={`${r.a.l} ${r.freq}%`}/>
                ))}
              </div>
              <div className="pf-p2-actlist">
                {actRows.map(r=>(
                  <div key={r.i} className={`pf-p2-actrow${r.best?" best":""}${r.chosen?" chosen":""}`}>
                    <span className="lab">{r.best&&<i>✦</i>}{r.a.l}</span>
                    <div className="tr"><i style={{width:`${r.freq}%`,background:barCol(r.a)}}/></div>
                    <span className="frq">{r.freq}%</span>
                    <span className="ev" style={{color:r.ev>=bestEv-0.01?"#00E889":"#8fa2c4"}}>{r.ev>=0?"+":""}{r.ev.toFixed(1)}</span>
                  </div>
                ))}
              </div>
              {best&&<div className="pf-p2-optimal">EV optimale <b>{bestEv>=0?"+":""}{fmtNum(bestEv,2)}bb</b></div>}
              {/* §18 — même remarque « Style Hero » que le panneau 1T. */}
              {(()=>{const n=heroStyleCoachNote(f.heroStyle||"GTO",s);if(!n)return null;return(
                <div style={{marginTop:6,padding:"6px 9px",borderRadius:7,background:`${n.col}12`,border:`1px solid ${n.col}3a`,fontFamily:"'Inter',sans-serif",fontSize:9.5,color:n.col,lineHeight:1.6}}>
                  🎭 <b>Style {f.heroStyle||"GTO"}</b> — {n.text}
                </div>
              );})()}
              {isPreflopNow&&(
                <div className="pf27-mx-wrap">
                  <div className="pf27-mx-head">
                    <span>Range {s.hpos} · {matrixNode.label}</span>
                    <span className="pf27-mx-src" title="Chart heuristique de référence, pas une sortie de solveur.">≈ indicative</span>
                  </div>
                  <StrategyMatrix pos={s.hpos} action={matrixNode.action} stackBB={stackN} hand={s.hand}/>
                  <div className="pf27-mx-legend"><i style={{background:"var(--pf27-raise)"}}/>Raise<i style={{background:"var(--pf27-call)"}}/>Call<i style={{background:"var(--pf27-fold-cell)"}}/>Fold</div>
                </div>
              )}
              <button className="pf-p2-ranges" onClick={()=>setMtRangePopup({heroPos:s.hpos,vilPos:s.vpos,heroAction:best?.id?.toLowerCase()||"open",stackBB:stackN})}>🃏 Voir les ranges GTO</button>
            </>
          )}
        </section>
    );
    return(
      <div className="pf-p2">
        <div className="pf27-p2-scroll">
        {/* Bandeau chips : contexte */}
        <div className="pf-p2-chips">
          <span className="pf-p2-chip"><b>↑</b>{s.hpos}</span>
          <span className="pf-p2-chip">{roundBb(stackN)}bb</span>
          <span className="pf-p2-chip">SPR {spr}</span>
          <span className="pf-p2-chip" style={{color:isGto?"#34D8FF":"#FF8A3D",borderColor:isGto?"#1a4a66":"#5a3a1a"}}>{isGto?"GTO":"Exploit"}</span>
          <span className="pf-p2-chip" style={{marginLeft:"auto",color:diffCol,borderColor:"transparent",background:"transparent",fontWeight:700}}>● {diffLbl}</span>
        </div>

        {/* STRATÉGIE — en tête de panneau (2027) : c'est ce qu'on vient lire. */}
        {renderStrategySection()}

        {/* VILLAIN IA */}
        {vp&&(
          <section className="pf-p2-sec">
            <div className="pf-p2-h">VILLAIN IA</div>
            <div className="pf-p2-vil">
              <div className="pf-p2-vil-ava" style={{borderColor:vp.col+"88",boxShadow:`0 0 16px ${vp.col}44`,background:`${vp.col}18`}}>{vp.ico||"🤖"}</div>
              <div style={{minWidth:0,flex:1}}>
                <div className="pf-p2-vil-name" style={{color:vp.col}}>{s.vtype}</div>
                <div className="pf-p2-vil-sub">{s.vpos} · {vp.desc}</div>
              </div>
            </div>
            <div className="pf-p2-bars">
              {[["VPIP",vp.vpip,"#34D8FF",100],["PFR",vp.pfr,"#00E889",100],["AGG",vp.agg,"#FF8A3D",5]].map(([l,v,c,max])=>(
                <div key={l} className="pf-p2-bar">
                  <span className="k">{l}</span>
                  <div className="tr"><i style={{width:`${Math.min(100,v/max*100)}%`,background:c}}/></div>
                  <span className="v" style={{color:c}}>{l==="AGG"?v:v+"%"}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* HISTORIQUE */}
        <section className="pf-p2-sec">
          <div className="pf-p2-h">HISTORIQUE</div>
          <div className="pf-p2-histo">
            {["UTG","HJ","CO","BTN","SB","BB"].map(p=>{
              let v="—",vc="#6E7E91";
              if(p==="SB"){v="Petite blind 0.5bb";}
              else if(p==="BB"){v="Grosse blind 1bb";}
              else if(s.ctx?.folded?.includes?.(p)){v="Fold";vc="#8792a6";}
              else if(p===s.hpos){v="À parler";vc="#8FC0FF";}
              return <div key={p} className={`pf-p2-hrow${p===s.hpos?" hero":""}`}><span className="p">{p}</span><span className="a" style={{color:vc}}>{v}</span></div>;
            })}
          </div>
        </section>

        </div>{/* fin de la zone défilante (2027) : seules les sections du haut défilent */}
        {/* ── PIED DE PANNEAU ÉPINGLÉ (C14) ────────────────────────────────
            La TIMELINE portait à elle seule `margin-top:auto; position:sticky;
            bottom:0`. À 1366×768, quand le panneau déborde, elle restait
            collée en bas PENDANT que le bloc INFORMATIONS glissait dessous :
            mesuré à l'écran, TIMELINE (630→721) recouvrait INFORMATIONS
            (643→827), « SPR » et « Pot Odds » passaient sous le bord de la
            fenêtre, et trois lignes du panneau croisaient la barre de
            progression.

            Les deux blocs forment maintenant UN pied de panneau : ce sont eux
            qui restent, et ce sont les sections hautes (Villain IA, Analyse,
            Historique) qui défilent — l'ordre de priorité de lecture. */}
        <div className="pf-p2-footer">
        {/* INFORMATIONS */}
        <section className="pf-p2-sec">
          <div className="pf-p2-h">INFORMATIONS</div>
          <div className="pf-p2-info">
            {[["Street",inFh?fhCur.street:(live&&live.street?live.street:(s.street||"Preflop")),"#F4F7FB"],["Stack Hero",`${roundBb(stackN)}bb`,"#F4F7FB"],["Tapis effectif",`${roundBb(effN)}bb`,"#F4F7FB"],["Pot",`${roundBb(potN)}bb`,"#F4C56A"],["Pot Odds",odds,"#FF8A3D"],["SPR",spr,"#B85CFF"],["Difficulté",diffLbl,diffCol]].map(([k,v,c])=>(
              <div key={k} className="pf-p2-irow"><span className="k">{k}</span><span className="v" style={{color:c}}>{v}</span></div>
            ))}
          </div>
        </section>

        {/* TIMELINE */}
        <section className="pf-p2-sec pf-p2-tl">
          <div className="pf-p2-h">TIMELINE</div>
          <div className="pf-p2-tl-track"><i style={{width:`${Math.min(100,(idx/Math.max(1,(smode===999?queue.length:smode)))*100)}%`}}/></div>
          <div className="pf-p2-tl-row">
            <span className="cnt">{Math.min(idx+1,smode===999?idx+1:smode)}/{smode===999?"∞":smode}</span>
            {/* Main suivante PAR TABLE ACTIVE (§44) : disponible dès que CETTE
                table est répondue, sans attendre les autres tables. */}
            {(()=>{
              const activeAns=!!tableAns[activeTable];
              /* Verrou LU DANS L'ÉTAT, pas dans une ref : muter une ref ne
                 redéclenche aucun rendu, et le bouton restait bloqué sur son
                 dernier `disabled` calculé — « visible mais inopérant ». */
              const busy=isNextLoading(activeTable);
              // Full Hand / Session : la réponse préflop ne termine PAS la main.
              // Tant que le coup complet de CETTE table n'est pas arrivé au bout
              // (fhLive[t].done), passer à la main suivante l'abandonnerait en
              // silence — le bouton reste donc verrouillé sur cette table.
              const fhT=fhLive[activeTable];
              const fhBusy=!!(fhT&&fhT.active&&!fhT.done);
              // §P1 : en 1T, une seule CTA « Main suivante » (pas de « Table 1
              // suivante » redondant) ; en multi-table, « Table N suivante ».
              const perTableLabel=busy?"Chargement...":isLastBatch?"Resultats":(ntables===1?"Main suivante":`Table ${activeTable+1} suivante`);
              return(
                <button className="pf-p2-next" data-state={busy?"LOADING":(!activeAns||fhBusy)?"DISABLED":"READY"}
                  disabled={!activeAns||busy||fhBusy} onClick={()=>handleNextTable(activeTable)}>
                  {fhBusy?`Coup en cours — ${fhT.street}`:activeAns?`${perTableLabel} ▶`:"Decision en cours..."}
                </button>
              );
            })()}
          </div>
        </section>
        </div>{/* fin du pied de panneau épinglé */}
      </div>
    );
  };


  return(
    <div className="pf27" style={{display:"flex",flex:1,overflow:"hidden",flexDirection:"column"}}>
      {/* Trainer 2027 : couche visuelle unique, injectée APRÈS les feuilles de l'app. */}
      <style>{PF27_CSS}</style>
      {/* Barre filtres mobile — visible uniquement HORS session (la Zone 1 prend le relais) */}
      {!sessionActive&&(
        <div className="mob-filter-bar">
          <button className={`mob-filter-btn${mobSidebar?" on":""}`} onClick={()=>setMobSidebar(v=>!v)}>
            ⚙ Filtres {mobSidebar?"▲":"▼"}
          </button>
          <div style={{display:"flex",gap:4}}>
            {[1,2,3,4].map(n=>{
              const lock=mobileTrainingSingleTableOnly&&n>1;
              return <button key={n} className={`mob-filter-btn${ntables===n?" on":""}`} onClick={()=>!lock&&setNtables(n)} disabled={lock} style={{opacity:lock?.38:1,cursor:lock?"not-allowed":"pointer"}} title={lock?"Mobile : 1T uniquement pour garder la table lisible":`${n}T`}>{n}T</button>;
            })}
          </div>
        </div>
      )}
      {/* `position:relative` : c'est le repère du drawer de session. On l'ancre
          ici plutôt qu'en `fixed` sur la fenêtre pour ne pas écrire en dur la
          largeur de la navigation PokerForge — le drawer commence donc là où
          commence le Trainer, quoi qu'il arrive à la navigation. */}
      <div style={{display:"flex",flex:1,overflow:"hidden",position:"relative"}}>

      {/* ══ PANNEAU DE CONFIGURATION ══
          Hors session : colonne en flux, comme avant.
          Pendant la session : DRAWER hors flux (cf. bloc CSS « WORKSPACE DE
          SESSION »). Il ne réserve alors plus aucune largeur, et son ouverture
          ne déplace aucune table. */}
      {sessionActive&&drawerOpen&&(
        <div className="pf-drawer-backdrop" onClick={()=>setDrawerOpen(false)} aria-hidden="true"/>
      )}
      <div className={`trainer-sidebar${collapsed?" collapsed":""}${mobSidebar?" mob-open":""}${sessionActive?" pf-session-drawer":""}${sessionActive&&drawerOpen?" open":""}`}
        aria-hidden={sessionActive&&!drawerOpen?"true":undefined}>

        {/* ── Bouton toggle — HORS SESSION uniquement ──
            Pendant la session, le repli « 58 px » de ce bouton n'a plus d'objet :
            le panneau ne participe plus au layout, et c'est « ⚙ Session » dans la
            barre qui le rappelle. Laisser les deux mécanismes cohabiter rouvrirait
            une colonne pendant le jeu. */}
        {!sessionActive&&(
          <div className="sb-toggle" onClick={toggleSidebar} title={collapsed?"Ouvrir les filtres":"Masquer les filtres"}>
            {collapsed?"▶":"◀"}
          </div>
        )}
        {sessionActive&&(
          <button className="pf-drawer-close" onClick={()=>setDrawerOpen(false)} title="Fermer les paramètres" aria-label="Fermer les paramètres">✕</button>
        )}

        {/* ── Mode EXPANDED : contenu complet ── */}
        <div className="sb-full">
          {/* Indicateur de verrouillage */}
          {sessionActive&&(
            <div style={{margin:"6px 12px 0",padding:"5px 9px",borderRadius:7,background:"rgba(255,194,71,.07)",border:"1px solid rgba(255,194,71,.25)",display:"flex",alignItems:"center",gap:6}}>
              <span style={{fontSize:11}}>🔒</span>
              <span style={{fontFamily:"'Inter',sans-serif",fontSize:8,color:T.gold,fontWeight:600}}>Session active — filtres verrouillés</span>
            </div>
          )}
          {/* ── AI Training Orchestrator (§57) : décris ta session en langage naturel ── */}
          <div className="sb" style={{opacity:sessionActive?.5:1}}>
            <div className="sblbl">🤖 Coach IA — décris ta session</div>
            <textarea
              value={aiRequest}
              disabled={sessionActive}
              onChange={e=>setAiRequest(e.target.value)}
              onKeyDown={e=>{if((e.key==="Enter"&&(e.metaKey||e.ctrlKey))){e.preventDefault();runOrchestrator();}}}
              placeholder="Ex : BB vs BTN 20-30bb en MTT · prépare-moi sur mes leaks · je joue une TF ce soir"
              rows={2}
              style={{width:"100%",resize:"vertical",background:"rgba(255,255,255,.04)",border:"1px solid rgba(255,255,255,.14)",borderRadius:8,color:T.text,fontFamily:"'Inter',sans-serif",fontSize:10,padding:"7px 9px",lineHeight:1.45,outline:"none"}}
            />
            <button
              onClick={runOrchestrator}
              disabled={sessionActive||!aiRequest.trim()}
              style={{width:"100%",marginTop:5,padding:"7px 10px",borderRadius:8,border:"1px solid rgba(52,216,255,.4)",background:aiRequest.trim()&&!sessionActive?"linear-gradient(180deg,rgba(52,216,255,.18),rgba(52,216,255,.08))":"rgba(255,255,255,.04)",color:aiRequest.trim()&&!sessionActive?T.cyan:T.text4,fontFamily:"'Space Grotesk',sans-serif",fontSize:10,fontWeight:800,cursor:aiRequest.trim()&&!sessionActive?"pointer":"not-allowed"}}>
              ✨ Configurer depuis ma demande
            </button>
            {aiUnderstanding&&(
              <div style={{marginTop:6,padding:"6px 9px",borderRadius:7,background:aiUnderstanding.ok?"rgba(16,216,122,.08)":"rgba(255,194,71,.08)",border:`1px solid ${aiUnderstanding.ok?"rgba(16,216,122,.28)":"rgba(255,194,71,.28)"}`,fontFamily:"'Inter',sans-serif",fontSize:8.5,color:aiUnderstanding.ok?T.green:T.gold,lineHeight:1.5}}>
                {aiUnderstanding.text}
                {aiUnderstanding.ok&&<span style={{display:"block",marginTop:3,color:T.text3}}>Vérifie les filtres puis « Lancer la session ».</span>}
              </div>
            )}
          </div>
          <div className="sbsep"/>
          <div className="sb">
            <div className="sblbl">Session</div>
            {SMODES.map(m=>(
              <div key={m.id} className={`smpill${smode===m.id?" on":""}`} onClick={()=>!sessionActive&&setSmode(m.id)} style={{opacity:sessionActive&&smode!==m.id?.45:1,cursor:sessionActive?"not-allowed":"pointer"}}>
                <div><div className="smn" style={{color:smode===m.id?m.c:T.text}}>{m.l}</div><div className="smsub">{m.s}</div></div>
                <div className="smnum" style={{color:m.c}}>{m.id===999?"∞":m.id}</div>
              </div>
            ))}
          </div>
          <div className="sbsep"/>
          <div className="sb">
            <div className="sblbl">Multitabling</div>
            <div className="mtrow" style={{flexWrap:"wrap"}}>{TABLE_COUNTS.map(n=>{const lock=sessionActive||(mobileTrainingSingleTableOnly&&n>1);return <div key={n} className={`mtbtn${ntables===n?" on":""}`} onClick={()=>!lock&&setNtables(n)} title={mobileTrainingSingleTableOnly&&n>1?"Mobile : 1T uniquement pour garder la table lisible":undefined} style={{opacity:lock&&ntables!==n?.38:1,cursor:lock?"not-allowed":"pointer"}}>{n}T</div>;})}</div>
            {fullSolo&&!mobileTrainingSingleTableOnly&&<div style={{marginTop:5,fontSize:8,color:T.cyan,fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>🃏 {trainMode==="full"?"Full Hand":"Session"} en {ntables}T : {ntables===1?"un coup complet à la fois.":`${ntables} coups complets indépendants, une table à la fois.`}</div>}
          </div>
          <div className="sbsep"/>
          {started&&!done&&<div className="sb">
            <div className="progrow"><span>Progression</span><span style={{fontFamily:T.mono,color:T.accent}}>{idx}/{smode===999?"∞":smode}</span></div>
            <div className="progt"><div className="progf" style={{width:prog+"%"}}/></div>
          </div>}
          {/* ── MODE GTO / EXPLOIT ── */}
          <div className="sb">
            <div className="sblbl">Mode d'entraînement</div>
            <div style={{display:"flex",gap:4,marginBottom:10}}>
              {[["gto","🎯 GTO","#34D8FF"],["exploit","🦈 Exploit","#FF8A3D"]].map(([m,lbl,col])=>(
                <div key={m} onClick={()=>!sessionActive&&setTrainerMode(m)} style={{
                  flex:1,padding:"7px 4px",borderRadius:8,textAlign:"center",
                  cursor:sessionActive?"not-allowed":"pointer",
                  opacity:sessionActive&&trainerMode!==m?.45:1,
                  background:trainerMode===m?`${col}18`:"#030D2A",
                  border:`1px solid ${trainerMode===m?col+"55":"#152D6E"}`,
                  fontFamily:"'Space Grotesk',sans-serif",fontSize:9.5,fontWeight:700,
                  color:trainerMode===m?col:"#6F81A8",transition:"all .18s",
                  boxShadow:trainerMode===m?`0 0 10px ${col}33`:"none",
                }}>{lbl}</div>
              ))}
            </div>
            {trainerMode==="exploit"&&(
              <>
                <div className="pffl" style={{marginBottom:4}}>Plateforme</div>
                <select className="pfsel" style={{marginBottom:8}} value={platform} onChange={e=>!sessionActive&&setPlatform(e.target.value)} disabled={sessionActive}>
                  {Object.entries(PLATFORM_PROFILES).map(([k,p])=>(
                    <option key={k} value={k}>{p.flag} {p.name}</option>
                  ))}
                </select>
                <div style={{padding:"6px 8px",background:"rgba(255,138,61,.07)",border:"1px solid rgba(255,138,61,.2)",borderRadius:6,fontSize:8.5,color:"#FF8A3D",fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>
                  {PLATFORM_PROFILES[platform]?.desc}
                </div>
              </>
            )}
          </div>
          <div className="sbsep"/>

          {/* ── TYPE DE SESSION (Spot / Street / Full Hand / Session / Mix) ── */}
          <div className="sb">
            <div className="sblbl">Type de session</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:4}}>
              {TRAIN_MODES.map(m=>{
                const on=trainMode===m.id;
                return(
                  <div key={m.id} onClick={()=>!sessionActive&&setTrainMode(m.id)} style={{
                    padding:"7px 6px",borderRadius:8,textAlign:"center",
                    cursor:sessionActive?"not-allowed":"pointer",
                    opacity:sessionActive&&!on?.45:1,
                    gridColumn:m.id==="mix"?"1 / -1":"auto",
                    background:on?`${m.col}18`:"#030D2A",
                    border:`1px solid ${on?m.col+"66":"#152D6E"}`,
                    fontFamily:"'Space Grotesk',sans-serif",fontSize:9.5,fontWeight:700,
                    color:on?m.col:"#6F81A8",transition:"all .18s",
                    boxShadow:on?`0 0 10px ${m.col}33`:"none",
                  }}>{m.ic} {m.l}</div>
                );
              })}
            </div>
            <div style={{marginTop:6,padding:"6px 8px",background:"rgba(31,139,255,.06)",border:"1px solid rgba(31,139,255,.16)",borderRadius:6,fontSize:8.5,color:T.text3,fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>
              {TRAIN_MODES.find(m=>m.id===trainMode)?.desc}
            </div>
            {/* Street de départ — uniquement en mode Street */}
            {trainMode==="street"&&(
              <div style={{marginTop:8}}>
                <div className="pffl" style={{marginBottom:4}}>Street de départ</div>
                <div style={{display:"flex",gap:4}}>
                  {TRAIN_STREETS.map(s=>(
                    <div key={s} onClick={()=>!sessionActive&&setStreetStart(s)} style={{
                      flex:1,padding:"6px 4px",borderRadius:7,textAlign:"center",
                      cursor:sessionActive?"not-allowed":"pointer",
                      background:streetStart===s?"rgba(16,216,122,.16)":"#030D2A",
                      border:`1px solid ${streetStart===s?"rgba(16,216,122,.5)":"#152D6E"}`,
                      fontFamily:"'Space Grotesk',sans-serif",fontSize:9,fontWeight:700,
                      color:streetStart===s?"#10D87A":"#6F81A8",transition:"all .15s",
                    }}>{s}</div>
                  ))}
                </div>
              </div>
            )}
            {fullSolo&&(
              <div style={{marginTop:6,fontSize:8,color:T.cyan,fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>🃏 Coup complet (préflop → flop → turn → river → analyse){ntables>1?` — ${ntables} tables en parallèle, chacune avec son propre coup.`:"."}</div>
            )}
          </div>
          <div className="sbsep"/>

          {/* ── STRUCTURE DE TABLE (nb joueurs) ── */}
          {/* Mode evolutif : templates + leaks + population */}
          <PillGroup label="Mode adaptatif" color="#9B5CFF" disabled={sessionActive}
            options={ADAPTIVE_MODE_OPTIONS.map(o=>({id:o.id,l:o.label}))}
            value={f.adaptiveMode||"balanced"} onChange={v=>upd("adaptiveMode",v)}
            hint={ADAPTIVE_MODE_OPTIONS.find(o=>o.id===(f.adaptiveMode||"balanced"))?.hint}/>
          <div className="sbsep"/>

          <PillGroup label="Structure de table" color="#34D8FF" disabled={sessionActive}
            options={TABLE_SIZES.map(n=>({id:n,l:n+"J"}))} value={f.nplayers} onChange={v=>{upd("nplayers",v);
              // recadre les positions si hors du format
              const pos=POSITIONS_BY_SIZE[v]||[];if(f.hp!=="Tous"&&!pos.includes(f.hp))upd("hp","Tous");if(f.vp!=="Tous"&&!pos.includes(f.vp))upd("vp","Tous");}}
            hint={`Positions ${f.nplayers}J : ${(POSITIONS_BY_SIZE[f.nplayers]||[]).join(" · ")}`}/>
          <PillGroup label="Placement Hero" color="#34D8FF" disabled={sessionActive}
            options={[{id:"hero",l:"Hero en bas"},{id:"table",l:"Vue table"}]}
            value={f.heroLayout||"hero"} onChange={v=>upd("heroLayout",v)}
            hint={(f.heroLayout||"hero")==="hero"?"Hero toujours au siège du bas (rotation) — cartes Hero mises en avant.":"Chaque position à sa place canonique autour de la table — le Hero peut être en haut."}/>
          <div className="sbsep"/>

          {/* ── STACK EFFECTIF ── */}
          <PillGroup label="Stack effectif" color="#FFC247" disabled={sessionActive}
            options={[{id:"",l:"Tous"},...STACK_PRESETS.map(s=>({id:s,l:s+"bb"}))]}
            value={f.stackEff} onChange={v=>upd("stackEff",v)}/>
          <div className="sb" style={{marginTop:-6}}>
            <div className="pffg" style={{display:"flex",alignItems:"center",gap:6}}>
              <span className="pffl" style={{margin:0}}>Personnalisé</span>
              <input type="number" min={1} max={500} disabled={sessionActive} placeholder="bb" value={STACK_PRESETS.includes(String(f.stackEff))||!f.stackEff?"":f.stackEff}
                onChange={e=>upd("stackEff",e.target.value)} style={{width:70,background:"#030D2A",border:"1px solid #152D6E",borderRadius:6,color:T.text,fontFamily:"'Inter',sans-serif",fontSize:10,padding:"5px 7px",outline:"none"}}/>
            </div>
          </div>
          <div className="sbsep"/>

          {/* ── TYPE DE SPOT (multi) ── */}
          <PillGroup label="Type de spot (multi)" color="#34D8FF" multi disabled={sessionActive}
            options={SPOT_TYPES.map(t=>t.id)} value={f.spotTypes} onChange={v=>upd("spotTypes",v)}
            hint={f.spotTypes?.length?`${f.spotTypes.length} type(s) actif(s)`:"Aucun = tous les types"}/>
          <div className="sbsep"/>

          {/* ── PHASE ── */}
          <PillGroup label="Phase tournoi" color="#9B5CFF" disabled={sessionActive}
            options={TRN_PHASES} value={f.phase} onChange={v=>upd("phase",v)}/>
          <div className="sbsep"/>

          {/* ── PRESSION ICM ── */}
          <PillGroup label="Pression ICM" color="#FF4560" disabled={sessionActive}
            options={ICM_LEVELS} value={f.icm} onChange={v=>upd("icm",v)}
            hint={["Forte","Extrême"].includes(f.icm)?"Génère davantage de spots à risk premium élevé.":null}/>
          <div className="sbsep"/>

          {/* ── FORMAT DÉTAILLÉ (améliore l'ancien Format) ── */}
          <div className="sb">
            <div className="sblbl">Format</div>
            <div className="pffg"><select className="pfsel" value={f.fmtDetail} disabled={sessionActive}
              onChange={e=>{const id=e.target.value;const o=FORMATS_DETAILED.find(x=>x.id===id);upd("fmtDetail",id);if(o)upd("fmt",o.fmt);}}>
              {FORMATS_DETAILED.map(o=><option key={o.id} value={o.id}>{o.id}</option>)}
            </select></div>
          </div>
          <div className="sbsep"/>

          {/* ── NIVEAU DU FIELD (impacte l'Exploit) ── */}
          <PillGroup label="Niveau du field" color="#FF8A3D" disabled={sessionActive}
            options={FIELD_LEVELS} value={f.field} onChange={v=>upd("field",v)}
            hint={trainerMode!=="exploit"?"Effet principal en mode Exploit.":"Ajuste les tendances de la population exploitée."}/>
          <div className="sbsep"/>

          {/* ── STYLE HERO (Coach AI) ── */}
          <PillGroup label="Style Hero" color="#34D8FF" disabled={sessionActive}
            options={HERO_STYLES} value={f.heroStyle} onChange={v=>upd("heroStyle",v)}
            hint="Adapte les remarques du Coach AI à ton style."/>
          <div className="sbsep"/>

          {/* ── PROFIL VILAIN AVANCÉ (améliore l'ancien Profil Vilain) ── */}
          <div className="sb">
            <div className="sblbl">Profil Vilain</div>
            <div className="pffg"><select className="pfsel" value={f.vilainAdv} disabled={sessionActive}
              onChange={e=>{const id=e.target.value;upd("vilainAdv",id);upd("vt",VADV_MAP[id]||"Tous");}}>
              {VILLAIN_ADV.map(o=><option key={o.id} value={o.id}>{o.id}</option>)}
            </select></div>
            {f.vilainAdv!=="Tous"&&VILLAIN_PROFILES[VADV_MAP[f.vilainAdv]]&&(
              <div style={{marginTop:4,padding:"5px 7px",background:"rgba(31,139,255,.06)",borderRadius:5,border:"1px solid #1A3A80",fontSize:8,color:VILLAIN_PROFILES[VADV_MAP[f.vilainAdv]].col,fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>
                {VILLAIN_PROFILES[VADV_MAP[f.vilainAdv]].desc}
              </div>
            )}
          </div>
          <div className="sbsep"/>

          {/* ── POSITIONS (selon structure de table) ── */}
          <div className="sb">
            <div className="sblbl">Positions</div>
            <div className="pffg"><div className="pffl">Position Hero</div>
              <select className="pfsel" value={f.hp} onChange={e=>!sessionActive&&upd("hp",e.target.value)} disabled={sessionActive}>
                {["Tous",...(POSITIONS_BY_SIZE[f.nplayers]||POS)].map(p=><option key={p}>{p}</option>)}
              </select></div>
            <div className="pffg"><div className="pffl">Position Vilain</div>
              <select className="pfsel" value={f.vp} onChange={e=>!sessionActive&&upd("vp",e.target.value)} disabled={sessionActive}>
                {["Tous",...(POSITIONS_BY_SIZE[f.nplayers]||POS)].map(p=><option key={p}>{p}</option>)}
              </select></div>
          </div>
          <div className="sbsep"/>

          {/* ── OBJECTIFS D'ENTRAÎNEMENT ── */}
          <div className="sb">
            <div className="sblbl">Je veux travailler</div>
            <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
              {TRAIN_OBJECTIVES.map(o=>{
                const act=f.objective===o.id;
                return(
                  <button key={o.id} disabled={sessionActive} onClick={()=>!sessionActive&&applyObjective(o.id)} style={{
                    padding:"5px 9px",borderRadius:7,fontFamily:"'Space Grotesk',sans-serif",fontSize:9,fontWeight:700,
                    cursor:sessionActive?"not-allowed":"pointer",border:`1px solid ${act?"#10D87A66":"#152D6E"}`,
                    background:act?"rgba(16,216,122,.12)":"#030D2A",color:act?T.green:"#6F81A8",
                    opacity:sessionActive&&!act?.45:1,transition:"all .15s",
                  }}>{o.id}</button>
                );
              })}
            </div>
            {f.objective==="hh"&&(
              <div style={{marginTop:6,padding:"5px 8px",borderRadius:6,background:"rgba(255,194,71,.08)",border:"1px solid rgba(255,194,71,.25)",fontSize:8.5,color:T.amber,fontFamily:"'Inter',sans-serif",lineHeight:1.5}}>
                ⚙ Génération directe depuis tes HH importées — <b>Fonction en développement</b>. Utilise le Replayer puis le Leak Hunter ci-dessous.
              </div>
            )}
          </div>
          <div className="sbsep"/>

          {/* ── DIFFICULTÉ (pro) ── */}
          <PillGroup label="Difficulté" color="#9B5CFF" disabled={sessionActive}
            options={DIFF_PRO.map(d=>d.id)} value={(DIFF_PRO.find(d=>d.dv===f.diffLvl)||DIFF_PRO[0]).id}
            onChange={id=>{const d=DIFF_PRO.find(x=>x.id===id);upd("diffLvl",d?d.dv:0);}}
            hint="Plus élevé = spots plus complexes / proches."/>
          <div className="sbsep"/>

          {/* ── TIMER ── */}
          <PillGroup label="Timer (vitesse de décision)" color="#FFC247"
            options={TIMER_OPTS.map(t=>({id:t,l:t===0?"Aucun":t+"s"}))} value={f.timer} onChange={v=>upd("timer",v)}/>
          <div className="sbsep"/>

          {/* ── PAUSE APRÈS (Lot 4 bis) ──
             Volontairement placé juste après le Timer : les deux règlent le RYTHME
             de la session, et la pause suspend précisément ce compte à rebours.
             Contrairement aux filtres de génération, il reste modifiable PENDANT la
             session (pas de `disabled={sessionActive}`) : c'est un réglage de
             confort de lecture, pas un paramètre qui changerait les spots servis. */}
          <PauseAfterControl value={f.pauseAfter} onChange={v=>upd("pauseAfter",v)}/>
          <div className="sbsep"/>

          {/* ── NIVEAU COACH AI ── */}
          <PillGroup label="Niveau Coach AI" color="#34D8FF"
            options={COACH_LEVELS} value={f.coachLevel} onChange={v=>upd("coachLevel",v)}
            hint="Adapte le niveau de détail des explications."/>
          <div className="sbsep"/>

          {/* ── LEAK HUNTER ── */}
          <div className="sb">
            <div className="sblbl">🎯 Leak Hunter</div>
            {leak?(
              <div style={{padding:"8px 10px",borderRadius:8,background:"rgba(255,69,96,.07)",border:"1px solid rgba(255,69,96,.25)"}}>
                <div style={{fontSize:9.5,fontWeight:700,color:T.red,fontFamily:"'Space Grotesk',sans-serif",marginBottom:4}}>Leak détecté : {leak.label} ({leak.acc}%)</div>
                <div style={{fontSize:8.5,color:T.text3,fontFamily:"'Inter',sans-serif",lineHeight:1.6,marginBottom:2}}>EV perdue estimée : <b style={{color:T.red}}>-{leak.evLost}bb / 100 spots</b></div>
                <div style={{fontSize:8.5,color:T.text3,fontFamily:"'Inter',sans-serif",lineHeight:1.6,marginBottom:2}}>Fréquence d'erreur : <b style={{color:T.amber}}>{leak.errFreq}%</b> sur {leak.n} spots</div>
                <div style={{fontSize:8.5,color:T.text3,fontFamily:"'Inter',sans-serif",lineHeight:1.6,marginBottom:8}}>Reco : travailler des spots {leak.label.toLowerCase()}.</div>
                <button disabled={sessionActive} onClick={startFromLeak} style={{width:"100%",padding:"8px",borderRadius:7,border:"none",cursor:sessionActive?"not-allowed":"pointer",
                  fontFamily:"'Space Grotesk',sans-serif",fontSize:9.5,fontWeight:800,background:"linear-gradient(135deg,#FF4560,#9B5CFF)",color:"#fff",opacity:sessionActive?.5:1}}>
                  ⚔ Créer une session depuis ce leak
                </button>
              </div>
            ):(
              <div style={{padding:"7px 9px",borderRadius:7,background:"#030D2A",border:"1px solid #152D6E",fontSize:8.5,color:T.text3,fontFamily:"'Inter',sans-serif",lineHeight:1.6}}>
                Joue quelques sessions : le Leak Hunter analysera tes positions, catégories et formats les plus faibles (Replayer, Solver, HH, sessions Trainer) pour cibler tes erreurs.
              </div>
            )}
          </div>
          <div className="sbsep"/>
          <div className="sb">
            <div className="sblbl">Stats session</div>
            <div className="statg">
              <div className="statbox"><div className="statv" style={{color:T.green}}>{sc}</div><div className="statl">Corrects</div></div>
              <div className="statbox"><div className="statv" style={{color:T.accent}}>{approx}</div><div className="statl">Approx.</div></div>
              <div className="statbox"><div className="statv" style={{color:T.red}}>{st-sc-approx}</div><div className="statl">Erreurs</div></div>
              <div className="statbox"><div className="statv" style={{color:T.text}}>{pct}%</div><div className="statl">Accuracy</div></div>
            </div>
            {st>0?(
              <div style={{marginTop:8,display:"flex",flexDirection:"column",gap:4}}>
                {[
                  ["EV gagnée",`+${sessAdv.evGain}bb`,T.green],
                  ["EV perdue",`-${sessAdv.evLoss}bb`,T.red],
                  ["Score GTO",sessAdv.gtoScore!=null?sessAdv.gtoScore+"%":"—",T.cyan],
                  ["Score Exploit",sessAdv.exploitScore!=null?sessAdv.exploitScore+"%":"—","#FF8A3D"],
                  ["Temps moyen",sessAdv.avgTime?sessAdv.avgTime+"s":"—",T.text2],
                  ["Meilleure position",sessAdv.bestPos?`${sessAdv.bestPos.p} (${sessAdv.bestPos.acc}%)`:"—",T.green],
                  ["Pire position",sessAdv.worstPos?`${sessAdv.worstPos.p} (${sessAdv.worstPos.acc}%)`:"—",T.red],
                  ["Street la plus faible",sessAdv.weakStreet?`${sessAdv.weakStreet.s} (${sessAdv.weakStreet.acc}%)`:"—",T.amber],
                  ["Leak principal",leak?leak.label:"—",T.purple],
                  ["Progression",sessAdv.progression!=null?`${sessAdv.progression>=0?"+":""}${sessAdv.progression}% vs session préc.`:"—",sessAdv.progression>=0?T.green:T.red],
                ].map(([l,v,c])=>(
                  <div key={l} style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:8.5,fontFamily:"'Inter',sans-serif"}}>
                    <span style={{color:T.text3}}>{l}</span>
                    <span style={{color:c,fontWeight:700,fontFamily:"'Space Grotesk',sans-serif"}}>{v}</span>
                  </div>
                ))}
              </div>
            ):(
              <div style={{marginTop:6,fontSize:8,color:T.text4,fontFamily:"'Inter',sans-serif",fontStyle:"italic"}}>Les stats avancées (EV, scores, temps, positions) s'affichent dès le premier spot joué.</div>
            )}
          </div>
          {history.length>0&&<><div className="sbsep"/>
          <div className="sb">
            <div className="sblbl">Historique</div>
            {history.slice(0,3).map(h=>(
              <div key={h.id} style={{padding:"5px 7px",background:"#071B44",border:"1px solid #1A3A80",borderRadius:3,marginBottom:4,fontSize:9.5}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                  <span className="tag tag-gold">{h.mode===999?"∞":h.mode} spots</span>
                  <span style={{fontFamily:T.mono,color:T.text,fontWeight:700}}>{h.pct}%</span>
                </div>
                <div style={{display:"flex",gap:6,color:T.text3}}>
                  <span style={{color:T.green}}>✓{h.correct}</span>
                  <span style={{color:T.accent}}>~{h.approx}</span>
                  <span style={{color:T.red}}>✗{h.errors}</span>
                  <span style={{marginLeft:"auto"}}>{h.grade}</span>
                </div>
              </div>
            ))}
          </div></>}
        </div>

        {/* ── Mode COLLAPSED : icônes compactes ── */}
        <div className="sb-icons">
          {/* Mode session active icon */}
          {(()=>{
            const m=SMODES.find(m=>m.id===smode)||SMODES[0];
            return(
              <div className={`sb-icon-btn active`} title={`Session: ${m.l}`} onClick={toggleSidebar}>
                <span>🎯</span>
                <span className="lbl">{m.l}</span>
              </div>
            );
          })()}
          {/* Mode GTO/Exploit — clic direct = toggle sans expand */}
          <div className="sb-icon-btn" title={`Mode ${trainerMode==="gto"?"GTO → clic=Exploit":"Exploit → clic=GTO"}`}
            onClick={()=>!sessionActive&&setTrainerMode(m=>m==="gto"?"exploit":"gto")}
            style={{background:trainerMode==="gto"?"rgba(52,216,255,.1)":"rgba(255,138,61,.1)",cursor:sessionActive?"not-allowed":"pointer"}}>
            <span style={{fontSize:14}}>{trainerMode==="gto"?"🎯":"🦈"}</span>
            <span className="lbl" style={{color:trainerMode==="gto"?"#34D8FF":"#FF8A3D"}}>{trainerMode==="gto"?"GTO":"Exploit"}</span>
          </div>
          {/* Tables — clic direct = cycle 1T→2T→3T→4T */}
          <div className="sb-icon-btn" title={`${ntables}T — clic = table suivante`}
            onClick={()=>!sessionActive&&!mobileTrainingSingleTableOnly&&setNtables(n=>n>=4?1:n+1)}
            style={{cursor:(sessionActive||mobileTrainingSingleTableOnly)?"not-allowed":"pointer"}}>
            <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:13,fontWeight:700,color:T.blue}}>{ntables}T</span>
            <span className="lbl">Tables</span>
          </div>
          <div className="sb-sep-line"/>
          {/* Stats */}
          {[
            {v:sc,c:T.green,l:"✓"},
            {v:st-sc-approx,c:T.red,l:"✗"},
            {v:pct+"%",c:T.cyan,l:"%"},
          ].map(({v,c,l})=>(
            <div key={l} className="sb-stat-mini">
              <span className="v" style={{color:c}}>{v}</span>
              <span className="l">{l}</span>
            </div>
          ))}
          {/* Progression si session active */}
          {started&&!done&&(
            <>
              <div className="sb-sep-line"/>
              <div className="sb-prog-mini">
                <div className="sb-prog-mini-fill" style={{width:prog+"%"}}/>
              </div>
              <div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8,color:T.text4,textAlign:"center"}}>{idx}/{smode===999?"∞":smode}</div>
            </>
          )}
          <div className="sb-sep-line" style={{marginTop:"auto"}}/>
          {/* Bouton expand */}
          <div className="sb-icon-btn" title="Ouvrir les filtres" onClick={toggleSidebar}>
            <span>⚙️</span>
            <span className="lbl">Filtres</span>
          </div>
        </div>
      </div>

      <div className="trainer-scroll-area" style={{flex:1,overflow:ntables===1?"hidden":"auto",background:T.bg,display:"flex",flexDirection:"column"}}>

        {/* ══ ZONE 1 MOBILE : barre supérieure compacte ══ */}
        {started&&!done&&(
          <div className="mtr-top">
            <span className="mtr-fmt" style={{
              background:trainerMode==="gto"?"rgba(52,216,255,.1)":"rgba(255,138,61,.1)",
              border:`1px solid ${trainerMode==="gto"?"rgba(52,216,255,.3)":"rgba(255,138,61,.3)"}`,
              color:trainerMode==="gto"?"#34D8FF":"#FF8A3D",
            }}>{trainerMode==="gto"?"🎯 GTO":`🦈 ${PLATFORM_PROFILES[platform]?.flag||"Exploit"}`}{ntables>1&&` · ${ntables}T`}</span>
            <div className="mtr-prog-wrap">
              <div className="mtr-prog-line">
                <span className="mtr-prog-count">{Math.min(idx+1,smode===999?idx+1:smode)}/{smode===999?"∞":smode}</span>
                <span className="mtr-prog-left">{smode===999?`${results.length} joués`:`${Math.max(0,smode-idx)} restants`}</span>
              </div>
              <div className="mtr-prog-track"><div className="mtr-prog-fill" style={{width:prog+"%"}}/></div>
            </div>
            <div className="mtr-acc">
              <span className="v" style={{color:st===0?T.text3:pct>=75?T.green:pct>=50?T.amber:T.red}}>{st>0?pct+"%":"—"}</span>
              <span className="l">PRÉC.</span>
            </div>
            <button className={`mtr-ico-btn${sheetTab?" on":""}`} title="Panneau (Vilain · Stats · Notes)" onClick={()=>{vibrate(VIB.tap);setSheetTab(s=>s?null:"villain");}}>☰</button>
            <button className={`mtr-ico-btn${mobFocus?" on":""}`} title="Mode Focus" onClick={()=>{vibrate(VIB.tap);setMobFocus(v=>!v);}}>⛶</button>
            {onGoCoach&&<button className="mtr-ico-btn mtr-coach-btn" title="Coach AI" aria-label="Coach AI" onClick={()=>{vibrate(VIB.tap);onGoCoach();}}>🧠</button>}
            <button className="mtr-ico-btn stop" title="Arrêter la session" onClick={stopSession}>⏹</button>
          </div>
        )}

        {/* ══ TIMELINE DE SESSION : Spot 1 → N · ✓ ✗ ~ · ★ difficile ══ */}
        {started&&!done&&(()=>{
          const cap=smode===999?Math.min(queue.length,results.length+ntables+8):Math.min(smode,queue.length||smode);
          const resByQi={};results.forEach(r=>{if(r.qi!==undefined)resByQi[r.qi]=r;});
          return(
            <div className="mtr-timeline">
              {Array.from({length:cap},(_,k)=>{
                const r=resByQi[k];
                const isCur=k>=idx&&k<idx+ntables&&!r;
                const spotK=queue[k];
                const hard=spotK&&spotK.diff>=3;
                let cls="",ico=String(k+1);
                if(r){
                  const approxFreq=r.spot?.freq?.[r.spot?.acts?.[r.ua]?.id]||0;
                  if(r.correct){cls="ok";ico="✓";}
                  else if(approxFreq>=20){cls="approx";ico="~";}
                  else{cls="ko";ico="✗";}
                }else if(isCur){cls="cur";}
                return(
                  <span key={k} ref={isCur&&k===idx?curDotRef:null} className={`mtr-dot${cls?" "+cls:""}`}
                    onClick={()=>{if(r){vibrate(VIB.tap);setSheetTab("history");}}}>
                    {ico}
                    {hard&&<span className="star">★</span>}
                  </span>
                );
              })}
            </div>
          );
        })()}

        {started&&!done&&(
          <div className="trainer-topstrip" style={{background:"linear-gradient(90deg,#030D2A,#040B1F)",borderBottom:"1px solid #152D6E",padding:"5px 12px",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            {/* ── RAPPEL DES PARAMÈTRES (§4 / addendum §9) ────────────────────
                Un contrôle compact, pas une colonne. Il ouvre le panneau de
                configuration EN SURIMPRESSION : les tables ne bougent pas d'un
                pixel, ce qui est la règle absolue de l'addendum §10. */}
            <button className="pf-ws-settings-btn" onClick={()=>setDrawerOpen(v=>!v)}
              aria-expanded={drawerOpen} title="Voir les paramètres de la session (les tables ne bougent pas)">
              <span aria-hidden="true">⚙</span> Session
            </button>
            {/* Mode badge */}
            <div className={`pf27-pill ${trainerMode==="gto"?"gto":"exploit"}`}>
              {trainerMode==="gto"?"Mode GTO":"Mode Exploit"}
              {trainerMode==="exploit"&&<span style={{fontFamily:"'Inter',sans-serif",fontSize:8,opacity:.8}}>· {PLATFORM_PROFILES[platform]?.flag} {PLATFORM_PROFILES[platform]?.name}</span>}
            </div>
            {/* Solution toggle — MANDATORY */}
            <button onClick={()=>setShowSol(s=>!s)} className={`sol-toggle-btn ${showSol?"sol-visible":"sol-hidden"}`}>
              <span>{showSol?"👁":"🚫"}</span>
              {showSol?"Masquer la solution":"Afficher la solution"}
            </button>
            {/* ══ Lot 4 bis — compteur global de pauses ══
               En mosaïque, une table figée au fond de la grille peut passer
               inaperçue. Le compteur dit combien de tables attendent, et « Continuer
               toutes » évite d'aller les relancer une à une. Il n'apparaît qu'à
               partir de deux tables en pause : au singulier, le bandeau de la table
               concernée suffit et un second bouton ne ferait que dupliquer. */}
            {pausedIds.length>0&&(
              <div className="pf-pause-count" role="status" aria-live="polite">
                <span aria-hidden="true">⏸</span>
                <b>{pausedCountLabel(pausedIds.length)}</b>
                {pausedIds.length>1&&(
                  <button className="pf-pause-all" onClick={()=>{vibrate(VIB.tap);resumeAllTables();}}>
                    ▶ Continuer toutes
                  </button>
                )}
              </div>
            )}
            {/* Progression — compteur + piste (2027) */}
            <div className="pf27-prog" title="Progression de la session">
              <span className="pf27-prog-n">{idx+1}/{smode===999?"∞":smode}</span>
              {smode!==999&&<span className="pf27-prog-track"><i style={{width:`${Math.min(100,(idx/Math.max(1,smode))*100)}%`}}/></span>}
            </div>
            {/* Coach AI — dans la barre, à gauche d'Arrêter (maquette v2, tous modes) */}
            {onGoCoach&&(
              <button onClick={onGoCoach} className="pf-mt-coach-btn pf27-coach" style={{marginLeft:"auto"}}>Coach AI</button>
            )}
            {/* Bouton Arrêter */}
            <button onClick={stopSession} className="pf27-stop" style={{marginLeft:onGoCoach?0:"auto"}}>Arrêter</button>
          </div>
        )}
        {!started&&!done&&(
          <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:420,gap:16,textAlign:"center",padding:36}}>
            <div style={{width:60,height:60,borderRadius:"50%",background:T.violetDim,border:`2px solid ${T.violet}`,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:T.mono,fontSize:24,color:T.violet,boxShadow:`0 0 30px ${T.violet}30`}}>♠</div>
            <div style={{fontFamily:T.mono,fontSize:17,color:T.text,letterSpacing:3,textShadow:`0 0 20px ${T.accent}40`}}>POKERFORGE TRAINER</div>
            {pfaseNotice&&(
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",borderRadius:12,background:"rgba(255,69,96,.08)",border:"1px solid rgba(255,69,96,.35)",maxWidth:430,width:"100%"}}>
                <span style={{fontSize:18,flexShrink:0}}>⚖️</span>
                <div style={{flex:1,textAlign:"left",minWidth:0}}>
                  <div style={{fontFamily:T.stats,fontSize:11,fontWeight:700,color:T.text}}>Adaptive Sizing — aucune solution vérifiée</div>
                  <div style={{fontFamily:T.stats,fontSize:9,color:T.text3}}>{pfaseNotice}</div>
                </div>
                <button className="btn" style={{fontSize:10,padding:"7px 13px",flexShrink:0}} onClick={()=>setPfaseNotice(null)}>OK</button>
              </div>
            )}
            {/* ── Reprise de session auto-sauvegardée ── */}
            {resume&&(
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",borderRadius:12,background:"rgba(31,139,255,.08)",border:"1px solid rgba(31,139,255,.35)",maxWidth:430,width:"100%",boxShadow:"0 4px 18px rgba(31,139,255,.12)"}}>
                <span style={{fontSize:18,flexShrink:0}}>⏸</span>
                <div style={{flex:1,textAlign:"left",minWidth:0}}>
                  <div style={{fontFamily:T.stats,fontSize:11,fontWeight:700,color:T.text}}>Session interrompue — {resume.results?.length||0}/{resume.smode===999?"∞":resume.smode} spots joués</div>
                  <div style={{fontFamily:T.stats,fontSize:9,color:T.text3}}>{mobileTrainingSingleTableOnly?1:(resume.ntables||1)} table{(!mobileTrainingSingleTableOnly&&(resume.ntables||1)>1)?"s":""} · {resume.trainerMode==="exploit"?"🦈 Exploit":"🎯 GTO"} · progression sauvegardée</div>
                </div>
                <button className="btn btng" style={{fontSize:10,padding:"7px 13px",flexShrink:0}} onClick={resumeAutosave}>▶ Reprendre</button>
                <button className="btn btns" style={{fontSize:10,padding:"7px 9px",flexShrink:0}} title="Abandonner cette session" onClick={dismissResume}>✕</button>
              </div>
            )}
            <div style={{fontSize:12,color:T.text2,maxWidth:420,lineHeight:1.75}}>Situations réelles · Villain joue · EV affichée · <strong style={{color:T.accent}}>{mobileTrainingSingleTableOnly?"1 table mobile lisible":"4 tables simultanées"}</strong></div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap",justifyContent:"center"}}>
              {SMODES.map(m=><button key={m.id} className={`btn ${smode===m.id?"btng":"btns"}`} onClick={()=>setSmode(m.id)}>{m.l} ({m.id===999?"∞":m.id})</button>)}
            </div>
            <div style={{display:"flex",gap:5,alignItems:"center"}}>
              <span style={{fontSize:11,color:T.text2}}>Tables :</span>
              {[1,2,3,4].map(n=>{const lock=mobileTrainingSingleTableOnly&&n>1;return <div key={n} className={`mtbtn${ntables===n?" on":""}`} title={mobileTrainingSingleTableOnly&&n>1?"Mobile : 1T uniquement pour garder la table lisible":undefined} style={{width:38,opacity:lock?.38:1,cursor:lock?"not-allowed":"pointer"}} onClick={()=>!lock&&setNtables(n)}>{n}T</div>;})}
            </div>
            <div onClick={()=>setShowSol(s=>!s)} style={{
              display:"flex",alignItems:"center",gap:10,cursor:"pointer",padding:"8px 18px",borderRadius:30,
              background:showSol?"rgba(16,216,122,.1)":"rgba(255,69,96,.08)",
              border:`1px solid ${showSol?"rgba(16,216,122,.3)":"rgba(255,69,96,.2)"}`,
              transition:"all .2s"
            }}>
              <span style={{fontSize:16}}>{showSol?"👁":"🔒"}</span>
              <div>
                <div style={{fontSize:11,fontWeight:600,color:showSol?T.green:T.red,fontFamily:T.stats}}>{showSol?"Solution visible après chaque réponse":"Solution masquée — mode hard"}</div>
                <div style={{fontSize:9.5,color:T.text3,fontFamily:T.stats,marginTop:1}}>Clique pour {showSol?"activer le mode hard":"révéler les solutions"}</div>
              </div>
            </div>
            {(()=>{const cnt=countQ(f);const warn=cnt===0;return(
              <>
                <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",justifyContent:"center"}}>
                  <button className="btn btng" style={{fontSize:15,padding:"13px 38px",letterSpacing:".05em"}} onClick={()=>start()}>
                    ▶ Lancer la session
                  </button>
                  <button className="btn btns" style={{fontSize:12,padding:"12px 18px"}} onClick={()=>setReviewOpen(true)}>🔍 Review & Leaks</button>
                </div>
                <div style={{fontFamily:"'Inter',sans-serif",fontSize:9,color:T.text4}}>
                  {ntables}T · {smode===999?"Illimité":SMODES.find(m=>m.id===smode)?.l||"Sprint"} · {smode===999?"∞":smode} spots
                  {f.hp!=="Tous"&&<> · Hero : {f.hp}</>}
                  {f.vp!=="Tous"&&<> · Vilain : {f.vp}</>}
                  {f.cat!=="Tous"&&<> · {f.cat}</>}
                </div>
                {warn
                  ?<div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8,color:T.amber,background:"rgba(255,194,71,.08)",border:"1px solid rgba(255,194,71,.25)",borderRadius:5,padding:"4px 10px",textAlign:"center"}}>⚠ Aucun spot pour ces filtres — la session utilisera tous les spots</div>
                  :<div style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8,color:T.text4,textAlign:"center"}}>{cnt} spot{cnt>1?"s":""} disponible{cnt>1?"s":""}</div>
                }
              </>
            );})()}
          </div>
        )}
        {done&&<div style={{padding:12,flex:1,minHeight:0,height:"100%",overflowY:"auto",WebkitOverflowScrolling:"touch",boxSizing:"border-box"}}><div className="pcard"><SessionEnd results={results} mode={smode} stoppedEarly={stoppedEarly} onResume={stoppedEarly?resumeSession:null} onRestart={r=>r?start(true):(()=>{setStarted(false);setDone(false);setStoppedEarly(false);})()} onSave={handleSave}/>
          <div style={{display:"flex",gap:8,marginTop:12,flexWrap:"wrap"}}>
            <button className="btn" style={{flex:1,minWidth:160,background:"linear-gradient(90deg,#FF4560,#FF8A3D)",color:"#fff",fontSize:12,fontWeight:700,padding:"11px",borderRadius:9,border:"none",cursor:"pointer"}} onClick={()=>startErrorDrill({errors:true})}>🎯 Drill sur mes erreurs</button>
            <button className="btn btns" style={{flex:1,minWidth:160,fontSize:12}} onClick={()=>setReviewOpen(true)}>🔍 Review & Leak Hunter</button>
          </div>
        </div></div>}
        {reviewOpen&&<TrainerReviewPanel onClose={()=>setReviewOpen(false)} onDrill={startErrorDrill} onReplay={replaySpot}/>}
        {mtRangePopup&&<RangePopup {...mtRangePopup} onClose={()=>setMtRangePopup(null)}/>}
        {started&&!done&&(
          <div className="pf-mt-playrow" style={!isMobile?{flex:1,minHeight:0,display:"flex",flexDirection:"row",overflow:"hidden"}:{flex:1,minHeight:0,display:"flex",flexDirection:"column"}}>
          {/* ── `minWidth:0` N'EST PAS DÉCORATIF (C14) ─────────────────────────
              Un élément de flexbox a `min-width:auto` par défaut : il refuse de
              descendre sous la largeur intrinsèque de son contenu. La mosaïque
              gardait donc sa largeur préférée et poussait la colonne de droite
              (`flex:0 0 320px`) HORS de la fenêtre. Mesuré à 1366×768 en 2T :
              le panneau commençait à x=1380 pour une fenêtre de 1366, et les
              sept lignes d'INFORMATIONS — Stack Hero, Pot, Pot Odds, SPR —
              étaient invisibles, sans même un scroll pour les atteindre (un
              ancêtre en `overflow:hidden` les masquait en silence). */}
          <div ref={gridRef} style={{flex:1,minWidth:0,minHeight:0,display:"flex",flexDirection:"column"}}>
            <div className={`${gridClass}${ntables>1?" mt-zoom-wrap":""}`} style={ntables===1?{flex:1,minHeight:0,padding:0,gap:0,display:"flex",flexDirection:"column"}:{flex:1,minHeight:0}}>
              {Array.from({length:ntables},(_,t)=>{
                const spot=queue[tblIdx(t)];
                /* §16 — AUCUN fallback silencieux : si une table demandée ne peut
                   pas être alimentée, on ne la fait PAS disparaître de la mosaïque
                   (ce qui reviendrait à jouer en 3T alors que 4T a été demandé).
                   On rend une tuile d'erreur explicite + un log exploitable. */
                if(!spot){
                  if(typeof console!=="undefined")console.error(
                    `PF Trainer — table ${t+1}/${ntables} sans spot (index ${tblIdx(t)}, queue ${queue.length}) `+
                    `· type=${trainMode} · mode=${trainerMode} · session=${smode}`);
                  return(
                    <div key={`empty-${t}`} className="mt-slot" style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:8,padding:16,textAlign:"center"}}>
                      <div style={{fontSize:24}}>⚠</div>
                      <div style={{fontFamily:T.brand,fontSize:10,color:T.red,letterSpacing:".1em"}}>TABLE {t+1} — SPOT INDISPONIBLE</div>
                      <div style={{fontFamily:"'Inter',sans-serif",fontSize:9,color:T.text3,lineHeight:1.6,maxWidth:220}}>
                        La génération n'a pas produit assez de spots pour {ntables} tables avec ces filtres.
                        Élargis les filtres (position, format, type de spot) puis relance la session.
                      </div>
                      <button className="btn btns" style={{fontSize:9}} onClick={()=>handleNextTable(t)}>↻ Régénérer cette table</button>
                    </div>
                  );
                }
                /* ── « RÉPONDUE » N'EST PAS « TERMINÉE » (§10) ─────────────────
                   `tableAns[t]` dit qu'une décision a été NOTÉE. En coup complet
                   c'est la première d'une série : le joueur a encore le flop, le
                   turn et la river à jouer sur cette même table. La tuile passait
                   pourtant aussitôt en « terminée » — désaturée, opacité 0.72,
                   pastille ✓ — pendant qu'elle réclamait encore trois décisions.
                   Mesuré en jouant : classes « table-slot-answered » ET
                   « mt-slot-focus » ensemble au flop puis à la river, boutons
                   d'action actifs. C'est le défaut « la table s'éteint après la
                   première street ».
                   Une table n'est terminée que lorsqu'elle n'a plus rien à
                   demander : le coup complet doit être fini, ou ne pas exister. */
                const fhT=fhLive[t];
                /* Avant que le moteur de coup complet ne s'annonce (le vilain
                   réfléchit encore), `fhLive[t]` est vide : s'y fier seul faisait
                   clignoter la tuile en « terminée » entre la réponse préflop et
                   le démarrage du coup. Mesuré : 3 relevés en 4T, au préflop,
                   boutons actifs et pastille ✓ déjà posée.
                   Tant que le moteur ne parle pas, c'est le TYPE DE SESSION qui
                   dit si un coup complet est encore attendu. */
                /* ── « RÉPONDU » N'EST PAS « CLOS », suite (§10) ───────────────
                   Hors coup complet, `tableAns[t]` est noté dès la PREMIÈRE
                   action d'Hero (le score doit l'être), mais une relance du
                   vilain le fait rejouer avant que la main soit close — la
                   tuile ne doit se désaturer qu'à `phase==="done"`, publié par
                   la table via `onTableLive`. Un relevé qui n'a encore rien
                   publié (`tableLive[t]` vide, le temps du premier rendu)
                   reste considéré comme clos : il n'y a alors ni pastille ni
                   bouton à contredire, donc rien à geler. */
                const liveT=tableLive[t];
                const isAns=!!tableAns[t]&&(fhT?!!fhT.done:(!fullSolo&&(!liveT||liveT.phase==="done")));
                /* ── UN SEUL MARQUEUR DE TABLE ACTIVE (§11) ────────────────────
                   « table-slot-active » était posée sur TOUTES les tuiles non
                   terminées — son nom mentait — et leur donnait à chacune un
                   contour bleu de 2 px. Mesuré en 4T : les quatre tuiles avec le
                   même outline rgba(31,139,255,.45), pendant que la table
                   réellement focalisée ne se distinguait plus que par la teinte
                   de sa bordure. Deux mécanismes de focus superposés, dont un
                   qui désigne tout le monde.
                   Reste « mt-slot-focus », qui n en désigne qu une. Les autres
                   tuiles gardent leur retrait minuscule (saturate .9) : elles
                   restent parfaitement lisibles, ce que le §11 exige. */
                const slotCls=ntables>1&&isAns?"table-slot-answered":"";
                const expanded=isMobile&&ntables>1&&expandedT===t;
                const isActiveT=ntables>1&&activeTable===t;
                const enPause=pausedTables[t]||null;
                return(
                  <div key={`${tblIdx(t)}-${t}`}
                    className={`mt-slot${slotCls?" "+slotCls:""}${expanded?" mt-slot-expanded":""}${isActiveT?" mt-slot-focus":""}${enPause?" mt-slot-paused":""}`}
                    style={ntables>1?{display:"flex",flexDirection:"column"}:undefined}
                    onMouseDown={ntables>1&&!isMobile?()=>setActiveTable(t):undefined}
                    onTouchStart={isMobile&&ntables>1?slotTouchStart:undefined}
                    onTouchMove={isMobile&&ntables>1?slotTouchMove:undefined}
                    onTouchEnd={isMobile&&ntables>1?()=>slotTouchEnd(t):undefined}>
                    {/* Le titre TABLE n est passé à la table (prop `titleNode`) :
                        il se peint DANS la barre des streets, plus dans une bande
                        à lui. Cf. le commentaire de `.pf-tw-head`. */}
                    {/* ══ Lot 4 bis — BANDEAU DE PAUSE ══
                       Rendu ici, dans le conteneur de table, parce que c'est le seul
                       point de montage traversé par les TROIS rendus (1T, mosaïque,
                       mobile agrandi) : un bandeau écrit dans l'un des trois aurait
                       manqué les deux autres. Il porte ce dont le joueur a besoin
                       pour décider de continuer — verdict, action optimale, EV
                       perdue, provenance — et rien d'autre. */}
                    {enPause&&(
                      <div className={`pf-pause-bar${enPause.verdictClass==="unevaluated"?" neutre":""}`} role="status" aria-live="polite">
                        <div className="pf-pause-head">
                          <span className="pf-pause-ico" aria-hidden="true">⏸</span>
                          <b>{enPause.verdictClass==="unevaluated"?"Décision non évaluée":"Table en pause"}</b>
                          {ntables>1&&<span className="pf-pause-tbl">Table {t+1}</span>}
                        </div>
                        <div className="pf-pause-body">
                          {enPause.chosen&&<span>Ton action : <b>{enPause.chosen}</b></span>}
                          {/* La pause ne contourne PAS le mode difficile. Solution
                              masquée = ni action optimale, ni EV : sinon le réglage
                              « Pause après » serait devenu la façon de lire la
                              solution qu'on venait justement de cacher. */}
                          {showSol?(<>
                            {enPause.best&&enPause.best!==enPause.chosen&&<span>Optimale : <b className="best">{enPause.best}</b></span>}
                            {/* L'EV perdue n'est affichée QUE si elle a été calculée.
                               `null` veut dire « non calculé », pas « zéro ». */}
                            {enPause.evDiff!=null
                              ?<span>EV : <b className={enPause.evDiff<0?"neg":"pos"}>{enPause.evDiff>0?"+":""}{fmtNum(enPause.evDiff,2)}bb</b></span>
                              :<span className="pf-pause-nc">EV non calculée</span>}
                          </>):(
                            <span className="pf-pause-nc">Solution masquée — révèle-la pour l'action optimale et l'EV.</span>
                          )}
                          {enPause.provenance&&<span className="pf-pause-src">{enPause.provenance==="solver"?"🦈 solveur":enPause.provenance==="chart"?"📊 chart":"≈ heuristique"}</span>}
                        </div>
                        <button className="pf-pause-go" onClick={()=>{vibrate(VIB.tap);resumeTable(t);}} autoFocus>
                          {enPause.fullHand?"▶ Continuer le coup":"▶ Continuer"}
                        </button>
                      </div>
                    )}
                    {/* Bouton fermer (table agrandie) */}
                    {expanded&&<button className="mt-expand-x" onClick={()=>setExpandedT(null)} title="Réduire">✕</button>}
                    {/* Bouton agrandir (mobile multi) */}
                    {isMobile&&ntables>1&&!expanded&&(
                      <button className="mt-expand-btn" onClick={()=>{vibrate(VIB.tap);setExpandedT(t);}} title="Agrandir cette table">⛶</button>
                    )}
                    <SingleTable titleNode={ntables>1?(
                      <div className={`mt-table-title${isActiveT?" active":""}${isAns?" answered":""}`}>
                        <span>TABLE {t+1}</span>
                        {/* §32 — le statut se LIT, il ne se devine pas à la couleur
                            d une bordure. Un coche seul laissait « répondue » et
                            « en attente » à distinguer au vert du cadre. */}
                        {isAns&&<i title="Cette table est terminée">✓</i>}
                        {isActiveT&&!isAns&&<em title="Table active — reçoit les raccourcis F1–F4">●</em>}
                      </div>
                    ):null} spot={spot} unit={unit} numTables={expanded?2:ntables} hasPrimaryNext={!isMobile} showSol={showSol} trainerMode={trainerMode} trainMode={trainMode} platform={platform} onAnswer={(ok,ua)=>handleAns(t,ok,ua)} onTableSettled={()=>handleTableSettled(t)} onNext={()=>handleNextTable(t)} isLast={smode!==999&&results.length>=smode-1} nextBusy={isNextLoading(t)} nextError={nextError} onGoSolver={onGoSolverFn} onFocusToggle={ntables===1&&!sessionActive?toggleSidebar:undefined} focusMode={collapsed} chipTheme={chipTheme} chipColor={chipColor} chipSizeMode={chipSizeMode} onToggleSol={()=>setShowSol(s=>!s)} timerSec={f.timer} field={f.field} coachLevel={f.coachLevel} heroStyle={f.heroStyle||"GTO"} spotIndex={idx} spotTotal={smode===999?queue.length:smode} isActive={ntables===1||activeTable===t} panelTarget={panelEl} heroLayout={f.heroLayout||"hero"} onFhState={st=>setFhLiveFor(t,st)} onTableLive={st=>setTableLiveFor(t,st)} onCfrUpgrade={activeTable===t?()=>setCfrPanelTick(x=>x+1):undefined} paused={pausedTables[t]||null} onResume={()=>resumeTable(t)} onPauseRequest={info=>requestPause(t,spot,info)}/>
                    {/* Pied de table agrandie : réduire / batch suivant */}
                    {expanded&&(()=>{
                      const isLastBatch=idx+ntables>=Math.min(smode===999?queue.length:smode,queue.length);
                      return(
                        <div style={{position:"sticky",bottom:0,display:"flex",gap:8,padding:"10px 6px calc(10px + env(safe-area-inset-bottom,0px))",background:"linear-gradient(180deg,rgba(3,7,18,0),#030712 35%)",zIndex:5,marginTop:8}}>
                          <button className="btn btns" style={{fontSize:11}} onClick={()=>setExpandedT(null)}>⛶ Réduire</button>
                          {/* §1 — MÊME action que partout ailleurs : cette CTA avance
                              LA table agrandie, pas le lot entier. Elle attendait
                              auparavant que TOUTES les tables soient réglées pour
                              les emporter d'un bloc — deux sémantiques d'avance
                              dans la même application. */}
                          {tableAns[t]
                            ?<button className="btn btng" style={{flex:1,fontSize:12}} data-state={isNextLoading(t)?"LOADING":"READY"}
                               disabled={isNextLoading(t)} onClick={()=>handleNextTable(t)}>
                               {isNextLoading(t)?"Chargement...":nextError?"Reessayer":isLastBatch?"Resultats":"Main suivante"}</button>
                            :<span style={{flex:1,alignSelf:"center",textAlign:"center",fontFamily:"'JetBrains Mono',monospace",fontSize:10,color:T.text3}}>{Object.keys(tableAns).length}/{ntables} répondues</span>}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
              {/* Refonte V2 : dock de commandes 1T retiré — fonctions reprises par
                 la barre (Solution/Coach/Arrêter), la table (Focus ⊠) et le
                 panneau V2 (progression + Main suivante). */}
            </div>
          </div>{/* ── fin gridRef (playground) ── */}
          {/* ══ COLONNE DROITE PARTAGÉE — reçoit le VRAI panneau 1T de la table active (portal) ══ */}
          {!isMobile&&(
            <>
              <div className={`pf-mt-panel-toggle${panelHidden?" off":""}`}
                title={panelHidden?"Afficher le panneau d'analyse":"Masquer le panneau d'analyse"}
                onClick={()=>setPanelHidden(v=>!v)}>{panelHidden?"◀":"▶"}</div>
              <div className={`pf-mt-sharedcol${panelHidden?" hidden":""}`} aria-hidden={panelHidden}>{renderMultiPanel()}</div>
            </>
          )}
          </div>
        )}
        {/* Reset zoom (pincement) */}
        {isMobile&&zoomed&&ntables>1&&started&&!done&&(
          <button className="mt-zoom-reset" onClick={resetZoom}>↺ Zoom 100%</button>
        )}
        {/* ══ Barre historique dernières réponses — ESPACE RÉSERVÉ ══
            Elle n'apparaissait qu'à la PREMIÈRE réponse et prenait alors 33 px
            à la rangée de jeu : mesuré, les quatre cadres de table perdaient
            33 px de hauteur d'un coup, en pleine session. Un cadre de table ne
            doit jamais changer de taille parce qu'une main se termine.

            La barre est donc TOUJOURS montée pendant la session, à hauteur
            fixe ; seul son CONTENU est conditionnel. `nowrap` + scroll
            horizontal : même à 8 pastilles sur une fenêtre étroite, elle ne
            peut plus se replier sur deux lignes et regagner de la hauteur. */}
        {started&&!done&&(
          <div style={{flexShrink:0,height:33,boxSizing:"border-box",padding:"5px 14px",
            background:"linear-gradient(90deg,#030D2A,#040B1F)",borderTop:"1px solid #152D6E",
            display:"flex",alignItems:"center",gap:6,flexWrap:"nowrap",
            overflowX:"auto",overflowY:"hidden"}}>
            {/* La bande reste VISIBLE (elle héberge désormais le raccourci de
                lot) ; c'est le contenu d'historique qui s'efface tant qu'il n'y
                a rien à montrer. La hauteur, elle, n'a jamais bougé. */}
            <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8.5,color:T.text4,marginRight:2,flexShrink:0,visibility:results.length>0?"visible":"hidden"}}>Historique :</span>
            <div style={{display:"flex",gap:3,alignItems:"center",visibility:results.length>0?"visible":"hidden"}}>
              {results.slice(-8).map((r,i)=>{
                const approxFreq=r.spot?.freq?.[r.spot?.acts?.[r.ua]?.id]||0;
                const isApprox=!r.correct&&approxFreq>=20;
                const bg=r.correct?"rgba(16,216,122,.15)":isApprox?"rgba(255,194,71,.12)":"rgba(255,69,96,.1)";
                const brd=r.correct?T.green:isApprox?T.amber:T.red;
                const ico=r.correct?"✓":isApprox?"~":"✗";
                return(
                  <div key={i} title={r.spot?.desc||r.spot?.cat||""} style={{
                    width:22,height:22,borderRadius:"50%",flexShrink:0,
                    background:bg,border:`1.5px solid ${brd}`,
                    display:"flex",alignItems:"center",justifyContent:"center",
                    fontSize:10,color:brd,fontWeight:700,cursor:"default",
                    boxShadow:`0 0 6px ${brd}40`,
                  }}>{ico}</div>
                );
              })}
            </div>
            <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:10}}>
              {/* ── RACCOURCI DE LOT — RAPATRIÉ ICI (workspace §6) ────────────
                  Il occupait sa PROPRE bande de 34 px, juste sous celle-ci. Deux
                  bandes à hauteur fixe l'une sur l'autre, vides la plupart du
                  temps, pour 67 px pris à la rangée de jeu — soit 33 px par
                  rangée en 3T/4T, et autant de feutre en moins sur CHAQUE table.
                  Il vit maintenant dans la bande d'historique, à droite. Sa
                  garantie d'origine tient : la bande est montée en permanence et
                  à hauteur fixe, son apparition ne décale donc rien (§17). */}
              {ntables>1&&allSettled&&(()=>{
                const isLastBatch=idx+ntables>=Math.min(smode===999?queue.length:smode,queue.length);
                const busy=!!nextLoading.all;
                return(
                  <button className="btn btns" data-state={busy?"LOADING":"READY"}
                    disabled={busy} onClick={()=>nextHand({all:true})}
                    title={`Charge une nouvelle main sur les ${ntables} tables d'un coup`}
                    style={{fontSize:9.5,padding:"3px 10px",opacity:busy?.6:.9,flexShrink:0}}>
                    {busy?"Chargement..."
                      :nextError?"Reessayer"
                      :isLastBatch?"⏭ Voir les resultats"
                      :`⏭ Avancer les ${ntables} tables`}
                  </button>
                );
              })()}
              <span style={{fontFamily:"'JetBrains Mono',monospace",fontSize:8.5,color:T.text3,flexShrink:0}}>
                <span style={{color:T.green}}>{sc}✓</span>
                <span style={{color:T.text4,margin:"0 3px"}}>·</span>
                <span style={{color:T.red}}>{st-sc-approx}✗</span>
                <span style={{color:T.text4,margin:"0 3px"}}>·</span>
                <span style={{color:T.cyan}}>{pct}%</span>
              </span>
            </div>
          </div>
        )}
        {/* ── LIGNE INFOS DU SPOT (mobile 1T) — SOUS l'historique (§6/7), pleine largeur ── */}
        {isMobile&&ntables===1&&started&&!done&&activeSpot&&(()=>{
          const s=activeSpot;
          /* ── LA BARRE MOBILE LIT LA TABLE, PAS LE SPOT D'OUVERTURE (C2) ──
             Troisième endroit — après la plaque de siège et le panneau — où le
             tapis affiché était `spot.stack`, la PROFONDEUR de départ, et le
             SPR son quotient par le pot. Mesuré au navigateur : barre « 73bb ·
             SPR 5.6 » pendant que la table peignait un tapis effectif de 65bb
             et un SPR réel de 5.0. La table publie son ledger via `onTableLive`
             (tapis restant, tapis effectif, SPR, cotes) : on le lit. */
          const liveM=tableLive[activeTable]||null;
          const potN=liveM&&liveM.pot!=null?liveM.pot:(parseFloat(s.pot)||0);
          const stackN=liveM&&liveM.heroStack!=null?liveM.heroStack:(parseFloat(s.stack)||100);
          const effM=liveM&&liveM.effectiveStack!=null?liveM.effectiveStack:stackN;
          const sprV=liveM&&liveM.spr!=null?fmtNum(liveM.spr,1):fmtSpr(effM,potN);
          const toCall=liveM&&liveM.toCall!=null?liveM.toCall:(Number(s.toCall)||0);
          const oddsV=liveM&&liveM.potOdds!=null?`${liveM.potOdds}%`
            :(toCall>0?Math.round(toCall/(toCall+potN)*100)+"%":null);
          const diffLbl=s.diff===1?"Débutant":s.diff===2?"Intermédiaire":s.diff===3?"Avancé":s.diff===4?"Expert":"Intermédiaire";
          const diffC=s.diff===1?"#00E889":s.diff===2?"#FFC247":s.diff===3?"#FF7A45":s.diff===4?"#B85CFF":"#FFC247";
          return(
            <div className="pf-spot-info-bottom">
              <span className="hud-chip">📍 {s.hpos}</span>
              <span className="hud-chip" title="Tapis restant d'Hero">📊 {fmtNum(stackN,1)}bb</span>
              <span className="hud-chip" title="Le plus court tapis encore actif">⚖ {fmtNum(effM,1)}bb</span>
              <span className="hud-chip">SPR {sprV}</span>
              {oddsV&&<span className="hud-chip">Odds {oddsV}</span>}
              <span className="hud-chip" style={{color:"#9B5CFF",borderColor:"rgba(155,92,255,.28)",background:"rgba(155,92,255,.08)"}}>🃏 {s.fmt}</span>
              <span className="hud-chip" style={{color:trainerMode==="gto"?"#34D8FF":"#FF8A3D",borderColor:trainerMode==="gto"?"rgba(52,216,255,.28)":"rgba(255,138,61,.28)",background:trainerMode==="gto"?"rgba(52,216,255,.08)":"rgba(255,138,61,.08)"}}>{trainerMode==="gto"?"GTO":PLATFORM_PROFILES[platform]?.flag||"🦈"}</span>
              <span className="hud-chip" style={{gap:5}}><span style={{width:6,height:6,borderRadius:"50%",background:diffC,flexShrink:0,display:"inline-block"}}/>{diffLbl}</span>
            </div>
          );
        })()}
        {/* ══ RACCOURCI DE LOT — DÉMÉNAGÉ DANS LA BANDE D'HISTORIQUE ══
            Il avait ici sa propre bande de 34 px, à hauteur fixe pour ne pas
            décaler la grille. La garantie était bonne, le prix ne l'était pas :
            deux bandes réservées empilées coûtaient 67 px à la rangée de jeu,
            soit 33 px par rangée en 3T/4T — et autant de feutre en moins sur
            chaque table. Le bouton vit maintenant à droite de l'historique, qui
            était déjà monté en permanence et à hauteur fixe : même garantie
            contre le décalage, une bande au lieu de deux. */}
      </div>
      </div>{/* end flex:1 row wrapper */}

      {/* ══ ZONE 4 MOBILE : BOTTOM SHEET — Vilain · Stats · Notes · Historique ══ */}
      {isMobile&&sheetTab&&started&&!done&&(
        <>
          <div className="pf-sheet-backdrop" onClick={()=>setSheetTab(null)}/>
          <div className="pf-sheet" ref={sheetRef}>
            {/* Poignée — swipe vers le bas pour fermer */}
            <div className="pf-sheet-handle" onTouchStart={shStart} onTouchMove={shMove} onTouchEnd={shEnd}>
              <div className="pf-sheet-grip"/>
            </div>
            <div className="pf-sheet-tabs">
              {[["villain","🎭 Vilain"],["stats","📊 Stats"],["notes","📝 Notes"],["history","🕘 Histo."]].map(([id,l])=>(
                <button key={id} className={`pf-sheet-tab${sheetTab===id?" on":""}`} onClick={()=>{vibrate(VIB.tap);setSheetTab(id);}}>{l}</button>
              ))}
            </div>
            <div className="pf-sheet-body">

              {/* ── PROFIL VILAIN IA PREMIUM ── */}
              {sheetTab==="villain"&&(()=>{
                const vp=curSpot?VILLAIN_PROFILES[curSpot.vtype]:null;
                if(!vp)return <div style={{textAlign:"center",color:T.text3,fontFamily:T.stats,fontSize:11,padding:30}}>Aucun vilain sur ce spot</div>;
                const aggLbl=vp.agg>=4?"très agressif":vp.agg>=2.5?"agressif":vp.agg>=1.5?"équilibré":"passif";
                return(
                  <div className="pf-vil-card" style={{borderColor:vp.col+"44"}}>
                    <div className="pf-vil-head">
                      <div className="pf-vil-ava" style={{background:`${vp.col}16`,borderColor:vp.col+"66",boxShadow:`0 0 18px ${vp.col}33`}}>🤖</div>
                      <div style={{minWidth:0}}>
                        <div className="pf-vil-type" style={{color:vp.col}}>{curSpot.vtype} <span style={{fontSize:11,fontWeight:700,color:"#9FB0CC"}}>· {aggLbl}</span></div>
                        <div className="pf-vil-sub">{curSpot.vpos} · {vp.desc}</div>
                      </div>
                    </div>
                    <div className="pf-vil-stats">
                      {[["VPIP",vp.vpip+"%","#34D8FF"],["PFR",vp.pfr+"%","#10D87A"],["AGG",vp.agg,"#FF8A3D"],["3-BET",vp["3bet"]+"%","#9B5CFF"],["FOLD CBET",vp.foldToCbet+"%","#FFC247"],["BLUFF",vp.bluffFreq+"%","#FF4560"]].map(([l,v,c])=>(
                        <div key={l} className="pf-vil-stat">
                          <span className="v" style={{color:c}}>{v}</span>
                          <span className="l">{l}</span>
                        </div>
                      ))}
                    </div>
                    <div className="pf-vil-block" style={{background:"rgba(255,69,96,.06)",borderColor:"rgba(255,69,96,.25)"}}>
                      <div className="t" style={{color:"#FF4560"}}>🔴 LEAK PRINCIPAL</div>
                      <div className="b">{vp.leaks?.[0]||"Aucun leak majeur identifié"}</div>
                      {vp.leaks?.length>1&&<div className="b" style={{fontSize:9.5,color:"#8FA2C4",marginTop:4}}>{vp.leaks.slice(1).map(l=>`• ${l}`).join("  ")}</div>}
                    </div>
                    <div className="pf-vil-block" style={{background:"rgba(16,216,122,.06)",borderColor:"rgba(16,216,122,.25)"}}>
                      <div className="t" style={{color:"#10D87A"}}>🎯 ADAPTATION RECOMMANDÉE</div>
                      <div className="b">{vp.exploitTip}</div>
                    </div>
                    {vp.gtoDeviation&&(
                      <div className="pf-vil-block" style={{background:"rgba(52,216,255,.05)",borderColor:"rgba(52,216,255,.2)",marginBottom:0}}>
                        <div className="t" style={{color:"#34D8FF"}}>📐 DÉVIATION VS GTO</div>
                        <div className="b" style={{fontSize:10.5}}>{vp.gtoDeviation}</div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ── STATS TEMPS RÉEL + HEATMAP D'ERREURS ── */}
              {sheetTab==="stats"&&(()=>{
                const heat=p=>p>=75?["rgba(16,216,122,.08)","rgba(16,216,122,.35)","#10D87A"]:p>=50?["rgba(255,194,71,.08)","rgba(255,194,71,.35)","#FFC247"]:["rgba(255,69,96,.08)","rgba(255,69,96,.4)","#FF4560"];
                const catMap={};
                results.forEach(r=>{const c=r.spot?.cat||"Autre";if(!catMap[c])catMap[c]={ok:0,tot:0};catMap[c].tot++;if(r.correct)catMap[c].ok++;});
                const cats=Object.entries(catMap).map(([c,v])=>({c,pct:Math.round(v.ok/v.tot*100),n:v.tot})).sort((a,b)=>a.pct-b.pct);
                const posMap={};
                results.forEach(r=>{const p=r.spot?.hpos;if(!p)return;if(!posMap[p])posMap[p]={ok:0,tot:0};posMap[p].tot++;if(r.correct)posMap[p].ok++;});
                const poss=Object.entries(posMap).map(([p,v])=>({c:p,pct:Math.round(v.ok/v.tot*100),n:v.tot}));
                const evDelta=results.reduce((s,r)=>{
                  const best=r.spot.ev[r.spot.acts[r.spot.ok]?.id]||0;
                  const chosen=r.spot.ev[r.spot.acts[r.ua]?.id]||0;
                  return s+(chosen-best);
                },0);
                return(
                  <>
                    <div className="statg" style={{marginBottom:12}}>
                      <div className="statbox"><div className="statv" style={{color:T.green}}>{sc}</div><div className="statl">Corrects</div></div>
                      <div className="statbox"><div className="statv" style={{color:T.accent}}>{approx}</div><div className="statl">Approx.</div></div>
                      <div className="statbox"><div className="statv" style={{color:T.red}}>{st-sc-approx}</div><div className="statl">Erreurs</div></div>
                      <div className="statbox"><div className="statv" style={{color:T.cyan}}>{pct}%</div><div className="statl">Précision</div></div>
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:9,padding:"9px 12px",borderRadius:11,marginBottom:14,background:evDelta>=0?"rgba(16,216,122,.07)":"rgba(255,69,96,.06)",border:`1px solid ${evDelta>=0?"rgba(16,216,122,.25)":"rgba(255,69,96,.22)"}`}}>
                      <span style={{fontSize:16}}>{evDelta>=0?"💰":"📉"}</span>
                      <span style={{fontFamily:T.stats,fontSize:9,color:T.text4,fontWeight:700,letterSpacing:".06em"}}>EV VS OPTIMAL</span>
                      <span style={{marginLeft:"auto",fontFamily:T.mono,fontSize:14,fontWeight:800,color:evDelta>=0?T.green:T.red}}>{evDelta>=0?"+":""}{fmtNum(evDelta,2)} bb</span>
                    </div>
                    <div className="pf-sol-sec-title" style={{color:"#FF8A3D",margin:"0 0 8px"}}>🔥 HEATMAP — PRÉCISION PAR CATÉGORIE</div>
                    {cats.length===0
                      ?<div style={{textAlign:"center",color:T.text4,fontFamily:T.stats,fontSize:10,padding:"14px 0 18px"}}>Réponds à quelques spots pour voir ta heatmap</div>
                      :<div className="pf-heat-grid" style={{marginBottom:14}}>
                        {cats.map(({c,pct:p,n})=>{const[bg,bd,col]=heat(p);return(
                          <div key={c} className="pf-heat-cell" style={{background:bg,borderColor:bd}}>
                            <span className="c" style={{color:col}}>{c}</span>
                            <span className="p" style={{color:col}}>{p}%</span>
                            <span className="n">{n} spot{n>1?"s":""}</span>
                          </div>
                        );})}
                      </div>}
                    {poss.length>0&&(
                      <>
                        <div className="pf-sol-sec-title" style={{color:"#9B5CFF",margin:"0 0 8px"}}>📍 PAR POSITION</div>
                        <div className="pf-heat-grid">
                          {poss.map(({c,pct:p,n})=>{const[bg,bd,col]=heat(p);return(
                            <div key={c} className="pf-heat-cell" style={{background:bg,borderColor:bd}}>
                              <span className="c" style={{color:col}}>{c}</span>
                              <span className="p" style={{color:col}}>{p}%</span>
                              <span className="n">{n} spot{n>1?"s":""}</span>
                            </div>
                          );})}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}

              {/* ── NOTES PAR SPOT ── */}
              {sheetTab==="notes"&&(
                <>
                  <div style={{fontFamily:T.stats,fontSize:10,color:T.text3,marginBottom:8,lineHeight:1.5}}>
                    📝 Note personnelle pour ce spot — sauvegardée automatiquement et réaffichée quand tu retombes dessus.
                  </div>
                  {curSpot&&(
                    <div style={{padding:"7px 10px",borderRadius:9,background:"#071B44",border:"1px solid #152D6E",marginBottom:9,fontFamily:T.stats,fontSize:10,color:T.text2}}>
                      {curSpot.desc}
                    </div>
                  )}
                  <textarea
                    key={curSpot?.id||"none"}
                    className="pf-notes-ta"
                    placeholder="Ex : j'oublie toujours de 3-bet ici avec les suited connectors…"
                    defaultValue={curSpot?loadNote(curSpot.id):""}
                    onChange={e=>curSpot&&saveNote(curSpot.id,e.target.value)}
                  />
                  <div style={{fontFamily:T.stats,fontSize:8.5,color:T.text4,marginTop:6}}>💾 Sauvegarde automatique à la frappe</div>
                </>
              )}

              {/* ── HISTORIQUE DE LA SESSION ── */}
              {sheetTab==="history"&&(
                results.length===0
                  ?<div style={{textAlign:"center",color:T.text3,fontFamily:T.stats,fontSize:11,padding:30}}>Aucune réponse pour l'instant</div>
                  :<div style={{display:"flex",flexDirection:"column",gap:6}}>
                    {[...results].reverse().map((r,i)=>{
                      const approxFreq=r.spot?.freq?.[r.spot?.acts?.[r.ua]?.id]||0;
                      const isApprox=!r.correct&&approxFreq>=20;
                      const col=r.correct?T.green:isApprox?T.amber:T.red;
                      const ico=r.correct?"✓":isApprox?"~":"✗";
                      const bestEv=r.spot.ev[r.spot.acts[r.spot.ok]?.id]||0;
                      const myEv=r.spot.ev[r.spot.acts[r.ua]?.id]||0;
                      const d=myEv-bestEv;
                      return(
                        <div key={i} style={{display:"flex",alignItems:"center",gap:9,padding:"9px 11px",borderRadius:11,background:`${col}08`,border:`1px solid ${col}26`}}>
                          <div style={{width:26,height:26,borderRadius:"50%",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,color:col,background:`${col}14`,border:`1.5px solid ${col}55`}}>{ico}</div>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontFamily:T.stats,fontSize:10.5,fontWeight:700,color:T.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                              <span style={{color:T.text4,fontFamily:T.mono,fontSize:9}}>#{(r.qi??0)+1}</span> {r.spot.desc}
                            </div>
                            <div style={{fontFamily:T.stats,fontSize:9,color:T.text3}}>
                              Joué : <strong style={{color:col}}>{r.spot.acts[r.ua]?.l}</strong>
                              {!r.correct&&<> · GTO : <strong style={{color:T.green}}>{r.spot.acts[r.spot.ok]?.l}</strong></>}
                              {r.spot.diff>=3&&<span style={{color:T.gold}}> ★</span>}
                            </div>
                          </div>
                          <span style={{fontFamily:T.mono,fontSize:9.5,fontWeight:700,color:d>=0?T.green:T.red,flexShrink:0}}>{d>=0?"+":""}{d.toFixed(2)}</span>
                        </div>
                      );
                    })}
                  </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ── Sortie du mode focus ── */}
      {isMobile&&mobFocus&&started&&!done&&(
        <button className="pf-focus-exit" onClick={()=>{vibrate(VIB.tap);setMobFocus(false);}} title="Quitter le mode focus">⛶</button>
      )}
    </div>
  );
}


// Escalier d'une trémie : volées (droites) séparées par des paliers ou des tournants à marches balancées.
// On le décrit du bas vers le haut ; sa position se déduit du côté de la trémie où l'on arrive à l'étage (ou au sol, pour une cave).
//
//   escalier = {
//     present: true | false | null,
//     largeur: emmarchement (cm),
//     cote: indice du côté de la trémie où arrive le haut de l'escalier,
//     decalage: décalage (cm) de l'axe de l'escalier par rapport au milieu de ce côté (+ vers la fin du côté),
//     jonctions: [{ type: 'palier' | 'balance', angle: 0 | 90 | 180, sens: null | 'gauche' | 'droite' (en montant ; non choisi = dessiné à gauche), profondeur }],
//     volees: [{ marches, longueur }]            // toujours jonctions.length + 1 volées (une volée peut avoir 0 marche)
//   }
import { polygoneTremie } from './tremie.js';

const D2R = Math.PI / 180;
const r2 = (n) => Math.round(n * 100) / 100;

export const nouvelEscalier = () => ({ present: null, largeur: null, cote: null, decalage: 0, jonctions: [], volees: [{ marches: null, longueur: null }] });

export const GIRON_DEFAUT = 25; // cm
export const LARGEUR_DEFAUT = 90; // cm
export const MARCHES_DEFAUT = 8;

/** Garde exactement n jonctions (et n + 1 volées). */
export function ajusterJonctions(esc, n) {
  while (esc.jonctions.length < n) esc.jonctions.push({ type: 'palier', angle: 90, sens: null, profondeur: null });
  esc.jonctions.length = n;
  while (esc.volees.length < n + 1) esc.volees.push({ marches: null, longueur: null });
  esc.volees.length = n + 1;
}

/** Plus grande hauteur de mur de la pièce (cm). */
export function hauteurMax(room) {
  const n = room.piece.murs.length;
  let h = 0;
  for (let i = 0; i < n; i++) {
    const m = room.hauteurs && room.hauteurs[i];
    if (m && m.constante === false) for (const p of m.points || []) h = Math.max(h, p.h || 0);
    else h = Math.max(h, m && m.valeur > 0 ? m.valeur : 250);
  }
  return h || 250;
}

/** Hauteur à franchir : de ce niveau à l'autre (hauteur sous plafond + épaisseur du plancher). hautCave : hauteur sous plafond de la cave, si elle est mesurée. */
export function hauteurAFranchir(room, tr, hautCave) {
  const ep = tr.plancher > 0 ? tr.plancher : 25;
  return (tr.sens === 'sol' ? (hautCave > 0 ? hautCave : 250) : hauteurMax(room)) + ep;
}

const rotG = (v) => ({ x: v.y, y: -v.x }); // tourne à gauche (vu du dessus, écran y vers le bas)
const rotD = (v) => ({ x: -v.y, y: v.x });
const plus = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });

/** Valeurs de repli pour dessiner un escalier encore incomplet. */
export function valeursEscalier(esc) {
  const W = esc.largeur > 0 ? esc.largeur : LARGEUR_DEFAUT;
  const volees = esc.volees.map((v) => {
    const marches = v.marches >= 0 && v.marches != null ? v.marches : MARCHES_DEFAUT;
    const longueur = v.longueur > 0 ? v.longueur : marches * GIRON_DEFAUT;
    return { marches, longueur };
  });
  const jonctions = esc.jonctions.map((j) => {
    const balance = j.type === 'balance';
    const angle = balance ? 90 : j.angle;
    return { ...j, angle, profondeur: balance ? W : (j.profondeur > 0 ? j.profondeur : (angle === 0 ? W : W)) };
  });
  return { W, volees, jonctions };
}

/**
 * Géométrie de l'escalier dans le repère de la pièce.
 * Renvoie { pieces: [{ type: 'volee'|'palier'|'balance', poly, indice }], marches: [{ poly, z, riser }] (z : hauteur du dessus de la marche, 0 = bas), hauteur, contremarche } ou null.
 */
export function geometrieEscalier(room, tr, esc, H) {
  if (!esc || !esc.present || esc.cote == null) return null;
  const poly = polygoneTremie(room, tr);
  if (!poly || esc.cote >= poly.length) return null;
  const n = poly.length;
  const a = poly[esc.cote], b = poly[(esc.cote + 1) % n];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const c = { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
  let nOut = { x: u.y, y: -u.x };
  if ((((a.x + b.x) / 2) - c.x) * nOut.x + (((a.y + b.y) / 2) - c.y) * nOut.y < 0) nOut = { x: -nOut.x, y: -nOut.y };
  const milieu = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const milieuTop = plus(milieu, u, esc.decalage || 0);
  return coeur(esc, H, milieuTop, nOut);
}

/** Construit l'escalier du haut vers le bas : pos = centre du bord haut de la dernière volée, d = sens de la montée à cet endroit. */
function coeur(esc, H, pos0, d0) {
  const { W, volees, jonctions } = valeursEscalier(esc);
  let pos = pos0, d = d0;
  const pieces = [];
  const perp = (v) => ({ x: -v.y, y: v.x });
  const nv = volees.length;
  // On construit du haut vers le bas.
  for (let k = nv - 1; k >= 0; k--) {
    const v = volees[k], np = perp(d);
    const debut = plus(pos, d, -v.longueur);
    const p = [plus(debut, np, -W / 2), plus(pos, np, -W / 2), plus(pos, np, W / 2), plus(debut, np, W / 2)];
    pieces[2 * k] = { type: 'volee', poly: p, indice: k, debut, fin: pos, d, marches: v.marches, longueur: v.longueur };
    if (k === 0) break;
    const j = jonctions[k - 1];
    const sensG = j.sens !== 'droite';
    const rot = sensG ? rotG : rotD, inv = sensG ? rotD : rotG;
    const P = j.profondeur;
    let e, O;
    if (j.angle === 0) { e = d; O = plus(debut, e, -P); }
    else if (j.angle === 180) { e = { x: -d.x, y: -d.y }; const nn = rot(e); O = plus(debut, nn, -W); }
    else { e = inv(d); O = plus(plus(debut, e, -(P - W / 2)), d, -W / 2); O = { x: debut.x - e.x * (P - W / 2) - d.x * (W / 2), y: debut.y - e.y * (P - W / 2) - d.y * (W / 2) }; }
    const nn = rot(e);
    const y0 = -W / 2, y1 = j.angle === 180 ? 3 * W / 2 : W / 2;
    const P4 = [[0, y0], [P, y0], [P, y1], [0, y1]].map(([x, y]) => ({ x: O.x + e.x * x + nn.x * y, y: O.y + e.y * x + nn.y * y }));
    pieces[2 * k - 1] = { type: j.type === 'balance' ? 'balance' : 'palier', poly: P4, indice: k - 1, O, e, nn, P, W, angle: j.angle };
    pos = O; d = e;
  }
  // Marches, du bas vers le haut.
  let total = 0;
  for (const p of pieces) total += p.type === 'volee' ? p.marches : p.type === 'balance' ? 3 : 1;
  const contremarche = H > 0 ? H / (total + 1) : 0;
  const marches = [];
  let k0 = 0;
  for (const p of pieces) {
    if (p.type === 'volee') {
      const np = perp(p.d), g = p.marches > 0 ? p.longueur / p.marches : 0;
      for (let i = 1; i <= p.marches; i++) {
        const s0 = plus(p.debut, p.d, g * (i - 1)), s1 = plus(p.debut, p.d, g * i);
        marches.push({ poly: [plus(s0, np, -W / 2), plus(s1, np, -W / 2), plus(s1, np, W / 2), plus(s0, np, W / 2)], z: (k0 + i) * contremarche, riser: [plus(s0, np, -W / 2), plus(s0, np, W / 2)] });
      }
      k0 += p.marches;
    } else if (p.type === 'palier') {
      marches.push({ poly: p.poly, z: (k0 + 1) * contremarche, riser: null });
      k0 += 1;
    } else {
      // marches balancées : trois marches en éventail autour du coin intérieur du tournant
      const { O, e, nn, W: w } = p;
      const X = (x, y) => ({ x: O.x + e.x * x + nn.x * y, y: O.y + e.y * x + nn.y * y });
      const Q = X(0, w / 2), B0 = X(0, -w / 2), B1 = X(w * Math.tan(30 * D2R), -w / 2), C = X(w, -w / 2), B2 = X(w, -w / 2 + w * (1 - 1 / Math.tan(60 * D2R))), B3 = X(w, w / 2);
      const m3 = [[Q, B0, B1], [Q, B1, C, B2], [Q, B2, B3]];
      m3.forEach((poly3, i) => marches.push({ poly: poly3, z: (k0 + i + 1) * contremarche, riser: null }));
      k0 += 3;
    }
  }
  return { pieces: pieces.map((p) => ({ type: p.type, poly: p.poly, indice: p.indice, d: p.d, debut: p.debut, fin: p.fin })), marches, hauteur: H, contremarche: r2(contremarche), nbMarches: total, largeur: W, haut: { centre: pos0, direction: d0 } };
}

/**
 * L'escalier tout seul, hors de la pièce, dans le sens de la montée : le bas en bas du dessin, la première volée montant vers le haut de l'écran.
 * Même forme que geometrieEscalier (repère : y vers le bas, origine au centre du début de la première volée).
 */
export function geometrieSeule(esc, H) {
  if (!esc || !esc.present) return null;
  const g = coeur(esc, H, { x: 0, y: 0 }, { x: 0, y: -1 });
  const d0 = g.pieces[0].d, o = g.pieces[0].debut;
  // rotation qui amène la direction de la première volée vers le haut de l'écran
  const a = Math.atan2(-1, 0) - Math.atan2(d0.y, d0.x), ca = Math.cos(a), sa = Math.sin(a);
  const R = (p) => ({ x: ca * (p.x - o.x) - sa * (p.y - o.y), y: sa * (p.x - o.x) + ca * (p.y - o.y) });
  return {
    ...g,
    pieces: g.pieces.map((p) => ({ ...p, d: p.d ? { x: ca * p.d.x - sa * p.d.y, y: sa * p.d.x + ca * p.d.y } : undefined, poly: p.poly.map(R), debut: p.debut ? R(p.debut) : undefined, fin: p.fin ? R(p.fin) : undefined })),
    marches: g.marches.map((m) => ({ ...m, poly: m.poly.map(R), riser: m.riser ? m.riser.map(R) : null })),
    haut: { centre: R(g.haut.centre), direction: { x: ca * g.haut.direction.x - sa * g.haut.direction.y, y: sa * g.haut.direction.x + ca * g.haut.direction.y } },
  };
}

/** Résumé en une ligne (pour les listes). */
export function texteEscalier(esc) {
  if (!esc || !esc.present) return 'aucun escalier';
  const nj = esc.jonctions.length;
  if (!nj) return 'escalier droit';
  const tour = esc.jonctions.filter((j) => j.angle > 0).length;
  const types = esc.jonctions.map((j) => (j.type === 'balance' ? 'marches balancées' : 'palier')).join(' + ');
  const angles = esc.jonctions.map((j) => (j.angle === 0 ? 'droit' : `${j.angle}° ${j.sens || 'sens à préciser'}`)).join(', ');
  return `${nj} ${nj > 1 ? 'tournants / paliers' : 'tournant / palier'} (${types} ; ${angles})${tour ? '' : ''}`;
}

/**
 * Place de l'escalier par rapport à la trémie, dans le repère du côté d'arrivée (u le long du côté, v vers l'extérieur ; origine au milieu du côté).
 * Renvoie { u: [min, max] de l'escalier, tr: { u: [min, max], v: [min, max] } de la trémie, debord: { debut, fin, fond } en cm (≥ 0), entre: boolean }
 * ou null si l'escalier n'est pas dessinable.
 */
export function emprise(room, tr, esc) {
  const g = geometrieEscalier(room, tr, esc, 0);
  const poly = polygoneTremie(room, tr);
  if (!g || !poly) return null;
  const n = poly.length, a = poly[esc.cote], b = poly[(esc.cote + 1) % n];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const v = g.haut.direction;
  const O = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const U = (p) => (p.x - O.x) * u.x + (p.y - O.y) * u.y, V = (p) => (p.x - O.x) * v.x + (p.y - O.y) * v.y;
  const ext = (pts, f) => [Math.min(...pts.map(f)), Math.max(...pts.map(f))];
  const pts = g.pieces.flatMap((p) => p.poly);
  const eu = ext(pts, U), ev = ext(pts, V);
  const tu = ext(poly, U), tv = ext(poly, V);
  const debord = { debut: Math.max(0, tu[0] - eu[0]), fin: Math.max(0, eu[1] - tu[1]), fond: Math.max(0, tv[0] - ev[0]) };
  return { u: eu, v: ev, tr: { u: tu, v: tv }, debord, entre: debord.debut < 1 && debord.fin < 1 && debord.fond < 1 };
}

/** Volées dont la longueur n'est pas mesurée (ou seulement estimée) : on peut la déduire de la trémie. */
export const voleesLibres = (esc) => esc.volees.map((v, k) => (v.marches > 0 && (!(v.longueur > 0) || v.estime) ? k : -1)).filter((k) => k >= 0);

/**
 * Règle la longueur des volées non mesurées pour que l'escalier tienne exactement dans la trémie (même giron pour toutes),
 * puis le centre le long du côté d'arrivée. Modifie esc. Renvoie { change, giron, entre } ou { change: false }.
 */
export function ajusterALaTremie(room, tr, esc) {
  const libres = voleesLibres(esc);
  if (!libres.length || esc.cote == null) return { change: false };
  const avec = (g) => {
    const e = JSON.parse(JSON.stringify(esc));
    for (const k of libres) { e.volees[k].longueur = Math.round(e.volees[k].marches * g * 10) / 10; e.volees[k].estime = true; }
    return e;
  };
  const larg = (g) => { const em = emprise(room, tr, avec(g)); return em ? em.u[1] - em.u[0] : null; };
  const em0 = emprise(room, tr, avec(25));
  if (!em0) return { change: false };
  const cible = em0.tr.u[1] - em0.tr.u[0];
  const lo = 12, hi = 40, wlo = larg(lo), whi = larg(hi);
  if (wlo == null || whi == null || Math.abs(whi - wlo) < 0.5) return { change: false }; // la longueur de ces volées ne joue pas sur ce côté
  let g;
  if (wlo >= cible) g = lo; else if (whi <= cible) g = hi;
  else { let a = lo, b = hi; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (larg(m) < cible) a = m; else b = m; } g = (a + b) / 2; }
  g = Math.round(g * 10) / 10;
  for (const k of libres) { esc.volees[k].longueur = Math.round(esc.volees[k].marches * g * 10) / 10; esc.volees[k].estime = true; }
  const em = emprise(room, tr, esc);
  esc.decalage = Math.round(((esc.decalage || 0) + (em.tr.u[0] + em.tr.u[1]) / 2 - (em.u[0] + em.u[1]) / 2) * 10) / 10;
  return { change: true, giron: g, entre: emprise(room, tr, esc).entre };
}

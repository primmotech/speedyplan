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
  const { W, volees, jonctions } = valeursEscalier(esc);
  const n = poly.length;
  const a = poly[esc.cote], b = poly[(esc.cote + 1) % n];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const c = { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
  let nOut = { x: u.y, y: -u.x };
  if ((((a.x + b.x) / 2) - c.x) * nOut.x + (((a.y + b.y) / 2) - c.y) * nOut.y < 0) nOut = { x: -nOut.x, y: -nOut.y };
  const milieu = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let pos = plus(milieu, u, esc.decalage || 0); // centre du bord haut de la dernière volée
  let d = nOut;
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
  return { pieces: pieces.map((p) => ({ type: p.type, poly: p.poly, indice: p.indice })), marches, hauteur: H, contremarche: r2(contremarche), nbMarches: total, largeur: W, haut: { centre: plus(milieu, u, esc.decalage || 0), direction: nOut } };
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

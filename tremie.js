// Trémies : ouverture dans le plafond (escalier vers l'étage) ou dans le sol (escalier vers la cave).
// Une trémie se mesure comme le contour d'une pièce (murs + angles) et se situe par rapport à la pièce :
// on choisit un coin entre deux murs, puis les deux distances entre ce coin (ses deux murs) et le premier coin de la trémie.
// À l'étage on fait l'inverse : on part du coin de la trémie pour situer le coin de départ des mesures.
// Fonctions pures, sans accès au navigateur.
import { analyser, sommets } from './geometry.js';

const D2R = Math.PI / 180;
const tourne = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
const unite = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };

export const nouvelleTremie = (sens) => ({
  sens, // 'plafond' (escalier vers l'étage) ou 'sol' (escalier vers la cave)
  coin: null, d1: null, d2: null, angle: 0, plancher: null,
  contour: { murs: [], ferme: false, angleA: 90 },
});

/** Sommets du contour intérieur de la pièce (repère de la pièce). */
export function ptsPiece(room) {
  const n = room.piece.murs.length;
  return analyser(room.piece.murs, true).pts.slice(0, n);
}

/** Résout n1·w = d1 et n2·w = d2. */
function resoudre(n1, n2, d1, d2) {
  const det = n1.x * n2.y - n1.y * n2.x;
  if (Math.abs(det) < 1e-6) return null;
  return { x: (d1 * n2.y - n1.y * d2) / det, y: (n1.x * d2 - d1 * n2.x) / det };
}

/** Repère du coin c (début du mur c, fin du mur c−1) : directions et normales intérieures des deux murs. */
export function repereCoin(room, c) {
  const P = ptsPiece(room), n = P.length;
  const C = P[c], suivant = P[(c + 1) % n], avant = P[(c + n - 1) % n];
  const uc = unite({ x: suivant.x - C.x, y: suivant.y - C.y });
  const up = unite({ x: C.x - avant.x, y: C.y - avant.y });
  return { C, uc, up, nc: { x: -uc.y, y: uc.x }, np: { x: -up.y, y: up.x } };
}

/** Premier coin de la trémie dans le repère de la pièce, et cap de son premier côté. null si incomplet. */
export function origineTremie(room, tr) {
  if (!room.piece.ferme || tr.coin == null || !(tr.d1 >= 0) || !(tr.d2 >= 0) || tr.d1 == null || tr.d2 == null) return null;
  const { C, uc, nc, np } = repereCoin(room, tr.coin);
  const w = resoudre(nc, np, tr.d1, tr.d2) || { x: nc.x * tr.d1 + uc.x * tr.d2, y: nc.y * tr.d1 + uc.y * tr.d2 };
  return { T0: { x: C.x + w.x, y: C.y + w.y }, cap: Math.atan2(uc.y, uc.x) + (tr.angle || 0) * D2R, C, nc, np, uc };
}

/** Contour de la trémie (repère de la trémie : 1er coin en (0,0), 1er côté vers +x, corps vers y > 0). */
export function contourLocal(tr) {
  const m = tr.contour.murs;
  if (tr.contour.ferme && m.length >= 3) return analyser(m, true).pts.slice(0, m.length);
  return sommets(m).pts;
}

/** Polygone fermé de la trémie dans le repère de la pièce, ou null. */
export function polygoneTremie(room, tr) {
  const o = origineTremie(room, tr);
  if (!o || !tr.contour.ferme || tr.contour.murs.length < 3) return null;
  return contourLocal(tr).map((p) => { const q = tourne(p, o.cap); return { x: q.x + o.T0.x, y: q.y + o.T0.y }; });
}

/**
 * À l'étage (ou à la cave) : coin de départ A' de la pièce = (0,0), mur 1 vers +x.
 * Le premier coin de la trémie en est à (d1, d2) : distances à ses deux murs (le mur 1 et le dernier mur), comme en bas.
 * Renvoie { v: position du coin de la trémie, cap: cap de son premier côté dans ce repère }.
 */
export function geomEtage(room, lien) {
  if (!room.piece.ferme || room.piece.murs.length < 3) return null;
  const P = ptsPiece(room), n = P.length;
  const ul = unite({ x: P[0].x - P[n - 1].x, y: P[0].y - P[n - 1].y });
  const nl = { x: -ul.y, y: ul.x };
  const d1 = lien.d1 ?? 0, d2 = lien.d2 ?? 0;
  const v = resoudre({ x: 0, y: 1 }, nl, d1, d2) || { x: d2, y: d1 };
  return { v, cap: -(lien.angle || 0) * D2R };
}

/** Polygone de la trémie (liée) dans le repère de la pièce d'étage. */
export function polygoneTremieEtage(room, lien, tr) {
  const g = geomEtage(room, lien);
  if (!g || !tr.contour.ferme || tr.contour.murs.length < 3) return null;
  return contourLocal(tr).map((p) => { const q = tourne(p, g.cap); return { x: q.x + g.v.x, y: q.y + g.v.y }; });
}

/** Référence d'une trémie dans un lien de pièce : 't0', 't1'… */
export const refTremie = (i) => `t${i}`;
export const estRefTremie = (ref) => typeof ref === 'string' && /^t\d+$/.test(ref);
export const indexTremie = (ref) => Number(ref.slice(1));

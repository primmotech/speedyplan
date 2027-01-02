// Assemblage de plusieurs pièces : chaque pièce nouvelle s'attache à une ouverture d'une pièce déjà mesurée.
// Fonctions pures (testables avec Node) + dessin SVG du plan d'ensemble.
import { analyser } from './geometry.js';
import { contourExterieur, listeOuvertures, decalCoin } from './plan.js';
import { geometrieEscalier, hauteurAFranchir, hauteurMax } from './escalier.js';
import { ptsPiece, origineTremie, geomEtage, polygoneTremie, polygoneTremieEtage, refTremie, estRefTremie, indexTremie } from './tremie.js';

const D2R = Math.PI / 180;
const r2 = (n) => Math.round(n * 100) / 100;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = 'font-family="system-ui,sans-serif"';

/** Les pièces, de la première à la pièce en cours de mesure (toujours la dernière). */
export function salles(etat) {
  const courante = {
    piece: etat.piece, entree: etat.entree, ouvertures: etat.ouvertures, nbOuv: etat.nbOuv,
    epaisseurs: etat.epaisseurs, hauteurs: etat.hauteurs, lien: etat.lien || null, nom: etat.nom || '', tremies: etat.tremies || [], marches: etat.marches || [],
  };
  return [...(etat.pieces || []), courante];
}

/** Une pièce vue comme un état complet (pour planSVG, construire…). */
/** Nom d'une pièce : celui qu'on lui a donné, sinon « Pièce n ». */
export const nomSalle = (s, j) => (s && s.nom && s.nom.trim()) || `Pièce ${j + 1}`;

export const vue = (etat, salle) => ({ ...etat, ...salle });

const epMur = (s, i) => {
  const e = s.epaisseurs && s.epaisseurs[i];
  if (e > 0) return e;
  return 0;
};

/** Repère d'un mur de la pièce s : début p, fin q, vecteur u le long du mur, n sortant. */
function repere(s, i) {
  const n = s.piece.murs.length;
  const P = analyser(s.piece.murs, true).pts;
  const p = P[i], q = P[(i + 1) % n];
  const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
  return { p, q, L, u, n: { x: u.y, y: -u.x } };
}

/** Ouverture « ref » d'une pièce : { o, mur } (ref = indice dans la liste des ouvertures, ou 'entree'). */
export function ouvertureDe(s, ref) {
  if (ref === 'entree') return { o: { type: 'porte', mode: 'battante', ...s.entree.porte }, mur: 0 };
  const o = s.ouvertures[ref];
  return o ? { o, mur: o.mur } : null;
}

const COMPOSE = (b, a) => ({ // a puis b
  c: b.c * a.c - b.s * a.s, s: b.s * a.c + b.c * a.s,
  tx: b.c * a.tx - b.s * a.ty + b.tx, ty: b.s * a.tx + b.c * a.ty + b.ty,
});
export const appliquer = (pose, p) => ({ x: pose.c * p.x - pose.s * p.y + pose.tx, y: pose.s * p.x + pose.c * p.y + pose.ty });

/** Position de chaque pièce dans le repère de la pièce 1 (null si le lien est impossible à calculer). */
export function poses(sl) {
  const res = new Array(sl.length).fill(undefined);
  const calc = (j, pile = []) => {
    if (res[j] !== undefined) return res[j];
    res[j] = null; // protège des boucles
    const Y = sl[j], lien = Y.lien;
    if (!lien) return (res[j] = { c: 1, s: 0, tx: 0, ty: 0 }); // la première pièce donne le repère
    if (!sl[lien.de] || !Y.piece.ferme || Y.piece.murs.length < 3) return null;
    const parent = calc(lien.de);
    if (!parent) return null;
    const X = sl[lien.de];
    if (estRefTremie(lien.ouv)) {
      // Étage ou cave : on part du coin de la trémie pour situer le coin de départ de la pièce.
      const tr = (X.tremies || [])[indexTremie(lien.ouv)];
      if (!tr) return null;
      const og = origineTremie(X, tr), ge = geomEtage(Y, lien);
      if (!og || !ge) return null;
      const phi = og.cap + (lien.angle || 0) * D2R, cs = Math.cos(phi), sn = Math.sin(phi);
      const Rv = { x: cs * ge.v.x - sn * ge.v.y, y: sn * ge.v.x + cs * ge.v.y };
      return (res[j] = COMPOSE(parent, { c: cs, s: sn, tx: og.T0.x - Rv.x, ty: og.T0.y - Rv.y }));
    }
    const ov = ouvertureDe(X, lien.ouv);
    if (!ov || X.piece.murs.length < 3) return null;
    const { p, u, n } = repere(X, ov.mur);
    const o = ov.o;
    const dec = lien.decalage || { along: 0, normal: 0 };
    const e = epMur(X, ov.mur) || Y.entree.epaisseurMur || 0;
    const dX = o.distanceCoinGauche - decalCoin(vue({}, X), ov.mur);
    const cX = { x: p.x + u.x * (dX + o.largeur / 2), y: p.y + u.y * (dX + o.largeur / 2) };
    const T = { x: cX.x + n.x * (e + dec.normal) + u.x * dec.along, y: cX.y + n.y * (e + dec.normal) + u.y * dec.along };
    const c = -u.x, s = -u.y; // le mur 1 de Y suit le mur de X en sens inverse
    const pY = Y.entree.porte;
    const cy = { x: (pY.distanceCoinGauche || 0) - decalCoin(vue({}, Y), 0) + (pY.largeur || o.largeur) / 2, y: 0 };
    const t = { x: T.x - (c * cy.x - s * cy.y), y: T.y - (s * cy.x + c * cy.y) };
    return (res[j] = COMPOSE(parent, { c, s, tx: t.x, ty: t.y }));
  };
  sl.forEach((_, j) => calc(j));
  return res.map((r) => r || null);
}

/** Rotation (degrés) de la pièce j par rapport à la première : son plan est dessiné dans l'orientation de départ. */
export function rotationDeg(sl, j) {
  let ang = 0;
  const chaine = [];
  for (let k = j, garde = 0; sl[k] && sl[k].lien && garde < 50; k = sl[k].lien.de, garde++) chaine.unshift(k);
  let courant = 0;
  for (const k of chaine) {
    const lien = sl[k].lien, X = sl[lien.de];
    const ov = X && ouvertureDe(X, lien.ouv);
    if (!ov || X.piece.murs.length < 3 || !X.piece.ferme) return ang * 180 / Math.PI;
    const { u } = repere(X, ov.mur);
    ang = courant + Math.atan2(-u.y, -u.x);
    courant = ang;
  }
  return ang * 180 / Math.PI;
}

/** Étage de chaque pièce : 0 = niveau de départ, +1 par trémie de plafond franchie, −1 par trémie de sol (cave). */
export function etagesSalles(sl) {
  const res = new Array(sl.length).fill(null);
  const calc = (j, garde = 0) => {
    if (res[j] != null) return res[j];
    const l = sl[j] && sl[j].lien;
    if (!l || garde > 50 || !sl[l.de]) return (res[j] = 0);
    let e = calc(l.de, garde + 1);
    if (estRefTremie(l.ouv)) { const t = (sl[l.de].tremies || [])[indexTremie(l.ouv)]; e += t && t.sens === 'sol' ? -1 : 1; }
    return (res[j] = e);
  };
  sl.forEach((_, j) => calc(j));
  return res;
}

/** Contours intérieurs (repère global) de chaque pièce. */
export function polygones(sl, ps) {
  return sl.map((s, j) => {
    if (!ps[j] || !s.piece.ferme || s.piece.murs.length < 3) return null;
    const n = s.piece.murs.length;
    return analyser(s.piece.murs, true).pts.slice(0, n).map((p) => appliquer(ps[j], p));
  });
}

function segCroise(a, b, c, d) {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  const e = 0.002;
  return t > e && t < 1 - e && u > e && u < 1 - e;
}
function dansPoly(p, poly) {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}
function distSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
const franchement = (p, poly) => dansPoly(p, poly) && poly.every((a, i) => distSeg(p, a, poly[(i + 1) % poly.length]) > 2);

/** Deux contours intérieurs se chevauchent-ils ? */
export function seChevauchent(A, B) {
  for (let i = 0; i < A.length; i++) {
    for (let k = 0; k < B.length; k++) {
      if (segCroise(A[i], A[(i + 1) % A.length], B[k], B[(k + 1) % B.length])) return true;
    }
  }
  return A.some((p) => franchement(p, B)) || B.some((p) => franchement(p, A));
}

/** Couples de pièces qui se chevauchent : [[a, b], …] avec a < b. */
export function chevauchements(sl, ps = poses(sl)) {
  const poly = polygones(sl, ps);
  const et = etagesSalles(sl);
  const res = [];
  for (let a = 0; a < sl.length; a++) {
    for (let b = a + 1; b < sl.length; b++) {
      if (et[a] !== et[b]) continue; // des pièces d'étages différents peuvent se superposer
      if (poly[a] && poly[b] && seChevauchent(poly[a], poly[b])) res.push([a, b]);
    }
  }
  return res;
}

/**
 * Correction proposée pour la pièce b : le plus petit décalage (le long du mur partagé, ou en l'éloignant)
 * qui supprime tous ses chevauchements. Renvoie { along, normal } (nouveau décalage total) ou null.
 */
export function corriger(sl, b) {
  const Y = sl[b];
  if (!Y || !Y.lien || estRefTremie(Y.lien.ouv)) return null;
  const X = sl[Y.lien.de];
  const ov = X && ouvertureDe(X, Y.lien.ouv);
  if (!ov) return null;
  const reste = (Y.entree.porte.largeur || ov.o.largeur) / 2 + ov.o.largeur / 2 - 30;
  const base = Y.lien.decalage || { along: 0, normal: 0 };
  const essais = [];
  for (let da = -120; da <= 120; da += 2) {
    for (let dn = -40; dn <= 40; dn += 2) {
      if (Math.abs(base.along + da) > Math.max(reste, 10) || base.normal + dn < 0) continue;
      essais.push({ da, dn, d: Math.hypot(da, dn) });
    }
  }
  essais.sort((p, q) => p.d - q.d);
  for (const { da, dn } of essais) {
    const dec = { along: base.along + da, normal: base.normal + dn };
    const copie = sl.map((s, j) => (j === b ? { ...s, lien: { ...s.lien, decalage: dec } } : s));
    if (!chevauchements(copie).some((c) => c.includes(b))) return { along: r2(dec.along), normal: r2(dec.normal) };
  }
  return null;
}

// ---------- Alignement des murs ----------
export const TOLERANCE_ALIGNEMENT = 1.5; // cm : en dessous on aligne seul, au dessus on signale
const PORTEE_ALIGNEMENT = 20; // cm : au delà, ce sont deux murs différents, pas un défaut d'alignement

/** Un mur d'une pièce dans le repère global, sur sa face intérieure ('int') ou extérieure ('ext'). */
function murGlobal(s, pose, i, face) {
  const n = s.piece.murs.length;
  const P = analyser(s.piece.murs, true).pts.slice(0, n);
  const L = face === 'ext' ? contourExterieur(P, (k) => epMur(s, k)) : P;
  const p = appliquer(pose, L[i]), q = appliquer(pose, L[(i + 1) % n]);
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  return { p, q, u, len, n: { x: u.y, y: -u.x } };
}

/**
 * Épaisseur du mur w de la pièce j pour que sa face extérieure soit à l'aplomb du mur du niveau du dessous qui le porte
 * (face extérieure d'un mur de même sens, ou face intérieure d'un mur qui lui tourne le dos). Saisie « ? ».
 * Renvoie { valeur, avec: [...] } ou { erreur }.
 */
export function epaisseurPourAplomb(sl, j, w) {
  const S = sl[j], ps = poses(sl), et = etagesSalles(sl);
  if (!S || !ps[j] || !S.piece.ferme) return { erreur: 'La pièce doit être fermée pour calculer une épaisseur.' };
  const bas = sl.map((_, k) => k).filter((k) => et[k] === et[j] - 1 && ps[k] && sl[k].piece.ferme);
  if (!bas.length) return { erreur: 'Aucune pièce en dessous : rien sur quoi caler ce mur.' };
  const BI = murGlobal(S, ps[j], w, 'int');
  const mid = { x: (BI.p.x + BI.q.x) / 2, y: (BI.p.y + BI.q.y) / 2 };
  const trouves = [];
  for (const i of bas) {
    for (let wi = 0; wi < sl[i].piece.murs.length; wi++) {
      const AE = murGlobal(sl[i], ps[i], wi, 'ext'), AI = murGlobal(sl[i], ps[i], wi, 'int');
      const dot = AE.u.x * BI.u.x + AE.u.y * BI.u.y;
      if (Math.abs(dot) < 0.999) continue;
      const P = dot > 0 ? AE.p : AI.p; // plan visé : la face extérieure du mur du dessous, ou sa face intérieure s'il tourne le dos
      const e = (P.x - mid.x) * BI.n.x + (P.y - mid.y) * BI.n.y;
      if (!(e >= 5 && e <= 60)) continue;
      const pb = [BI.p, BI.q].map((t) => (t.x - AE.p.x) * AE.u.x + (t.y - AE.p.y) * AE.u.y).sort((x, y) => x - y);
      if (Math.min(AE.len, pb[1]) - Math.max(0, pb[0]) < 10) continue; // ils doivent se recouvrir
      trouves.push({ e, salle: i, mur: wi });
    }
  }
  if (!trouves.length) return { erreur: 'Aucun mur du dessous ne porte celui-ci (à moins de 60 cm).' };
  const vals = trouves.map((t) => t.e).sort((x, y) => x - y);
  if (vals[vals.length - 1] - vals[0] > 3) return { erreur: `Les murs du dessous ne sont pas alignés entre eux (de ${r2(vals[0])} à ${r2(vals[vals.length - 1])} cm) : impossible de trancher.` };
  const m = vals.reduce((x, y) => x + y, 0) / vals.length;
  return { valeur: r2(m), avec: trouves.map((t) => ({ salle: t.salle, mur: t.mur })) };
}

/** Murs de la pièce j alignés (à peu près) avec ceux des pièces précédentes : { auto, alertes }. */
export function alignements(sl, ps, j, opt = {}) {
  const faces = opt.faces || ['int', 'ext'], tol = opt.tol ?? TOLERANCE_ALIGNEMENT;
  const res = { auto: [], alertes: [], ancres: [] };
  const Y = sl[j];
  if (!Y || !ps[j] || !Y.piece.ferme || Y.piece.murs.length < 3) return res;
  const et = etagesSalles(sl);
  for (let i = 0; i < j; i++) {
    if (et[i] !== et[j]) continue;
    const X = sl[i];
    if (!ps[i] || !X.piece.ferme || X.piece.murs.length < 3) continue;
    const meilleurs = new Map();
    for (const face of faces) {
      for (let wi = 0; wi < X.piece.murs.length; wi++) {
        const A = murGlobal(X, ps[i], wi, face);
        for (let wj = 0; wj < Y.piece.murs.length; wj++) {
          const B = murGlobal(Y, ps[j], wj, face);
          if (A.u.x * B.u.x + A.u.y * B.u.y < 0.999) continue; // même sens, à moins d'environ 2,5°
          const mid = { x: (B.p.x + B.q.x) / 2, y: (B.p.y + B.q.y) / 2 };
          const d = (mid.x - A.p.x) * A.n.x + (mid.y - A.p.y) * A.n.y;
          if (Math.abs(d) > PORTEE_ALIGNEMENT) continue;
          if (Math.abs(d) < 0.05) { if (opt.ancres) res.ancres.push({ piece: i, murA: wi, murB: wj, n: A.n }); continue; }
          const pa = [0, A.len], pb = [B.p, B.q].map((t) => (t.x - A.p.x) * A.u.x + (t.y - A.p.y) * A.u.y).sort((x, y) => x - y);
          const trou = Math.max(0, Math.max(pa[0], pb[0]) - Math.min(pa[1], pb[1]));
          if (trou > 150) continue;
          const cle = `${wi}:${wj}`;
          const vieux = meilleurs.get(cle);
          if (!vieux || Math.abs(d) < Math.abs(vieux.d)) meilleurs.set(cle, { piece: i, murA: wi, murB: wj, d, face, v: { x: -d * A.n.x, y: -d * A.n.y } });
        }
      }
    }
    for (const m of meilleurs.values()) (Math.abs(m.d) <= tol ? res.auto : res.alertes).push(m);
  }
  return res;
}

/**
 * Aligne la pièce j (décalage de son lien) sur les murs dont l'écart est inférieur à la tolérance.
 * Renvoie { decalage (ou null si rien à faire), auto, alertes, conflit }.
 */
export function aligner(sl, j, opt = {}) {
  const ps = poses(sl);
  const rap = alignements(sl, ps, j, opt);
  if (opt.ancres) {
    // un mur déjà aligné de l'autre côté de la pièce interdit de la glisser : l'écart doit être réglé en changeant ses dimensions
    const libre = (m) => { const l = Math.hypot(m.v.x, m.v.y) || 1; return !rap.ancres.some((c) => Math.abs((c.n.x * m.v.x + c.n.y * m.v.y) / l) > 0.7); };
    rap.bloques = rap.auto.filter((m) => !libre(m));
    rap.auto = rap.auto.filter(libre);
  }
  const Y = sl[j];
  if (!Y || !Y.lien || estRefTremie(Y.lien.ouv) || !rap.auto.length) return { ...rap, decalage: null, conflit: false };
  const X = sl[Y.lien.de], ov = X && ouvertureDe(X, Y.lien.ouv);
  if (!ov) return { ...rap, decalage: null, conflit: false };
  const { u, n } = repere(X, ov.mur);
  const R = ps[Y.lien.de];
  const ug = { x: R.c * u.x - R.s * u.y, y: R.s * u.x + R.c * u.y }, ng = { x: R.c * n.x - R.s * n.y, y: R.s * n.x + R.c * n.y };
  const axes = { along: [], normal: [] };
  for (const m of rap.auto) {
    const al = m.v.x * ug.x + m.v.y * ug.y, no = m.v.x * ng.x + m.v.y * ng.y;
    if (Math.abs(al) > 0.05) axes.along.push(al);
    if (Math.abs(no) > 0.05) axes.normal.push(no);
  }
  let conflit = false;
  const moy = (t) => {
    if (!t.length) return 0;
    if (Math.max(...t) - Math.min(...t) > 0.6) { conflit = true; return 0; }
    return t.reduce((x, y) => x + y, 0) / t.length;
  };
  const da = moy(axes.along), dn = moy(axes.normal);
  if (!da && !dn) return { ...rap, decalage: null, conflit };
  const base = Y.lien.decalage || { along: 0, normal: 0 };
  const decalage = { along: r2(base.along + da), normal: r2(base.normal + dn) };
  Y.lien.decalage = decalage;
  return { ...rap, decalage, applique: { along: r2(da), normal: r2(dn) }, conflit };
}

// ---------- Réalignement de tout un étage ----------
export const TOLERANCE_REALIGNEMENT = 5; // cm : on réaligne tous les décalages inférieurs à cette valeur

/** Le mur w de la pièce est-il une façade (rien de l'autre côté, dans l'épaisseur du mur et au-delà) ? */
function estFacade(sl, ps, polys, et, j, w) {
  const G = murGlobal(sl[j], ps[j], w, 'int');
  const m = { x: (G.p.x + G.q.x) / 2, y: (G.p.y + G.q.y) / 2 };
  const e = epMur(sl[j], w) || 15;
  for (let t = e + 4; t <= e + 80; t += 8) {
    const Q = { x: m.x + G.n.x * t, y: m.y + G.n.y * t };
    for (let k = 0; k < sl.length; k++) if (k !== j && et[k] === et[j] && polys[k] && dansPolygone(Q, polys[k])) return false;
  }
  return true;
}

function dansPolygone(p, poly) {
  let dedans = false;
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const a = poly[i], b = poly[k];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

/**
 * Déplace le mur w d'une pièce de delta (cm, vers l'extérieur si > 0), parallèlement à lui-même :
 * ses deux murs voisins s'allongent ou raccourcissent, les angles ne changent pas.
 * Les ouvertures et les hauteurs variables gardent leur place réelle. false si impossible.
 */
export function deplacerMur(room, w, delta) {
  const murs = room.piece.murs, n = murs.length;
  if (n < 4 || w < 1 || w > n - 1) return false; // le mur 1 porte la porte d'entrée et fixe le repère
  const P = analyser(murs, true).pts.slice(0, n);
  const at = (k) => P[((k % n) + n) % n];
  const dir = (k) => { const p = at(k), q = at(k + 1), L = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / L, y: (q.y - p.y) / L }; };
  const uw = dir(w), out = { x: uw.y, y: -uw.x };
  const base = { x: at(w).x + out.x * delta, y: at(w).y + out.y * delta };
  const coupe = (p0, u0) => { // intersection de la droite (p0, u0) avec la droite déplacée du mur w
    const det = u0.x * uw.y - u0.y * uw.x;
    if (Math.abs(det) < 1e-3) return null;
    const t = ((base.x - p0.x) * uw.y - (base.y - p0.y) * uw.x) / det;
    return { x: p0.x + u0.x * t, y: p0.y + u0.y * t };
  };
  const A = coupe(at(w - 1), dir(w - 1)), B = coupe(at(w + 1), dir(w + 1));
  if (!A || !B) return false;
  const N = P.map((p) => ({ ...p }));
  N[w] = A; N[(w + 1) % n] = B;
  const anciens = murs.map((m) => m.longueur);
  const longs = {};
  for (const k0 of [w - 1, w, w + 1]) { const k = (k0 + n) % n; longs[k] = Math.hypot(N[(k + 1) % n].x - N[k].x, N[(k + 1) % n].y - N[k].y); }
  if (Object.values(longs).some((l) => !(l > 5))) return false;
  for (const k of Object.keys(longs)) murs[k].longueur = r2(longs[k]);
  const chk = analyser(murs, true).pts;
  if (Math.hypot(chk[n].x - chk[0].x, chk[n].y - chk[0].y) > 1) { murs.forEach((m, i) => { m.longueur = anciens[i]; }); return false; }
  // Les ouvertures et hauteurs mesurées depuis le coin gauche d'un mur dont le coin de départ a bougé gardent leur place réelle.
  for (const k of [w, (w + 1) % n]) {
    const s = (N[k].x - P[k].x) * dir(k).x + (N[k].y - P[k].y) * dir(k).y;
    if (Math.abs(s) < 1e-6) continue;
    if (k === 0 && room.entree && room.entree.porte && room.entree.porte.distanceCoinGauche != null) room.entree.porte.distanceCoinGauche = r2(Math.max(0, room.entree.porte.distanceCoinGauche - s));
    for (const o of room.ouvertures || []) if (o.mur === k && o.distanceCoinGauche != null) o.distanceCoinGauche = r2(Math.max(0, o.distanceCoinGauche - s));
    const h = room.hauteurs && room.hauteurs[k];
    if (h && h.constante === false) for (const p of h.points || []) if (p.x != null) p.x = r2(Math.max(0, p.x - s));
  }
  return true;
}

/**
 * Corrige une alerte d'alignement { piece, murA, murB, d, v } de la pièce j en déplaçant un mur (changement d'une distance intérieure) :
 * cote 'b' = le mur de la pièce j, 'a' = le mur de l'autre pièce, 'c' = les deux, chacun de la moitié de l'écart. Avec essai = true, vérifie seulement que c'est possible. Modifie sl sinon.
 */
export function corrigerAlerte(sl, j, m, cote, essai = false) {
  const ps = poses(sl);
  if (!ps[j] || !ps[m.piece]) return false;
  const nB = murGlobal(sl[j], ps[j], m.murB, 'int').n, dB = m.mitoyen ? m.d : m.v.x * nB.x + m.v.y * nB.y, dA = m.d;
  const faire = (salle, mur, delta) => deplacerMur(essai ? structuredClone(salle) : salle, mur, delta);
  if (cote === 'b') return faire(sl[j], m.murB, dB);
  if (cote === 'a') return faire(sl[m.piece], m.murA, dA);
  // 'c' : on se retrouve à mi-chemin, chaque mur se déplace de la moitié de l'écart
  if (!faire(sl[m.piece], m.murA, dA / 2) || !faire(sl[j], m.murB, dB / 2)) return false;
  return true;
}

/**
 * Murs mitoyens : deux murs de pièces voisines qui se font face et qui devraient former une seule cloison (l'intervalle entre les deux pièces
 * devrait valoir l'épaisseur du mur). Écart entre 1,5 et 12 cm : { piece, murA, salle, murB, d (= à déplacer, + vers l'autre pièce), g, ideal, mitoyen }.
 */
export function mitoyens(sl, ps = poses(sl), tol = TOLERANCE_ALIGNEMENT) {
  const et = etagesSalles(sl), res = [];
  for (let j = 1; j < sl.length; j++) for (let i = 0; i < j; i++) {
    const X = sl[i], Y = sl[j];
    if (!ps[i] || !ps[j] || et[i] !== et[j] || !X.piece.ferme || !Y.piece.ferme) continue;
    for (let wi = 0; wi < X.piece.murs.length; wi++) for (let wj = 0; wj < Y.piece.murs.length; wj++) {
      const eA = epMur(X, wi), eB = epMur(Y, wj);
      if (!(eA > 0 && eB > 0)) continue;
      const A = murGlobal(X, ps[i], wi, 'int'), B = murGlobal(Y, ps[j], wj, 'int');
      if (A.u.x * B.u.x + A.u.y * B.u.y > -0.999) continue;
      const mid = { x: (B.p.x + B.q.x) / 2, y: (B.p.y + B.q.y) / 2 };
      const g = (mid.x - A.p.x) * A.n.x + (mid.y - A.p.y) * A.n.y;
      if (g < -0.05 || g > eA + eB) continue;
      const pb = [B.p, B.q].map((t) => (t.x - A.p.x) * A.u.x + (t.y - A.p.y) * A.u.y).sort((x, y) => x - y);
      if (Math.min(A.len, pb[1]) - Math.max(0, pb[0]) < 20) continue;
      const ideal = Math.max(eA, eB), delta = g - ideal;
      if (Math.abs(delta) <= tol || Math.abs(delta) > 12) continue;
      res.push({ piece: i, murA: wi, salle: j, murB: wj, d: r2(delta), g: r2(g), ideal, mitoyen: true });
    }
  }
  return res;
}

/** Tous les murs presque alignés (écart au-delà de la tolérance) de l'étage, et les murs mitoyens mal placés : [{ piece, murA, salle, murB, d }]. */
export function toutesAlertes(sl) {
  const ps = poses(sl), res = [];
  res.push(...mitoyens(sl, ps));
  sl.forEach((_, j) => { for (const m of alignements(sl, ps, j, { faces: ['ext', 'int'] }).alertes) res.push({ piece: m.piece, murA: m.murA, salle: j, murB: m.murB, d: m.d, v: m.v }); });
  return res;
}

/**
 * Effet d'une correction sur l'ensemble du plan (essayée sur une copie) : { ok, nouvelles } où nouvelles = alertes qui n'existaient pas avant.
 * sl est celui de la fiche (non modifié) ; copier(etat) fournit une copie profonde et salles(copie) ses pièces.
 */
export function effetCorrection(sl, slCopie, j, m, cote) {
  const avant = new Set(toutesAlertes(sl).map((x) => `${x.piece}:${x.murA}:${x.salle}:${x.murB}`));
  if (!corrigerAlerte(slCopie, j, m, cote)) return { ok: false, nouvelles: [] };
  const nouvelles = toutesAlertes(slCopie).filter((x) => !avant.has(`${x.piece}:${x.murA}:${x.salle}:${x.murB}`));
  return { ok: true, nouvelles };
}

/**
 * Décale la pièce j (décalage de son lien) pour que l'ouverture commune c coïncide : résolution linéaire à partir de l'effet d'un décalage de 1 cm
 * le long du mur puis dans l'épaisseur. Renvoie { along, normal } appliqué, ou null si impossible. Modifie sl.
 */
export function decalerPourCommune(sl, c, j) {
  const S = sl[j];
  if (!S || !S.lien || estRefTremie(S.lien.ouv)) return null;
  const dec = S.lien.decalage || (S.lien.decalage = { along: 0, normal: 0 });
  const f = () => { const e = ecartCommune(sl, poses(sl), c.a, c.b); return e ? [e.along, e.normal] : null; };
  const e0 = f();
  if (!e0) return null;
  dec.along += 1; const e1 = f(); dec.along -= 1;
  dec.normal += 1; const e2 = f(); dec.normal -= 1;
  if (!e1 || !e2) return null;
  const J = [[e1[0] - e0[0], e2[0] - e0[0]], [e1[1] - e0[1], e2[1] - e0[1]]];
  const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
  if (Math.abs(det) < 1e-6) return null;
  const da = (-e0[0] * J[1][1] + e0[1] * J[0][1]) / det, dn = (-e0[1] * J[0][0] + e0[0] * J[1][0]) / det;
  if (!(Math.hypot(da, dn) < 100)) return null;
  dec.along = r2(dec.along + da); dec.normal = r2(dec.normal + dn);
  return { along: r2(da), normal: r2(dn) };
}

/** Indices (dans etat.communes) des ouvertures communes dont les valeurs ne concordent pas. */
export function problemesCommunes(sl, ps, communes = []) {
  const res = [];
  communes.forEach((c, i) => {
    const ec = ecartCommune(sl, ps, c.a, c.b);
    if (ec && (Math.abs(ec.along) > 3 || Math.abs(ec.normal) > 3 || Math.abs(ec.largeur) > 2 || ec.angle > 2)) res.push(i);
  });
  return res;
}

/**
 * Correction globale : on part des mesures et on cherche, pas à pas, la correction qui supprime le plus d'écarts (alignements, cloisons mitoyennes,
 * ouvertures communes) en déplaçant le moins possible (somme des carrés des déplacements : un écart partagé entre deux murs coûte moins qu'un seul mur déplacé).
 * verrous : murs « salle:mur » et décalages « dec:salle » dont la mesure est jugée bonne et qu'on ne touche pas.
 * Renvoie { etat (copie corrigée), etapes: [{ type, salle, mur?, cm, cles, avec }], total (cm), avant, apres }. etat n'est pas modifié.
 */
export function planGlobal(etat, verrous = new Set()) {
  const evaluer = (e) => { const sl = salles(e), ps = poses(sl); return { alertes: toutesAlertes(sl), communes: problemesCommunes(sl, ps, e.communes) }; };
  const nb = (ev) => ev.alertes.length + ev.communes.length;
  let cur = structuredClone(etat);
  const etapes = [];
  const avant = nb(evaluer(cur));
  for (let tour = 0; tour < 30; tour++) {
    const ev = evaluer(cur), base = nb(ev);
    if (!base) break;
    const cands = [];
    for (const m of ev.alertes) for (const cote of ['c', 'a', 'b']) cands.push({ kind: 'mur', m, cote });
    for (const ci of ev.communes) for (const cote of ['a', 'b']) cands.push({ kind: 'dec', ci, cote });
    let best = null;
    for (const c of cands) {
      const cl = structuredClone(cur), sc = salles(cl);
      let cout, pas;
      if (c.kind === 'mur') {
        const { m } = c, d = Math.abs(m.d);
        const murs = [];
        if (c.cote !== 'b') murs.push([m.piece, m.murA]);
        if (c.cote !== 'a') murs.push([m.salle, m.murB]);
        if (murs.some(([s, w]) => verrous.has(`${s}:${w}`))) continue;
        if (!corrigerAlerte(sc, m.salle, m, c.cote)) continue;
        const cm = c.cote === 'c' ? d / 2 : d;
        cout = murs.length * cm * cm;
        pas = murs.map(([s, w]) => ({ type: 'mur', salle: s, mur: w, cm: r2(cm), cles: [`${s}:${w}`], avec: murs.length > 1 ? null : (c.cote === 'a' ? { salle: m.salle, mur: m.murB } : { salle: m.piece, mur: m.murA }), mitoyen: !!m.mitoyen }));
      } else {
        const j = cur.communes[c.ci][c.cote].salle;
        if (verrous.has(`dec:${j}`)) continue;
        const dd = decalerPourCommune(sc, cl.communes[c.ci], j);
        if (!dd) continue;
        cout = dd.along * dd.along + dd.normal * dd.normal;
        pas = [{ type: 'decalage', salle: j, along: dd.along, normal: dd.normal, cm: r2(Math.hypot(dd.along, dd.normal)), cles: [`dec:${j}`] }];
      }
      const gain = base - nb(evaluer(cl));
      if (gain >= 1 && (!best || gain > best.gain || (gain === best.gain && cout < best.cout))) best = { gain, cout, cl, pas };
    }
    if (!best) break;
    cur = best.cl;
    etapes.push(...best.pas);
  }
  return { etat: cur, etapes, total: r2(etapes.reduce((s, e) => s + e.cm, 0)), avant, apres: nb(evaluer(cur)) };
}

/**
 * Réaligne tout un étage. 1) on déplace les pièces pour que les façades prolongées coïncident ;
 * 2) on déplace ensuite les murs intérieurs (en changeant les distances intérieures des pièces) pour que ceux qui se prolongent coïncident.
 * Tous les écarts de moins de tol cm. Modifie sl (les liens et les murs des pièces). Renvoie un rapport.
 */
export function reajusterEtage(sl, niveau, tol = TOLERANCE_REALIGNEMENT) {
  const rap = { deplacees: [], murs: [], impossibles: [], conflits: 0, proches: [] };
  const et = etagesSalles(sl);
  const idx = sl.map((_, j) => j).filter((j) => et[j] === niveau);
  // 1) façades : on glisse les pièces, sauf quand un mur déjà aligné de l'autre côté l'interdit (réglé à l'étape 2)
  for (let tour = 0; tour < 2; tour++) {
    for (const j of idx) {
      const Y = sl[j];
      if (!Y.lien || estRefTremie(Y.lien.ouv)) continue;
      const r = aligner(sl, j, { faces: ['ext'], tol, ancres: true });
      if (r.conflit && tour === 1) rap.conflits++;
      if (r.applique && (Math.abs(r.applique.along) > 0.05 || Math.abs(r.applique.normal) > 0.05)) rap.deplacees.push({ piece: j, ...r.applique });
    }
  }
  // 2) il reste des murs en prolongement qui ne coïncident pas : on traite d'abord les lignes les plus longues (somme des murs alignés sur la même ligne,
  //    toutes pièces de l'étage confondues), on déplace toujours le mur de la ligne la plus courte vers la plus longue.
  const vus = new Set();
  const poids = (ps, k, w, face) => { // longueur totale des murs de l'étage qui sont sur la même ligne que le mur w de la pièce k
    const A = murGlobal(sl[k], ps[k], w, face);
    let tot = 0;
    for (const i of idx) {
      if (!ps[i] || !sl[i].piece.ferme) continue;
      for (let x = 0; x < sl[i].piece.murs.length; x++) {
        const B = murGlobal(sl[i], ps[i], x, face);
        if (A.u.x * B.u.x + A.u.y * B.u.y < 0.999) continue;
        const d = ((B.p.x + B.q.x) / 2 - A.p.x) * A.n.x + ((B.p.y + B.q.y) / 2 - A.p.y) * A.n.y;
        if (Math.abs(d) <= 0.6) tot += B.len;
      }
    }
    return tot;
  };
  for (let tour = 0; tour < 60; tour++) {
    const ps = poses(sl);
    const polys = polygones(sl, ps);
    const cands = [];
    for (const j of idx) {
      if (!ps[j]) continue;
      for (const f of ['ext', 'int']) {
        for (const x of alignements(sl, ps, j, { faces: [f], tol }).auto) {
          if (Math.abs(x.d) <= 0.05 || vus.has(`${x.piece}:${x.murA}:${j}:${x.murB}`)) continue;
          const wB = poids(ps, j, x.murB, f), wA = poids(ps, x.piece, x.murA, f);
          cands.push({ m: x, j, face: f, wA, wB, haut: Math.max(wA, wB) });
        }
      }
    }
    if (!cands.length) break;
    cands.sort((p, q) => q.haut - p.haut);
    let change = false;
    for (const c of cands) {
      const { m, j, face } = c;
      vus.add(`${m.piece}:${m.murA}:${j}:${m.murB}`);
      const nB = murGlobal(sl[j], ps[j], m.murB, 'int').n;
      const options = [
        { salle: j, mur: m.murB, delta: m.v.x * nB.x + m.v.y * nB.y, w: c.wB },
        { salle: m.piece, mur: m.murA, delta: m.d, w: c.wA },
      ];
      if (c.wA < c.wB) options.reverse(); // on déplace le mur de la ligne la plus courte
      let fait = false;
      for (const o of options) {
        if (face === 'int' && estFacade(sl, ps, polys, et, o.salle, o.mur)) continue; // un mur intérieur : on ne touche pas aux façades
        if (deplacerMur(sl[o.salle], o.mur, o.delta)) { rap.murs.push({ piece: o.salle, mur: o.mur, delta: r2(o.delta) }); fait = change = true; break; }
      }
      if (!fait) rap.impossibles.push({ pieceA: m.piece, murA: m.murA, pieceB: j, murB: m.murB, d: r2(m.d) });
      if (change) break; // les positions ont changé : on recalcule tout
    }
    if (!change) break;
  }
  // 3) murs en prolongement mais écartés de plus que la tolérance : on les signale
  const ps = poses(sl);
  for (const j of idx) for (const m of alignements(sl, ps, j, { faces: ['ext'], tol }).alertes) rap.proches.push({ pieceA: m.piece, murA: m.murA, pieceB: j, murB: m.murB, d: r2(m.d) });
  return rap;
}

/**
 * Aligne les murs de façade d'un étage sur ceux du niveau voisin (vers le niveau de départ) :
 * 1) on glisse tout l'étage (changement des distances à la trémie) pour que ses façades coïncident avec celles du dessous ;
 * 2) on déplace ensuite les murs de façade restants de l'étage (distances intérieures) ;
 * 3) on remonte les murs du dessous à la hauteur sous plafond maximale de leur pièce pour qu'ils touchent l'étage.
 * Écarts de moins de tol cm. Modifie sl. Renvoie un rapport.
 */
export function alignerSurDessous(sl, niveau, tol = TOLERANCE_REALIGNEMENT, opt = {}) {
  const rap = { cave: niveau < 0, debords: [], questions: [], gardes: [], deplacees: [], murs: [], hauteurs: [], impossibles: [], proches: [], conflits: 0 };
  const et = etagesSalles(sl);
  const ref = niveau > 0 ? niveau - 1 : niveau + 1;
  const hauts = sl.map((_, j) => j).filter((j) => et[j] === niveau);
  const bas = sl.map((_, j) => j).filter((j) => et[j] === ref);
  if (!hauts.length || !bas.length) return rap;
  const racine = (j) => { let k = j, g = 0; while (sl[k].lien && !estRefTremie(sl[k].lien.ouv) && sl[sl[k].lien.de] && g++ < 50) k = sl[k].lien.de; return k; };
  const interieurs = !!opt.interieurs; // murs intérieurs de l'étage (au lieu des façades)
  const questions = [];
  const paires = () => {
    const ps = poses(sl), polys = polygones(sl, ps), res = [];
    questions.length = 0;
    for (const j of hauts) {
      if (!ps[j] || !sl[j].piece.ferme) continue;
      for (let wj = 0; wj < sl[j].piece.murs.length; wj++) {
        if (estFacade(sl, ps, polys, et, j, wj) === interieurs) continue;
        const BE = murGlobal(sl[j], ps[j], wj, 'ext'), BI = murGlobal(sl[j], ps[j], wj, 'int');
        for (const i of bas) {
          if (!ps[i] || !sl[i].piece.ferme) continue;
          for (let wi = 0; wi < sl[i].piece.murs.length; wi++) {
            // façade de l'étage posée sur un mur intérieur du dessous (ex. 32 cm sur 25 cm) : on cale la face extérieure sur la face du mur du dessous
            const basInt = !interieurs && !estFacade(sl, ps, polys, et, i, wi);
            const AE = murGlobal(sl[i], ps[i], wi, 'ext'), AI = murGlobal(sl[i], ps[i], wi, 'int');
            const dot = AE.u.x * BE.u.x + AE.u.y * BE.u.y;
            if (Math.abs(dot) < 0.999) continue;
            if (basInt && dot < 0) continue;
            const anti = dot < 0; // murs qui se tournent le dos : seules les faces intérieures peuvent se prolonger
            const dist = (A, B) => ((B.p.x + B.q.x) / 2 - A.p.x) * A.n.x + ((B.p.y + B.q.y) / 2 - A.p.y) * A.n.y;
            const dE = dist(AE, BE), dI = dist(AI, BI);
            if (Math.min(Math.abs(dE), Math.abs(dI)) > PORTEE_ALIGNEMENT) continue;
            const pb = [BE.p, BE.q].map((t) => (t.x - AE.p.x) * AE.u.x + (t.y - AE.p.y) * AE.u.y).sort((x, y) => x - y);
            const recouvre = Math.min(AE.len, pb[1]) - Math.max(0, pb[0]);
            if (recouvre < -150) continue; // trop loin l'un de l'autre le long du mur
            const cle = `${j}:${wj}:${i}:${wi}`;
            let d = dE, face = 'ext';
            const choix = opt.choix && opt.choix[cle];
            if (choix === 'non') continue;
            if (basInt) { if (Math.abs(dE) <= 20 && recouvre >= 10) res.push({ j, wj, i, wi, d: dE, face: 'ext', recouvre, sens: 1, n: AE.n, nB: BE.n, large: true }); continue; }
            if (interieurs && !anti) { res.push({ j, wj, i, wi, d: dI, face: 'int', recouvre, sens: 1, n: AI.n, nB: BI.n }); continue; }
            if (anti) {
              if (Math.abs(dI) > tol) { res.push({ j, wj, i, wi, d: dI, face: 'int', recouvre: -1, sens: -1, n: AI.n, nB: BI.n }); continue; }
              if (choix === 'int') { if (Math.abs(dI) > 0.05) res.push({ j, wj, i, wi, d: dI, face: 'int', recouvre: -1, sens: -1, n: AI.n, nB: BI.n }); continue; }
              if (Math.abs(dI) > 0.05) questions.push({ cle, j, wj, i, wi, dI: r2(dI), dE: null, extPossible: false, anti: true });
              continue;
            }
            if (choix === 'int') { d = dI; face = 'int'; }
            else if (choix === 'ext') { d = dE; face = 'ext'; }
            else if (Math.abs(dI) <= tol && Math.abs(dE) > 0.05 && Math.abs(dE - dI) > 0.05) {
              // les faces intérieures (ou les deux faces) peuvent être alignées, mais pas au même endroit : on demande
              questions.push({ cle, j, wj, i, wi, dI: r2(dI), dE: r2(dE), extPossible: Math.abs(dE) <= tol });
              continue;
            } else if (Math.abs(dE) > Math.abs(dI) && Math.abs(dE) > tol) { d = dE; }
            res.push({ j, wj, i, wi, d: face === 'int' ? d : d, face, recouvre, sens: 1, n: AE.n, nB: BE.n });
          }
        }
      }
    }
    return { ps, paires: res };
  };
  // 1) on glisse l'étage (chaque groupe de pièces relié au dessous par une trémie)
  const { ps: ps0, paires: P0 } = interieurs ? { ps: poses(sl), paires: [] } : paires();
  const groupes = new Map();
  for (const p of P0) { const g = racine(p.j); if (!groupes.has(g)) groupes.set(g, []); groupes.get(g).push(p); }
  for (const [g, liste] of groupes) {
    const Y = sl[g];
    if (!Y.lien || !estRefTremie(Y.lien.ouv) || !ps0[g]) continue;
    const axes = new Map();
    for (const p of liste) {
      let ax = p.n; if (ax.x < -1e-6 || (Math.abs(ax.x) < 1e-6 && ax.y < 0)) ax = { x: -ax.x, y: -ax.y };
      const cle = `${r2(ax.x)}:${r2(ax.y)}`;
      if (!axes.has(cle)) axes.set(cle, { ax, vals: [], ancre: false });
      const a = axes.get(cle);
      if (Math.abs(p.d) <= 0.05) a.ancre = true;
      else if (Math.abs(p.d) <= tol) a.vals.push(-p.d * (p.n.x * ax.x + p.n.y * ax.y));
    }
    let gx = 0, gy = 0;
    for (const a of axes.values()) {
      if (!a.vals.length || a.ancre) continue;
      if (Math.max(...a.vals) - Math.min(...a.vals) > 0.6) { rap.conflits++; continue; }
      const m = a.vals.reduce((x, y) => x + y, 0) / a.vals.length;
      gx += m * a.ax.x; gy += m * a.ax.y;
    }
    if (Math.abs(gx) < 0.05 && Math.abs(gy) < 0.05) continue;
    const R = ps0[g];
    const loc = { x: R.c * gx + R.s * gy, y: -R.s * gx + R.c * gy }; // vecteur dans le repère de la pièce
    const ge = geomEtage(Y, Y.lien);
    if (!ge) continue;
    const P = ptsPiece(Y), n = P.length;
    const lu = Math.hypot(P[0].x - P[n - 1].x, P[0].y - P[n - 1].y) || 1;
    const nl = { x: -(P[0].y - P[n - 1].y) / lu, y: (P[0].x - P[n - 1].x) / lu };
    const v = { x: ge.v.x - loc.x, y: ge.v.y - loc.y };
    Y.lien.d1 = r2(v.y); Y.lien.d2 = r2(nl.x * v.x + nl.y * v.y);
    rap.deplacees.push({ piece: g, x: r2(gx), y: r2(gy) });
  }
  // 2) murs de façade restants
  const vus = new Set();
  for (let tour = 0; tour < 20; tour++) {
    const { paires: Q } = paires();
    const m = Q.find((p) => Math.abs(p.d) > 0.05 && Math.abs(p.d) <= tol && !p.large && !vus.has(`${p.j}:${p.wj}`));
    if (!m) break;
    vus.add(`${m.j}:${m.wj}`);
    if (deplacerMur(sl[m.j], m.wj, -m.d * (m.sens || 1))) rap.murs.push({ piece: m.j, mur: m.wj, delta: r2(-m.d * (m.sens || 1)) });
    else rap.impossibles.push({ pieceB: m.j, murB: m.wj, d: r2(m.d) });
  }
  // 3) hauteurs des murs du dessous
  const { paires: Q2 } = paires();
  const faits = new Set();
  const cave = niveau < 0; // à la cave, ce sont les murs de la cave qui montent jusqu'au sol du niveau du dessus
  const cibles = new Map(); // hauteur du sol de l'étage, calculée avant toute modification
  const cibleDe = (g) => {
    if (!cibles.has(g)) { const L = sl[g] && sl[g].lien, parent = L && sl[L.de], tr = parent && estRefTremie(L.ouv) ? (parent.tremies || [])[indexTremie(L.ouv)] : null; cibles.set(g, cave ? hauteurMax(sl[g]) : parent && tr ? hauteurMax(parent) + (Number(tr.plancher) || 25) : null); }
    return cibles.get(g);
  };
  for (const p of Q2) cibleDe(racine(p.j));
  for (const p of Q2) {
    if (p.large) { if (Math.abs(p.d) > 0.5 && Math.abs(p.d) <= 15) { const k = rap.debords.findIndex((x) => x.pieceB === p.j && x.murB === p.wj), nv = { pieceA: p.i, murA: p.wi, pieceB: p.j, murB: p.wj, d: r2(p.d) }; if (k < 0) rap.debords.push(nv); else if (Math.abs(nv.d) < Math.abs(rap.debords[k].d)) rap.debords[k] = nv; } else if (p.recouvre >= 10) { /* même plan : on peut relever le mur du dessous comme les autres */ } else continue; if (Math.abs(p.d) > 0.5) continue; }
    if (Math.abs(p.d) > 0.5) { if (Math.abs(p.d) > tol) rap.proches.push({ pieceA: p.i, murA: p.wi, pieceB: p.j, murB: p.wj, d: r2(p.d) }); continue; }
    if (p.recouvre < 10) continue; // seulement les murs qui se superposent
    const pi = cave ? p.j : p.i, pw = cave ? p.wj : p.wi;
    const cle = `${pi}:${pw}`;
    if (faits.has(cle)) continue;
    faits.add(cle);
    // L'étage repose à : hauteur max de la pièce d'où l'on monte + épaisseur du plancher. Les murs du dessous montent jusque là, pas plus.
    const cible = cibleDe(racine(p.j));
    if (cible == null) continue;
    const X = sl[pi], h = X.hauteurs && X.hauteurs[pw];
    if (h && h.constante === false) continue; // un mur incliné ou à ressaut garde son profil
    const actuelle = h && h.valeur > 0 ? h.valeur : null;
    if (actuelle != null && actuelle >= cible - 0.5) continue;
    // une hauteur constante qui prolonge une pente voisine (même hauteur au raccord) est gardée : on ne casse pas l'inclinaison
    const n = X.piece.murs.length;
    const bout = (k, fin) => { const m = X.hauteurs && X.hauteurs[k]; if (!m) return null; if (m.constante !== false) return { cst: true, v: m.valeur }; const pts = (m.points || []).slice().sort((u, v) => u.x - v.x); const q = fin ? pts[pts.length - 1] : pts[0]; return q ? { cst: false, v: q.h } : null; };
    const avant = bout((pw + n - 1) % n, true), apres = bout((pw + 1) % n, false);
    const garde = [avant, apres].some((v) => v && !v.cst && actuelle != null && Math.abs(v.v - actuelle) < 1);
    if (garde) { rap.gardes.push({ piece: pi, mur: pw }); continue; }
    if (!X.hauteurs) X.hauteurs = {};
    X.hauteurs[pw] = { constante: true, valeur: cible, points: [] };
    rap.hauteurs.push({ piece: pi, mur: pw, de: actuelle, a: cible });
  }
  paires();
  rap.questions = questions.slice();
  return rap;
}

/**
 * Raccorde les hauteurs des murs d'un niveau : au coin entre deux murs, la hauteur de fin du premier doit égaler celle de début du suivant
 * (les pentes se prolongent d'un mur à l'autre). Les écarts de moins de tol cm sont corrigés (un mur à pente garde sa mesure, un mur constant s'adapte,
 * deux pentes se rejoignent à mi-chemin) ; les écarts plus grands sont gardés comme ressauts (pignon, marche) et signalés.
 */
export function raccorderHauteurs(sl, niveau, tol = TOLERANCE_REALIGNEMENT) {
  const rap = { changes: [], ressauts: [] };
  const et = etagesSalles(sl);
  const bout = (room, w, fin) => {
    const h = room.hauteurs && room.hauteurs[w];
    if (!h) return null;
    if (h.constante !== false) return h.valeur > 0 ? { cst: true, v: h.valeur } : null;
    const pts = (h.points || []).slice().sort((a, b) => a.x - b.x);
    return pts.length ? { cst: false, v: (fin ? pts[pts.length - 1] : pts[0]).h } : null;
  };
  const poser = (room, w, fin, v) => {
    const h = room.hauteurs[w];
    if (h.constante !== false) { h.valeur = r2(v); return; }
    const pts = h.points.slice().sort((a, b) => a.x - b.x);
    (fin ? pts[pts.length - 1] : pts[0]).h = r2(v);
  };
  sl.forEach((room, j) => {
    if (et[j] !== niveau || !room.piece.ferme) return;
    const n = room.piece.murs.length;
    const avant = JSON.stringify(room.hauteurs);
    const vus = new Set();
    for (let tour = 0; tour < 12; tour++) {
      let change = false;
      for (let k = 0; k < n; k++) {
        const p = (k + n - 1) % n; // mur qui se termine à ce coin
        const A = bout(room, p, true), B = bout(room, k, false);
        if (!A || !B) continue;
        const d = B.v - A.v;
        if (Math.abs(d) < 0.05) continue;
        if (Math.abs(d) > tol) { if (!vus.has(k)) { vus.add(k); rap.ressauts.push({ piece: j, murA: p, murB: k, ecart: r2(Math.abs(d)) }); } continue; }
        let cible;
        if (A.cst && !B.cst) cible = B.v; else if (!A.cst && B.cst) cible = A.v; else cible = (A.v + B.v) / 2;
        // un mur constant coincé entre deux pentes qui demandent des hauteurs différentes devient lui-même une pente
        const rampe = (w, vDebut, vFin) => { room.hauteurs[w] = { constante: false, valeur: room.hauteurs[w].valeur, points: [{ x: 0, h: r2(vDebut) }, { x: room.piece.murs[w].longueur, h: r2(vFin) }] }; };
        if (A.cst && !B.cst) {
          const V = bout(room, (p + n - 1) % n, true);
          if (V && !V.cst && Math.abs(V.v - cible) > 0.05 && Math.abs(V.v - cible) <= tol) { rampe(p, V.v, cible); change = true; continue; }
        }
        if (!A.cst && B.cst) {
          const V = bout(room, (k + 1) % n, false);
          if (V && !V.cst && Math.abs(V.v - cible) > 0.05 && Math.abs(V.v - cible) <= tol) { rampe(k, cible, V.v); change = true; continue; }
        }
        if (A.v !== cible) poser(room, p, true, cible);
        if (B.v !== cible) poser(room, k, false, cible);
        change = true;
      }
      if (!change) break;
    }
    // un ressaut gardé qui a été résolu entre-temps ne doit pas rester dans la liste
    rap.ressauts = rap.ressauts.filter((x) => { if (x.piece !== j) return true; const A = bout(room, x.murA, true), B = bout(room, x.murB, false); return A && B && Math.abs(B.v - A.v) > tol; });
    const apres = JSON.stringify(room.hauteurs);
    if (avant !== apres) {
      const a = JSON.parse(avant), b = room.hauteurs;
      for (let w = 0; w < n; w++) if (JSON.stringify(a[w]) !== JSON.stringify(b[w])) rap.changes.push({ piece: j, mur: w });
    }
  });
  return rap;
}

/** Ouvertures qu'on peut choisir pour relier une nouvelle pièce : portes et ouvertures libres, pas déjà reliées, pas une porte d'entrée. */
export function ouvertureLibres(sl, communes = [], avecFenetres = false) {
  const prises = new Set(sl.filter((s) => s.lien).map((s) => `${s.lien.de}:${s.lien.ouv}`));
  for (const c of communes || []) { prises.add(`${c.a.salle}:${c.a.ref}`); prises.add(`${c.b.salle}:${c.b.ref}`); }
  const res = [];
  sl.forEach((s, j) => {
    // La porte d'entrée du bâtiment (pièce de départ) donne sur l'extérieur : on peut y relier une terrasse, un jardin…
    if (!s.lien && s.entree && s.entree.porte.largeur > 0 && s.entree.porte.distanceCoinGauche != null) {
      res.push({ salle: j, ref: 'entree', libre: !prises.has(`${j}:entree`), o: { type: 'porte', mur: 0, ...s.entree.porte } });
    }
    (s.tremies || []).forEach((t, k) => {
      if (!t.contour || !t.contour.ferme || t.contour.murs.length < 3 || t.coin == null) return;
      res.push({ salle: j, ref: refTremie(k), libre: !prises.has(`${j}:${refTremie(k)}`), tremie: true, tr: t });
    });
    (s.ouvertures || []).forEach((o, k) => {
      if (o.type !== 'porte' && o.type !== 'ouverture' && !(avecFenetres && o.type === 'fenetre')) return;
      if (!(o.largeur > 0) || o.distanceCoinGauche == null || o.mur >= s.piece.murs.length) return;
      res.push({ salle: j, ref: k, libre: !prises.has(`${j}:${k}`), o });
    });
  });
  return res;
}

/**
 * Deux ouvertures a et b ({salle, ref}) censées être la même (une porte commune à deux pièces) :
 * écart de position le long du mur et en épaisseur, différence de largeur et défaut de parallélisme (degrés).
 */
export function ecartCommune(sl, ps, a, b) {
  const geo = (x) => {
    const s = sl[x.salle], pose = ps[x.salle], ov = s && pose && ouvertureDe(s, x.ref);
    if (!ov || !s.piece.ferme || ov.mur >= s.piece.murs.length) return null;
    const loc = analyser(s.piece.murs, true).pts, n = s.piece.murs.length;
    const p = appliquer(pose, loc[ov.mur]), q = appliquer(pose, loc[(ov.mur + 1) % n]);
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    const m = ov.o.distanceCoinGauche - decalCoin(vue({}, s), ov.mur) + ov.o.largeur / 2;
    return { u, c: { x: p.x + u.x * m, y: p.y + u.y * m }, e: epMur(s, ov.mur), larg: ov.o.largeur };
  };
  const A = geo(a), B = geo(b);
  if (!A || !B) return null;
  const d = { x: B.c.x - A.c.x, y: B.c.y - A.c.y };
  const dot = Math.max(-1, Math.min(1, A.u.x * B.u.x + A.u.y * B.u.y));
  const out = { x: A.u.y, y: -A.u.x };
  const e = A.e || B.e || 0;
  return {
    along: r2(d.x * A.u.x + d.y * A.u.y), normal: r2(d.x * out.x + d.y * out.y - e),
    largeur: r2(B.larg - A.larg), angle: r2(Math.acos(-dot) / D2R),
  };
}

const inv = (v) => (v === 'gauche' ? 'droite' : v === 'droite' ? 'gauche' : v === 'interieur' ? 'exterieur' : v === 'exterieur' ? 'interieur' : v);

/** Une ouverture vue de l'autre côté du mur (même ouverture, mesurée depuis la pièce voisine). */
/** Hauteur du sol de la pièce j par rapport à celle d'où part le premier lien (marches de passage cumulées, niveau d'origine 0). */
export function niveauSol(sl, j, garde = 0) {
  const l = sl[j] && sl[j].lien;
  if (!l || garde > 50 || !sl[l.de] || estRefTremie(l.ouv)) return 0;
  return niveauSol(sl, l.de, garde + 1) + (Number(l.seuil) || 0);
}

/** Même ouverture vue de la pièce voisine dont le sol est plus haut de dz : allège / hauteur comptées depuis son propre sol. */
export function ajusterSol(o, dz) {
  if (!dz || !(o.hauteur > 0)) return { allege: o.allege ?? null, hauteur: o.hauteur ?? null };
  if (o.type === 'porte') return { allege: o.allege ?? null, hauteur: r2(o.hauteur + dz) };
  if (o.type === 'ouverture' || (o.type === 'fenetre' && o.allege != null)) {
    const al = (o.allege ?? 0) + dz;
    return al >= 0 ? { allege: r2(al), hauteur: o.hauteur } : { allege: 0, hauteur: r2(Math.max(1, o.hauteur + al)) };
  }
  return { allege: o.allege ?? null, hauteur: o.hauteur };
}

export function miroirOuverture(o, mur, distanceCoinGauche, dz = 0) {
  const aj = ajusterSol(o, dz);
  return {
    mur, type: o.type, mode: o.mode ?? null, epaisseur: o.epaisseur ?? null, largeur: o.largeur, hauteur: aj.hauteur, allege: aj.allege,
    ...(o.hauteurConstante === false ? { hauteurConstante: false, points: (o.points || []).map((p) => ({ x: p.x, h: p.h })).reverse().map((p) => ({ x: r2((o.largeur || 0) - p.x), h: p.h })) } : {}),
    distanceCoinGauche, vitreHaut: !!o.vitreHaut, vitreBas: !!o.vitreBas, ouverture: inv(o.ouverture || 'interieur'), charniere: inv(o.charniere || 'gauche'), coulisse: inv(o.coulisse || 'gauche'),
  };
}

/**
 * Ouvertures déjà mesurées dans une autre pièce (même niveau) qui tombent sur le mur « mur » de la pièce « cur » :
 * murs en vis-à-vis, ouverture située le long de ce mur. Chacune : { salle, ref, o, distanceCoinGauche }.
 */
export function ouverturesVoisines(sl, cur, mur, communes = []) {
  const ps = poses(sl), et = etagesSalles(sl);
  const S = sl[cur];
  if (!S || !ps[cur] || !S.piece.ferme || mur >= S.piece.murs.length) return [];
  const loc = analyser(S.piece.murs, true).pts, n = S.piece.murs.length;
  const p = appliquer(ps[cur], loc[mur]), q = appliquer(ps[cur], loc[(mur + 1) % n]);
  const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L }, out = { x: u.y, y: -u.x };
  const res = [];
  for (const lib of ouvertureLibres(sl, communes, true)) {
    if (!lib.libre || lib.tremie || lib.ref === 'entree' || lib.salle === cur || et[lib.salle] !== et[cur] || !ps[lib.salle]) continue;
    const T = sl[lib.salle], o = lib.o;
    if (!T.piece.ferme || !(o.largeur > 0) || o.distanceCoinGauche == null) continue;
    const lt = analyser(T.piece.murs, true).pts, m = T.piece.murs.length;
    const a = appliquer(ps[lib.salle], lt[o.mur]), b = appliquer(ps[lib.salle], lt[(o.mur + 1) % m]);
    const Lt = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const v = { x: (b.x - a.x) / Lt, y: (b.y - a.y) / Lt };
    if (-(u.x * v.x + u.y * v.y) < Math.cos(5 * D2R)) continue; // murs en vis-à-vis
    const dT = o.distanceCoinGauche - decalCoin(vue({}, T), o.mur);
    const c = { x: a.x + v.x * (dT + o.largeur / 2), y: a.y + v.y * (dT + o.largeur / 2) };
    const perp = (c.x - p.x) * out.x + (c.y - p.y) * out.y; // distance, vers l'extérieur, du mur courant à l'ouverture voisine
    const e = epMur(S, mur) || epMur(T, o.mur);
    if (perp < -5 || perp > 60 || (e && Math.abs(perp - e) > 15)) continue;
    const t = (c.x - p.x) * u.x + (c.y - p.y) * u.y;
    if (t < 0 || t > L) continue;
    res.push({ salle: lib.salle, ref: lib.ref, o, distanceCoinGauche: Math.max(0, r2(t - o.largeur / 2 + decalCoin(vue({}, S), mur))) });
  }
  return res;
}

/** Paires d'ouvertures libres de deux pièces qui coïncident déjà (mesurées des deux côtés) : à relier d'office. */
export function communesProbables(sl, communes = []) {
  const ps = poses(sl), et = etagesSalles(sl);
  const libres = ouvertureLibres(sl, communes, true).filter((x) => x.libre && !x.tremie && x.ref !== 'entree');
  const res = [], pris = new Set();
  for (let i = 0; i < libres.length; i++) for (let k = i + 1; k < libres.length; k++) {
    const A = libres[i], B = libres[k];
    if (A.salle === B.salle || et[A.salle] !== et[B.salle] || pris.has(i) || pris.has(k)) continue;
    const ec = ecartCommune(sl, ps, { salle: A.salle, ref: A.ref }, { salle: B.salle, ref: B.ref });
    if (ec && ec.angle <= 5 && Math.abs(ec.along) <= 20 && Math.abs(ec.normal) <= 15 && Math.abs(ec.largeur) <= 15) { res.push({ a: { salle: A.salle, ref: A.ref }, b: { salle: B.salle, ref: B.ref } }); pris.add(i); pris.add(k); }
  }
  return res;
}

/** Réglages de la porte d'entrée de la nouvelle pièce, vus de l'autre côté du mur. */
export function entreeDepuis(o, epaisseur) {
  const inv = (v) => (v === 'gauche' ? 'droite' : v === 'droite' ? 'gauche' : v === 'interieur' ? 'exterieur' : v === 'exterieur' ? 'interieur' : v);
  return {
    epaisseurMur: epaisseur ?? o.epaisseur ?? null,
    porte: {
      largeur: o.largeur, hauteur: o.hauteur, allege: o.allege ?? null, vitreHaut: !!o.vitreHaut, vitreBas: !!o.vitreBas,
      ...(o.hauteurConstante === false ? { hauteurConstante: false, points: (o.points || []).map((p) => ({ x: r2((o.largeur || 0) - p.x), h: p.h })).reverse() } : {}),
      ouverture: inv(o.ouverture || 'interieur'), charniere: inv(o.charniere || 'gauche'),
      distanceCoinGauche: null, type: o.type, mode: o.mode || (o.type === 'porte' ? 'battante' : null),
      coulisse: inv(o.coulisse),
    },
  };
}

/** Description d'un décalage pour l'écran (vu de la pièce d'origine, face au mur partagé). */
export function texteDecalage(dec, base = { along: 0, normal: 0 }) {
  const da = dec.along - base.along, dn = dec.normal - base.normal;
  const morceaux = [];
  if (Math.abs(da) >= 1) morceaux.push(`${Math.round(Math.abs(da))} cm le long du mur, vers la ${da > 0 ? 'droite' : 'gauche'} (vu de la pièce d'origine, face au mur)`);
  if (Math.abs(dn) >= 1) morceaux.push(`${Math.round(Math.abs(dn))} cm ${dn > 0 ? 'plus loin du mur' : 'plus près du mur'}`);
  return morceaux.join(' et ');
}

/**
 * Plan d'ensemble en SVG. opt.selection : les ouvertures libres sont cliquables (data-ref="salle:ref").
 * opt.choisi : "salle:ref" mis en évidence. Vue : mur d'entrée de la pièce 1 en haut, comme les plans.
 */
/** Extrémités et centre (repère global) d'une ouverture {salle, ref}. */
function geoOuverture(sl, ps, x) {
  const s = sl[x.salle], pose = ps[x.salle], ov = s && pose && ouvertureDe(s, x.ref);
  if (!ov || !s.piece.ferme || ov.mur >= s.piece.murs.length) return null;
  const loc = analyser(s.piece.murs, true).pts, n = s.piece.murs.length;
  const p = appliquer(pose, loc[ov.mur]), q = appliquer(pose, loc[(ov.mur + 1) % n]);
  const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
  const d0 = ov.o.distanceCoinGauche - decalCoin(vue({}, s), ov.mur), w = ov.o.largeur;
  const A = { x: p.x + u.x * d0, y: p.y + u.y * d0 }, B = { x: p.x + u.x * (d0 + w), y: p.y + u.y * (d0 + w) };
  const dec = decalCoin(vue({}, s), ov.mur);
  return { A, B, c: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, w, e: Math.max(epMur(s, ov.mur), 8), u, O: { x: p.x - u.x * dec, y: p.y - u.y * dec }, d: ov.o.distanceCoinGauche };
}

export function planEnsembleSVG(etat, opt = {}) {
  const sl = salles(etat);
  const ps = poses(sl);
  const poly = polygones(sl, ps);
  const bad = new Set(chevauchements(sl, ps).flat());
  const libres = opt.selection ? ouvertureLibres(sl, etat.communes).filter((x) => !opt.seulesOuvertures || (!x.tremie && x.ref !== 'entree')) : [];
  const estChoisi = (id) => [].concat(opt.choisi || []).includes(id);
  const et = etagesSalles(sl);
  const tous = [];
  let svg = '';
  const niveauRef = opt.niveau == null ? null : (opt.niveau > 0 ? opt.niveau - 1 : opt.niveau + 1);
  const fantomes = niveauRef == null || niveauRef === opt.niveau ? [] : sl.map((s, j) => {
    if (!poly[j] || et[j] !== niveauRef || !et.includes(niveauRef)) return null;
    const n = s.piece.murs.length;
    const loc = analyser(s.piece.murs, true).pts.slice(0, n);
    return contourExterieur(loc, (i) => epMur(s, i)).map((p) => appliquer(ps[j], p));
  }).filter(Boolean);
  fantomes.forEach((f) => tous.push(...f));
  const exts = sl.map((s, j) => {
    if (!poly[j] || (opt.niveau != null && et[j] !== opt.niveau)) return null;
    const ep = (i) => epMur(s, i);
    const n = s.piece.murs.length;
    const loc = analyser(s.piece.murs, true).pts.slice(0, n);
    const E = contourExterieur(loc, ep).map((p) => appliquer(ps[j], p));
    tous.push(...E, ...poly[j]);
    return E;
  });
  if (!tous.length) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"></svg>';
  const xs = tous.map((p) => p.x), ys = tous.map((p) => p.y);
  // Zoom sur une ouverture commune à deux pièces : on ne montre que les environs des deux ouvertures.
  const zA = opt.zoomCommune ? geoOuverture(sl, ps, opt.zoomCommune.a) : null, zB = opt.zoomCommune ? geoOuverture(sl, ps, opt.zoomCommune.b) : null;
  const murZ = (z) => { const pl = poly[z.salle]; if (!pl) return null; const p = pl[z.mur], q = pl[(z.mur + 1) % pl.length]; return p && q ? { p, q, m: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, L: Math.hypot(q.x - p.x, q.y - p.y) } : null; };
  const mA = opt.zoomMurs ? murZ(opt.zoomMurs.a) : null, mB = opt.zoomMurs ? murZ(opt.zoomMurs.b) : null;
  const zoom = mA && mB ? { cx: (mA.m.x + mB.m.x) / 2, cy: (mA.m.y + mB.m.y) / 2, demi: Math.max(120, Math.max(mA.L, mB.L) * 0.6 + Math.hypot(mA.m.x - mB.m.x, mA.m.y - mB.m.y)) } : zA && zB ? { cx: (zA.c.x + zB.c.x) / 2, cy: (zA.c.y + zB.c.y) / 2, demi: Math.max(110, Math.max(zA.w, zB.w) * 1.6 + Math.hypot(zA.c.x - zB.c.x, zA.c.y - zB.c.y)) } : null;
  const taille = zoom ? zoom.demi * 2 : Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 200);
  const police = zoom ? taille / 30 : taille / 22, trait = zoom ? taille / 200 : taille / 170;
  const marge = police * 2.5;
  const minX = zoom ? zoom.cx - zoom.demi * 1.25 : Math.min(...xs) - marge, minY = zoom ? zoom.cy - zoom.demi : Math.min(...ys) - marge;
  const W = zoom ? zoom.demi * 2.5 : Math.max(...xs) + marge - minX, H = zoom ? zoom.demi * 2 : Math.max(...ys) + marge - minY;
  const P = (p) => `${r2(p.x)},${r2(p.y)}`;

  fantomes.forEach((f) => { svg += `<polygon points="${f.map(P).join(' ')}" fill="none" stroke="#8b98a5" stroke-opacity=".7" stroke-width="${r2(trait * 1.4)}" stroke-dasharray="${r2(trait * 5)} ${r2(trait * 4)}" pointer-events="none"/>`; });
  sl.forEach((s, j) => {
    if (!exts[j]) return;
    const mal = bad.has(j);
    const choisie = opt.pieceChoisie === j;
    svg += `<polygon data-piece="${j}" points="${exts[j].map(P).join(' ')}" fill="rgba(76,194,255,.30)" stroke="${choisie ? '#f0b429' : 'none'}" stroke-width="${r2(trait * 2.5)}" style="cursor:pointer"/>`;
    svg += `<polygon data-piece="${j}" style="cursor:pointer" points="${poly[j].map(P).join(' ')}" fill="${mal ? 'rgba(255,107,107,.30)' : '#18222c'}" stroke="${mal ? '#ff6b6b' : '#4cc2ff'}" stroke-width="${r2(trait * 1.4)}"/>`;
    const cx = poly[j].reduce((a, p) => a + p.x, 0) / poly[j].length, cy = poly[j].reduce((a, p) => a + p.y, 0) / poly[j].length;
    if (!zoom) svg += `<text x="${r2(cx)}" y="${r2(cy)}" fill="#e6edf3" font-size="${r2(police)}" font-weight="700" text-anchor="middle" dominant-baseline="middle" pointer-events="none" ${FONT}>${esc(nomSalle(s, j))}</text>`;
  });

  // Une seule pièce affichée : on écrit la longueur de chacun de ses murs.
  if (exts.filter(Boolean).length === 1) {
    const j = exts.findIndex(Boolean), pl = poly[j], n = pl.length;
    pl.forEach((p, i) => {
      const q = pl[(i + 1) % n], L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
      const d = epMur(sl[j], i) + police * 1.3;
      svg += `<text x="${r2((p.x + q.x) / 2 + u.y * d)}" y="${r2((p.y + q.y) / 2 - u.x * d + police * 0.33)}" fill="#e6edf3" font-size="${r2(police * 1.15)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${r2(sl[j].piece.murs[i].longueur)}</text>`;
    });
  }

  // Deux murs presque alignés : en rouge (pièce A) et en jaune (pièce B), avec le nom de la pièce et l'écart qui les sépare.
  if (mA && mB) {
    for (const [mm, z, col] of [[mA, opt.zoomMurs.a, '#ff6b6b'], [mB, opt.zoomMurs.b, '#f0b429']]) {
      svg += `<line x1="${r2(mm.p.x)}" y1="${r2(mm.p.y)}" x2="${r2(mm.q.x)}" y2="${r2(mm.q.y)}" stroke="${col}" stroke-width="${r2(trait * 4)}" stroke-linecap="round" pointer-events="none"/>`;
      const pl = poly[z.salle], cx = pl.reduce((s, p) => s + p.x, 0) / pl.length, cy = pl.reduce((s, p) => s + p.y, 0) / pl.length;
      const v = { x: cx - mm.m.x, y: cy - mm.m.y }, l = Math.hypot(v.x, v.y) || 1;
      svg += `<text x="${r2(mm.m.x + (v.x / l) * police * 2.2)}" y="${r2(mm.m.y + (v.y / l) * police * 2.2 + police * 0.33)}" fill="${col}" font-size="${r2(police * 1.1)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${esc(nomSalle(sl[z.salle], z.salle))}</text>`;
    }
    const u = { x: (mA.q.x - mA.p.x) / mA.L, y: (mA.q.y - mA.p.y) / mA.L }, n = { x: u.y, y: -u.x };
    const e = (mB.m.x - mA.m.x) * n.x + (mB.m.y - mA.m.y) * n.y;
    if (Math.abs(e) > 0.05) {
      const x1 = mA.m.x, y1 = mA.m.y, x2 = mA.m.x + n.x * e, y2 = mA.m.y + n.y * e;
      svg += `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="#e6edf3" stroke-width="${r2(trait * 1.6)}" pointer-events="none"/>`;
      svg += `<text x="${r2((x1 + x2) / 2 + u.x * police * 1.6)}" y="${r2((y1 + y2) / 2 + u.y * police * 1.6 + police * 0.33)}" fill="#e6edf3" font-size="${r2(police * 1.15)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${Math.abs(r2(e))} cm</text>`;
    } else svg += `<text x="${r2(zoom.cx)}" y="${r2(zoom.cy + zoom.demi * 0.85)}" fill="#7ee787" font-size="${r2(police * 1.15)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>alignés ✓</text>`;
  }

  // Mur choisi pour modification.
  if (opt.murChoisi && poly[opt.murChoisi.piece]) {
    const j = opt.murChoisi.piece, i = opt.murChoisi.mur, pl = poly[j];
    const p = pl[i], q = pl[(i + 1) % pl.length];
    if (p && q) svg += `<line x1="${r2(p.x)}" y1="${r2(p.y)}" x2="${r2(q.x)}" y2="${r2(q.y)}" stroke="#ff6b6b" stroke-width="${r2(trait * 4)}" stroke-linecap="round" pointer-events="none"/>`;
  }

  // Ouvertures de chaque pièce (la porte d'entrée de Pièce n>1 est celle de la pièce d'origine : on ne la redessine pas).
  sl.forEach((s, j) => {
    if (!exts[j]) return;
    const n = s.piece.murs.length;
    const liste = listeOuvertures(vue(etat, s), n);
    liste.forEach(({ o, mur, brut }) => {
      let k = (s.ouvertures || []).indexOf(brut || o);
      if (k < 0) { if (s.lien) return; k = 'entree'; }
      const loc = analyser(s.piece.murs, true).pts;
      const p = appliquer(ps[j], loc[mur]), q = appliquer(ps[j], loc[(mur + 1) % n]);
      const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
      const nn = { x: -u.y, y: u.x };
      const e = Math.max(epMur(s, mur), 8);
      const a = { x: p.x + u.x * o.distanceCoinGauche, y: p.y + u.y * o.distanceCoinGauche };
      const b = { x: p.x + u.x * (o.distanceCoinGauche + o.largeur), y: p.y + u.y * (o.distanceCoinGauche + o.largeur) };
      const couleur = o.type === 'fenetre' ? '#7fd6ff' : o.type === 'ouverture' ? '#3fb97f' : '#f0b429';
      const A2 = { x: a.x - nn.x * e, y: a.y - nn.y * e }, B2 = { x: b.x - nn.x * e, y: b.y - nn.y * e };
      svg += `<polygon points="${[a, b, B2, A2].map(P).join(' ')}" fill="${couleur}" fill-opacity="${o.type === 'ouverture' ? 0.35 : 0.8}"/>`;
      const sel = libres.find((x) => x.salle === j && x.ref === k) || null;
      if (sel) {
        const m = { x: (a.x + b.x) / 2 - nn.x * e / 2, y: (a.y + b.y) / 2 - nn.y * e / 2 };
        const id = `${j}:${k}`;
        const choisi = estChoisi(id);
        if (sel.libre) {
          svg += `<circle data-ref="${id}" cx="${r2(m.x)}" cy="${r2(m.y)}" r="${r2(police * (choisi ? 1.5 : 1.15))}" fill="${choisi ? '#ff6b6b' : 'rgba(255,107,107,.25)'}" stroke="#ff6b6b" stroke-width="${r2(trait * 1.6)}" style="cursor:pointer"/>`;
        } else {
          svg += `<text x="${r2(m.x - nn.x * police * 1.2)}" y="${r2(m.y - nn.y * police * 1.2)}" fill="#3fb97f" font-size="${r2(police)}" text-anchor="middle" dominant-baseline="middle" ${FONT}>↔</text>`;
        }
      }
    });
  });

  // Trémies : celles de chaque pièce du niveau, et celle par laquelle on est monté (ou descendu) pour y arriver.
  sl.forEach((s, j) => {
    if (!exts[j]) return;
    const dessiner = (pl, texte, ref, libre) => {
      if (!pl) return;
      const g = pl.map((p) => appliquer(ps[j], p));
      svg += `<polygon points="${g.map(P).join(' ')}" fill="rgba(199,146,234,.28)" stroke="#c792ea" stroke-width="${r2(trait * 2)}" stroke-dasharray="${r2(trait * 6)} ${r2(trait * 4)}" pointer-events="none"/>`;
      const cx = g.reduce((q, p) => q + p.x, 0) / g.length, cy = g.reduce((q, p) => q + p.y, 0) / g.length;
      svg += `<text x="${r2(cx)}" y="${r2(cy + police * 0.3)}" fill="#c792ea" font-size="${r2(police * 0.85)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${texte}</text>`;
      if (ref != null && libre) {
        const id = `${j}:${ref}`, choisi = estChoisi(id);
        svg += `<circle data-ref="${id}" cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(police * (choisi ? 1.9 : 1.5))}" fill="${choisi ? '#ff6b6b' : 'rgba(255,107,107,.25)'}" stroke="#ff6b6b" stroke-width="${r2(trait * 1.6)}" style="cursor:pointer"/>`;
      }
    };
    // Escalier d'une trémie (dessiné dans le repère global de la pièce qui porte la trémie).
    const escalier = (sa, ja, t) => {
      if (!t || !t.escalier || !t.escalier.present) return;
      const g = geometrieEscalier(sa, t, t.escalier, hauteurAFranchir(sa, t));
      if (!g) return;
      const G = (p) => appliquer(ps[ja], p);
      g.marches.forEach((m) => { svg += `<polygon points="${m.poly.map((p) => P(G(p))).join(' ')}" fill="rgba(155,209,107,.16)" stroke="#9bd16b" stroke-width="${r2(trait * 0.9)}" pointer-events="none"/>`; });
      const a = G(g.haut.centre), d0 = g.haut.direction, b = G({ x: g.haut.centre.x + d0.x, y: g.haut.centre.y + d0.y });
      const dl = Math.hypot(b.x - a.x, b.y - a.y) || 1, d = { x: (b.x - a.x) / dl, y: (b.y - a.y) / dl }, nn = { x: -d.y, y: d.x }, h = police * 0.9;
      const f = { x: a.x + d.x * h * 1.6, y: a.y + d.y * h * 1.6 };
      svg += `<line x1="${r2(a.x - d.x * h * 1.2)}" y1="${r2(a.y - d.y * h * 1.2)}" x2="${r2(f.x)}" y2="${r2(f.y)}" stroke="#9bd16b" stroke-width="${r2(trait * 2.2)}" pointer-events="none"/><polygon points="${P(f)} ${P({ x: f.x - d.x * h + nn.x * h * 0.6, y: f.y - d.y * h + nn.y * h * 0.6 })} ${P({ x: f.x - d.x * h - nn.x * h * 0.6, y: f.y - d.y * h - nn.y * h * 0.6 })}" fill="#9bd16b" pointer-events="none"/>`;
    };
    (s.tremies || []).forEach((t, k) => {
      if (t.sens !== 'sol') escalier(s, j, t);
      const pl = polygoneTremie(s, t);
      const lib = libres.find((x) => x.salle === j && x.ref === refTremie(k));
      dessiner(pl, t.sens === 'sol' ? '▼ trémie' : '▲ trémie', refTremie(k), opt.selection && lib && lib.libre);
    });
    if (s.lien && estRefTremie(s.lien.ouv) && sl[s.lien.de]) {
      const t = (sl[s.lien.de].tremies || [])[indexTremie(s.lien.ouv)];
      if (t && t.sens === 'sol') escalier(sl[s.lien.de], s.lien.de, t);
      if (t) dessiner(polygoneTremieEtage(s, s.lien, t), t.sens === 'sol' ? '▲ trémie' : '▼ trémie', null, false);
    }
  });

  // Les deux ouvertures censées être la même : l'une en rouge, l'autre en jaune, reliées par un trait pointillé.
  if (zoom && opt.zoomCommune) {
    [[zA, '#ff6b6b', opt.zoomCommune.a], [zB, '#f0b429', opt.zoomCommune.b]].forEach(([g, col, ref]) => {
      const nn = { x: -g.u.y, y: g.u.x };
      const a2 = { x: g.A.x - nn.x * g.e, y: g.A.y - nn.y * g.e }, b2 = { x: g.B.x - nn.x * g.e, y: g.B.y - nn.y * g.e };
      svg += `<polygon points="${[g.A, g.B, b2, a2].map(P).join(' ')}" fill="${col}" fill-opacity=".55" stroke="${col}" stroke-width="${r2(trait * 1.8)}" pointer-events="none"/>`;
      svg += `<circle cx="${r2(g.c.x)}" cy="${r2(g.c.y)}" r="${r2(trait * 3)}" fill="${col}" pointer-events="none"/>`;
      // Nom de la pièce, côté intérieur de son mur, bien visible dans le cadre.
      svg += `<text x="${r2(g.c.x + nn.x * police * 6.2)}" y="${r2(g.c.y + nn.y * police * 6.2 + police * 0.4)}" fill="#e6edf3" stroke="#0f1419" stroke-width="${r2(police * 0.35)}" paint-order="stroke" font-size="${r2(police * 1.3)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${esc(nomSalle(sl[ref.salle], ref.salle))}</text>`;
      // Cote : du coin gauche du mur au bord gauche de l'ouverture (côté intérieur de la pièce).
      const dec = police * 1.6, O2 = { x: g.O.x + nn.x * dec, y: g.O.y + nn.y * dec }, A2 = { x: g.A.x + nn.x * dec, y: g.A.y + nn.y * dec };
      const tk = (p) => `<line x1="${r2(p.x - nn.x * police * 0.5)}" y1="${r2(p.y - nn.y * police * 0.5)}" x2="${r2(p.x + nn.x * police * 0.5)}" y2="${r2(p.y + nn.y * police * 0.5)}" stroke="${col}" stroke-width="${r2(trait * 1.5)}" pointer-events="none"/>`;
      svg += `<line x1="${r2(O2.x)}" y1="${r2(O2.y)}" x2="${r2(A2.x)}" y2="${r2(A2.y)}" stroke="${col}" stroke-width="${r2(trait * 1.5)}" pointer-events="none"/>` + tk(O2) + tk(A2);
      svg += `<text x="${r2((O2.x + A2.x) / 2 + nn.x * police * 1.1)}" y="${r2((O2.y + A2.y) / 2 + nn.y * police * 1.1 + police * 0.35)}" fill="${col}" font-size="${r2(police * 1.1)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${r2(g.d)}</text>`;
    });
    svg += `<line x1="${r2(zA.c.x)}" y1="${r2(zA.c.y)}" x2="${r2(zB.c.x)}" y2="${r2(zB.c.y)}" stroke="#e6edf3" stroke-width="${r2(trait * 1.4)}" stroke-dasharray="${r2(trait * 4)} ${r2(trait * 3)}" pointer-events="none"/>`;
  }

  // Flèche du nord (repère de la pièce 1 : nord = (sin α, cos α), α = direction visée vers la porte).
  if (etat.azimut != null) {
    const al = etat.azimut * D2R, vx = Math.sin(al), vy = Math.cos(al);
    const R = police * 2, cx = minX + W - R * 1.5, cy = minY + R * 1.6;
    svg += `<line x1="${r2(cx - vx * R * 0.6)}" y1="${r2(cy - vy * R * 0.6)}" x2="${r2(cx + vx * R)}" y2="${r2(cy + vy * R)}" stroke="#e6edf3" stroke-width="${r2(trait * 1.3)}"/>`;
    svg += `<text x="${r2(cx + vx * R * 1.5)}" y="${r2(cy + vy * R * 1.5)}" fill="#e6edf3" font-size="${r2(police * 0.9)}" font-weight="700" text-anchor="middle" dominant-baseline="middle" ${FONT}>N</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(minX)} ${r2(minY)} ${r2(W)} ${r2(H)}">${svg}</svg>`;
}

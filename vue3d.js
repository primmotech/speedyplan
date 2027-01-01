// Vue 3D de la pièce : murs avec épaisseur, hauteurs (constantes ou variables), portes et fenêtres découpées.
// Moteur maison (projection orthographique + tri des faces), sans dépendance, qui fonctionne hors ligne.
import { analyser } from './geometry.js';
import { listeOuvertures, contourExterieur } from './plan.js';
import { salles, poses, vue, appliquer, etagesSalles } from './assemblage.js';
import { geometrieEscalier, hauteurAFranchir } from './escalier.js';
import { polygoneTremie, polygoneTremieEtage, estRefTremie, indexTremie, refTremie } from './tremie.js';

/** Hauteur (interpolée) d'une liste de points {x, h} triés. */
const interp = (P, s) => {
  if (s <= P[0].x) return P[0].h;
  const d = P[P.length - 1];
  if (s >= d.x) return d.h;
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; if (s <= b.x) return b.x === a.x ? b.h : a.h + ((b.h - a.h) * (s - a.x)) / (b.x - a.x); }
  return d.h;
};

const DEF = { porte: { h: 215, allege: 0 }, ouverture: { h: 215, allege: 0 }, fenetre: { h: 110, allege: 90 } };
const HBASE = 250;

/** Profil de hauteur d'un mur : fonction H(s) (s en cm depuis le premier coin) et points de rupture. */
function profilMur(etat, i) {
  const h = etat.hauteurs && etat.hauteurs[i];
  if (h && h.constante === false) {
    const pts = (h.points || []).filter((p) => p.x != null && p.h > 0).sort((a, b) => a.x - b.x);
    if (pts.length) {
      const H = (s) => {
        if (s <= pts[0].x) return pts[0].h;
        const d = pts[pts.length - 1];
        if (s >= d.x) return d.h;
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k];
          if (s <= b.x) return b.x === a.x ? b.h : a.h + ((b.h - a.h) * (s - a.x)) / (b.x - a.x);
        }
        return d.h;
      };
      return { H, bps: pts.map((p) => p.x) };
    }
  }
  const v = h && h.valeur > 0 ? h.valeur : HBASE;
  return { H: () => v, bps: [] };
}

/** Construit les faces 3D (repère : x, y = -y du plan, z vers le haut). null si la pièce n'est pas fermée. */
export function construire(etat) {
  const murs = etat.piece.murs, n = murs.length;
  if (!etat.piece.ferme || n < 3) return null;
  const P = analyser(murs, true).pts.slice(0, n);
  const ep = (i) => (etat.epaisseurs && etat.epaisseurs[i] > 0 ? etat.epaisseurs[i] : 0);
  const E = contourExterieur(P, ep);
  const ouvs = listeOuvertures(etat, n);
  const W = (x, y, z) => ({ x, y: -y, z });
  const faces = [];
  const sortant = [];
  let hmax = 0;

  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1) { sortant.push({ x: 0, y: 0 }); continue; }
    const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    const out = { x: u.y, y: -u.x };
    sortant.push({ x: out.x, y: -out.y });
    const t = ep(i);
    const I = (s, z) => W(p.x + u.x * s, p.y + u.y * s, z);
    const O = (s, z) => {
      if (s <= 0.001) return W(E[i].x, E[i].y, z);
      if (s >= L - 0.001) return W(E[(i + 1) % n].x, E[(i + 1) % n].y, z);
      return W(p.x + u.x * s + out.x * t, p.y + u.y * s + out.y * t, z);
    };
    const M = (s, z) => W(p.x + u.x * s + out.x * t / 2, p.y + u.y * s + out.y * t / 2, z);
    const { H, bps } = profilMur(etat, i);
    const mine = ouvs.filter((x) => x.mur === i).map(({ o }) => {
      const d = DEF[o.type || 'porte'];
      // distance négative : l'ouverture s'enfonce dans le mur précédent (ou dépasse le coin suivant) : plus de montant dans le coin
      const ouvG = o.distanceCoinGauche < -0.001, ouvD = o.distanceCoinGauche + o.largeur > L + 0.001;
      const s0 = ouvG ? 0 : Math.max(0.5, o.distanceCoinGauche), s1 = ouvD ? L : Math.min(L - 0.5, o.distanceCoinGauche + o.largeur);
      const zr = (o.type || 'porte') !== 'porte' ? (o.allege != null && (o.allege >= 0 || (o.type === 'ouverture' && Number.isFinite(o.allege))) ? o.allege : d.allege) : 0;
      const z0 = Math.max(0, zr); // sous le sol : le mur s'arrête au sol, le haut de l'ouverture reste à zr + hauteur
      const pts = o.hauteurConstante === false && Array.isArray(o.points) ? o.points.filter((p) => p.x != null && p.h > 0).map((p) => ({ x: o.distanceCoinGauche + p.x, h: p.h })).sort((a, b) => a.x - b.x) : null;
      const variable = pts && pts.length >= 2;
      const hh = variable ? Math.max(...pts.map((p) => p.h)) : (o.hauteur > 0 ? o.hauteur : d.h);
      const topAt = (s) => zr + (variable ? interp(pts, s) : hh);
      return { o, s0, s1, ouvG, ouvD, z0, z1: zr + hh, pts: variable ? pts : null, topAt };
    }).filter((x) => x.s1 - x.s0 > 1);
    // Feuilles de porte et de fenêtre, dessinées entrouvertes du bon côté. Renvoie false si l'ouverture reste dessinée fermée (fenêtre fixe).
    const Pd = (sv, d, z) => W(p.x + u.x * sv - out.x * d, p.y + u.y * sv - out.y * d, z); // d > 0 : vers l'intérieur de la pièce
    const feuille = (kind, a, b, z0, z1) => faces.push({ mur: i, kind, pts: [a(z0), b(z0), b(z1), a(z1)] });
    const feuilles = (x, type, z0, z1) => {
      const o = x.o, mode = o.mode || (type === 'fenetre' ? 'fixe' : 'battante'), w = x.s1 - x.s0;
      const sens = o.ouverture === 'exterieur' ? -1 : 1, gch = o.charniere !== 'droite';
      const dh = sens > 0 ? 0 : -t; // la charnière est sur la face du mur du côté où la feuille s'ouvre
      const kind = type === 'fenetre' ? 'glass' : 'door';
      const battant = (h, libre, largeur, angleDeg) => {
        const dir = libre > h ? 1 : -1, a = (angleDeg * Math.PI) / 180;
        const A = (z) => Pd(h, dh, z), B = (z) => Pd(h + dir * largeur * Math.cos(a), dh + sens * largeur * Math.sin(a), z);
        feuille(kind, A, B, z0, z1);
      };
      if (type === 'porte' && mode === 'battante') { battant(gch ? x.s0 : x.s1, gch ? x.s1 : x.s0, w, 70); return true; }
      if (type === 'porte' && mode === 'coulissante') {
        const g = o.coulisse !== 'droite', a = Math.max(0, g ? x.s0 - w * 0.5 : x.s0 + w * 0.5), b = Math.min(L, a + w);
        feuille(kind, (z) => Pd(a, 4, z), (z) => Pd(b, 4, z), z0, z1);
        return true;
      }
      if (type === 'fenetre' && mode === 'double') {
        const mil = (x.s0 + x.s1) / 2;
        battant(x.s0, mil, w / 2, 55); battant(x.s1, mil, w / 2, 55);
        return true;
      }
      if (type === 'fenetre' && mode === 'battant') { battant(gch ? x.s0 : x.s1, gch ? x.s1 : x.s0, w, 55); return true; }
      if (type === 'fenetre' && mode === 'oscillo') { // basculée : le haut s'écarte vers l'intérieur
        const A = (sv, z, d) => Pd(sv, d, z), pen = Math.min(35, (z1 - z0) * 0.3);
        faces.push({ mur: i, kind, pts: [A(x.s0, z0, 0), A(x.s1, z0, 0), A(x.s1, z1, pen), A(x.s0, z1, pen)] });
        return true;
      }
      return false;
    };
    const cuts = new Set([0, L]);
    for (const b of bps) if (b > 0 && b < L) cuts.add(b);
    for (const x of mine) { cuts.add(x.s0); cuts.add(x.s1); if (x.pts) for (const p of x.pts) if (p.x > x.s0 && p.x < x.s1) cuts.add(p.x); }
    const xs = [...cuts].sort((a, b) => a - b);

    for (let k = 1; k < xs.length; k++) {
      const xa = xs[k - 1], xb = xs[k];
      if (xb - xa < 0.01) continue;
      // hauteurs juste à droite de xa et juste à gauche de xb : un « cran » (deux points de même abscisse) reste vertical
      const topA = H(xa + 0.001), topB = H(xb - 0.001);
      hmax = Math.max(hmax, topA, topB, H(xa), H(xb));
      const xm = (xa + xb) / 2;
      const ovs = mine.filter((x) => xm >= x.s0 && xm <= x.s1).sort((a, b) => a.z0 - b.z0); // plusieurs ouvertures superposées sur le même tronçon (ex. une porte et, au-dessus, une fente)
      const quad = (z1a, z1b, z2a, z2b, avecCap) => {
        faces.push({ mur: i, kind: 'inner', pts: [I(xa, z1a), I(xb, z1b), I(xb, z2b), I(xa, z2a)] });
        faces.push({ mur: i, kind: 'outer', pts: [O(xa, z1a), O(xb, z1b), O(xb, z2b), O(xa, z2a)] });
        if (avecCap) faces.push({ mur: i, kind: 'cap', pts: [I(xa, z2a), I(xb, z2b), O(xb, z2b), O(xa, z2a)] });
      };
      if (!ovs.length) quad(0, 0, topA, topB, true);
      else {
        let ca = 0, cb = 0; // bas du plein courant
        for (const ov of ovs) {
          const la = Math.min(ov.z0, topA), lb = Math.min(ov.z0, topB);
          if (la - ca > 0.5 || lb - cb > 0.5) quad(ca, cb, Math.max(la, ca), Math.max(lb, cb), false);
          ca = Math.max(ca, ov.topAt(xa + 0.001)); cb = Math.max(cb, ov.topAt(xb - 0.001));
        }
        if (Math.max(topA - ca, topB - cb) > 0.5) quad(ca, cb, Math.max(topA, ca), Math.max(topB, cb), true);
        // sinon l'ouverture monte jusqu'au dessus du mur : pas de linteau, pas de dessus ici
      }
    }
    for (const x of mine) {
      if (x.pts) { // dessus en pente : une bande par tronçon
        const rv = (a, b, c, d) => faces.push({ mur: i, kind: 'reveal', pts: [a, b, c, d] });
        const ty = x.o.type || 'porte';
        const zA = Math.min(x.topAt(x.s0 + 0.001), H(x.s0 + 0.001)), zB = Math.min(x.topAt(x.s1 - 0.001), H(x.s1 - 0.001)), zb = x.z0;
        if (!x.ouvG) rv(I(x.s0, zb), I(x.s0, zA), O(x.s0, zA), O(x.s0, zb));
        if (!x.ouvD) rv(I(x.s1, zb), I(x.s1, zB), O(x.s1, zB), O(x.s1, zb));
        if (zb > 0.5) rv(I(x.s0, zb), I(x.s1, zb), O(x.s1, zb), O(x.s0, zb));
        const ss = xs.filter((v) => v >= x.s0 - 0.001 && v <= x.s1 + 0.001);
        for (let q = 1; q < ss.length; q++) {
          const a = ss[q - 1], b = ss[q];
          const za = Math.min(x.topAt(a + 0.001), H(a + 0.001)), zbb = Math.min(x.topAt(b - 0.001), H(b - 0.001));
          rv(I(a, za), I(b, zbb), O(b, zbb), O(a, za));
          if (ty !== 'ouverture') faces.push({ mur: i, kind: ty === 'fenetre' ? 'glass' : 'door', pts: [M(a, zb), M(b, zb), M(b, zbb), M(a, za)] });
        }
        continue;
      }
      const top = Math.min(H(x.s0), H(x.s1));
      const z1 = Math.min(x.z1, top), z0 = Math.min(x.z0, z1);
      const rev = (a, b, c, d) => faces.push({ mur: i, kind: 'reveal', pts: [a, b, c, d] });
      if (!x.ouvG) rev(I(x.s0, z0), I(x.s0, z1), O(x.s0, z1), O(x.s0, z0));
      if (!x.ouvD) rev(I(x.s1, z0), I(x.s1, z1), O(x.s1, z1), O(x.s1, z0));
      if (z0 > 0.5) rev(I(x.s0, z0), I(x.s1, z0), O(x.s1, z0), O(x.s0, z0));
      if (z1 < top - 0.5) rev(I(x.s0, z1), I(x.s1, z1), O(x.s1, z1), O(x.s0, z1));
      const type = x.o.type || 'porte';
      if (type !== 'ouverture') {
        if (!feuilles(x, type, z0, z1)) faces.push({ mur: i, kind: type === 'fenetre' ? 'glass' : 'door', pts: [M(x.s0, z0), M(x.s1, z0), M(x.s1, z1), M(x.s0, z1)] });
      }
    }
  }

  faces.push({ mur: -1, kind: 'floor', pts: P.map((p) => W(p.x, p.y, 0)) });
  const cx = P.reduce((s, p) => s + p.x, 0) / n, cy = P.reduce((s, p) => s + p.y, 0) / n;
  hmax = hmax || HBASE;
  const rayon = Math.max(...E.map((p) => Math.hypot(p.x - cx, p.y - cy)), hmax / 2);
  return { faces, sortant, E, centre: { x: cx, y: -cy, z: hmax / 2 }, rayon: Math.hypot(rayon, hmax / 2), hmax };
}

/** Toutes les pièces assemblées (celles qui sont fermées et placées). null s'il n'y en a aucune. */
export function construireTout(etat) {
  const sl = salles(etat), ps = poses(sl);
  const faces = [], sortant = [];
  const et = etagesSalles(sl);
  let hmax = 0;
  // Niveau du sol de chaque pièce : celui de la pièce d'origine + la marche de passage (montante +, descendante −).
  const niveaux = new Array(sl.length).fill(null);
  const decs = new Array(sl.length).fill(null); // indice du premier mur de chaque pièce dans `sortant`
  const modeles = sl.map((s) => (s && s.piece && s.piece.ferme ? construire(vue(etat, s)) : null));
  const niveau = (j, garde = 0) => {
    if (niveaux[j] != null) return niveaux[j];
    const l = sl[j] && sl[j].lien;
    if (!l || garde > 50 || !sl[l.de]) return (niveaux[j] = 0);
    const base = niveau(l.de, garde + 1);
    if (estRefTremie(l.ouv)) {
      const t = (sl[l.de].tremies || [])[indexTremie(l.ouv)] || {};
      const ep = Number(t.plancher) || 25;
      niveaux[j] = t.sens === 'sol' ? base - ep - (modeles[j] ? modeles[j].hmax : 250) : base + (modeles[l.de] ? modeles[l.de].hmax : 250) + ep;
    } else niveaux[j] = base + (Number(l.seuil) || 0);
    return niveaux[j];
  };
  // Sol extérieur : plus bas que le sol de la pièce d'entrée de la hauteur du seuil ; absent s'il n'y a pas de seuil ou si une pièce descend plus bas (cave).
  const hs = etat.seuil && Number(etat.seuil.hauteur) > 0 ? Number(etat.seuil.hauteur) : 0;
  const racine = sl.findIndex((x, j) => x && !x.lien && ps[j] && modeles[j]);
  const planSol = -hs;
  sl.forEach((_, j) => niveau(j));
  const solActif = hs > 0 && racine >= 0 && Math.min(...niveaux.filter((v, j) => v != null && ps[j] && modeles[j])) >= planSol;
  sl.forEach((s, j) => {
    if (!ps[j]) return;
    const dz = niveau(j);
    const m = modeles[j];
    if (!m) return;
    const dec = sortant.length;
    decs[j] = dec;
    const pose = ps[j];
    const T = (p) => { const g = appliquer(pose, { x: p.x, y: -p.y }); return { x: g.x, y: -g.y, z: p.z + dz }; };
    // Trous du plancher : trémies de sol de la pièce, et trémie de plafond du dessous (pièce d'étage).
    const trous = [];
    (s.tremies || []).forEach((t) => { if (t.sens === 'sol') { const g = polygoneTremie(s, t); if (g) trous.push(g); } });
    if (s.lien && estRefTremie(s.lien.ouv) && sl[s.lien.de]) {
      const t = (sl[s.lien.de].tremies || [])[indexTremie(s.lien.ouv)];
      if (t && t.sens !== 'sol') { const g = polygoneTremieEtage(s, s.lien, t); if (g) trous.push(g); }
    }
    for (const f of m.faces) {
      const nf = { ...f, mur: f.mur < 0 ? -1 : f.mur + dec, pts: f.pts.map(T), niv: et[j] };
      if (f.kind === 'floor') { nf.z = dz; nf.trous = trous.map((g) => g.map((p) => T({ x: p.x, y: -p.y, z: 0 }))); }
      faces.push(nf);
    }
    // Épaisseur du plancher sous une pièce d'étage : comble l'espace entre les murs du dessous et ceux du dessus.
    if (s.lien && estRefTremie(s.lien.ouv) && sl[s.lien.de] && m.E) {
      const t0 = (sl[s.lien.de].tremies || [])[indexTremie(s.lien.ouv)] || {};
      const ep0 = Number(t0.plancher) || 25;
      const E = m.E, nE = E.length;
      if (t0.sens !== 'sol') for (let i = 0; i < nE; i++) {
        const a = E[i], b = E[(i + 1) % nE];
        faces.push({ mur: i + dec, kind: 'outer', niv: et[j], pts: [T({ x: a.x, y: -a.y, z: -ep0 }), T({ x: b.x, y: -b.y, z: -ep0 }), T({ x: b.x, y: -b.y, z: 0 }), T({ x: a.x, y: -a.y, z: 0 })] });
      }
    }
    // Murs de façade du rez-de-chaussée : prolongés vers le bas jusqu'au sol extérieur (soubassement sous le seuil).
    if (solActif && et[j] === et[racine] && m.E && dz > planSol) {
      const E = m.E, nE = E.length;
      for (let i = 0; i < nE; i++) {
        const a = E[i], b = E[(i + 1) % nE];
        faces.push({ mur: i + dec, kind: 'outer', niv: et[j], pts: [T({ x: a.x, y: -a.y, z: planSol - dz }), T({ x: b.x, y: -b.y, z: planSol - dz }), T({ x: b.x, y: -b.y, z: 0 }), T({ x: a.x, y: -a.y, z: 0 })] });
      }
    }
    // Marches extérieures (pas des escaliers) : blocs posés contre le mur, du sol extérieur jusqu'au niveau de la pièce.
    if (solActif && et[j] === et[racine] && (s.marches || []).length && dz - planSol > 0) {
      const Ph = analyser(s.piece.murs, true).pts, nn = s.piece.murs.length, hh = dz - planSol;
      for (const mc of s.marches) {
        if (!(mc.nombre > 0 && mc.longueur > 0 && mc.profondeur > 0 && mc.distanceCoinGauche != null) || mc.mur >= nn) continue;
        const i = mc.mur, p = Ph[i], q = Ph[(i + 1) % nn], Lm = Math.hypot(q.x - p.x, q.y - p.y);
        if (Lm < 1) continue;
        const u = { x: (q.x - p.x) / Lm, y: (q.y - p.y) / Lm }, out = { x: u.y, y: -u.x };
        const t = s.epaisseurs && s.epaisseurs[i] > 0 ? s.epaisseurs[i] : 0;
        const Nn = Math.round(mc.nombre), h = hh / (Nn + 1), s0 = mc.distanceCoinGauche, s1 = s0 + mc.longueur, zb = planSol - dz;
        const pt = (sv, dv, z) => T({ x: p.x + u.x * sv + out.x * (t + dv), y: -(p.y + u.y * sv + out.y * (t + dv)), z });
        for (let k = 1; k <= Nn; k++) {
          const a = (k - 1) * mc.profondeur, b = k * mc.profondeur, zt = -k * h;
          faces.push({ mur: i + dec, kind: 'stair', niv: et[j], pts: [pt(s0, a, zt), pt(s1, a, zt), pt(s1, b, zt), pt(s0, b, zt)] });
          faces.push({ mur: i + dec, kind: 'stairR', niv: et[j], pts: [pt(s0, b, zb), pt(s1, b, zb), pt(s1, b, zt), pt(s0, b, zt)] });
          faces.push({ mur: i + dec, kind: 'stairR', niv: et[j], pts: [pt(s0, a, zb), pt(s0, b, zb), pt(s0, b, zt), pt(s0, a, zt)] });
          faces.push({ mur: i + dec, kind: 'stairR', niv: et[j], pts: [pt(s1, a, zb), pt(s1, b, zb), pt(s1, b, zt), pt(s1, a, zt)] });
        }
      }
    }
    // Escaliers des trémies de cette pièce : marches (dessus) et contremarches.
    (s.tremies || []).forEach((t, k) => {
      if (!t.escalier || !t.escalier.present) return;
      let hc;
      if (t.sens === 'sol') { const e = sl.findIndex((x) => x && x.lien && x.lien.de === j && x.lien.ouv === refTremie(k)); hc = e >= 0 && modeles[e] ? modeles[e].hmax : undefined; }
      const H = hauteurAFranchir(s, t, hc);
      const g = geometrieEscalier(s, t, t.escalier, H);
      if (!g) return;
      const bas = t.sens === 'sol' ? dz - H : dz;
      const P3 = (p, z) => T({ x: p.x, y: -p.y, z: bas + z });
      g.marches.forEach((mc) => {
        faces.push({ mur: -2, niv: et[j], kind: 'stair', pts: mc.poly.map((p) => P3(p, mc.z)) });
        if (mc.riser) faces.push({ mur: -2, niv: et[j], kind: 'stairR', pts: [P3(mc.riser[0], mc.z - g.contremarche), P3(mc.riser[1], mc.z - g.contremarche), P3(mc.riser[1], mc.z), P3(mc.riser[0], mc.z)] });
      });
    });
    for (const o of m.sortant) {
      const ox = o.x, oy = -o.y;
      sortant.push({ x: pose.c * ox - pose.s * oy, y: -(pose.s * ox + pose.c * oy) });
    }
    hmax = Math.max(hmax, m.hmax + dz);
  });
  if (!faces.length) return null;
  const pts = faces.flatMap((f) => f.pts);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const zs = pts.map((p) => p.z);
  const zmin = Math.min(...zs), zmax = Math.max(...zs);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const demi = (zmax - zmin) / 2;
  const rayon = Math.max(...pts.map((p) => Math.hypot(p.x - cx, p.y - cy)), demi);
  const paires = pairesCoplanaires(faces);
  // Sol extérieur : un rectangle plat sous toute la maison, plus bas que le sol de la pièce d'entrée de la hauteur du seuil (route, trottoir, terrain).
  const cotes = [];
  if (solActif) {
    const marge = 120, x0 = Math.min(...xs) - marge, x1 = Math.max(...xs) + marge, y0 = Math.min(...ys) - marge, y1 = Math.max(...ys) + marge;
    faces.push({ mur: -1, kind: 'sol', niv: 0, pts: [{ x: x0, y: y0, z: planSol }, { x: x1, y: y0, z: planSol }, { x: x1, y: y1, z: planSol }, { x: x0, y: y1, z: planSol }] });
    // Cote verticale devant l'ouverture d'entrée (mur 1 de la pièce d'entrée) : du sol extérieur au sol de la pièce.
    const fm = faces.find((f) => f.mur === decs[racine] && f.kind === 'outer');
    const o = sortant[decs[racine]];
    if (false && fm && o) { // la cote du seuil n'est plus écrite sur le plan 3D
      const a = fm.pts[0], b = fm.pts[1], mx = (a.x + b.x) / 2 + o.x * 45, my = (a.y + b.y) / 2 + o.y * 45;
      cotes.push({ a: { x: mx, y: my, z: planSol }, b: { x: mx, y: my, z: 0 }, texte: `${Number.isInteger(hs) ? hs : hs.toFixed(1).replace('.', ',')} cm` });
    }
  }
  return { faces, paires, cotes, niveaux: [...new Set(et.filter((x) => x != null))].sort((a, b) => a - b), sortant, centre: { x: cx, y: cy, z: (zmin + zmax) / 2 }, rayon: Math.hypot(rayon, demi), hmax };
}

/** Faces verticales de murs différents quasi confondues (murs de pièces voisines collés) : leur ordre de dessin ne doit pas dépendre de la profondeur moyenne. */
function pairesCoplanaires(faces) {
  const V = [];
  faces.forEach((f, i) => {
    if ((f.kind !== 'inner' && f.kind !== 'outer') || f.pts.length !== 4) return;
    const [a, b] = f.pts;
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    if (l < 1) return;
    const z = f.pts.map((p) => p.z);
    V.push({ i, f, a, ux: dx / l, uy: dy / l, nx: -dy / l, ny: dx / l, zmin: Math.min(...z), zmax: Math.max(...z), s1: l });
  });
  const res = [];
  for (let p = 0; p < V.length; p++) for (let q = p + 1; q < V.length; q++) {
    const A = V[p], B = V[q];
    if (A.f.mur === B.f.mur) continue;
    if (Math.abs(Math.abs(A.nx * B.nx + A.ny * B.ny) - 1) > 1e-3) continue;
    if (Math.abs(A.nx * (B.a.x - A.a.x) + A.ny * (B.a.y - A.a.y)) > 6) continue;
    if (Math.min(A.zmax, B.zmax) - Math.max(A.zmin, B.zmin) < 5) continue;
    const ss = B.f.pts.map((t) => (t.x - A.a.x) * A.ux + (t.y - A.a.y) * A.uy);
    if (Math.min(A.s1, Math.max(...ss)) - Math.max(0, Math.min(...ss)) < 5) continue;
    res.push([A.i, B.i]);
  }
  return res;
}

const COULEURS = { sol: [52, 66, 52], inner: [58, 82, 105], outer: [86, 118, 148], cap: [150, 180, 205], reveal: [105, 134, 160], floor: [34, 50, 64], stair: [214, 170, 90], stairR: [150, 115, 60] };
const LUMIERE = (() => { const v = [-0.35, -0.5, 0.8], l = Math.hypot(...v); return v.map((x) => x / l); })();

function normale(pts) {
  const [a, b, c] = pts;
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
}

/** Projette (orthographique) : azimut az, élévation el (rad). Renvoie les faces à tracer, de l'arrière vers l'avant. */
/** Position à l'écran (et profondeur) d'un point 3D, comme dans projeter. */
export function pointEcran(m, w, h, cam, p) {
  const ca = Math.cos(cam.az), sa = Math.sin(cam.az), ce = Math.cos(cam.el), se = Math.sin(cam.el);
  const echelle = (Math.min(w, h) / (2 * m.rayon * 1.15)) * cam.zoom;
  const x = p.x - m.centre.x, y = p.y - m.centre.y, z = p.z - m.centre.z;
  const x1 = x * ca - y * sa, y1 = x * sa + y * ca;
  return { X: w / 2 + x1 * echelle, Y: h / 2 - (y1 * se + z * ce) * echelle, d: y1 * ce - z * se };
}

export function projeter(m, w, h, cam, devant = false) {
  const ca = Math.cos(cam.az), sa = Math.sin(cam.az), ce = Math.cos(cam.el), se = Math.sin(cam.el);
  const echelle = (Math.min(w, h) / (2 * m.rayon * 1.15)) * cam.zoom;
  const proj = (p) => {
    const x = p.x - m.centre.x, y = p.y - m.centre.y, z = p.z - m.centre.z;
    const x1 = x * ca - y * sa, y1 = x * sa + y * ca;
    return { X: w / 2 + x1 * echelle, Y: h / 2 - (y1 * se + z * ce) * echelle, d: y1 * ce - z * se };
  };
  const cache = (i) => {
    if (devant || i < 0 || cam.el > 1.3) return false;
    const o = m.sortant[i];
    return o.x * sa + o.y * ca < -0.25; // la face extérieure regarde vers l'observateur
  };
  const res = [];
  const F = m.faces;
  for (let idx = 0; idx < F.length; idx++) {
    const f = F[idx];
    f.idx = idx;
    if (cache(f.mur)) continue;
    const P = f.pts.map(proj);
    const d = f.kind === 'floor' ? 1e9 - (f.z || 0) : P.reduce((s, p) => s + p.d, 0) / P.length;
    let fill;
    if (f.kind === 'glass') fill = 'rgba(127,214,255,0.35)';
    else if (f.kind === 'door') fill = 'rgba(240,180,41,0.7)';
    else {
      const n = normale(f.pts);
      const k = 0.55 + 0.45 * Math.abs(n[0] * LUMIERE[0] + n[1] * LUMIERE[1] + n[2] * LUMIERE[2]);
      const c = COULEURS[f.kind];
      fill = `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;
    }
    res.push({ i: f.idx, P, d, niv: f.niv || 0, fill, kind: f.kind, T: (f.trous || []).map((g) => g.map(proj)) });
  }
  // Faces de murs voisins collés : celle qui regarde l'observateur passe devant l'autre.
  if (m.paires && m.paires.length) {
    const par = new Map(res.map((x) => [x.i, x]));
    const vers = (f) => { const o = m.sortant[f.mur]; if (!o) return 0; const k = f.kind === 'outer' ? 1 : -1; return k * (o.x * sa + o.y * ca); };
    for (const [ia, ib] of m.paires) {
      const A = par.get(ia), B = par.get(ib);
      if (!A || !B) continue;
      const da = vers(F[ia]), db = vers(F[ib]);
      if (da < 0 && db >= 0) A.d = Math.min(A.d, B.d - 0.01);
      else if (db < 0 && da >= 0) B.d = Math.min(B.d, A.d - 0.01);
    }
  }
  // Niveaux superposés : vu d'en haut, le niveau du bas se dessine d'abord, puis celui du dessus (et inversement vu d'en dessous).
  const sens = cam.el >= 0 ? 1 : -1;
  return res.sort((a, b) => (a.niv - b.niv) * sens || b.d - a.d);
}

let tampon = null; // canevas intermédiaire réutilisé entre deux images

/**
 * Dessin avec tampon de profondeur : chaque pixel montre la face réellement la plus proche de l'observateur,
 * quel que soit l'angle de vue (plus de murs qui en traversent d'autres). Les faces opaques s'écrivent d'abord,
 * puis le verre et les vantaux, fondus par-dessus, de l'arrière vers l'avant.
 */
export function dessiner(ctx, w, h, m, cam, devant = false) {
  ctx.clearRect(0, 0, w, h);
  const liste = projeter(m, w, h, cam, devant);
  if (!liste.length) return;
  const dpr = (ctx.getTransform && ctx.getTransform().a) || 1;
  const sur = dpr < 2 ? 2 : 1; // sur-échantillonnage pour lisser les bords sur les écrans peu denses
  const k = dpr * sur;
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  if (!tampon) tampon = document.createElement('canvas');
  if (tampon.width !== W || tampon.height !== H) { tampon.width = W; tampon.height = H; }
  const tc = tampon.getContext('2d');
  const img = tc.createImageData(W, H);
  const px = img.data, prof = new Float32Array(W * H).fill(Infinity);

  const couleur = (fill) => { const v = fill.match(/[\d.]+/g).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const plan = (P) => { // profondeur affine en (X, Y) : d = d0 + gx·(X − X0) + gy·(Y − Y0)
    const a = P[0];
    let meilleur = 0, b = null, c = null;
    for (let i = 1; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const ar = Math.abs((P[i].X - a.X) * (P[j].Y - a.Y) - (P[j].X - a.X) * (P[i].Y - a.Y));
      if (ar > meilleur) { meilleur = ar; b = P[i]; c = P[j]; }
    }
    if (meilleur < 1e-6) return null;
    const ux = b.X - a.X, uy = b.Y - a.Y, vx = c.X - a.X, vy = c.Y - a.Y, det = ux * vy - vx * uy;
    const du = b.d - a.d, dv = c.d - a.d;
    return { X0: a.X, Y0: a.Y, d0: a.d, gx: (du * vy - dv * uy) / det, gy: (dv * ux - du * vx) / det };
  };
  const BIAIS = 0.02; // cm : tolérance de profondeur entre faces quasi confondues (la dernière dessinée l'emporte)
  const remplir = (anneaux, pl, col, ecrire) => {
    const ar = [];
    for (const A of anneaux) for (let i = 0; i < A.length; i++) { const p = A[i], q = A[(i + 1) % A.length]; if (p.Y !== q.Y) ar.push(p.Y < q.Y ? [p.X, p.Y, q.X, q.Y] : [q.X, q.Y, p.X, p.Y]); }
    if (!ar.length) return;
    let ymin = Infinity, ymax = -Infinity;
    for (const e of ar) { if (e[1] < ymin) ymin = e[1]; if (e[3] > ymax) ymax = e[3]; }
    const y0 = Math.max(0, Math.ceil(ymin - 0.5)), y1 = Math.min(H - 1, Math.ceil(ymax - 0.5) - 1);
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5, xs = [];
      for (const e of ar) if (yc >= e[1] && yc < e[3]) xs.push(e[0] + ((yc - e[1]) / (e[3] - e[1])) * (e[2] - e[0]));
      xs.sort((p, q) => p - q);
      for (let t = 0; t + 1 < xs.length; t += 2) {
        const xa = Math.max(0, Math.ceil(xs[t] - 0.5)), xb = Math.min(W - 1, Math.ceil(xs[t + 1] - 0.5) - 1);
        for (let x = xa; x <= xb; x++) {
          const d = pl.d0 + pl.gx * (x + 0.5 - pl.X0) + pl.gy * (y + 0.5 - pl.Y0), o = y * W + x;
          if (d > prof[o] + BIAIS) continue;
          const q = o * 4;
          if (col.a >= 1) { px[q] = col.r; px[q + 1] = col.g; px[q + 2] = col.b; px[q + 3] = 255; }
          else {
            const a = col.a, a0 = px[q + 3] / 255, s = a + a0 * (1 - a);
            px[q] = (col.r * a + px[q] * a0 * (1 - a)) / s; px[q + 1] = (col.g * a + px[q + 1] * a0 * (1 - a)) / s; px[q + 2] = (col.b * a + px[q + 2] * a0 * (1 - a)) / s; px[q + 3] = s * 255;
          }
          if (ecrire) prof[o] = d;
        }
      }
    }
  };
  const trait = (A, B, pl, col) => { // arête : une ligne d'un pixel, testée en profondeur
    const n = Math.ceil(Math.max(Math.abs(B.X - A.X), Math.abs(B.Y - A.Y))) + 1;
    for (let i = 0; i <= n; i++) {
      const X = A.X + ((B.X - A.X) * i) / n, Y = A.Y + ((B.Y - A.Y) * i) / n, x = Math.floor(X), y = Math.floor(Y);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const d = pl.d0 + pl.gx * (X - pl.X0) + pl.gy * (Y - pl.Y0), o = y * W + x;
      if (d - 0.5 > prof[o]) continue;
      const q = o * 4, a = col.a, a0 = px[q + 3] / 255, s = a + a0 * (1 - a);
      px[q] = (col.r * a + px[q] * a0 * (1 - a)) / s; px[q + 1] = (col.g * a + px[q + 1] * a0 * (1 - a)) / s; px[q + 2] = (col.b * a + px[q + 2] * a0 * (1 - a)) / s; px[q + 3] = s * 255;
    }
  };
  const mise = (p) => ({ X: p.X * k, Y: p.Y * k, d: p.d });
  const prep = liste.map((f) => ({ f, P: f.P.map(mise), T: (f.T || []).map((g) => g.map(mise)) }));
  const BORD = { r: 15, g: 20, b: 25, a: 0.55 };
  for (const { f, P, T } of prep) {
    if (f.kind === 'glass' || f.kind === 'door') continue;
    const pl = plan(P);
    if (!pl) continue;
    remplir([P, ...T], pl, couleur(f.fill), true);
  }
  for (const { f, P, T } of prep) { // arêtes des faces opaques (pas des sols)
    if (f.kind === 'glass' || f.kind === 'door' || f.kind === 'floor' || f.kind === 'sol') continue;
    const pl = plan(P);
    if (!pl) continue;
    for (const A of [P, ...T]) for (let i = 0; i < A.length; i++) trait(A[i], A[(i + 1) % A.length], pl, BORD);
  }
  for (const { f, P, T } of prep) { // verre et vantaux, de l'arrière vers l'avant
    if (f.kind !== 'glass' && f.kind !== 'door') continue;
    const pl = plan(P);
    if (!pl) continue;
    remplir([P, ...T], pl, couleur(f.fill), false);
  }
  const etiquettes = [];
  for (const c of m.cotes || []) { // cotes : traits jaunes testés en profondeur, libellé si le milieu est visible
    const A = pointEcran(m, w, h, cam, c.a), B = pointEcran(m, w, h, cam, c.b);
    const n = Math.ceil(Math.hypot(B.X - A.X, B.Y - A.Y) * k) + 1;
    let vus = 0;
    for (let i = 0; i <= n; i++) {
      const X = (A.X + ((B.X - A.X) * i) / n) * k, Y = (A.Y + ((B.Y - A.Y) * i) / n) * k, d = A.d + ((B.d - A.d) * i) / n;
      const cx = Math.floor(X), cy = Math.floor(Y);
      if (cx < 1 || cy < 1 || cx >= W - 1 || cy >= H - 1 || d - 2 > prof[cy * W + cx]) continue;
      if (i === Math.round(n / 2)) vus++;
      for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) { const q = ((cy + dy) * W + cx + dx) * 4; px[q] = 240; px[q + 1] = 180; px[q + 2] = 41; px[q + 3] = 255; }
    }
    if (vus) etiquettes.push({ X: (A.X + B.X) / 2, Y: (A.Y + B.Y) / 2, texte: c.texte });
  }
  tc.putImageData(img, 0, 0);
  ctx.drawImage(tampon, 0, 0, w, h);
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textBaseline = 'middle';
  for (const e of etiquettes) {
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(15,20,25,0.9)'; ctx.strokeText(e.texte, e.X + 6, e.Y);
    ctx.fillStyle = '#f0b429'; ctx.fillText(e.texte, e.X + 6, e.Y);
  }
}

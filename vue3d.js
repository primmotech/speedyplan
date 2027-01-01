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
    // Comment s'ouvre une porte ou une fenêtre : arc et vantail au sol, ou triangle sur la vitre. Tracés fins, discrets.
    const Pd = (s, d, z) => W(p.x + u.x * s - out.x * d, p.y + u.y * s - out.y * d, z); // d > 0 : vers l'intérieur de la pièce
    const trace = (pts, couleur, plein) => faces.push({ mur: plein ? i : -1, kind: 'trace', c: couleur, pts });
    const arc = (h, libre, rayon, sens, z) => {
      const dir = libre > h ? 1 : -1, pts = [];
      for (let k = 0; k <= 12; k++) { const a = (k / 12) * Math.PI / 2; pts.push(Pd(h + dir * rayon * Math.cos(a), sens * rayon * Math.sin(a), z)); }
      return pts;
    };
    const symboleOuverture = (x, type, z0, z1) => {
      const o = x.o, mode = o.mode || (type === 'fenetre' ? 'fixe' : 'battante'), w = x.s1 - x.s0;
      const sens = o.ouverture === 'exterieur' ? -1 : 1, gch = o.charniere !== 'droite', zm = (z0 + z1) / 2;
      const CP = 'rgba(240,180,41,0.6)', CF = 'rgba(160,225,255,0.75)';
      if (type === 'porte' && mode === 'battante') {
        const h = gch ? x.s0 : x.s1, libre = gch ? x.s1 : x.s0;
        trace(arc(h, libre, w, sens, z0 + 0.6), CP, false);
        trace([Pd(h, 0, z0 + 0.6), Pd(h, sens * w, z0 + 0.6)], CP, false);
      } else if (type === 'porte' && mode === 'coulissante') {
        const g = o.coulisse !== 'droite', a = g ? x.s1 - w * 0.1 : x.s0 + w * 0.1, b = g ? x.s0 + w * 0.1 : x.s1 - w * 0.1, t = w * 0.07 * (g ? 1 : -1);
        trace([M(a, zm), M(b, zm)], CP, true);
        trace([M(b - t * 1.4, zm + 6), M(b, zm), M(b - t * 1.4, zm - 6)], CP, true);
      } else if (type === 'fenetre' && mode === 'double') {
        const mil = (x.s0 + x.s1) / 2;
        for (const [h, f] of [[x.s0, mil], [x.s1, mil]]) {
          trace([M(f, z1), M(h, zm), M(f, z0)], CF, true);
          trace(arc(h, f, w / 2, sens, z0 + 0.6), CF, false);
        }
      } else if (type === 'fenetre' && (mode === 'battant' || mode === 'oscillo')) {
        const h = gch ? x.s0 : x.s1, f = gch ? x.s1 : x.s0;
        trace([M(f, z1), M(h, zm), M(f, z0)], CF, true);
        if (mode === 'oscillo') trace([M(x.s0, z1), M((x.s0 + x.s1) / 2, z0), M(x.s1, z1)], CF, true);
        else trace(arc(h, f, w, sens, z0 + 0.6), CF, false);
      }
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
      const ov = mine.find((x) => xm >= x.s0 && xm <= x.s1);
      const quad = (z1a, z1b, z2a, z2b, avecCap) => {
        faces.push({ mur: i, kind: 'inner', pts: [I(xa, z1a), I(xb, z1b), I(xb, z2b), I(xa, z2a)] });
        faces.push({ mur: i, kind: 'outer', pts: [O(xa, z1a), O(xb, z1b), O(xb, z2b), O(xa, z2a)] });
        if (avecCap) faces.push({ mur: i, kind: 'cap', pts: [I(xa, z2a), I(xb, z2b), O(xb, z2b), O(xa, z2a)] });
      };
      if (!ov) quad(0, 0, topA, topB, true);
      else {
        if (ov.z0 > 0.5) quad(0, 0, Math.min(ov.z0, topA), Math.min(ov.z0, topB), false);
        const zta = ov.topAt(xa + 0.001), ztb = ov.topAt(xb - 0.001);
        if (Math.max(topA - zta, topB - ztb) > 0.5) quad(zta, ztb, Math.max(topA, zta), Math.max(topB, ztb), true);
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
        faces.push({ mur: i, kind: type === 'fenetre' ? 'glass' : 'door', pts: [M(x.s0, z0), M(x.s1, z0), M(x.s1, z1), M(x.s0, z1)] });
        symboleOuverture(x, type, z0, z1);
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
  sl.forEach((s, j) => {
    if (!ps[j]) return;
    const dz = niveau(j);
    const m = modeles[j];
    if (!m) return;
    const dec = sortant.length;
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
  return { faces, paires, niveaux: [...new Set(et.filter((x) => x != null))].sort((a, b) => a - b), sortant, centre: { x: cx, y: cy, z: (zmin + zmax) / 2 }, rayon: Math.hypot(rayon, demi), hmax };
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

const COULEURS = { inner: [58, 82, 105], outer: [86, 118, 148], cap: [150, 180, 205], reveal: [105, 134, 160], floor: [34, 50, 64], stair: [214, 170, 90], stairR: [150, 115, 60] };
const LUMIERE = (() => { const v = [-0.35, -0.5, 0.8], l = Math.hypot(...v); return v.map((x) => x / l); })();

function normale(pts) {
  const [a, b, c] = pts;
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
}

/** Projette (orthographique) : azimut az, élévation el (rad). Renvoie les faces à tracer, de l'arrière vers l'avant. */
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
    if (f.kind === 'trace') { res.push({ i: f.idx, P, d, niv: f.niv || 0, fill: null, c: f.c, kind: 'trace', T: [] }); continue; }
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

export function dessiner(ctx, w, h, m, cam, devant = false) {
  ctx.clearRect(0, 0, w, h);
  for (const f of projeter(m, w, h, cam, devant)) {
    if (f.kind === 'trace') {
      ctx.beginPath();
      f.P.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y)));
      ctx.strokeStyle = f.c; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      continue;
    }
    ctx.beginPath();
    f.P.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y)));
    ctx.closePath();
    for (const g of f.T || []) { g.forEach((p, i) => (i ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y))); ctx.closePath(); }
    ctx.fillStyle = f.fill;
    ctx.fill('evenodd');
    ctx.strokeStyle = f.kind === 'glass' || f.kind === 'door' ? f.fill : 'rgba(15,20,25,0.55)';
    ctx.lineWidth = f.kind === 'floor' ? 0 : 0.8;
    if (ctx.lineWidth) ctx.stroke();
  }
}

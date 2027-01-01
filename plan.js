// Dessin du plan en SVG (texte pur, réutilisé à l'écran et pour l'export).
//
// Vue du plan = vue de celui qui est DANS le bâtiment, face au mur de la porte :
// le mur d'entrée est en haut, le coin gauche (départ) en haut à gauche, la pièce
// est en dessous et on tourne dans le sens des aiguilles d'une montre.
// (Le modèle de geometry.js est le même, simplement tracé sans retournement.)
import { analyser, sommets, nomCardinal, orientationFacade } from './geometry.js';
import { fleche, texteRouge, ROUGE } from './dessins.js';
import { polygoneTremie } from './tremie.js';

const D2R = Math.PI / 180;
const SOMBRE = { fond: 'none', mur: '#4cc2ff', remplissage: 'rgba(76,194,255,.10)', texte: '#e6edf3', doux: '#8b9bab', porte: '#f0b429', fenetre: '#7fd6ff', erreur: '#ff6b6b', ok: '#3fb97f', bande: 'rgba(76,194,255,.28)' };
const CLAIR = { fond: '#ffffff', mur: '#111111', remplissage: 'rgba(0,0,0,.05)', texte: '#111111', doux: '#555555', porte: '#b36b00', fenetre: '#0277bd', erreur: '#c62828', ok: '#2e7d32', bande: 'rgba(0,0,0,.20)' };

export const fmt = (n) => Number((+n).toFixed(1)).toLocaleString('fr-FR');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r = (n) => Math.round(n * 100) / 100;
const FONT = 'font-family="system-ui,sans-serif"';

/** Lignes de légende (adresse, orientation, seuil, porte) pour l'export. */
export function legende(etat) {
  const a = etat.adresse;
  const lignes = [];
  const rue = [a.rue, a.numero].filter(Boolean).join(' ') + (a.boite ? ` bte ${a.boite}` : '');
  const adr = [rue, [a.cp, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  if (adr) lignes.push(adr);
  if (etat.azimut != null) {
    const f = orientationFacade(etat.azimut);
    lignes.push(`Façade orientée ${nomCardinal(f).toLowerCase()} (${Math.round(f)}°)`);
  }
  if (etat.seuil.present === true) lignes.push(`Seuil : ${etat.seuil.hauteur != null ? fmt(etat.seuil.hauteur) + ' cm' : 'oui'}`);
  if (etat.seuil.present === false) lignes.push('De plain-pied avec la route');
  const p = etat.entree.porte;
  if (p.largeur > 0) {
    const vit = [p.vitreHaut && 'vitrée en haut', p.vitreBas && 'vitrée en bas'].filter(Boolean).join(' et ');
    lignes.push(`${p.type === 'ouverture' ? 'Ouverture libre' : p.type === 'fenetre' ? 'Fenêtre' : 'Porte'} ${fmt(p.largeur)} × ${p.hauteur ? fmt(p.hauteur) : '?'} cm${vit ? ', ' + vit : ''}`);
  }
  const nb = (t) => (etat.ouvertures || []).filter((o) => o.type === t).length;
  const plus = [nb('porte') && `${nb('porte')} autre(s) porte(s)`, nb('fenetre') && `${nb('fenetre')} fenêtre(s)`, nb('ouverture') && `${nb('ouverture')} ouverture(s) libre(s)`].filter(Boolean);
  if (plus.length) lignes.push('Autres ouvertures : ' + plus.join(', '));
  const eps = [...new Set(Object.values(etat.epaisseurs || {}).filter((v) => v > 0))];
  if (eps.length) lignes.push('Épaisseur des murs : ' + eps.map(fmt).join(' / ') + ' cm');
  const hs = Object.entries(etat.hauteurs || {}).filter(([k]) => k !== 'plafond').map(([, v]) => v);
  if (hs.length) {
    const cst = [...new Set(hs.filter((h) => h.constante !== false && h.valeur > 0).map((h) => h.valeur))];
    const nbVar = hs.filter((h) => h.constante === false).length;
    const txt = [cst.length && 'hauteur ' + cst.map(fmt).join(' / ') + ' cm', nbVar && nbVar + ' mur(s) à hauteur variable'].filter(Boolean).join(', ');
    if (txt) lignes.push('Murs : ' + txt);
  }
  return lignes;
}

/**
 * opt.clair      : fond blanc (export)
 * opt.legende    : lignes de texte sous le dessin
 * opt.mesureEp    : {valeur} épaisseur du mur actif en cours de saisie (flèches rouges sur la bande du mur)
 * opt.murActif   : numéro (0, 1, …) d'un mur à mettre en évidence en rouge, avec son coin gauche
 * opt.mesure     : {focus:'longueur'|'angle', longueur, angle} : mur en cours de saisie, valeur à mesurer en rouge
 * opt.fermeture  : murs proposés par la fermeture automatique, dessinés en fantôme
 */
export function planSVG(etat, opt = {}) {
  // Une pièce reliée est dessinée dans l'orientation de la première pièce (etat.rotation, en degrés).
  const rotDeg = etat.rotation || 0, th = rotDeg * D2R, cs = Math.cos(th), sn = Math.sin(th);
  const rot = (q) => (th ? { x: cs * q.x - sn * q.y, y: sn * q.x + cs * q.y } : q);
  const c = opt.clair ? CLAIR : SOMBRE;
  const murs = etat.piece.murs;
  const ferme = etat.piece.ferme;
  const porte = etat.entree.porte;
  const d = porte.distanceCoinGauche, w = porte.largeur;
  const avecPorte = w > 0 && d != null && d >= 0;
  const fant = !ferme && opt.fermeture ? opt.fermeture : null;
  const me = !ferme && !fant && opt.mesure ? opt.mesure : null;
  const n = murs.length;
  const ouvs = listeOuvertures(etat, n);
  // Épaisseur des murs : bande autour du contour intérieur (le contour mesuré est intérieur).
  const epTab = etat.epaisseurs || {};
  const ep = (i) => (opt.mesureEp && i === opt.murActif ? (opt.mesureEp.valeur > 0 ? opt.mesureEp.valeur : 20) : (epTab[i] > 0 ? epTab[i] : epaisseurConnue(etat, i)));
  const avecBande = ferme && n >= 3 && Array.from({ length: n }, (_, i) => ep(i)).some((v) => v > 0);

  if (!n && !me && !avecPorte) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><text x="150" y="64" fill="${c.doux}" font-size="13" text-anchor="middle" ${FONT}>Le dessin se construit au fil des mesures</text></svg>`;
  }

  const a0 = analyser(murs, ferme);
  const a = th ? { ...a0, pts: a0.pts.map(rot), contour: a0.contour.map(rot), cap: a0.cap + rotDeg } : a0;
  const pts = a.pts;
  // Trémies de la pièce (et celle par laquelle on est arrivé, à l'étage), vues de dessus.
  const polysTr = [...(etat.tremies || []).map((t) => polygoneTremie(etat, t)), etat.tremieLiee].filter(Boolean).map((pl) => pl.map(rot));
  const exterieur = avecBande ? contourExterieur(pts.slice(0, n), ep) : null;

  // Mur en cours de mesure : flèche rouge (longueur) ou arc rouge (angle).
  let rouge = null;
  if (me) {
    const dep = pts[n];
    const h = a.cap * D2R;
    const defaut = n === 0 ? (avecPorte ? d + w + Math.max(d, 40) : 300) : murs[n - 1].longueur;
    const connu = me.longueur > 0;
    const Ls = connu ? me.longueur : defaut;
    const q = { x: dep.x + Ls * Math.cos(h), y: dep.y + Ls * Math.sin(h) };
    rouge = { p: dep, q, Ls, connu, h, focus: me.focus };
    if (me.focus === 'angle') {
      rouge.angle = me.angle > 0 && me.angle < 360 ? me.angle : 90;
      const h2 = h + Math.PI - rouge.angle * D2R;
      const Lc = Math.max(Math.min(Ls * 0.5, 120), 40);
      rouge.suite = { x: q.x + Lc * Math.cos(h2), y: q.y + Lc * Math.sin(h2) };
      rouge.h2 = h2;
    }
  }
  let fantPts = null;
  if (fant) fantPts = sommets([...murs, ...fant]).pts.slice(n).map(rot);

  // Extrémités d'un mur (le mur d'entrée est supposé tant qu'il n'est pas mesuré).
  const bouts = (mur) => {
    if (mur < n) return [pts[mur], pts[mur + 1]];
    if (mur === 0 && avecPorte) return [rot({ x: 0, y: 0 }), rot({ x: d + w + Math.max(d, 40), y: 0 })];
    return null;
  };

  // Emprise du dessin.
  // Marches extérieures (pas des escaliers) : rectangles posés contre le mur, vers l'extérieur.
  const marchesPoly = [];
  if (ferme && n >= 3) for (const mc of etat.marches || []) {
    if (!(mc.nombre > 0 && mc.longueur > 0 && mc.profondeur > 0 && mc.distanceCoinGauche != null) || mc.mur >= n) continue;
    const p0 = pts[mc.mur], q0 = pts[mc.mur + 1], Lm = Math.hypot(q0.x - p0.x, q0.y - p0.y) || 1;
    const ux = (q0.x - p0.x) / Lm, uy = (q0.y - p0.y) / Lm, ox = uy, oy = -ux, t0 = ep(mc.mur);
    for (let k = 1; k <= Math.round(mc.nombre); k++) {
      const a = t0 + (k - 1) * mc.profondeur, b = t0 + k * mc.profondeur, s0 = mc.distanceCoinGauche, s1 = s0 + mc.longueur;
      marchesPoly.push([[s0, a], [s1, a], [s1, b], [s0, b]].map(([sv, dv]) => ({ x: p0.x + ux * sv + ox * dv, y: p0.y + uy * sv + oy * dv })));
    }
  }
  const tous = [...pts, ...marchesPoly.flat(), ...(exterieur || []), ...(rouge ? [rouge.q, ...(rouge.suite ? [rouge.suite] : [])] : []), ...(fantPts || []), ...polysTr.flat()];
  const xs = tous.map((p) => p.x), ys = tous.map((p) => p.y);
  for (const { o, mur } of ouvs) {
    const e = bouts(mur);
    if (!e) continue;
    const T = repereMur(e[0], e[1]);
    // seules les portes et fenêtres à battants dessinent un quart de cercle : les autres n'agrandissent pas le dessin
    const bat = o.type !== 'ouverture' && o.mode !== 'coulissante' && o.mode !== 'fixe';
    const ra = bat ? Math.max(o.largeur, 20) : 20;
    for (const [x, y] of [[o.distanceCoinGauche, -ra], [o.distanceCoinGauche + o.largeur, ra], [o.distanceCoinGauche, ra], [o.distanceCoinGauche + o.largeur, -ra]]) { const t = T(x, y); xs.push(t.x); ys.push(t.y); }
  }
  let minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // Zoom sur le mur dont on parle (écrans d'ouvertures) : le mur, un peu de profondeur vers l'intérieur et les coins voisins.
  if (opt.zoom && opt.murActif != null && opt.murActif < n) {
    const p0 = pts[opt.murActif], q0 = pts[opt.murActif + 1];
    const L0 = Math.hypot(q0.x - p0.x, q0.y - p0.y) || 1;
    const D = Math.max(L0 * 0.3, 90);
    const ix = -(q0.y - p0.y) / L0 * D, iy = (q0.x - p0.x) / L0 * D; // vers l'intérieur
    const ex = -ix / D * L0 * 0.27, ey = -iy / D * L0 * 0.27; // vers l'extérieur : place des cotes et du titre
    const bx = [p0.x, q0.x, p0.x + ix, q0.x + ix, p0.x + ex, q0.x + ex], by = [p0.y, q0.y, p0.y + iy, q0.y + iy, p0.y + ey, q0.y + ey];
    minX = Math.min(...bx); maxX = Math.max(...bx); minY = Math.min(...by); maxY = Math.max(...by);
  }
  const taille = Math.max(maxX - minX, maxY - minY, 100);
  const police = taille / 24;
  const marge = police * (opt.zoom ? 3.6 : 3.4);
  minX -= marge; maxX += marge; minY -= marge; maxY += marge;
  const R = taille * 0.07;
  const avecNord = etat.azimut != null;
  if (avecNord) maxX += R * 1.2;
  const lignesLeg = opt.legende || [];
  const hLeg = lignesLeg.length ? police * 1.5 * lignesLeg.length + police : 0;

  const vbX = minX, vbY = minY, vbW = maxX - minX, hauteur = maxY - minY, vbH = hauteur + hLeg;
  const trait = taille / 160;
  const P = (p) => `${r(p.x)},${r(p.y)}`;
  const P_ = P;
  let svg = '';

  // Bande des murs (entre le contour intérieur et le contour extérieur).
  if (exterieur) {
    const poly = (P) => P.map((p, i) => (i ? 'L' : 'M') + P_(p)).join(' ') + ' Z';
    svg += `<path d="${poly(exterieur)} ${poly(pts.slice(0, n))}" fill="${c.bande}" fill-rule="evenodd" stroke="${c.mur}" stroke-width="${r(trait * 0.7)}" stroke-linejoin="round"/>`;
    if (opt.mesureEp && opt.murActif != null && opt.murActif < n) {
      const i = opt.murActif, j = (i + 1) % n;
      svg += `<polygon points="${[pts[i], pts[i + 1], exterieur[j], exterieur[i]].map(P_).join(' ')}" fill="${ROUGE}" fill-opacity=".45"/>`;
    }
  }

  // Contour réel.
  const chemin = a.contour.map((p, i) => (i ? 'L' : 'M') + P(p)).join(' ') + (ferme ? ' Z' : '');
  if (n) svg += `<path d="${chemin}" fill="${ferme ? c.remplissage : 'none'}" stroke="${c.mur}" stroke-width="${r(trait)}" stroke-linejoin="round" stroke-linecap="round"/>`;

  for (const pl of marchesPoly) svg += `<polygon points="${pl.map(P).join(' ')}" fill="rgba(214,170,90,.30)" stroke="#d6aa5a" stroke-width="${r(trait)}" stroke-linejoin="round"/>`;

  for (const pl of polysTr) svg += `<polygon points="${pl.map(P).join(' ')}" fill="rgba(199,146,234,.25)" stroke="#c792ea" stroke-width="${r(trait * 1.6)}" stroke-dasharray="${r(trait * 5)} ${r(trait * 3.5)}"/>`;

  // Mur dont on parle (surligné en rouge, avec son coin gauche).
  if (opt.murActif != null && opt.murActif < n) {
    const p = pts[opt.murActif], q = pts[opt.murActif + 1];
    svg += `<line x1="${r(p.x)}" y1="${r(p.y)}" x2="${r(q.x)}" y2="${r(q.y)}" stroke="${ROUGE}" stroke-width="${r(trait * 3.2)}" stroke-linecap="round"/>`;
    svg += `<circle cx="${r(p.x)}" cy="${r(p.y)}" r="${r(trait * 3.4)}" fill="${ROUGE}"/>`;
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L; // vers l'extérieur
    if (!opt.mesureEp) svg += texteRouge((p.x + q.x) / 2 + nx * (police * 3.4 + ep(opt.murActif)), (p.y + q.y) / 2 + ny * (police * 3.4 + ep(opt.murActif)) + police * 0.4, `Mur ${opt.murActif + 1}`, 'middle', r(police * 1.3));
    if (opt.mesureEp) {
      const t = ep(opt.murActif), M = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, g = police * 3.2, tete = r(police * 0.9);
      const pointe = (x1, y1, x2, y2) => {
        const ux = (x2 - x1) / (Math.hypot(x2 - x1, y2 - y1) || 1), uy = (y2 - y1) / (Math.hypot(x2 - x1, y2 - y1) || 1);
        return `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2 - ux * tete * 0.5)}" y2="${r(y2 - uy * tete * 0.5)}" stroke="${ROUGE}" stroke-width="${r(trait * 1.8)}"/>`
          + `<polygon points="${r(x2)},${r(y2)} ${r(x2 - ux * tete - uy * tete * 0.5)},${r(y2 - uy * tete + ux * tete * 0.5)} ${r(x2 - ux * tete + uy * tete * 0.5)},${r(y2 - uy * tete - ux * tete * 0.5)}" fill="${ROUGE}"/>`;
      };
      svg += pointe(M.x + nx * (t + g), M.y + ny * (t + g), M.x + nx * t, M.y + ny * t);
      svg += pointe(M.x - nx * g, M.y - ny * g, M.x, M.y);
      svg += texteRouge(M.x + nx * (t + g + police * 1.5), M.y + ny * (t + g + police * 1.5) + police * 0.4, opt.mesureEp.valeur > 0 ? `e = ${fmt(opt.mesureEp.valeur)} cm` : 'e = ? cm', 'middle', r(police * 1.05));
    }
    svg += texteRouge(p.x - nx * police * 0.2 + (p.x - q.x) / L * police * 1.2, p.y - ny * police * 0.2 + (p.y - q.y) / L * police * 1.2 + nx * 0, 'coin gauche', 'middle', r(police * 0.8));
  }

  // Écart de fermeture.
  if (ferme && a.ecart > 0.5) {
    svg += `<line x1="${r(pts[n].x)}" y1="${r(pts[n].y)}" x2="0" y2="0" stroke="${c.erreur}" stroke-width="${r(trait * 1.4)}" stroke-dasharray="${r(trait * 3)} ${r(trait * 2)}"/>`;
    svg += `<circle cx="${r(pts[n].x)}" cy="${r(pts[n].y)}" r="${r(trait * 2.5)}" fill="${c.erreur}"/>`;
  }

  const pointille = `${r(trait * 3)} ${r(trait * 2)}`;
  if (rouge) {
    const { p, q, connu } = rouge;
    svg += `<line x1="${r(p.x)}" y1="${r(p.y)}" x2="${r(q.x)}" y2="${r(q.y)}" stroke="${c.mur}" stroke-width="${r(trait)}" stroke-dasharray="${pointille}" stroke-linecap="round" opacity=".8"/>`;
    if (rouge.focus === 'angle') {
      const R2 = police * 3, back = rouge.h + Math.PI, ang = rouge.angle;
      const a1 = { x: q.x + R2 * Math.cos(back), y: q.y + R2 * Math.sin(back) };
      const a2 = { x: q.x + R2 * Math.cos(rouge.h2), y: q.y + R2 * Math.sin(rouge.h2) };
      svg += `<line x1="${r(q.x)}" y1="${r(q.y)}" x2="${r(rouge.suite.x)}" y2="${r(rouge.suite.y)}" stroke="${c.doux}" stroke-width="${r(trait)}" stroke-dasharray="${pointille}" opacity=".8"/>`;
      svg += `<path d="M${r(a1.x)},${r(a1.y)} A${r(R2)},${r(R2)} 0 ${ang > 180 ? 1 : 0} 0 ${r(a2.x)},${r(a2.y)}" fill="none" stroke="${ROUGE}" stroke-width="${r(trait * 2)}"/>`;
      const mid = back - (ang * D2R) / 2;
      svg += texteRouge(q.x + (R2 + police * 1.9) * Math.cos(mid), q.y + (R2 + police * 1.9) * Math.sin(mid) + police * 0.35, `${fmt(ang)}°`, 'middle', r(police * 1.05));
    } else {
      svg += fleche(p.x, p.y, q.x, q.y, r(trait * 2), r(police * 1.1));
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      const nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L;
      svg += texteRouge((p.x + q.x) / 2 + nx * police * 1.5, (p.y + q.y) / 2 + ny * police * 1.5 + police * 0.35, connu ? fmt(rouge.Ls) : '?', 'middle', r(police * 1.1));
    }
  }

  // Fermeture proposée (fantôme).
  if (fantPts) {
    svg += `<polyline points="${fantPts.map(P).join(' ')}" fill="none" stroke="${c.ok}" stroke-width="${r(trait)}" stroke-dasharray="${pointille}" stroke-linecap="round" opacity=".9"/>`;
    fant.forEach((m, i) => { svg += etiquette(fantPts[i], fantPts[i + 1], fmt(m.longueur), police, c.ok, 600, true); });
  }

  // Ouvertures : porte d'entrée, autres portes, fenêtres, ouvertures libres.
  for (const { o, mur } of ouvs) {
    const e = bouts(mur);
    if (e) svg += ouvertureSVG(o, e[0], e[1], c, trait, police);
  }

  // Cotes extérieures des murs et angles intérieurs.
  let cap = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1];
    if (Math.hypot(q.x - p.x, q.y - p.y) > 0.01) svg += etiquette(p, q, fmt(murs[i].longueur), police, c.texte, 600, police * 1.15 + ep(i));
    const dernierFerme = ferme && i === n - 1;
    const V = dernierFerme ? pts[0] : q;
    const arriere = Math.atan2(p.y - q.y, p.x - q.x);
    cap += 180 - murs[i].angle;
    const avant = cap * D2R;
    let bx = Math.cos(arriere) + Math.cos(avant), by = Math.sin(arriere) + Math.sin(avant);
    const lb = Math.hypot(bx, by);
    if (lb < 1e-6) { bx = -Math.sin(avant); by = Math.cos(avant); } else { bx /= lb; by /= lb; }
    if (murs[i].angle > 180) { bx = -bx; by = -by; }
    const ax = V.x + bx * police * 2.1, ay = V.y + by * police * 2.1;
    svg += `<text x="${r(ax)}" y="${r(ay)}" fill="${c.doux}" font-size="${r(police * 0.9)}" text-anchor="middle" dominant-baseline="middle" ${FONT}>${fmt(murs[i].angle)}°</text>`;
  }

  // Coin de départ : le coin gauche.
  svg += `<circle cx="0" cy="0" r="${r(trait * 2.4)}" fill="${c.mur}"/>`;
  if (!opt.zoom) svg += `<text x="${r(-police * 0.4)}" y="${r(-police * 1.1)}" fill="${c.doux}" font-size="${r(police * 0.75)}" text-anchor="end" ${FONT}>départ</text>`;

  // Flèche du nord (vecteur du nord dans ce dessin = (sin α, cos α), α = direction visée vers la porte).
  if (avecNord) {
    const al = etat.azimut * D2R;
    const g = { x: Math.sin(al), y: Math.cos(al) };
    const dth = (rotDeg - (etat.rotationPiece || 0)) * D2R; // le nord, du repère de la 1re pièce vers celui du dessin
    const vx = Math.cos(dth) * g.x - Math.sin(dth) * g.y, vy = Math.sin(dth) * g.x + Math.cos(dth) * g.y;
    const cx = maxX - R * 1.4, cy = vbY + R * 1.7;
    const tx = cx + vx * R, ty = cy + vy * R;
    const bx = cx - vx * R * 0.6, by = cy - vy * R * 0.6;
    const px = -vy, py = vx;
    svg += `<line x1="${r(bx)}" y1="${r(by)}" x2="${r(tx)}" y2="${r(ty)}" stroke="${c.texte}" stroke-width="${r(trait * 1.3)}"/>`;
    svg += `<polygon points="${r(tx)},${r(ty)} ${r(tx - vx * R * 0.35 + px * R * 0.18)},${r(ty - vy * R * 0.35 + py * R * 0.18)} ${r(tx - vx * R * 0.35 - px * R * 0.18)},${r(ty - vy * R * 0.35 - py * R * 0.18)}" fill="${c.texte}"/>`;
    svg += `<text x="${r(tx + vx * police * 0.9)}" y="${r(ty + vy * police * 0.9)}" fill="${c.texte}" font-size="${r(police * 0.9)}" font-weight="700" text-anchor="middle" dominant-baseline="middle" ${FONT}>N</text>`;
  }

  // Légende (export).
  lignesLeg.forEach((l, i) => {
    svg += `<text x="${r(vbX + police)}" y="${r(vbY + hauteur + police * 1.5 * (i + 1))}" fill="${c.texte}" font-size="${r(police * 0.95)}" ${FONT}>${esc(l)}</text>`;
  });

  const fond = c.fond === 'none' ? '' : `<rect x="${r(vbX)}" y="${r(vbY)}" width="${r(vbW)}" height="${r(vbH)}" fill="${c.fond}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(vbX)} ${r(vbY)} ${r(vbW)} ${r(vbH)}" width="${r(vbW)}" height="${r(vbH)}">${fond}${svg}</svg>`;
}

// Cote d'un mur, du côté extérieur (à droite du sens de marche… donc à gauche en sens horaire).
// Dans le modèle, l'extérieur est à droite du sens de parcours (x,y) → normale (dy, -dx).
function etiquette(p, q, texte, police, couleur, graisse, decal) {
  const off = typeof decal === 'number' ? decal : police * 1.15;
  const L = Math.hypot(q.x - p.x, q.y - p.y);
  if (L < 0.01) return '';
  const nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L;
  const mx = (p.x + q.x) / 2 + nx * off, my = (p.y + q.y) / 2 + ny * off;
  return `<text x="${r(mx)}" y="${r(my)}" fill="${couleur}" font-size="${r(police)}" text-anchor="middle" dominant-baseline="middle" ${FONT} font-weight="${graisse}">${texte}</text>`;
}

// Petite cote le long du mur d'entrée (distance coin gauche → porte).
function cote(x1, x2, texte, taille, couleur, decal) {
  return `<line x1="${r(x1)}" y1="${r(decal)}" x2="${r(x2)}" y2="${r(decal)}" stroke="${couleur}" stroke-width="${r(taille / 12)}"/>`
    + `<text x="${r((x1 + x2) / 2)}" y="${r(decal - taille * 0.6)}" fill="${couleur}" font-size="${r(taille)}" text-anchor="middle" ${FONT}>${texte}</text>`;
}

/**
 * Seuil de porte en 3D (perspective oblique), vu de l'extérieur, face à la porte.
 * La flèche rouge va du sol (route / trottoir) au bas de la porte.
 */
export function seuilSVG(hauteur) {
  const c = SOMBRE;
  const g = 168; // sol, au pied du mur
  const dx = 30, dy = -17; // profondeur (vers l'arrière, en haut à droite)
  const vx = -22, vy = 13; // vers l'observateur (en bas à gauche)
  const connu = hauteur != null && hauteur >= 0;
  const plein = connu && hauteur === 0;
  const h = plein ? 0 : Math.max(10, Math.min(62, (connu ? hauteur : 12) * 2.2));
  const yS = g - h; // dessus du seuil = bas de la porte
  const pt = (x, y) => `${r(x)},${r(y)}`;
  const poly = (pts, fill, stroke = c.mur, sw = 2) => `<polygon points="${pts.map((p) => pt(...p)).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  const mur = { x1: 40, x2: 250, top: 18 };
  let s = `<defs><pattern id="hachS" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${c.doux}" stroke-width="1" opacity=".45"/></pattern></defs>`;
  // Sol devant le mur (route / trottoir).
  s += poly([[mur.x1 - 20, g], [mur.x2 + dx, g], [mur.x2 + dx + vx * 3, g + vy * 3], [mur.x1 - 20 + vx * 3, g + vy * 3]], 'url(#hachS)', c.doux, 1.5);
  s += `<text x="62" y="${g + 40}" fill="${c.doux}" font-size="12" ${FONT}>route / trottoir</text>`;
  // Mur : dessus, côté et façade.
  s += poly([[mur.x1, mur.top], [mur.x2, mur.top], [mur.x2 + dx, mur.top + dy], [mur.x1 + dx, mur.top + dy]], 'rgba(76,194,255,.22)');
  s += poly([[mur.x2, mur.top], [mur.x2 + dx, mur.top + dy], [mur.x2 + dx, g + dy], [mur.x2, g]], 'rgba(76,194,255,.14)');
  s += poly([[mur.x1, mur.top], [mur.x2, mur.top], [mur.x2, g], [mur.x1, g]], 'rgba(76,194,255,.10)');
  s += `<rect x="${mur.x1}" y="${mur.top}" width="${mur.x2 - mur.x1}" height="${g - mur.top}" fill="url(#hachS)"/>`;
  // Porte : ouverture dans la façade, dont le bas est à la hauteur du seuil.
  const px1 = 118, px2 = 188, py1 = 52;
  s += poly([[px1, py1], [px2, py1], [px2, yS], [px1, yS]], c.porte, c.porte, 3);
  s += poly([[px1 + 8, py1 + 8], [px2 - 8, py1 + 8], [px2 - 8, yS - 8], [px1 + 8, yS - 8]], '#0f1419', c.porte, 1.5);
  s += `<circle cx="${px2 - 14}" cy="${(py1 + yS) / 2}" r="3.5" fill="${c.porte}"/>`;
  // Seuil : bloc devant la porte, du sol à la hauteur mesurée.
  if (h > 0) {
    const sx1 = px1 - 8, sx2 = px2 + 8, p = 1; // saillie vers l'observateur
    s += poly([[sx1, yS], [sx2, yS], [sx2 + vx * 0.9 * p, yS + vy * 0.9 * p], [sx1 + vx * 0.9 * p, yS + vy * 0.9 * p]], 'rgba(76,194,255,.45)');
    s += poly([[sx1, yS], [sx1 + vx * 0.9, yS + vy * 0.9], [sx1 + vx * 0.9, g + vy * 0.9], [sx1, g]], 'rgba(76,194,255,.25)');
    s += poly([[sx1, yS], [sx2, yS], [sx2, g], [sx1, g]], 'rgba(76,194,255,.30)');
    s += `<text x="${(sx1 + sx2) / 2}" y="${(yS + g) / 2 + 4}" fill="${c.doux}" font-size="11" text-anchor="middle" ${FONT}>seuil</text>`;
  }
  // Flèche rouge : du sol au bas de la porte.
  const xa = 96;
  if (plein) {
    s += texteRouge(150, g + 18, '0 cm : porte au niveau du sol', 'middle', 13);
  } else {
    s += `<line x1="${xa - 14}" y1="${g}" x2="${px1 - 8}" y2="${g}" stroke="${ROUGE}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    s += `<line x1="${xa - 14}" y1="${yS}" x2="${px1 - 8}" y2="${yS}" stroke="${ROUGE}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    s += fleche(xa, yS, xa, g, 3, 11);
    s += texteRouge(xa - 10, (yS + g) / 2 + 5, connu ? `${fmt(hauteur)} cm` : '? cm', 'end', 16);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 215" role="img" aria-label="Seuil de la porte, vue de l'extérieur">${s}</svg>`;
}

/**
 * Marches extérieures d'un mur (ce ne sont pas des escaliers), vues de dessus depuis l'intérieur de la pièce :
 * le mur est horizontal, le coin gauche à gauche, l'extérieur en haut, les marches descendent vers le haut du dessin.
 * focus : 'mur' | 'nombre' | 'position' | 'longueur' | 'profondeur' (la valeur demandée est en rouge).
 */
export function marchesSVG(etat, m, focus) {
  const c = SOMBRE, murs = etat.piece.murs, i = m.mur ?? 0, L = murs[i] ? murs[i].longueur : 300;
  const t = etat.epaisseurs && etat.epaisseurs[i] > 0 ? etat.epaisseurs[i] : (epaisseurConnue(etat, i) || 25);
  const N = m.nombre > 0 ? Math.round(m.nombre) : 2, prof = m.profondeur > 0 ? m.profondeur : 28;
  const lg = m.longueur > 0 ? m.longueur : Math.min(L, 100), d0 = m.distanceCoinGauche != null ? m.distanceCoinGauche : Math.max(0, (L - lg) / 2);
  const haut = N * prof, taille = Math.max(L, haut * 2.2, 120), police = taille / 22, tr = taille / 160;
  const minX = -police * 3, maxX = L + police * 3, minY = -haut - police * 4.2, maxY = t + police * 5;
  let s = `<rect x="0" y="0" width="${r(L)}" height="${r(t)}" fill="${c.bande}" stroke="${focus === 'mur' ? ROUGE : c.mur}" stroke-width="${r(tr * (focus === 'mur' ? 3 : 1.2))}"/>`;
  for (const { o, mur } of listeOuvertures(etat, murs.length)) if (mur === i) s += `<rect x="${r(o.distanceCoinGauche)}" y="${r(-tr)}" width="${r(o.largeur)}" height="${r(t + 2 * tr)}" fill="#0f1419" stroke="${c.porte}" stroke-width="${r(tr)}"/>`;
  for (let k = 1; k <= N; k++) {
    s += `<rect x="${r(d0)}" y="${r(-k * prof)}" width="${r(lg)}" height="${r(prof)}" fill="rgba(214,170,90,.30)" stroke="${focus === 'nombre' ? ROUGE : '#d6aa5a'}" stroke-width="${r(tr * (focus === 'nombre' ? 2.4 : 1.4))}"/>`;
    s += `<text x="${r(d0 + lg / 2)}" y="${r(-k * prof + prof / 2 + police * 0.35)}" fill="${c.texte}" font-size="${r(Math.min(police * 0.95, prof * 0.7))}" text-anchor="middle" ${FONT}>${k}</text>`;
  }
  s += `<circle cx="0" cy="0" r="${r(tr * 3)}" fill="${c.mur}"/><text x="${r(-police * 0.3)}" y="${r(t + police * 1.3)}" fill="${c.doux}" font-size="${r(police * 0.8)}" text-anchor="start" ${FONT}>coin gauche</text>`;
  s += `<text x="${r(L / 2)}" y="${r(minY + police * 1.1)}" fill="${c.doux}" font-size="${r(police * 0.85)}" text-anchor="middle" ${FONT}>extérieur (devant vous)</text>`;
  s += `<text x="${r(L / 2)}" y="${r(maxY - police * 0.5)}" fill="${c.doux}" font-size="${r(police * 0.85)}" text-anchor="middle" ${FONT}>intérieur : vous êtes ici</text>`;
  const v = (x) => (x != null && x > 0 ? fmt(x) : '?');
  if (focus === 'position') {
    const y = t + police * 2.9;
    s += `<line x1="0" y1="${r(t)}" x2="0" y2="${r(y + police * 0.5)}" stroke="${ROUGE}" stroke-width="${r(tr)}" stroke-dasharray="${r(tr * 3)} ${r(tr * 2)}"/><line x1="${r(d0)}" y1="0" x2="${r(d0)}" y2="${r(y + police * 0.5)}" stroke="${ROUGE}" stroke-width="${r(tr)}" stroke-dasharray="${r(tr * 3)} ${r(tr * 2)}"/>`;
    if (d0 > 1) s += fleche(0, y, d0, y, r(tr * 2), r(police * 1.1));
    s += texteRouge(d0 / 2, y + police * 1.3, m.distanceCoinGauche != null ? fmt(m.distanceCoinGauche) : '?', 'middle', r(police * 1.1));
  } else if (focus === 'longueur') {
    const y = -haut - police * 1.9;
    s += fleche(d0, y, d0 + lg, y, r(tr * 2), r(police * 1.1));
    s += texteRouge(d0 + lg / 2, y - police * 0.7, v(m.longueur), 'middle', r(police * 1.1));
  } else if (focus === 'profondeur') {
    const x = d0 + lg + police * 1.6;
    s += fleche(x, 0, x, -prof, r(tr * 2), r(police * 1.1));
    s += texteRouge(x + police * 0.8, -prof / 2 + police * 0.4, v(m.profondeur), 'start', r(police * 1.1));
  } else if (focus === 'nombre') {
    s += texteRouge(d0 + lg + police * 0.8, -haut / 2 + police * 0.4, m.nombre > 0 ? String(N) : '?', 'start', r(police * 1.3));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(minX)} ${r(minY)} ${r(maxX - minX)} ${r(maxY - minY)}" role="img" aria-label="Marches extérieures vues de dessus">${s}</svg>`;
}

/** Épaisseur déjà connue du mur i avant l'étape « épaisseur » : celle de la porte d'entrée (mur 1), d'une ouverture mesurée sur ce mur, sinon celle de la porte d'entrée (provisoire). */
export function epaisseurConnue(etat, i) {
  if (i === 0 && etat.entree && etat.entree.epaisseurMur > 0) return etat.entree.epaisseurMur;
  const o = (etat.ouvertures || []).find((x) => x.mur === i && x.epaisseur > 0);
  if (o) return o.epaisseur;
  return etat.entree && etat.entree.epaisseurMur > 0 ? etat.entree.epaisseurMur : 0; // provisoire : celle de la porte d'entrée, en attendant la mesure
}

/** Ouvertures à dessiner : la porte d'entrée (mur 1) puis celles des autres relevés. */
/**
 * Décalage du point de départ des mesures d'un mur : quand le coin de départ est rentrant vu de la pièce (angle > 180°, ex. 270°),
 * la mesure « coin → ouverture » inclut l'épaisseur du mur précédent. Distance vraie depuis le coin du contour = mesure − décalage.
 * Connu seulement quand la pièce est fermée et que l'épaisseur du mur précédent est donnée.
 */
export function decalCoin(etat, i) {
  const m = etat.piece && etat.piece.murs;
  if (!etat.piece.ferme || !m || m.length < 3) return 0;
  const n = m.length, k = (i - 1 + n) % n;
  const th = m[k].angle;
  if (!(th > 185 && th < 355)) return 0;
  const sn = Math.abs(Math.sin(th * D2R));
  const e = etat.epaisseurs && etat.epaisseurs[k];
  return sn >= 0.3 && e > 0 ? e / sn : 0;
}

/** Ouvertures de la pièce : { o (distance corrigée du décalage de coin), mur, brut (objet saisi) }. */
export function listeOuvertures(etat, n) {
  const res = [];
  const ajuste = (o, mur) => { const d = decalCoin(etat, mur); return d > 0 ? { ...o, distanceCoinGauche: o.distanceCoinGauche - d } : o; };
  const p = etat.entree.porte;
  if (p && p.largeur > 0 && p.distanceCoinGauche != null && p.distanceCoinGauche >= 0) { const o = { type: 'porte', mode: 'battante', ...p }; res.push({ o: ajuste(o, 0), mur: 0, brut: o }); }
  for (const o of etat.ouvertures || []) {
    if (o.type && o.mur < Math.max(n, 1) && o.largeur > 0 && o.distanceCoinGauche != null && Number.isFinite(o.distanceCoinGauche)) res.push({ o: ajuste(o, o.mur), mur: o.mur, brut: o });
  }
  return res;
}

/** Repère local d'un mur : x le long du mur (depuis son coin gauche), y vers l'intérieur de la pièce. */
function repereMur(p, q) {
  const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
  const nn = { x: -u.y, y: u.x };
  return (x, y) => ({ x: p.x + u.x * x + nn.x * y, y: p.y + u.y * x + nn.y * y });
}

/** Dessin d'une ouverture (porte, fenêtre, ouverture libre) sur le mur p→q. */
function ouvertureSVG(o, p, q, c, trait, police) {
  const T = repereMur(p, q);
  const P = (x, y) => { const t = T(x, y); return `${r(t.x)},${r(t.y)}`; };
  const type = o.type || 'porte';
  const col = type === 'porte' ? c.porte : type === 'fenetre' ? c.fenetre : c.doux;
  const xg = o.distanceCoinGauche, w = o.largeur, xd = xg + w;
  const mode = o.mode || (type === 'fenetre' ? 'fixe' : 'battante');
  const line = (x1, y1, x2, y2, sw, extra = '') => `<line x1="${T(x1, y1).x.toFixed(2)}" y1="${T(x1, y1).y.toFixed(2)}" x2="${T(x2, y2).x.toFixed(2)}" y2="${T(x2, y2).y.toFixed(2)}" stroke="${col}" stroke-width="${r(sw)}" ${extra}/>`;
  let s = '';
  if (type === 'ouverture') s += line(xg, 0, xd, 0, trait * 3, `stroke-dasharray="${r(trait * 2)} ${r(trait * 2)}"`);
  else s += line(xg, 0, xd, 0, trait * 3);
  if (type === 'fenetre') s += line(xg, trait * 2.2, xd, trait * 2.2, trait * 0.9);
  const interieur = o.ouverture !== 'exterieur';
  const gauche = o.charniere !== 'droite';
  if (mode === 'coulissante') {
    const g = o.coulisse !== 'droite';
    const a = g ? xg - w * 0.5 : xd - w * 0.5;
    const yo = trait * 4.5;
    s += line(a, yo, a + w, yo, trait * 2);
    const tip = g ? xg - w * 0.55 : xd + w * 0.55, from = g ? xg - w * 0.15 : xd + w * 0.15;
    const ya = yo + trait * 5;
    s += line(from, ya, tip, ya, trait * 1.2);
    const dir = g ? 1 : -1, tl = police * 0.7;
    s += `<polygon points="${P(tip, ya)} ${P(tip + dir * tl, ya - tl * 0.4)} ${P(tip + dir * tl, ya + tl * 0.4)}" fill="${col}"/>`;
  } else if (type === 'fenetre' && mode === 'double') {
    const sens = interieur ? 1 : -1, rr = w / 2;
    for (const [charn, libre, gch] of [[xg, xg + rr, true], [xd, xd - rr, false]]) {
      const sweep = (gch ? 1 : 0) ^ (sens === 1 ? 0 : 1);
      s += `<path d="M${P(libre, 0)} A${r(rr)},${r(rr)} 0 0 ${sweep} ${P(charn, sens * rr)} L${P(charn, 0)}" fill="none" stroke="${col}" stroke-width="${r(trait * 0.8)}" stroke-dasharray="${r(trait * 2)} ${r(trait * 1.5)}"/>`;
      s += line(charn, 0, charn, sens * rr, trait * 1.2);
    }
  } else if ((type === 'porte' && mode === 'battante') || (type === 'fenetre' && (mode === 'battant' || mode === 'oscillo'))) {
    const sens = interieur || mode === 'oscillo' ? 1 : -1;
    const charn = gauche ? xg : xd, libre = gauche ? xd : xg;
    const sweep = (gauche ? 1 : 0) ^ (sens === 1 ? 0 : 1);
    s += `<path d="M${P(libre, 0)} A${r(w)},${r(w)} 0 0 ${sweep} ${P(charn, sens * w)} L${P(charn, 0)}" fill="none" stroke="${col}" stroke-width="${r(trait * 0.8)}" stroke-dasharray="${r(trait * 2)} ${r(trait * 1.5)}"/>`;
    s += line(charn, 0, charn, sens * w, trait * 1.2);
  }
  // Petite cote : distance du coin gauche au bord gauche de l'ouverture.
  if (xg > 0) {
    const yc = -police * 2.5;
    const m = T(xg / 2, yc - police * 0.6);
    s += `<line x1="${T(0, yc).x.toFixed(2)}" y1="${T(0, yc).y.toFixed(2)}" x2="${T(xg, yc).x.toFixed(2)}" y2="${T(xg, yc).y.toFixed(2)}" stroke="${col}" stroke-width="${r(police * 0.07)}"/>`;
    s += `<text x="${r(m.x)}" y="${r(m.y)}" fill="${col}" font-size="${r(police * 0.85)}" text-anchor="middle" ${FONT}>${fmt(xg)}</text>`;
  }
  return s;
}

/** Contour extérieur : chaque mur est décalé vers l'extérieur de son épaisseur ep(i) ; les coins sont des intersections. */
export function contourExterieur(P, ep) {
  const n = P.length;
  const u = [], nn = [];
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    u.push({ x: (q.x - p.x) / L, y: (q.y - p.y) / L });
    nn.push({ x: (q.y - p.y) / L, y: -(q.x - p.x) / L });
  }
  return P.map((v, i) => {
    const a = (i + n - 1) % n, b = i;
    const A0 = { x: v.x + nn[a].x * ep(a), y: v.y + nn[a].y * ep(a) };
    const B0 = { x: v.x + nn[b].x * ep(b), y: v.y + nn[b].y * ep(b) };
    const cr = u[a].x * u[b].y - u[a].y * u[b].x;
    if (Math.abs(cr) < 1e-6) return B0;
    const s = ((B0.x - A0.x) * u[b].y - (B0.y - A0.y) * u[b].x) / cr;
    return { x: A0.x + u[a].x * s, y: A0.y + u[a].y * s };
  });
}

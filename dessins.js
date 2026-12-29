// Dessins d'aide à la saisie : chaque valeur à mesurer est montrée par une flèche rouge.
import { fmt } from './plan.js';

export const ROUGE = '#ff4d4d';
const C = { mur: '#4cc2ff', doux: '#8b9bab', texte: '#e6edf3', porte: '#f0b429', fond: '#0f1419', ok: '#3fb97f', verre: 'rgba(76,194,255,.45)', creux: 'rgba(76,194,255,.14)' };
const FONT = 'font-family="system-ui,sans-serif"';
const r = (n) => Math.round(n * 100) / 100;

const enveloppe = (vb, corps, titre) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${titre}">` +
  `<defs><pattern id="hach" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${C.doux}" stroke-width="1" opacity=".5"/></pattern></defs>${corps}</svg>`;

/** Flèche rouge à deux pointes. */
export function fleche(x1, y1, x2, y2, epaisseur = 3, tete = 11) {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / L, uy = (y2 - y1) / L, px = -uy, py = ux, d = tete / 2;
  const pointe = (x, y, sx, sy) =>
    `<polygon points="${r(x)},${r(y)} ${r(x - sx * tete + px * d)},${r(y - sy * tete + py * d)} ${r(x - sx * tete - px * d)},${r(y - sy * tete - py * d)}" fill="${ROUGE}"/>`;
  return `<line x1="${r(x1 + ux * tete * 0.6)}" y1="${r(y1 + uy * tete * 0.6)}" x2="${r(x2 - ux * tete * 0.6)}" y2="${r(y2 - uy * tete * 0.6)}" stroke="${ROUGE}" stroke-width="${epaisseur}" stroke-linecap="round"/>`
    + pointe(x2, y2, ux, uy) + pointe(x1, y1, -ux, -uy);
}

/** Texte rouge lisible sur n'importe quel fond (contour de la couleur de fond). */
export function texteRouge(x, y, t, ancre = 'middle', taille = 16) {
  return `<text x="${r(x)}" y="${r(y)}" fill="${ROUGE}" stroke="${C.fond}" stroke-width="4" paint-order="stroke" font-size="${taille}" font-weight="700" text-anchor="${ancre}" ${FONT}>${t}</text>`;
}
const valeur = (v, unite = 'cm') => (v > 0 ? `${fmt(v)} ${unite}` : `? ${unite}`);

const COUL = { porte: C.porte, fenetre: '#7fd6ff', ouverture: '#d9e2ec' };
const dist = (o) => o.distanceCoinGauche;

const HBASE = 250; // hauteur de base d'un mur, en cm
const DEF = {
  porte: { largeur: 90, hauteur: 215, allege: 0 },
  ouverture: { largeur: 90, hauteur: 215, allege: 0 },
  fenetre: { largeur: 120, hauteur: 110, allege: 90 },
};

/** Hauteur d'ouverture variable (dessus en pente) : points {x depuis le bord gauche de l'ouverture, h}. */
export const ouvVariable = (o) => o && o.hauteurConstante === false && Array.isArray(o.points) && o.points.filter((p) => p.x != null && p.h > 0).length >= 2;
function hauteurOuvEn(o, x) {
  const P = o.points.filter((p) => p.x != null && p.h > 0).sort((a, b) => a.x - b.x);
  if (x <= P[0].x) return P[0].h;
  const dern = P[P.length - 1];
  if (x >= dern.x) return dern.h;
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; if (x <= b.x) return b.x === a.x ? b.h : a.h + ((b.h - a.h) * (x - a.x)) / (b.x - a.x); }
  return dern.h;
}

/** Dimensions d'une ouverture, avec des valeurs courantes tant qu'elles ne sont pas mesurées. */
function dimsOuv(o) {
  const d = DEF[o.type || 'porte'];
  return {
    w: o.largeur > 0 ? o.largeur : d.largeur,
    h: ouvVariable(o) ? Math.max(...o.points.filter((p) => p.h > 0).map((p) => p.h)) : o.hauteur > 0 ? o.hauteur : d.hauteur,
    allege: (o.type || 'porte') !== 'porte' ? (o.allege != null && (o.allege >= 0 || (o.type === 'ouverture' && Number.isFinite(o.allege))) ? o.allege : d.allege) : 0,
  };
}

/** Dessine une ouverture en unités du mur (cm). y vers le bas, le sol est à y = HMUR. */
function symbole(o, x0, w, yTop, yBot, k) {
  const type = o.type || 'porte';
  const col = COUL[type];
  const h = yBot - yTop;
  const g = Math.min(w, h) * 0.07;
  // dessus en pente : contour polygonal
  let vp = null;
  if (ouvVariable(o)) {
    const xsP = [...new Set([0, w, ...o.points.filter((p) => p.x > 0 && p.x < w).map((p) => p.x)])].sort((a, b) => a - b);
    vp = xsP.map((x) => `${r(x0 + x)},${r(yBot - hauteurOuvEn(o, x))}`);
  }
  const contour = vp ? `${r(x0)},${r(yBot)} ${r(x0 + w)},${r(yBot)} ${vp.slice().reverse().join(' ')}` : null;
  const vitre = (x, ww, yy, hh, actif) => `<rect x="${r(x)}" y="${r(yy)}" width="${r(ww)}" height="${r(hh)}" fill="${actif ? C.verre : 'none'}" stroke="${actif ? C.mur : C.doux}" stroke-width="2" ${actif ? '' : 'stroke-dasharray="4 4" opacity=".55"'}/>`;
  if (type === 'ouverture') return contour ? `<polygon points="${contour}" fill="${C.fond}" stroke="${col}" stroke-width="3" stroke-dasharray="7 5" stroke-linejoin="round"/>` : `<rect x="${r(x0)}" y="${r(yTop)}" width="${r(w)}" height="${r(h)}" fill="${C.fond}" stroke="${col}" stroke-width="3" stroke-dasharray="7 5"/>`;
  let s = contour ? `<polygon points="${contour}" fill="${C.fond}" stroke="${col}" stroke-width="4" stroke-linejoin="round"/>` : `<rect x="${r(x0)}" y="${r(yTop)}" width="${r(w)}" height="${r(h)}" fill="${C.fond}" stroke="${col}" stroke-width="4"/>`;
  if (type === 'fenetre') {
    if (contour) { const cx = x0 + w / 2, cy = (yTop + yBot) / 2; s += `<polygon points="${contour}" transform="translate(${r(cx)} ${r(cy)}) scale(.86) translate(${r(-cx)} ${r(-cy)})" fill="${C.verre}" stroke="${col}" stroke-width="1.5"/>`; }
    else s += `<rect x="${r(x0 + g)}" y="${r(yTop + g)}" width="${r(w - 2 * g)}" height="${r(h - 2 * g)}" fill="${C.verre}" stroke="${col}" stroke-width="1.5"/>`;
    const mode = o.mode || 'fixe';
    const ym = (yTop + yBot) / 2;
    if (mode === 'double') {
      const mil = x0 + w / 2;
      s += `<line x1="${r(mil)}" y1="${r(yTop + g)}" x2="${r(mil)}" y2="${r(yBot - g)}" stroke="${col}" stroke-width="3"/>`;
      s += `<polyline points="${r(mil - 1)},${r(yTop + g)} ${r(x0 + g)},${r(ym)} ${r(mil - 1)},${r(yBot - g)}" fill="none" stroke="${col}" stroke-width="1.8"/>`;
      s += `<polyline points="${r(mil + 1)},${r(yTop + g)} ${r(x0 + w - g)},${r(ym)} ${r(mil + 1)},${r(yBot - g)}" fill="none" stroke="${col}" stroke-width="1.8"/>`;
    } else if (mode !== 'fixe') {
      const gch = o.charniere !== 'droite';
      const hx = gch ? x0 + g : x0 + w - g, fx = gch ? x0 + w - g : x0 + g;
      s += `<polyline points="${r(fx)},${r(yTop + g)} ${r(hx)},${r(ym)} ${r(fx)},${r(yBot - g)}" fill="none" stroke="${col}" stroke-width="1.8"/>`;
      if (mode === 'oscillo') s += `<polyline points="${r(x0 + g)},${r(yTop + g)} ${r(x0 + w / 2)},${r(yBot - g)} ${r(x0 + w - g)},${r(yTop + g)}" fill="none" stroke="${col}" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    }
    return s;
  }
  // porte
  if ((o.mode || 'battante') === 'coulissante') {
    const lw = w * 0.55;
    s += `<rect x="${r(x0 + g * 0.6)}" y="${r(yTop + g * 0.6)}" width="${r(lw)}" height="${r(h - g * 1.2)}" fill="none" stroke="${col}" stroke-width="2.5"/>`;
    s += `<rect x="${r(x0 + w - lw - g * 0.6)}" y="${r(yTop + g * 0.6)}" width="${r(lw)}" height="${r(h - g * 1.2)}" fill="none" stroke="${col}" stroke-width="2.5"/>`;
    const ph = h * 0.28;
    for (const x of [x0 + g * 1.6, x0 + w - lw + g * 0.4]) {
      s += vitre(x, lw - g * 2, yTop + g * 1.6, ph, o.vitreHaut) + vitre(x, lw - g * 2, yBot - g * 1.6 - ph, ph, o.vitreBas);
    }
    const gch = o.coulisse !== 'droite';
    const ym = (yTop + yBot) / 2, a = 12 * k;
    const tip = gch ? x0 + g + a * 0.2 : x0 + w - g - a * 0.2, tail = gch ? x0 + w - g * 2 : x0 + g * 2;
    s += `<line x1="${r(tail)}" y1="${r(ym)}" x2="${r(tip)}" y2="${r(ym)}" stroke="${col}" stroke-width="3"/>`;
    s += `<polygon points="${r(tip - (gch ? a * 0.5 : -a * 0.5))},${r(ym)} ${r(tip + (gch ? a : -a))},${r(ym - a * 0.5)} ${r(tip + (gch ? a : -a))},${r(ym + a * 0.5)}" fill="${col}"/>`;
    return s;
  }
  const ph = h * 0.28;
  s += vitre(x0 + g * 1.6, w - g * 3.2, yTop + g * 1.6, ph, o.vitreHaut) + vitre(x0 + g * 1.6, w - g * 3.2, yBot - g * 1.6 - ph, ph, o.vitreBas);
  const gch = o.charniere !== 'droite';
  s += `<circle cx="${r(gch ? x0 + w - g * 2.2 : x0 + g * 2.2)}" cy="${r(yTop + h / 2)}" r="${r(Math.max(2.5, w * 0.035))}" fill="${col}"/>`;
  return s;
}

/** Hauteur du mur à l'abscisse x (cm depuis le premier coin), d'après une liste de points. */
function hauteurEn(points, x, plat) {
  if (!points.length) return plat;
  if (x <= points[0].x) return points[0].h;
  const dernier = points[points.length - 1];
  if (x >= dernier.x) return dernier.h;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (x <= b.x) return b.x === a.x ? b.h : a.h + ((b.h - a.h) * (x - a.x)) / (b.x - a.x);
  }
  return dernier.h;
}

/**
 * Mur vu de face, de l'intérieur, à l'échelle (250 cm de haut par défaut) et longueur réelle.
 * ouvs : ouvertures déjà relevées sur ce mur ; courant : celle en cours (dimensions provisoires tant que non mesurées).
 * hauteur : nombre (hauteur constante) ou liste de points {x, h} (hauteur variable, x depuis le premier coin).
 * mesure : largeur | hauteur | allege | distance | hmur | point | null (flèche rouge de la valeur en cours).
 * point : {x, h} en cours de saisie quand mesure = 'point'.
 */
const texteNum = (x, y, n, k) => `<text x="${r(x)}" y="${r(y + 6 * k)}" fill="${C.doux}" font-size="${r(18 * k)}" font-weight="700" text-anchor="middle" opacity=".75" ${FONT}>${n}</text>`;

export function murFace({ longueur, ouvs = [], courant = null, mesure = null, hauteur = HBASE, point = null, titre = null }) {
  const points = Array.isArray(hauteur)
    ? hauteur.filter((p) => p.x != null && p.h > 0).sort((a, b) => a.x - b.x)
    : [];
  const plat = typeof hauteur === 'number' && hauteur > 0 ? hauteur : HBASE;
  const variable = Array.isArray(hauteur);
  const dc = courant ? dimsOuv(courant) : null;
  const dCur = courant && courant.distanceCoinGauche != null ? courant.distanceCoinGauche : null;
  const L = longueur > 0 ? longueur : Math.max(350, (dCur ?? 0) + (dc ? dc.w : 0) + 120);
  const hautMax = Math.max(plat, ...points.map((p) => p.h), point && point.h > 0 ? point.h : 0, HBASE * (variable && !points.length ? 1 : 0));
  const HMUR = hautMax; // le sol est à y = HMUR (y vers le bas)
  const m = 0.14 * Math.max(L, HMUR);
  // Position pas encore mesurée : l'ouverture est posée sur le côté, dans un espace libre (sinon à droite du mur), pour ne pas cacher les autres.
  let xDef = null, ext = 0;
  if (courant && dCur == null) {
    const libre = (x) => x >= 0 && x + dc.w <= L && ouvs.every((o) => { const w = dimsOuv(o).w; return x + dc.w + 5 <= o.distanceCoinGauche || x >= o.distanceCoinGauche + w + 5; });
    const essais = [L - dc.w - 10, 10, ...ouvs.map((o) => o.distanceCoinGauche + dimsOuv(o).w + 10), ...ouvs.map((o) => o.distanceCoinGauche - dc.w - 10)];
    xDef = essais.find(libre) ?? null;
    if (xDef == null && ouvs.length) { xDef = L + 25; ext = dc.w + 25; }
  }
  const W = L + 2 * m + ext;
  const k = W / 300;
  const creux = Math.max(0, ...ouvs.map((o) => -dimsOuv(o).allege), dc ? -dc.allege : 0); // ouverture qui descend sous le sol (exceptionnel)
  const top = -34 * k, bot = HMUR + creux + 46 * k;
  const R = (n) => r(n);
  const Y = (h) => HMUR - h;
  let s = `<style>line,rect,path,polyline,polygon,circle,text{vector-effect:non-scaling-stroke}</style>`;
  s += `<defs><pattern id="hachM" width="${R(8 * k)}" height="${R(8 * k)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${R(8 * k)}" stroke="${C.doux}" stroke-width="${R(k)}" opacity=".5" style="vector-effect:none"/></pattern></defs>`;
  // Le mur : le dessus suit le profil des hauteurs.
  const dessus = [{ x: 0, h: hauteurEn(points, 0, plat) }, ...points.filter((p) => p.x > 0 && p.x < L), { x: L, h: hauteurEn(points, L, plat) }];
  s += `<polygon points="0,${R(HMUR)} ${dessus.map((p) => `${R(p.x)},${R(Y(p.h))}`).join(' ')} ${R(L)},${R(HMUR)}" fill="url(#hachM)" stroke="${C.mur}" stroke-width="2" stroke-linejoin="round"/>`;
  s += `<line x1="${R(-m * 0.7)}" y1="${R(HMUR)}" x2="${R(L + m * 0.7)}" y2="${R(HMUR)}" stroke="${C.mur}" stroke-width="3" stroke-linecap="round"/>`;
  if (titre) s += `<text x="${R(L)}" y="${R(top + 18 * k)}" fill="${C.doux}" font-size="${R(13 * k)}" text-anchor="end" ${FONT}>${titre}</text>`;
  // Cote de la hauteur de base (mur à hauteur constante, hors saisie de la hauteur).
  if (!variable && mesure !== 'hmur') {
    s += `<line x1="${R(L + m * 0.3)}" y1="${R(Y(plat))}" x2="${R(L + m * 0.3)}" y2="${R(HMUR)}" stroke="${C.doux}" stroke-width="1" stroke-dasharray="3 3"/>`;
    s += `<text x="${R(L + m * 0.3 + 2 * k)}" y="${R(HMUR - plat / 2)}" fill="${C.doux}" font-size="${R(10 * k)}" text-anchor="start" ${FONT}>${fmt(plat)}</text>`;
  }
  // Ouvertures déjà relevées.
  for (const o of ouvs) {
    const d = dimsOuv(o);
    const yBot = HMUR - d.allege, yTop = yBot - d.h;
    s += symbole(o, o.distanceCoinGauche, d.w, yTop, yBot, k);
    if (o.num) s += texteNum(o.distanceCoinGauche + d.w / 2, (yTop + yBot) / 2, o.num, k);
  }
  const guideH = (xa, xb, y) => `<line x1="${R(xa)}" y1="${R(y)}" x2="${R(xb)}" y2="${R(y)}" stroke="${ROUGE}" stroke-dasharray="3 3"/>`;
  const guideV = (x, ya, yb) => `<line x1="${R(x)}" y1="${R(ya)}" x2="${R(x)}" y2="${R(yb)}" stroke="${ROUGE}" stroke-dasharray="3 3"/>`;
  const tx = (x, y, t, anc = 'middle') => texteRouge(x, y, t, anc, R(16 * k));
  const fl = (x1, y1, x2, y2) => fleche(x1, y1, x2, y2, 3, R(11 * k));
  // Ouverture en cours.
  if (courant) {
    const x0 = dCur != null ? dCur : (xDef ?? (L - dc.w) / 2);
    const yBot = HMUR - dc.allege, yTop = yBot - dc.h;
    s += symbole(courant, x0, dc.w, yTop, yBot, k);
    if (courant.num) s += texteNum(x0 + dc.w / 2, (yTop + yBot) / 2, courant.num, k);
    if (mesure === 'largeur') {
      const y = yBot + 15 * k;
      s += guideV(x0, yBot, y + 4 * k) + guideV(x0 + dc.w, yBot, y + 4 * k) + fl(x0, y, x0 + dc.w, y) + tx(x0 + dc.w / 2, y + 23 * k, valeur(courant.largeur));
    } else if (mesure === 'hauteur') {
      let xa = x0 + dc.w + 14 * k, anc = 'start', bord = x0 + dc.w;
      if (xa + 60 * k > L + m) { xa = x0 - 14 * k; anc = 'end'; bord = x0; }
      s += guideH(bord, xa + (anc === 'start' ? 4 * k : -4 * k), yTop) + guideH(bord, xa + (anc === 'start' ? 4 * k : -4 * k), yBot) + fl(xa, yTop, xa, yBot);
      s += tx(xa + (anc === 'start' ? 9 * k : -9 * k), (yTop + yBot) / 2 + 5 * k, valeur(courant.hauteur), anc);
    } else if (mesure === 'allege') {
      let xa = x0 - 14 * k, anc = 'end', bord = x0;
      if (xa - 60 * k < -m) { xa = x0 + dc.w + 14 * k; anc = 'start'; bord = x0 + dc.w; }
      s += guideH(bord, xa + (anc === 'start' ? 4 * k : -4 * k), yBot) + guideH(bord, xa + (anc === 'start' ? 4 * k : -4 * k), HMUR) + fl(xa, yBot, xa, HMUR);
      s += tx(xa + (anc === 'start' ? 9 * k : -9 * k), (yBot + HMUR) / 2 + 5 * k, valeur(courant.allege), anc);
    } else if (mesure === 'distance') {
      const y = yTop - 14 * k;
      s += `<line x1="0" y1="0" x2="0" y2="${HMUR}" stroke="${ROUGE}" stroke-width="2" stroke-dasharray="5 4"/>`;
      s += guideV(x0, y - 4 * k, yTop) + fl(0, y, x0, y) + tx(x0 / 2, y - 9 * k, valeur(courant.distanceCoinGauche));
      s += `<text x="${R(2 * k)}" y="${R(HMUR + 18 * k)}" fill="${C.doux}" font-size="${R(12 * k)}" ${FONT}>coin gauche</text>`;
    }
  }
  // Hauteur du mur : constante (une flèche) ou variable (points relevés).
  if (mesure === 'hmur') {
    const xa = L - 16 * k;
    const yt = Y(hauteurEn(points, xa, plat));
    s += fl(xa, yt, xa, HMUR) + tx(xa - 9 * k, (yt + HMUR) / 2 + 5 * k, valeur(typeof hauteur === 'number' ? hauteur : null), 'end');
  } else if (mesure === 'point') {
    for (const p of points) {
      s += `<circle cx="${R(p.x)}" cy="${R(Y(p.h))}" r="${R(3.5 * k)}" fill="${ROUGE}" style="vector-effect:none"/>`;
      s += texteRouge(p.x, Y(p.h) - 8 * k, fmt(p.h), 'middle', R(12 * k));
    }
    s += `<line x1="0" y1="0" x2="0" y2="${HMUR}" stroke="${ROUGE}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += `<text x="${R(2 * k)}" y="${R(HMUR + 18 * k)}" fill="${C.doux}" font-size="${R(12 * k)}" ${FONT}>premier coin</text>`;
    if (point && point.x != null && point.x >= 0) {
      const yb = HMUR + 14 * k;
      s += fl(0, yb, point.x, yb) + tx(point.x / 2, yb + 22 * k, valeur(point.x));
      s += guideV(point.x, HMUR, yb + 2 * k);
      if (point.h > 0) {
        const yp = Y(point.h);
        s += guideV(point.x, yp, HMUR) + `<circle cx="${R(point.x)}" cy="${R(yp)}" r="${R(4 * k)}" fill="${ROUGE}" style="vector-effect:none"/>`;
        s += texteRouge(point.x, yp - 9 * k, valeur(point.h), 'middle', R(14 * k));
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${R(-m)} ${R(top)} ${R(W)} ${R(bot - top)}" role="img" aria-label="Mur vu de l'intérieur">${s}</svg>`;
}

/** Compatibilité : mur du contexte + ouverture en cours. */
export function ouvFace(mesure, o, ctx = {}) {
  return murFace({ longueur: ctx.longueur, ouvs: ctx.ouvs || [], courant: o, mesure, hauteur: ctx.hauteur ?? HBASE, titre: ctx.titre || null });
}
export const porteFace = (mesure, p, ctx = {}) => ouvFace(mesure, { type: 'porte', mode: 'battante', ...p }, ctx);

/** Mur vide (aucune ouverture encore choisie). */
export function murVide() {
  const s = `<rect x="15" y="15" width="270" height="160" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/><line x1="5" y1="175" x2="295" y2="175" stroke="${C.mur}" stroke-width="3" stroke-linecap="round"/>`;
  return enveloppe('0 0 300 190', s, 'Mur');
}

/** Mur vu de l'intérieur avec n emplacements d'ouvertures numérotés (le mur 1 montre aussi la porte d'entrée). */
export function murOuvertures(n, entree) {
  let s = `<rect x="15" y="15" width="270" height="160" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/><line x1="5" y1="175" x2="295" y2="175" stroke="${C.mur}" stroke-width="3" stroke-linecap="round"/>`;
  const total = n + (entree ? 1 : 0);
  const cell = 270 / Math.max(total, 1);
  const bw = Math.min(46, cell - 12);
  for (let k = 0; k < total; k++) {
    const cx = 15 + cell * (k + 0.5);
    const estEntree = entree && k === 0;
    const num = entree ? k : k + 1;
    s += `<rect x="${r(cx - bw / 2)}" y="${estEntree ? 70 : 60}" width="${r(bw)}" height="${estEntree ? 105 : 115}" fill="${C.fond}" stroke="${estEntree ? C.porte : ROUGE}" stroke-width="3" ${estEntree ? '' : 'stroke-dasharray="6 4"'}/>`;
    s += estEntree
      ? `<text x="${r(cx)}" y="130" fill="${C.porte}" font-size="11" text-anchor="middle" ${FONT}>entrée</text>`
      : texteRouge(cx, 128, String(num), 'middle', 22);
  }
  if (total === 0) s += `<text x="150" y="105" fill="${C.doux}" font-size="14" text-anchor="middle" ${FONT}>mur sans ouverture</text>`;
  return enveloppe('0 0 300 190', s, 'Ouvertures du mur');
}

/** Pictogrammes des trois types d'ouvertures (boutons de choix). */
export function pictogramme(type) {
  const col = COUL[type];
  let s = `<rect x="4" y="4" width="72" height="72" fill="url(#hachP)" stroke="${C.mur}" stroke-width="2"/>`;
  if (type === 'porte') s += `<rect x="26" y="14" width="28" height="62" fill="${C.fond}" stroke="${col}" stroke-width="3"/><circle cx="48" cy="46" r="2.5" fill="${col}"/>`;
  else if (type === 'fenetre') s += `<rect x="20" y="22" width="40" height="34" fill="${C.verre}" stroke="${col}" stroke-width="3"/><line x1="40" y1="22" x2="40" y2="56" stroke="${col}" stroke-width="2"/>`;
  else s += `<rect x="22" y="16" width="36" height="60" fill="${C.fond}" stroke="${col}" stroke-width="3" stroke-dasharray="5 4"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="64" height="64"><defs><pattern id="hachP" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${C.doux}" stroke-width="1" opacity=".5"/></pattern></defs>${s}</svg>`;
}

/** Coupe du mur d'entrée vue d'en haut, avec la flèche rouge de l'épaisseur. */
export function murEpaisseur(valeurCm, type = 'porte') {
  const col = COUL[type] || C.porte;
  const nom = { porte: 'porte', fenetre: 'fenêtre', ouverture: 'ouverture' }[type] || 'porte';
  const y1 = 80, y2 = 120;
  let s = `<text x="150" y="32" fill="${C.doux}" font-size="13" text-anchor="middle" ${FONT}>extérieur</text>`;
  s += `<text x="150" y="176" fill="${C.doux}" font-size="13" text-anchor="middle" ${FONT}>intérieur</text>`;
  s += `<rect x="10" y="${y1}" width="105" height="${y2 - y1}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<rect x="185" y="${y1}" width="105" height="${y2 - y1}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<line x1="115" y1="${(y1 + y2) / 2}" x2="185" y2="${(y1 + y2) / 2}" stroke="${col}" stroke-width="5" ${type === 'ouverture' ? 'stroke-dasharray="6 4"' : ''}/>`;
  s += `<text x="150" y="${(y1 + y2) / 2 - 10}" fill="${col}" font-size="12" text-anchor="middle" ${FONT}>${nom}</text>`;
  s += fleche(60, y1 - 1, 60, y2 + 1, 3, 10) + texteRouge(70, (y1 + y2) / 2 + 5, valeur(valeurCm), 'start');
  return enveloppe('0 0 300 200', s, 'Épaisseur du mur');
}

/** Vue de dessus de l'ouverture : battante (arc), coulissante (rails et flèche) ou fixe. */
export function ouvertureHaut(o) {
  const type = o.type || 'porte';
  const col = COUL[type];
  const xg = 105, xd = 195, w = xd - xg;
  const mode = o.mode || (type === 'fenetre' ? 'fixe' : 'battante');
  const interieur = o.ouverture !== 'exterieur';
  // Vers l'extérieur, le battant monte : on descend le mur pour que l'arc reste dans le dessin.
  const y = !interieur && mode !== 'coulissante' && mode !== 'fixe' ? (mode === 'double' ? 110 : 150) : 60;
  const gauche = o.charniere !== 'droite';
  const sens = interieur ? 1 : -1;
  let s = `<text x="20" y="22" fill="${C.doux}" font-size="12" ${FONT}>extérieur</text><text x="20" y="196" fill="${C.doux}" font-size="12" ${FONT}>intérieur (vous êtes ici, face au mur)</text>`;
  s += `<rect x="10" y="${y - 8}" width="${xg - 10}" height="16" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<rect x="${xd}" y="${y - 8}" width="${290 - xd}" height="16" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<line x1="${xg}" y1="${y}" x2="${xd}" y2="${y}" stroke="${col}" stroke-width="5"/>`;
  if (mode === 'coulissante') {
    const g = o.coulisse !== 'droite';
    const a = g ? xg - w * 0.5 : xd - w * 0.5, b = a + w;
    s += `<rect x="${a}" y="${y + 12}" width="${b - a}" height="7" fill="${C.creux}" stroke="${col}" stroke-width="2.5"/>`;
    s += `<line x1="${xg - w * 0.6}" y1="${y + 25}" x2="${xd + w * 0.6}" y2="${y + 25}" stroke="${C.doux}" stroke-width="1.5" stroke-dasharray="4 4"/>`;
    const tx = g ? xg - 10 : xd + 10;
    s += fleche(g ? xg + 22 : xd - 22, y + 55, tx, y + 55, 4, 12) + texteRouge((xg + xd) / 2, y + 90, g ? 'coulisse à gauche' : 'coulisse à droite', 'middle', 14);
  } else if (mode === 'double') {
    const rr = w / 2;
    const arc = (charn, libre, gch) => {
      const sweep = (gch ? 1 : 0) ^ (interieur ? 0 : 1);
      return `<path d="M${libre},${y} A${rr},${rr} 0 0 ${sweep} ${charn},${y + sens * rr} L${charn},${y}" fill="${C.creux}" stroke="${col}" stroke-width="2" stroke-dasharray="5 4"/><line x1="${charn}" y1="${y}" x2="${charn}" y2="${y + sens * rr}" stroke="${col}" stroke-width="4"/><circle cx="${charn}" cy="${y}" r="5" fill="${ROUGE}"/>`;
    };
    s += arc(xg, xg + rr, true) + arc(xd, xd - rr, false);
    s += texteRouge((xg + xd) / 2, y + sens * (rr + 24), 'double battant', 'middle', 13);
  } else if (mode === 'fixe') {
    s += `<line x1="${xg}" y1="${y + 5}" x2="${xd}" y2="${y + 5}" stroke="${col}" stroke-width="2"/>`;
    s += `<text x="150" y="${y + 40}" fill="${C.doux}" font-size="13" text-anchor="middle" ${FONT}>fixe</text>`;
  } else {
    const charn = gauche ? xg : xd, libre = gauche ? xd : xg;
    const sweep = (gauche ? 1 : 0) ^ (interieur ? 0 : 1);
    s += `<path d="M${libre},${y} A${w},${w} 0 0 ${sweep} ${charn},${y + sens * w} L${charn},${y}" fill="${C.creux}" stroke="${col}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += `<line x1="${charn}" y1="${y}" x2="${charn}" y2="${y + sens * w}" stroke="${col}" stroke-width="4"/>`;
    s += `<circle cx="${charn}" cy="${y}" r="6" fill="${ROUGE}"/>` + texteRouge(charn + (gauche ? -12 : 12), y + sens * 26 + 4, 'charnières', gauche ? 'end' : 'start', 13);
  }
  return enveloppe('0 0 300 210', s, 'Ouverture vue de dessus');
}
export const porteOuverture = (p) => ouvertureHaut({ type: 'porte', mode: 'battante', ...p });

/** Vue de dessus : la rue, le bien, la porte. La flèche rouge est la visée ; l'arc rouge est l'angle depuis le nord. */
export function boussole(azimut) {
  const px = 150, py = 232;
  let vb = [0, 0, 300, 262]; // zone visible, agrandie si la lettre N sort du dessin
  let s = `<rect x="0" y="205" width="300" height="55" fill="url(#hach)" opacity=".6"/><line x1="0" y1="205" x2="300" y2="205" stroke="${C.doux}" stroke-width="2"/>`;
  s += `<text x="12" y="252" fill="${C.doux}" font-size="12" ${FONT}>rue</text>`;
  s += `<rect x="85" y="25" width="130" height="120" fill="${C.creux}" stroke="${C.mur}" stroke-width="3"/>`;
  s += `<text x="150" y="82" fill="${C.doux}" font-size="14" text-anchor="middle" ${FONT}>le bien</text>`;
  s += `<line x1="132" y1="145" x2="168" y2="145" stroke="${C.porte}" stroke-width="6"/>`;
  s += `<circle cx="${px}" cy="${py}" r="7" fill="${C.texte}"/><text x="${px + 14}" y="${py + 4}" fill="${C.texte}" font-size="12" ${FONT}>vous</text>`;
  if (azimut != null) {
    const a = azimut * Math.PI / 180;
    const nx = -Math.sin(a), ny = -Math.cos(a); // le nord, sur ce dessin
    const L = 110;
    s += `<line x1="${px}" y1="${py}" x2="${r(px + nx * L)}" y2="${r(py + ny * L)}" stroke="${C.texte}" stroke-width="2" stroke-dasharray="6 4"/>`;
    s += `<text x="${r(px + nx * (L + 14))}" y="${r(py + ny * (L + 14) + 5)}" fill="${C.texte}" font-size="15" font-weight="700" text-anchor="middle" ${FONT}>N</text>`;
    if (azimut > 0.5) {
      const R = 46;
      const bx = px + nx * R, by = py + ny * R;
      s += `<path d="M${px},${py - R} A${R},${R} 0 ${azimut > 180 ? 1 : 0} 0 ${r(bx)},${r(by)}" fill="none" stroke="${ROUGE}" stroke-width="3"/>`;
      const m = a / 2;
      s += texteRouge(px - Math.sin(m) * (R + 18), py - Math.cos(m) * (R + 18) + 5, `${Math.round(azimut)}°`, 'middle', 15);
    }
  }
  if (azimut != null) {
    const a2 = azimut * Math.PI / 180, nX = px - Math.sin(a2) * 124, nY = py - Math.cos(a2) * 124;
    const x0 = Math.min(0, nX - 16), x1 = Math.max(300, nX + 16), y0 = Math.min(0, nY - 18), y1 = Math.max(262, nY + 18);
    vb = [x0, y0, x1 - x0, y1 - y0];
  }
  s += fleche(px, py - 10, px, 156, 4, 13);
  if (azimut == null) s += texteRouge(px + 12, 185, '? °', 'start', 18);
  return enveloppe(vb.map(r).join(' '), s, 'Direction visée vers la porte');
}

/** Coupe verticale au passage d'une porte entre deux pièces : la flèche rouge est la marche (montante ou descendante). */
export function seuilPassage(h, nomAvant = 'pièce précédente') {
  const v = Number.isFinite(h) ? h : 0;
  const dec = Math.max(-55, Math.min(55, v * 2.2)); // décalage dessiné, borné ; la vraie valeur est écrite
  const yA = 125, yB = 125 - dec;
  const haut = Math.min(yA, yB);
  let s = `<rect x="8" y="${yA}" width="142" height="60" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<rect x="150" y="${yB}" width="142" height="${185 - yB}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<rect x="138" y="22" width="24" height="${haut - 22}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<text x="14" y="112" fill="${C.doux}" font-size="12" ${FONT}>${nomAvant}</text><text x="286" y="${yB - 12}" fill="${C.doux}" font-size="12" text-anchor="end" ${FONT}>nouvelle pièce</text>`;
  s += `<path d="M48,${yA - 30} L118,${yA - 30}" stroke="${C.doux}" stroke-width="2" stroke-dasharray="5 4"/><polygon points="118,${yA - 36} 128,${yA - 30} 118,${yA - 24}" fill="${C.doux}"/>`;
  if (Math.abs(v) > 0.05) {
    s += fleche(150, yA, 150, yB, 3, 12);
    s += texteRouge(v > 0 ? 176 : 124, (yA + yB) / 2 + 5, `${v > 0 ? '+' : '−'}${fmt(Math.abs(v))} cm`, v > 0 ? 'start' : 'end', 15);
  } else s += texteRouge(150, yA + 28, 'de plain-pied', 'middle', 14);
  return enveloppe('0 0 300 190', s, 'Marche entre deux pièces');
}

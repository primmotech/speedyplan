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

/**
 * Vue de face d'un mur vu de l'intérieur, avec une ouverture (porte, fenêtre, ouverture libre).
 * mesure : largeur | hauteur | allege | distance | vitrage | mode | rien
 */
export function ouvFace(mesure, o) {
  const type = o.type || 'porte';
  const col = COUL[type];
  const x0 = 105, w = 90, sol = 175;
  const y0 = type === 'fenetre' ? 70 : 55;
  const yb = type === 'fenetre' ? 125 : sol;
  const h = yb - y0;
  let s = `<rect x="15" y="15" width="270" height="${sol - 15}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<line x1="5" y1="${sol}" x2="295" y2="${sol}" stroke="${C.mur}" stroke-width="3" stroke-linecap="round"/>`;
  const vitre = (x, ww, yy, hh, actif) => `<rect x="${x}" y="${yy}" width="${ww}" height="${hh}" fill="${actif ? C.verre : 'none'}" stroke="${actif ? C.mur : C.doux}" stroke-width="2" ${actif ? '' : 'stroke-dasharray="4 4" opacity=".55"'}/>`;
  if (type === 'ouverture') {
    s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${C.fond}" stroke="${col}" stroke-width="3" stroke-dasharray="7 5"/>`;
  } else if (type === 'fenetre') {
    s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${C.fond}" stroke="${col}" stroke-width="4"/>`;
    s += `<rect x="${x0 + 6}" y="${y0 + 6}" width="${w - 12}" height="${h - 12}" fill="${C.verre}" stroke="${col}" stroke-width="1.5"/>`;
    const mode = o.mode || 'fixe';
    if (mode === 'double') {
      const mil = x0 + w / 2;
      s += `<line x1="${mil}" y1="${y0 + 6}" x2="${mil}" y2="${yb - 6}" stroke="${col}" stroke-width="3"/>`;
      s += `<polyline points="${mil - 2},${y0 + 6} ${x0 + 6},${(y0 + yb) / 2} ${mil - 2},${yb - 6}" fill="none" stroke="${col}" stroke-width="1.8"/>`;
      s += `<polyline points="${mil + 2},${y0 + 6} ${x0 + w - 6},${(y0 + yb) / 2} ${mil + 2},${yb - 6}" fill="none" stroke="${col}" stroke-width="1.8"/>`;
    } else if (mode !== 'fixe') {
      const gch = o.charniere !== 'droite';
      const hx = gch ? x0 + 6 : x0 + w - 6, fx = gch ? x0 + w - 6 : x0 + 6;
      s += `<polyline points="${fx},${y0 + 6} ${hx},${(y0 + yb) / 2} ${fx},${yb - 6}" fill="none" stroke="${col}" stroke-width="1.8"/>`;
      if (mode === 'oscillo') s += `<polyline points="${x0 + 6},${y0 + 6} ${x0 + w / 2},${yb - 6} ${x0 + w - 6},${y0 + 6}" fill="none" stroke="${col}" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    }
  } else if ((o.mode || 'battante') === 'coulissante') {
    s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${C.fond}" stroke="${col}" stroke-width="4"/>`;
    s += `<rect x="${x0 + 4}" y="${y0 + 4}" width="${w * 0.55}" height="${h - 8}" fill="none" stroke="${col}" stroke-width="2.5"/>`;
    s += `<rect x="${x0 + w * 0.45 - 4}" y="${y0 + 4}" width="${w * 0.55}" height="${h - 8}" fill="none" stroke="${col}" stroke-width="2.5"/>`;
    s += vitre(x0 + 10, w * 0.55 - 12, y0 + 10, 34, o.vitreHaut) + vitre(x0 + w * 0.45 + 2, w * 0.55 - 12, y0 + 10, 34, o.vitreHaut);
    s += vitre(x0 + 10, w * 0.55 - 12, sol - 44, 34, o.vitreBas) + vitre(x0 + w * 0.45 + 2, w * 0.55 - 12, sol - 44, 34, o.vitreBas);
    const g = o.coulisse !== 'droite';
    const ym = (y0 + sol) / 2;
    s += `<line x1="${g ? x0 + w - 12 : x0 + 12}" y1="${ym}" x2="${g ? x0 + 14 : x0 + w - 14}" y2="${ym}" stroke="${col}" stroke-width="3"/>`;
    s += `<polygon points="${g ? x0 + 8 : x0 + w - 8},${ym} ${g ? x0 + 20 : x0 + w - 20},${ym - 6} ${g ? x0 + 20 : x0 + w - 20},${ym + 6}" fill="${col}"/>`;
  } else {
    s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${C.fond}" stroke="${col}" stroke-width="4"/>`;
    s += vitre(x0 + 9, w - 18, y0 + 10, 36, o.vitreHaut) + vitre(x0 + 9, w - 18, sol - 46, 36, o.vitreBas);
    const gch = o.charniere !== 'droite';
    s += `<circle cx="${gch ? x0 + w - 14 : x0 + 14}" cy="${y0 + h / 2}" r="4" fill="${col}"/>`;
  }
  const guideH = (x1, x2, y) => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${ROUGE}" stroke-dasharray="3 3"/>`;
  const guideV = (x, y1, y2) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${ROUGE}" stroke-dasharray="3 3"/>`;
  if (mesure === 'largeur') {
    const y = yb + 17;
    s += guideV(x0, yb, y + 3) + guideV(x0 + w, yb, y + 3) + fleche(x0, y, x0 + w, y) + texteRouge(x0 + w / 2, y + 22, valeur(o.largeur));
  } else if (mesure === 'hauteur') {
    s += guideH(x0 + w, 222, y0) + guideH(x0 + w, 222, yb) + fleche(222, y0, 222, yb) + texteRouge(232, (y0 + yb) / 2 + 5, valeur(o.hauteur), 'start');
  } else if (mesure === 'allege') {
    s += guideH(66, x0, yb) + guideH(66, x0, sol) + fleche(72, yb, 72, sol) + texteRouge(64, (yb + sol) / 2 + 5, valeur(o.allege), 'end');
  } else if (mesure === 'distance') {
    const y = y0 - 19;
    s += `<line x1="15" y1="15" x2="15" y2="${sol}" stroke="${ROUGE}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += guideV(x0, y - 3, y0) + fleche(15, y, x0, y) + texteRouge((15 + x0) / 2, y - 8, valeur(dist(o)));
    s += `<text x="20" y="${sol + 20}" fill="${C.doux}" font-size="12" ${FONT}>coin gauche</text>`;
  }
  return enveloppe('0 0 300 222', s, "Ouverture vue de l'intérieur");
}
export const porteFace = (mesure, p) => ouvFace(mesure, { type: 'porte', mode: 'battante', ...p });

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
  const xg = 105, xd = 195, w = xd - xg, y = 60;
  const mode = o.mode || (type === 'fenetre' ? 'fixe' : 'battante');
  const interieur = o.ouverture !== 'exterieur';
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
  let s = `<rect x="0" y="205" width="300" height="55" fill="url(#hach)" opacity=".6"/><line x1="0" y1="205" x2="300" y2="205" stroke="${C.doux}" stroke-width="2"/>`;
  s += `<text x="12" y="252" fill="${C.doux}" font-size="12" ${FONT}>rue</text>`;
  s += `<rect x="85" y="25" width="130" height="120" fill="${C.creux}" stroke="${C.mur}" stroke-width="3"/>`;
  s += `<text x="150" y="82" fill="${C.doux}" font-size="14" text-anchor="middle" ${FONT}>le bien</text>`;
  s += `<line x1="132" y1="145" x2="168" y2="145" stroke="${C.porte}" stroke-width="6"/>`;
  s += `<circle cx="${px}" cy="${py}" r="7" fill="${C.texte}"/><text x="${px + 14}" y="${py + 4}" fill="${C.texte}" font-size="12" ${FONT}>vous</text>`;
  if (azimut != null) {
    const a = azimut * Math.PI / 180;
    const nx = -Math.sin(a), ny = -Math.cos(a); // le nord, sur ce dessin
    const L = 120;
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
  s += fleche(px, py - 10, px, 156, 4, 13);
  if (azimut == null) s += texteRouge(px + 12, 185, '? °', 'start', 18);
  return enveloppe('0 0 300 262', s, 'Direction visée vers la porte');
}

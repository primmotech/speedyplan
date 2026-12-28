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

/** Vue de face du mur d'entrée vu de l'intérieur. mesure : largeur | hauteur | distance | vitrage */
export function porteFace(mesure, porte) {
  const x0 = 105, y0 = 55, w = 90, h = 120, sol = 175;
  let s = `<rect x="15" y="15" width="270" height="${sol - 15}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<line x1="5" y1="${sol}" x2="295" y2="${sol}" stroke="${C.mur}" stroke-width="3" stroke-linecap="round"/>`;
  s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${C.fond}" stroke="${C.porte}" stroke-width="4"/>`;
  const verre = (y, hh, actif) =>
    `<rect x="${x0 + 9}" y="${y}" width="${w - 18}" height="${hh}" fill="${actif ? C.verre : 'none'}" stroke="${actif ? C.mur : C.doux}" stroke-width="2" ${actif ? '' : 'stroke-dasharray="4 4" opacity=".55"'}/>`;
  s += verre(y0 + 10, 36, porte.vitreHaut);
  s += verre(sol - 46, 36, porte.vitreBas);
  s += `<circle cx="${x0 + w - 14}" cy="${y0 + h / 2}" r="4" fill="${C.porte}"/>`;
  if (mesure === 'largeur') {
    s += `<line x1="${x0}" y1="${sol}" x2="${x0}" y2="192" stroke="${ROUGE}" stroke-dasharray="3 3"/><line x1="${x0 + w}" y1="${sol}" x2="${x0 + w}" y2="192" stroke="${ROUGE}" stroke-dasharray="3 3"/>`;
    s += fleche(x0, 192, x0 + w, 192) + texteRouge(x0 + w / 2, 214, valeur(porte.largeur));
  } else if (mesure === 'hauteur') {
    s += `<line x1="${x0 + w}" y1="${y0}" x2="222" y2="${y0}" stroke="${ROUGE}" stroke-dasharray="3 3"/><line x1="${x0 + w}" y1="${sol}" x2="222" y2="${sol}" stroke="${ROUGE}" stroke-dasharray="3 3"/>`;
    s += fleche(222, y0, 222, sol) + texteRouge(232, (y0 + sol) / 2 + 5, valeur(porte.hauteur), 'start');
  } else if (mesure === 'distance') {
    s += `<line x1="15" y1="15" x2="15" y2="${sol}" stroke="${ROUGE}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += fleche(15, 36, x0, 36) + texteRouge((15 + x0) / 2, 28, valeur(porte.distanceCoinGauche));
    s += `<text x="20" y="${sol + 20}" fill="${C.doux}" font-size="12" ${FONT}>coin gauche</text>`;
  }
  return enveloppe('0 0 300 222', s, 'Porte vue de l\'intérieur');
}

/** Coupe du mur d'entrée vue d'en haut, avec la flèche rouge de l'épaisseur. */
export function murEpaisseur(valeurCm) {
  const y1 = 80, y2 = 120;
  let s = `<text x="150" y="32" fill="${C.doux}" font-size="13" text-anchor="middle" ${FONT}>extérieur</text>`;
  s += `<text x="150" y="176" fill="${C.doux}" font-size="13" text-anchor="middle" ${FONT}>intérieur</text>`;
  s += `<rect x="10" y="${y1}" width="105" height="${y2 - y1}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<rect x="185" y="${y1}" width="105" height="${y2 - y1}" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<line x1="115" y1="${(y1 + y2) / 2}" x2="185" y2="${(y1 + y2) / 2}" stroke="${C.porte}" stroke-width="5"/>`;
  s += `<text x="150" y="${(y1 + y2) / 2 - 10}" fill="${C.porte}" font-size="12" text-anchor="middle" ${FONT}>porte</text>`;
  s += fleche(60, y1 - 1, 60, y2 + 1, 3, 10) + texteRouge(70, (y1 + y2) / 2 + 5, valeur(valeurCm), 'start');
  return enveloppe('0 0 300 200', s, 'Épaisseur du mur');
}

/** Vue de dessus du mur d'entrée : porte, ouverture et charnières (vue depuis l'intérieur, face à la porte). */
export function porteOuverture(porte) {
  const xg = 105, xd = 195, w = xd - xg, y = 60;
  const interieur = porte.ouverture !== 'exterieur';
  const gauche = porte.charniere !== 'droite';
  const sens = interieur ? 1 : -1;
  const charn = gauche ? xg : xd, libre = gauche ? xd : xg;
  const sweep = (gauche ? 1 : 0) ^ (interieur ? 0 : 1);
  let s = `<text x="20" y="22" fill="${C.doux}" font-size="12" ${FONT}>extérieur</text><text x="20" y="196" fill="${C.doux}" font-size="12" ${FONT}>intérieur (vous êtes ici, face à la porte)</text>`;
  s += `<rect x="10" y="${y - 8}" width="${xg - 10}" height="16" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<rect x="${xd}" y="${y - 8}" width="${290 - xd}" height="16" fill="url(#hach)" stroke="${C.mur}" stroke-width="2"/>`;
  s += `<line x1="${xg}" y1="${y}" x2="${xd}" y2="${y}" stroke="${C.porte}" stroke-width="5"/>`;
  s += `<path d="M${libre},${y} A${w},${w} 0 0 ${sweep} ${charn},${y + sens * w} L${charn},${y}" fill="${C.creux}" stroke="${C.porte}" stroke-width="2" stroke-dasharray="5 4"/>`;
  s += `<line x1="${charn}" y1="${y}" x2="${charn}" y2="${y + sens * w}" stroke="${C.porte}" stroke-width="4"/>`;
  s += `<circle cx="${charn}" cy="${y}" r="6" fill="${ROUGE}"/>` + texteRouge(charn + (gauche ? -12 : 12), y + sens * 26 + 4, 'charnières', gauche ? 'end' : 'start', 13);
  return enveloppe('0 0 300 210', s, 'Ouverture de la porte');
}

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

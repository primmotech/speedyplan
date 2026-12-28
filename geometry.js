// Géométrie de SpeedyPlan — fonctions pures, sans accès au navigateur (testables avec Node).
//
// Convention : on part du coin gauche A (0,0) du mur d'entrée, vu de l'intérieur
// quand on vient de franchir la porte (on regarde vers la pièce). Le mur 1 va de
// gauche à droite (axe x), la pièce est du côté y > 0. On parcourt le contour dans
// le sens inverse des aiguilles d'une montre : l'intérieur reste à gauche.
// Chaque mur porte l'angle INTÉRIEUR à son extrémité (entre ce mur et le suivant).

const D2R = Math.PI / 180;

export const norm360 = (a) => ((a % 360) + 360) % 360;
export const normPM180 = (a) => {
  const x = norm360(a);
  return x > 180 ? x - 360 : x;
};
export const arrondi = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

/** Sommets obtenus en enchaînant longueurs et angles. pts.length = murs.length + 1. */
export function sommets(murs) {
  const pts = [{ x: 0, y: 0 }];
  let cap = 0;
  for (const m of murs) {
    const p = pts[pts.length - 1];
    pts.push({
      x: p.x + m.longueur * Math.cos(cap * D2R),
      y: p.y + m.longueur * Math.sin(cap * D2R),
    });
    cap += 180 - m.angle;
  }
  return { pts, cap };
}

/**
 * Fermeture automatique par déduction : à partir du dernier sommet et de l'angle
 * qui y a été donné, on prolonge jusqu'à rencontrer la droite qui part du coin A
 * avec l'angle `angleA` (90° par défaut). Ajoute 2 murs. Retourne null si impossible.
 */
export function fermetureAuto(murs, angleA = 90) {
  if (murs.length < 2) return null;
  const { pts, cap } = sommets(murs);
  const C = pts[pts.length - 1];
  const h = cap * D2R;
  const dx = Math.cos(h), dy = Math.sin(h);
  const ax = Math.cos(angleA * D2R), ay = Math.sin(angleA * D2R);
  const det = -dx * ay + ax * dy;
  if (Math.abs(det) < 1e-9) return null;
  const s = (C.x * ay - ax * C.y) / det;
  const t = (dy * C.x - dx * C.y) / det;
  if (!(s > 0.5) || !(t > 0.5)) return null;
  const capFinal = angleA - 180; // direction du dernier mur (D -> A)
  const virage = normPM180(capFinal - cap);
  return {
    murs: [
      { longueur: arrondi(s), angle: arrondi(180 - virage) },
      { longueur: arrondi(t), angle: arrondi(angleA) },
    ],
  };
}

/** Surface (shoelace) des n premiers sommets. */
export function aire(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Analyse d'un contour : sommets, écart de fermeture, écart d'angles, surface. */
export function analyser(murs, ferme) {
  const { pts, cap } = sommets(murs);
  const n = murs.length;
  const fin = pts[n];
  const ecart = Math.hypot(fin.x, fin.y);
  const sommesAngles = murs.reduce((s, m) => s + m.angle, 0);
  const ecartAngle = ferme && n >= 3 ? sommesAngles - (n - 2) * 180 : 0;
  const contour = ferme ? pts.slice(0, n) : pts;
  return {
    pts,
    cap,
    ecart,
    ecartAngle,
    contour,
    aire: ferme && n >= 3 ? aire(pts.slice(0, n)) : 0,
  };
}

/** Répartit l'écart de fermeture sur tout le contour (règle proportionnelle aux longueurs). */
export function repartir(murs) {
  const n = murs.length;
  const { pts } = sommets(murs);
  const gap = pts[n];
  const total = murs.reduce((s, m) => s + m.longueur, 0);
  const V = [];
  let cum = 0;
  for (let k = 0; k < n; k++) {
    V.push({ x: pts[k].x - gap.x * (cum / total), y: pts[k].y - gap.y * (cum / total) });
    cum += murs[k].longueur;
  }
  const dir = (i) => {
    const p = V[i % n], q = V[(i + 1) % n];
    return Math.atan2(q.y - p.y, q.x - p.x) / D2R;
  };
  return V.map((_, i) => {
    const p = V[i], q = V[(i + 1) % n];
    return {
      longueur: arrondi(Math.hypot(q.x - p.x, q.y - p.y)),
      angle: arrondi(180 - normPM180(dir(i + 1) - dir(i))),
    };
  });
}

const NOMS8 = ['Nord', 'Nord-est', 'Est', 'Sud-est', 'Sud', 'Sud-ouest', 'Ouest', 'Nord-ouest'];
export const nomCardinal = (deg) => NOMS8[Math.round(norm360(deg) / 45) % 8];

/** Orientation de la façade (vers où elle regarde) = visée + 180°. */
export const orientationFacade = (azimutVise) => norm360(azimutVise + 180);

/** Cap d'un téléphone tenu « comme un appareil photo » (compensé de l'inclinaison). */
export function capDepuisOrientation(alpha, beta, gamma) {
  if (Math.abs(beta) < 35) return norm360(360 - alpha); // téléphone à peu près à plat
  const x = beta * D2R, y = gamma * D2R, z = alpha * D2R;
  const cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  const Vx = -cZ * sY - sZ * sX * cY;
  const Vy = -sZ * sY + cZ * sX * cY;
  return norm360(Math.atan2(Vx, Vy) / D2R);
}

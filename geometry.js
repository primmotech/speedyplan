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

/**
 * Fermeture par UN seul mur : quand, après l'angle du dernier mur mesuré, la direction du mur suivant
 * pointe déjà vers le coin de départ A (à `tol` degrés près), il ne manque que sa longueur.
 * Son angle avec le mur 1 se déduit. Retourne { murs: [mur] } ou null.
 */
export function fermetureUnMur(murs, tol = 4) {
  if (murs.length < 3) return null;
  const { pts, cap } = sommets(murs);
  const D = pts[pts.length - 1];
  const L = Math.hypot(D.x, D.y);
  if (L < 0.5) return null;
  const versA = Math.atan2(-D.y, -D.x) / D2R;
  if (Math.abs(normPM180(versA - cap)) > tol) return null;
  const virage = normPM180(0 - cap); // le mur 1 part vers le cap 0
  return { murs: [{ longueur: arrondi(L), angle: arrondi(180 - virage) }] };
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

/**
 * Ajustement automatique d'un contour qui ne se ferme pas tout à fait.
 * Règles : les angles proches de 90° ou 270° (à `tol` degrés près) sont remis exactement
 * à 90°/270° ; c'est ensuite la LONGUEUR des murs qui est corrigée (les plus longs en
 * premier, et seulement dans la direction où l'écart existe). Retourne null si impossible.
 */
export function ajuster(murs, tol = 5) {
  const n = murs.length;
  if (n < 3) return null;
  const fixe = murs.map((m) => Math.abs(m.angle - 90) <= tol || Math.abs(m.angle - 270) <= tol);
  const angles = murs.map((m, i) => (fixe[i] ? (Math.abs(m.angle - 90) <= tol ? 90 : 270) : m.angle));
  const err = angles.reduce((s, a) => s + a, 0) - (n - 2) * 180;
  if (Math.abs(err) > 1e-9) {
    const libres = angles.map((_, i) => i).filter((i) => !fixe[i]);
    if (!libres.length) return null; // trop d'angles droits ou pas assez : erreur de saisie, pas de mesure
    for (const i of libres) angles[i] -= err / libres.length;
  }
  // Directions des murs avec les angles corrigés.
  let cap = 0;
  const u = angles.map((a) => {
    const v = { x: Math.cos(cap * D2R), y: Math.sin(cap * D2R) };
    cap += 180 - a;
    return v;
  });
  let gx = 0, gy = 0;
  murs.forEach((m, i) => { gx += m.longueur * u[i].x; gy += m.longueur * u[i].y; });
  // Correction pondérée par la longueur : dl_i = L_i (u_i · λ) avec M λ = -g.
  let mxx = 0, mxy = 0, myy = 0;
  murs.forEach((m, i) => { mxx += m.longueur * u[i].x * u[i].x; mxy += m.longueur * u[i].x * u[i].y; myy += m.longueur * u[i].y * u[i].y; });
  const det = mxx * myy - mxy * mxy;
  if (Math.abs(det) < 1e-6 * (mxx + myy) ** 2) return null;
  const lx = (-gx * myy + gy * mxy) / det, ly = (-gy * mxx + gx * mxy) / det;
  const res = murs.map((m, i) => ({
    longueur: m.longueur + m.longueur * (u[i].x * lx + u[i].y * ly),
    angle: angles[i],
  }));
  if (res.some((m) => !(m.longueur > 0))) return null;
  return res.map((m) => ({ longueur: arrondi(m.longueur), angle: arrondi(m.angle) }));
}

/**
 * Longueur du mur i qui referme le contour, les autres murs et tous les angles étant connus (saisie « ? »).
 * Renvoie { valeur, reste } ou { erreur }. reste = écart qui subsiste dans l'autre direction (les autres murs ne se referment pas).
 */
export function longueurPourFermeture(murs, i, tol = 6) {
  const n = murs.length;
  if (n < 3) return { erreur: 'Il faut au moins trois murs.' };
  if (!(i >= 0 && i < n)) return { erreur: 'Mur inconnu.' };
  const a = murs.map((m) => ({ ...m, longueur: m.longueur || 0 }));
  a[i].longueur = 1;
  const p1 = sommets(a).pts;
  const dx = p1[i + 1].x - p1[i].x, dy = p1[i + 1].y - p1[i].y, d = Math.hypot(dx, dy) || 1;
  const u = { x: dx / d, y: dy / d };
  a[i].longueur = 0;
  const D = sommets(a).pts[n];
  const L = -(D.x * u.x + D.y * u.y), reste = Math.abs(-D.x * u.y + D.y * u.x);
  if (reste > tol) return { erreur: `Les autres murs ne se referment pas dans l'autre direction (écart de ${Math.round(reste * 10) / 10} cm) : corrigez d'abord une autre mesure.` };
  if (!(L >= 1)) return { erreur: 'Le calcul donne une longueur nulle ou négative : vérifiez les autres murs et les angles.' };
  return { valeur: arrondi(L), reste: Math.round(reste * 10) / 10 };
}

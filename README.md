# SpeedyPlan

Mesurer des longueurs sur place et en faire un plan très vite (application web installable, hors ligne, en français, thème sombre).

Étape 1 (cette version) : adresse, orientation à la boussole, seuil, porte et mur d'entrée, contour intérieur d'une pièce avec fermeture automatique ou répartition de l'écart. Export SVG / PNG.

## Convention
Départ au coin gauche du mur d'entrée, vu de l'intérieur (face à la pièce). On parcourt le contour dans le sens inverse des aiguilles d'une montre ; chaque mur porte l'angle intérieur à son extrémité.
Orientation de la façade = direction visée vers la porte + 180°.

## Développement
Aucune dépendance. `npm test` pour la géométrie ; servir le dossier avec un serveur statique.

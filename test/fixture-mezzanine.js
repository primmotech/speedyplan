export const ficheMezzanine = () => {
const P1={piece:{murs:[{longueur:222.11,angle:90.12},{longueur:165.25,angle:90.06},{longueur:611.69,angle:89.88},{longueur:380.42,angle:89.94},{longueur:389.2,angle:90.12},{longueur:213,angle:270}],ferme:true,angleA:90},
entree:{epaisseurMur:32,porte:{largeur:89,hauteur:215,vitreHaut:true,vitreBas:false,ouverture:'interieur',charniere:'droite',distanceCoinGauche:123}},
ouvertures:[{mur:2,type:'ouverture',mode:null,epaisseur:25,largeur:509,hauteur:225,allege:null,distanceCoinGauche:0},{mur:3,type:'fenetre',mode:'double',epaisseur:32,largeur:120,hauteur:120,allege:90,distanceCoinGauche:0},{mur:4,type:'fenetre',mode:'double',epaisseur:32,largeur:120,hauteur:210,allege:0,distanceCoinGauche:137},{mur:5,type:'fenetre',mode:'oscillo',epaisseur:32,largeur:57,hauteur:90,allege:120,distanceCoinGauche:42}],
nbOuv:{0:0,1:0,2:1,3:1,4:1,5:1},epaisseurs:{0:32,1:32,2:25,3:32,4:32,5:32},
hauteurs:{0:{constante:true,valeur:466,points:[]},1:{constante:true,valeur:265,points:[]},2:{constante:false,valeur:250,points:[{x:0,h:265},{x:222,h:265},{x:222,h:466}]},3:{constante:true,valeur:466,points:[]},4:{constante:true,valeur:366,points:[]},5:{constante:false,valeur:250,points:[{x:0,h:366},{x:208,h:423}]}},lien:null,nom:'Pièce 1',tremies:[]};
const P2={piece:{murs:[{longueur:611.88,angle:90},{longueur:293,angle:90},{longueur:611.88,angle:90},{longueur:293,angle:90}],ferme:true,angleA:90},
entree:{epaisseurMur:25,porte:{largeur:509,hauteur:225,vitreHaut:false,vitreBas:false,ouverture:'exterieur',charniere:'droite',distanceCoinGauche:97.88,type:'ouverture',mode:null}},
ouvertures:[],nbOuv:{},epaisseurs:{0:25,1:32,2:32,3:32},hauteurs:{0:{constante:true,valeur:265,points:[]},1:{constante:true,valeur:265,points:[]},2:{constante:true,valeur:265,points:[]},3:{constante:true,valeur:265,points:[]}},
lien:{de:0,ouv:0,decalage:{along:5.18,normal:0}},nom:'Pièce 2',
tremies:[{sens:'plafond',coin:3,d1:0,d2:0,angle:0,plancher:2,contour:{murs:[{longueur:293,angle:90},{longueur:80,angle:90},{longueur:293,angle:90},{longueur:80,angle:90}],ferme:true,angleA:90}}]};
return {adresse:{},azimut:215,pieces:[P1,P2],piece:{murs:[{longueur:315,angle:90},{longueur:390,angle:270},{longueur:168.57,angle:90},{longueur:221,angle:90},{longueur:483.57,angle:90},{longueur:611,angle:90}],ferme:true,angleA:90},
entree:{epaisseurMur:null,porte:{largeur:null,hauteur:null}},ouvertures:[],nbOuv:{},epaisseurs:{0:32,1:4,2:10,3:32,4:32,5:32},
hauteurs:{0:{constante:false,valeur:248,points:[{x:0,h:197},{x:152,h:247},{x:315,h:207}]},1:{constante:true,valeur:207,points:[]},2:{constante:true,valeur:157,points:[]},3:{constante:true,valeur:157,points:[]},4:{constante:true,valeur:197,points:[]},5:{constante:true,valeur:197,points:[]}},
nom:'Mezzanine',tremies:[],communes:[],lien:{de:1,ouv:'t0',decalage:{along:0,normal:0},d1:0,d2:0,angle:0}};
};

# Carte GTA 6

Carte interactive de Leonida pour mobile, en français, avec suivi de ce qui est fait. Appli statique (PWA) pour GitHub Pages.

- **Installer** : ouvrir l'adresse dans Safari, puis Partager → « Sur l'écran d'accueil ».
- **Repère perso** : appui long sur la carte.
- **Progression** : enregistrée sur l'appareil ; copie et restauration dans l'onglet Sauvegarde.

## Mettre les points à jour

    git clone --depth 1 https://github.com/fbritoferreira/gta6 source
    pip install pillow
    python3 outils/construire.py source

Pour refaire aussi le fond de carte :

    pip install opencv-python-headless numpy
    python3 outils/routes.py source
    python3 outils/construire.py source --carte

Les points cochés sont conservés (identifiants stables).

## Crédits

Carte, points, traductions et icônes : [Open GTA 6 Map](https://github.com/fbritoferreira/gta6), fbritoferreira et contributeurs, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr). Modifications : reclassement des catégories, autoroutes redessinées en couleur unie, tuiles regroupées en paquets. Les photos sont chargées depuis le site du projet.
[Leaflet](https://leafletjs.com) (BSD 2-Clause), police Barlow (OFL).

Projet de fan, sans lien avec Rockstar Games ni Take-Two Interactive.

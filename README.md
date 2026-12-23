# Veille animation 3D

Application installable (téléphone et ordinateur) qui signale les postes en animation 3D publiés au Canada : studios d'animation, d'effets visuels et de jeu vidéo.

- `application/` : l'application (Next.js), sa base (`db/schema.sql`) et l'envoi des alertes.
- `collecte.py` : le robot, lancé toutes les 5 minutes par GitHub Actions. Il lit les offres des studios de `studios.json` qui ont une `source`.
- [MISE-EN-LIGNE.md](MISE-EN-LIGNE.md) : la mise en ligne, étape par étape.

Essai sur l'ordinateur : dans `application`, `npm install`, puis `npm run local`.

Tests : `npm test` dans `application`, et `python -m unittest tests.test_collecte` à la racine.

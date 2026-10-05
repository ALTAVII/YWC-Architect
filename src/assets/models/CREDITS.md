# Modèles 3D

Tous les modèles de ce dossier sont sous licence **CC0** (domaine public) : usage libre, y compris commercial,
sans obligation de mention. Les sources sont citées par courtoisie.

## Réalistes — Poly Haven (https://polyhaven.com)

Textures PBR en 1k, recompressées en WebP (`gltf-transform webp --quality 80`), assemblées en un seul fichier `.glb`.
Chaque fiche se trouve à `https://polyhaven.com/a/<identifiant>`.

| Fichier                     | Pièce du catalogue                                 |
| --------------------------- | -------------------------------------------------- |
| `Sofa_01`                   | Canapé 3 places                                    |
| `sofa_02`                   | Canapé 2 places                                    |
| `modern_arm_chair_01`       | Fauteuil                                           |
| `Ottoman_01`                | Pouf                                               |
| `modern_coffee_table_01`    | Table basse                                        |
| `round_wooden_table_01`     | Table ronde                                        |
| `dining_chair_02`           | Chaise                                             |
| `wooden_display_shelves_01` | Bibliothèque (pivoté de 90° pour regarder vers +z) |
| `modern_wooden_cabinet`     | Buffet                                             |
| `painted_wooden_cabinet`    | Commode                                            |
| `side_table_01`             | Chevet                                             |
| `potted_plant_02`           | Plante                                             |
| `ornate_mirror_01`          | Miroir                                             |
| `electric_stove`            | Cuisinière                                         |

## Simplifiés — Kenney (https://kenney.nl)

« Furniture Kit » 2.0, voir `LICENSE.txt`. Fichiers en camelCase (`kitchenCabinet.glb`, `toilet.glb`, …).

## Convention

Les modèles sont recentrés, posés sur `y = 0` et mis à l'échelle sur les dimensions de la pièce (largeur, hauteur,
profondeur) par `src/models3d.ts`. L'avant d'une pièce regarde vers `+z`.

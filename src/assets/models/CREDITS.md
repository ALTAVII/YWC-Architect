# Modèles 3D

Les modèles de ce dossier proviennent du jeu de données **Amazon Berkeley Objects (ABO)**,
publié sous licence **Creative Commons Attribution 4.0 International (CC BY 4.0)** :
https://amazon-berkeley-objects.s3.amazonaws.com/index.html — licence : https://creativecommons.org/licenses/by/4.0/

> J. Collins, S. Goel, K. Deng, A. Luthra, L. Xu, E. Gundogdu, X. Zhang, T. F. Yago Vicente, T. Dideriksen,
> H. Arora, M. Guillaumin, J. Malik. « ABO: Dataset and Benchmarks for Real-World 3D Object Understanding », CVPR 2022.

**Modifications** : textures réduites à 1024 px et recompressées en WebP, maillages simplifiés
(`gltf-transform optimize --texture-compress webp --texture-size 1024 --simplify`). Les modèles sont
ensuite recentrés et mis à l'échelle des dimensions de chaque pièce par `src/models3d.ts`.

Les cuisines, sanitaires, électroménagers et équipements techniques, ainsi que le feuillage de la plante,
sont dessinés par le code (`src/furniture3d.ts`) et ne viennent d'aucun jeu de modèles.

| Fichier      | Produit d'origine                                                        | Pièce du catalogue       |
| ------------ | ------------------------------------------------------------------------ | ------------------------ |
| `B07B4M6CN1` | Rivet Berkshire Mid-Century Modern Sofa Couch, 82.6"W, Grey              | Canapé 3 places          |
| `B07B4ML4BY` | Rivet Edgewest Low Back Modern Loveseat, 65"W, Grey Linen                | Canapé 2 places          |
| `B07BW8PWF6` | Rivet Edgewest Low Back Modern Right L-Sectional, 116"W, Grey Linen      | Canapé d'angle           |
| `B07B4GZ675` | Rivet Berkshire Modern Living Room Accent Chair, 37"W, Grey              | Fauteuil                 |
| `B071PDYXKC` | Rivet Ava Mid-Century Modern Upholstered Ottoman, 25.6"W, Light Grey     | Pouf                     |
| `B07B83KVGK` | Rivet Mid-Century Modern Wood Dining Chair, 30"H, Natural                | Chaise                   |
| `B07HSL2HJZ` | Rivet Modern Swivel Desk Chair 25.7"H, Adjustable Height, Gray           | Chaise de bureau         |
| `B07HSFJ2PF` | Rivet Modern Barstool 33.46"H, Black and Oak                             | Tabouret de bar          |
| `B072ZMVR53` | Rivet Hairpin Mid-Century Modern Wood and Metal Coffee Table             | Table basse              |
| `B075YQ46KX` | Rivet Industrial Modern Console Table, 47.25"W, Walnut                   | Console                  |
| `B075YQXRJM` | Rivet Mid-Century Modern Minimalist Dining Kitchen Table, Walnut         | Table                    |
| `B07QGWMTDY` | Rivet Fulton Modern Rustic Dining Table, 71"L, Natural                   | Table 6 personnes        |
| `B07B78LZQC` | Rivet Ian Modern Wood Round Dining Room Kitchen Table, 42"W              | Table ronde              |
| `B07HSG5DGP` | Rivet Roxmere Mid-Century Modern TV Media Console Center Stand, 59"W     | Meuble TV                |
| `B07HSCJZQM` | Rivet Roxmere Modern Ladder Bookcase, 23.6"W, Acacia Wood and Dark Metal | Bibliothèque             |
| `B07TR659G8` | Movian Ems Sideboard with 2 Doors and 3 Drawers, 180 cm, Oak Effect      | Buffet                   |
| `B07TP5MKP3` | Movian Ems Desk with 3 Drawers, 152 cm, Oak Effect                       | Bureau                   |
| `B07GFLD22Q` | Movian Inari 3-door Shoe Cabinet, White                                  | Meuble à chaussures      |
| `B0719SNKSY` | Rivet West Mid-Century Oak Platform Bed With Inlays, Dark Oak            | Lits (90, 140, 160, 180) |
| `B07177355J` | Rivet West Mid-Century Oak Nightstand, 1-Drawer, Dark Oak                | Chevet                   |
| `B071FJR479` | Rivet West Mid-Century Oak 6-Drawer Dresser, 60"W, Dark Oak              | Commode                  |
| `B07GFFPKFV` | Movian Inari Modern 2-Door 2-Drawer Wardrobe, White                      | Armoire                  |
| `B07GFSJ69T` | Movian Kolva Sliding 2-Door Wardrobe, 180 cm, White                      | Placard coulissant       |
| `B07B92C9WT` | Rivet Modern Glass Mirror, 42"H, Black                                   | Miroir                   |
| `B082DPXR2Z` | Rivet Single-Light Flush-Mount Ceiling Light with Metal Shade, Black     | Point lumineux           |
| `B07HK5CDRQ` | Stone & Beam Modern Indoor Outdoor Wall Mount Sconce, Black              | Applique                 |
| `B073P484RR` | Rivet Mid Century Modern Tripod Floor Lamp With Linen Shade              | Lampadaire               |
| `B07HSHMPYW` | Rivet Contemporary Polyester Area Rug, 5 x 8 Foot, Silver                | Tapis                    |
| `B07HSGPBPR` | Rivet Surrey Modern Ceramic Planter Pot with Wood Plant Stand, White     | Plante (cache-pot)       |
| `B01MRT550V` | AmazonBasics Wall-Mounted Coat Rack, 5 Standard Hooks, Black             | Portemanteau             |

/** Revêtements de sol. `tile` = taille du motif (m) ; `tint` = teinte de la pièce sur le plan 2D. */
export interface FloorMaterial {
  id: string;
  label: string;
  pattern: 'planks' | 'tiles' | 'plain' | 'carpet';
  base: string;
  alt: string;
  tile: number;
  tint: string;
}

export const FLOORS: FloorMaterial[] = [
  {
    id: 'oak',
    label: 'Parquet chêne',
    pattern: 'planks',
    base: '#c89a64',
    alt: '#b5854f',
    tile: 1.2,
    tint: 'rgba(200,154,100,0.22)',
  },
  {
    id: 'walnut',
    label: 'Parquet noyer',
    pattern: 'planks',
    base: '#7a5235',
    alt: '#6a452b',
    tile: 1.2,
    tint: 'rgba(122,82,53,0.22)',
  },
  {
    id: 'tiles-light',
    label: 'Carrelage clair 60×60',
    pattern: 'tiles',
    base: '#e7e3dc',
    alt: '#cfc9bf',
    tile: 0.6,
    tint: 'rgba(200,195,185,0.3)',
  },
  {
    id: 'tiles-dark',
    label: 'Carrelage anthracite',
    pattern: 'tiles',
    base: '#55595f',
    alt: '#3d4045',
    tile: 0.6,
    tint: 'rgba(85,89,95,0.22)',
  },
  {
    id: 'cement',
    label: 'Béton ciré',
    pattern: 'plain',
    base: '#a8a6a1',
    alt: '#9d9b96',
    tile: 2,
    tint: 'rgba(168,166,161,0.25)',
  },
  {
    id: 'carpet',
    label: 'Moquette',
    pattern: 'carpet',
    base: '#8a8f99',
    alt: '#7f848e',
    tile: 0.5,
    tint: 'rgba(138,143,153,0.22)',
  },
];

export const floorById = (id?: string): FloorMaterial | undefined => FLOORS.find((f) => f.id === id);

export const PAINTS: [string, string][] = [
  ['#f4f2ee', 'Blanc'],
  ['#ece6da', 'Blanc cassé'],
  ['#dccbb0', 'Beige'],
  ['#c9cbcc', 'Gris perle'],
  ['#4b4f55', 'Anthracite'],
  ['#8fa9c4', 'Bleu'],
  ['#a3b19b', 'Vert sauge'],
  ['#c27b5b', 'Terracotta'],
  ['#e8cf86', 'Jaune'],
  ['#e3c2bd', 'Rose poudré'],
];

export const DEFAULT_WALL = '#e9e6df';

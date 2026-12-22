import type {
  GeometrySettings,
  PaletteEntry,
  PatternGrid,
  PrinterPresetId,
  SampleTemplate,
} from '../types/project';
import { getDmcByCode } from './dmcColors';

export interface CountPreset {
  id: string;
  label: string;
  pitchMm: number;
  holeDiameterMm: number;
}

export const COUNT_PRESETS: CountPreset[] = [
  { id: '6ct', label: '6 ct', pitchMm: 4.23, holeDiameterMm: 1.8 },
  { id: '8ct', label: '8 ct', pitchMm: 3.18, holeDiameterMm: 1.55 },
  { id: '10ct', label: '10 ct', pitchMm: 2.54, holeDiameterMm: 1.35 },
  { id: '11ct', label: '11 ct', pitchMm: 2.31, holeDiameterMm: 1.25 },
];

export interface PrinterPreset {
  id: PrinterPresetId;
  name: string;
  bedWidthMm: number;
  bedDepthMm: number;
}

export const PRINTER_PRESETS: Record<PrinterPresetId, PrinterPreset> = {
  'a1-mini': {
    id: 'a1-mini',
    name: 'Bambu Lab A1 mini',
    bedWidthMm: 180,
    bedDepthMm: 180,
  },
  'a1-p1-x1': {
    id: 'a1-p1-x1',
    name: 'Bambu Lab A1 / P1S / X1C',
    bedWidthMm: 256,
    bedDepthMm: 256,
  },
  custom: {
    id: 'custom',
    name: 'Custom Bed',
    bedWidthMm: 256,
    bedDepthMm: 256,
  },
};

export const DEFAULT_GEOMETRY: GeometrySettings = {
  pitchMm: 2.54,
  holeDiameterMm: 1.35,
  holeShape: 'circle',
  plateThicknessMm: 1.6,
  borderWidthMm: 2.0,
  frameHeightMm: 1.0,
  cornerRadiusMm: 4.0,
  shape: 'contour',
  attachment: 'none',
  attachmentAngleDeg: 90,
  holeMaskMode: 'pattern-only',
  patternMaskMarginCells: 0,
  filamentColor: '#f1efe9',
  printerPreset: 'a1-mini',
  customBedMm: 256,
};

function buildTemplate(
  id: string,
  name: string,
  description: string,
  legend: Record<string, string>,
  rows: string[],
  geometry: GeometrySettings,
): SampleTemplate {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;

  const paletteChars = Object.keys(legend);
  const charToIndex = new Map<string, number>();
  const palette: PaletteEntry[] = paletteChars.map((ch, idx) => {
    const dmc = getDmcByCode(legend[ch]);
    if (!dmc) {
      throw new Error(`Missing DMC color code ${legend[ch]} in template ${id}`);
    }
    charToIndex.set(ch, idx);
    return {
      id: `${id}-pal-${idx}`,
      dmc,
      symbolIndex: idx,
    };
  });

  const cells: number[] = new Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    if (row.length !== width) {
      throw new Error(`Template ${id} row ${y} length ${row.length} !== ${width}`);
    }
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (ch !== '.') {
        const idx = charToIndex.get(ch);
        if (idx === undefined) {
          throw new Error(`Unknown legend character '${ch}' in template ${id}`);
        }
        cells[y * width + x] = idx;
      }
    }
  }

  const pattern: PatternGrid = { width, height, cells };
  return { id, name, description, pattern, palette, geometry };
}

export const SAMPLE_TEMPLATES: SampleTemplate[] = [
  buildTemplate(
    'desert-cactus',
    'Desert Cactus',
    'Potted saguaro cactus with pink bloom inside a round embroidery hoop.',
    {
      F: '3805', // Cyclamen Pink flower
      G: '702',  // Kelly Green cactus
      D: '700',  // Bright Green cactus shading
      R: '355',  // Dark Terra Cotta rim
      T: '921',  // Copper terracotta pot
    },
    [
      '.....................',
      '.........FFF.........',
      '........FFFFF........',
      '.........GGG.........',
      '........GGDGG........',
      '........GGDGG........',
      '...GG...GGDGG........',
      '..GGGG..GGDGG...GG...',
      '..GGDG..GGDGG..GGGG..',
      '..GGDG..GGDGG..GDGG..',
      '..GGDGGGGGDGG..GDGG..',
      '...GGGGGGGDGGGGGDGG..',
      '....GGGGGGDGGGGGGG...',
      '........GGDGG........',
      '....RRRRRRRRRRRRR....',
      '....RRRRRRRRRRRRR....',
      '.....TTTTTTTTTTT.....',
      '.....TTTTTTTTTTT.....',
      '......TTTTTTTTT......',
      '......TTTTTTTTT......',
      '.....................',
    ],
    {
      ...DEFAULT_GEOMETRY,
      pitchMm: 3.18,
      holeDiameterMm: 1.55,
      shape: 'contour',
      holeMaskMode: 'pattern-only',
      patternMaskMarginCells: 0,
      attachment: 'none',
      attachmentAngleDeg: 90,
      borderWidthMm: 2.0,
      frameHeightMm: 1.2,
    },
  ),

  buildTemplate(
    'heart-keychain',
    'Heart Keychain',
    'Crisp two-tone pixel heart with sparkle highlight and built-in keychain tab.',
    {
      R: '666',   // Bright Red
      D: '817',   // Very Dark Coral Red
      W: 'B5200', // Snow White sparkle
    },
    [
      '...............',
      '...............',
      '..RRR.....RRR..',
      '.RWWWR...RRRRD.',
      '.RWWRRR.RRRRRD.',
      'RWRRRRRRRRRRRRD',
      'RRRRRRRRRRRRRRD',
      'RRRRRRRRRRRRRRD',
      '.RRRRRRRRRRRRD.',
      '..RRRRRRRRRRD..',
      '...RRRRRRRRD...',
      '....RRRRRRD....',
      '.....RRRRD.....',
      '......RRD......',
      '.......D.......',
    ],
    {
      ...DEFAULT_GEOMETRY,
      pitchMm: 3.18,
      holeDiameterMm: 1.55,
      shape: 'contour',
      holeMaskMode: 'pattern-only',
      patternMaskMarginCells: 0,
      attachment: 'keychain',
      attachmentAngleDeg: 90,
      borderWidthMm: 2.0,
      cornerRadiusMm: 4.0,
    },
  ),

  buildTemplate(
    'cozy-cat',
    'Cozy Pixel Cat',
    'Friendly orange tabby cat with cream cheeks, pink nose, and sky-blue collar.',
    {
      O: '970', // Light Pumpkin fur
      C: '739', // Ultra Very Light Tan cream
      B: '310', // Black outline & eyes
      P: '776', // Medium Pink ears & nose
      E: '519', // Sky Blue collar
    },
    [
      '........................',
      '....BB............BB....',
      '...BOBB..........BBOB...',
      '...BOPOB........BOPOB...',
      '...BOPPOBBBBBBBBOPPOB...',
      '...BOOOOOOOOOOOOOOOOO...',
      '..BOOOOOOOOBBOOOOOOOOB..',
      '..BOOOOOOOOOOOOOOOOOOB..',
      '..BOOOOBBOOOOOOBBOOOOB..',
      '..BOOOOBBOOOOOOBBOOOOB..',
      '..BOOOOOOOCPPCBOOOOOOB..',
      '..BOOOOOCCCCCCCOOOOOOB..',
      '...BOOOCCCCCCCCCCOOOB...',
      '....BBBBEEEEEEEBBBBB....',
      '.....BOOOOOOOOOOOOB.....',
      '....BOOOCCCCCCCOOOOB....',
      '....BOOOCCCCCCCOOOOB....',
      '....BOOOCCCCCCCOOOOB..BB',
      '....BOOOCCCCCCCOOOOB.BOB',
      '....BOOOOOOOOOOOOOOB.BOB',
      '.....BOOBOOOOOBOOBBBOOB.',
      '.....BOOBOOOOOBOOBBBBB..',
      '......BB.......BB.......',
      '........................',
    ],
    {
      ...DEFAULT_GEOMETRY,
      pitchMm: 2.54,
      holeDiameterMm: 1.35,
      shape: 'contour',
      holeMaskMode: 'pattern-only',
      patternMaskMarginCells: 0,
      attachment: 'none',
      attachmentAngleDeg: 90,
      borderWidthMm: 2.2,
    },
  ),

  buildTemplate(
    'mountain-sunset',
    'Mountain Sunset',
    'Layered sunset sky, bright sun, snow-capped peaks, and dark pine valley.',
    {
      N: '820',   // Very Dark Royal Blue
      V: '552',   // Medium Violet
      O: '740',   // Tangerine
      Y: '444',   // Dark Lemon
      M: '413',   // Dark Pewter Gray
      W: 'B5200', // Snow White
      F: '986',   // Very Dark Forest Green
    },
    [
      'NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN',
      'NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN',
      'NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN',
      'VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV',
      'VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV',
      'VVVVVVVVVVVVVYYYYYVVVVVVVVVVVVVV',
      'OOOOOOOOOOOOYYYYYYYOOOOOOOOOOOOO',
      'OOOOOOOOOOOYYYYYYYYYOOOOOOOOOOOO',
      'OOOOOOOOOOOYYYYYYYYYOOOOOOOOOOOO',
      'OOOOOOOOOOOOYYYYYYYOOOOOOOOOOOOO',
      'OOOOOOWWOOOOOYYYYYOOOOOWWOOOOOOO',
      'OOOOOWWWWOOOOOOOOOOOOOWWWWOOOOOO',
      'OOOOWWMMWWOOOOOOOOOOOWWMMWWOOOOO',
      'OOOWMMMMMMWOOOWWOOOOWMMMMMMWOOOO',
      'OOMMMMMMMMMWOWWWWOWMMMMMMMMMMOOO',
      'OMMMMMMMMMMMWWMMWWMMMMMMMMMMMMOO',
      'MMMMMMMMMMMMWMMMMWMMMMMMMMMMMMMO',
      'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM',
      'FFFMMMMMMMMMMMMMMMMMMMMMMMMMMFFF',
      'FFFFFMMMMMFFFFFFFFFFFFMMMMMFFFFF',
      'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
      'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
      'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
      'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
    ],
    {
      ...DEFAULT_GEOMETRY,
      pitchMm: 2.54,
      holeDiameterMm: 1.35,
      shape: 'rectangle',
      holeMaskMode: 'full',
      attachment: 'hanger',
      attachmentAngleDeg: 90,
      borderWidthMm: 4.0,
    },
  ),
];

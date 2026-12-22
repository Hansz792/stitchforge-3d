import type { DmcColor } from '../types/project';

/**
 * Converts sRGB (0-255) into CIELAB (D65 reference white: Xn=0.95047, Yn=1.00000, Zn=1.08883).
 */
export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };

  const rl = toLinear(r);
  const gl = toLinear(g);
  const bl = toLinear(b);

  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = (0.2126729 * rl + 0.7151522 * gl + 0.072175 * bl) / 1.0;
  const z = (0.0193339 * rl + 0.119192 * gl + 0.9503041 * bl) / 1.08883;

  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  const l = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const bLab = 200 * (fy - fz);

  return [l, a, bLab];
}

/**
 * Computes CIE76 Euclidean distance in CIELAB space.
 */
export function deltaE76(
  lab1: [number, number, number],
  lab2: [number, number, number],
): number {
  const dl = lab1[0] - lab2[0];
  const da = lab1[1] - lab2[1];
  const db = lab1[2] - lab2[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

/**
 * 28 unambiguous ASCII symbols safe for rendering in jsPDF Helvetica.
 */
export const PRINT_SYMBOLS: string[] = [
  '#', 'X', 'O', '+', '=', '*', '@', '%', '&', '$',
  'A', 'B', 'C', 'D', 'E', 'F', 'H', 'K', 'M', 'N',
  'P', 'R', 'S', 'T', 'U', 'V', 'W', 'Z',
];

export function getSymbolForIndex(symbolIndex: number): string {
  const len = PRINT_SYMBOLS.length;
  const normalized = ((symbolIndex % len) + len) % len;
  return PRINT_SYMBOLS[normalized];
}

function makeDmc(code: string, name: string, hex: string): DmcColor {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return {
    code,
    name,
    hex: `#${clean.toUpperCase()}`,
    r,
    g,
    b,
    lab: rgbToLab(r, g, b),
  };
}

/**
 * Curated authentic DMC embroidery floss palette spanning 136 colors across the full spectrum.
 */
export const DMC_COLORS: DmcColor[] = [
  // Whites, Creams, Neutrals & Blacks
  makeDmc('B5200', 'Snow White', '#FFFFFF'),
  makeDmc('Blanc', 'White', '#FCFBF8'),
  makeDmc('Ecru', 'Ecru', '#F0EADA'),
  makeDmc('3865', 'Winter White', '#F9F7F1'),
  makeDmc('712', 'Cream', '#FFFBEF'),
  makeDmc('746', 'Off White', '#FCFCEE'),
  makeDmc('822', 'Light Beige Gray', '#E7E2D3'),
  makeDmc('644', 'Medium Beige Gray', '#DDD8CB'),
  makeDmc('642', 'Dark Beige Gray', '#A49878'),
  makeDmc('640', 'Very Dark Beige Gray', '#857B61'),
  makeDmc('3033', 'Very Light Mocha Brown', '#E3D8CC'),
  makeDmc('3782', 'Light Mocha Brown', '#D2BCA6'),
  makeDmc('3032', 'Medium Mocha Brown', '#B39F8B'),
  makeDmc('3781', 'Dark Mocha Brown', '#6B5743'),
  makeDmc('3024', 'Very Light Brown Gray', '#EBEAE6'),
  makeDmc('3023', 'Light Brown Gray', '#B1AA97'),
  makeDmc('3022', 'Medium Brown Gray', '#8E9078'),
  makeDmc('3021', 'Very Dark Brown Gray', '#4F4B41'),
  makeDmc('762', 'Very Light Pearl Gray', '#ECECEC'),
  makeDmc('415', 'Pearl Gray', '#D3D3D6'),
  makeDmc('318', 'Light Steel Gray', '#ABABAB'),
  makeDmc('414', 'Dark Steel Gray', '#8C8C8C'),
  makeDmc('168', 'Very Light Pewter', '#D1D1D1'),
  makeDmc('169', 'Light Pewter', '#848484'),
  makeDmc('317', 'Pewter Gray', '#6C6C6C'),
  makeDmc('413', 'Dark Pewter Gray', '#565656'),
  makeDmc('3799', 'Very Dark Pewter Gray', '#424242'),
  makeDmc('535', 'Very Light Ash Gray', '#636458'),
  makeDmc('310', 'Black', '#000000'),

  // Reds & Corals
  makeDmc('666', 'Bright Red', '#E31D42'),
  makeDmc('321', 'Red', '#C72B3B'),
  makeDmc('304', 'Medium Red', '#B71F33'),
  makeDmc('498', 'Dark Red', '#A7132B'),
  makeDmc('816', 'Garnet', '#970B23'),
  makeDmc('815', 'Medium Garnet', '#87071F'),
  makeDmc('814', 'Dark Garnet', '#7B001B'),
  makeDmc('817', 'Very Dark Coral Red', '#BB051F'),
  makeDmc('349', 'Dark Coral', '#D21035'),
  makeDmc('350', 'Medium Coral', '#E04848'),
  makeDmc('351', 'Coral', '#E96A67'),
  makeDmc('352', 'Light Coral', '#FD9C97'),
  makeDmc('353', 'Peach', '#FED7CC'),
  makeDmc('355', 'Dark Terra Cotta', '#984436'),
  makeDmc('356', 'Medium Terra Cotta', '#C56A5B'),

  // Pinks, Melons, Cranberries & Magentas
  makeDmc('3801', 'Very Dark Melon', '#E74967'),
  makeDmc('3705', 'Dark Melon', '#E0677C'),
  makeDmc('3706', 'Medium Melon', '#FFADBC'),
  makeDmc('3708', 'Light Melon', '#FFCBD5'),
  makeDmc('600', 'Very Dark Cranberry', '#CD2F63'),
  makeDmc('601', 'Dark Cranberry', '#D1286A'),
  makeDmc('602', 'Medium Cranberry', '#E24874'),
  makeDmc('603', 'Cranberry', '#FFA4BE'),
  makeDmc('604', 'Light Cranberry', '#FFB0BE'),
  makeDmc('605', 'Very Light Cranberry', '#FFC0CD'),
  makeDmc('3805', 'Cyclamen Pink', '#F3478B'),
  makeDmc('3806', 'Light Cyclamen Pink', '#FF8CAE'),
  makeDmc('3607', 'Light Plum', '#C54989'),
  makeDmc('3608', 'Very Light Plum', '#EA9CC4'),
  makeDmc('776', 'Medium Pink', '#FCB0B9'),
  makeDmc('818', 'Baby Pink', '#FFDFD9'),
  makeDmc('819', 'Light Baby Pink', '#FFEEEB'),
  makeDmc('335', 'Rose', '#EE546E'),
  makeDmc('326', 'Very Dark Rose', '#B33B4B'),
  makeDmc('309', 'Dark Rose', '#BA4A4A'),
  makeDmc('3687', 'Mauve', '#C96B70'),

  // Oranges, Peaches & Skin Tones
  makeDmc('946', 'Medium Burnt Orange', '#EB6307'),
  makeDmc('947', 'Burnt Orange', '#FF7B4D'),
  makeDmc('900', 'Dark Burnt Orange', '#D15807'),
  makeDmc('740', 'Tangerine', '#FF8B00'),
  makeDmc('741', 'Medium Tangerine', '#FFA32B'),
  makeDmc('742', 'Light Tangerine', '#FFBF57'),
  makeDmc('743', 'Medium Yellow', '#FED376'),
  makeDmc('744', 'Pale Yellow', '#FFE793'),
  makeDmc('745', 'Light Pale Yellow', '#FFE9AD'),
  makeDmc('970', 'Light Pumpkin', '#F78B13'),
  makeDmc('971', 'Pumpkin', '#F67F00'),
  makeDmc('972', 'Deep Canary', '#FFB515'),
  makeDmc('973', 'Bright Canary', '#FFE300'),
  makeDmc('948', 'Very Light Peach', '#FEE7DA'),
  makeDmc('3770', 'Very Light Tawny', '#FFEEE3'),
  makeDmc('951', 'Light Tawny', '#FFE2CF'),
  makeDmc('945', 'Tawny', '#FBD5BB'),
  makeDmc('3774', 'Very Light Desert Sand', '#F3E1D7'),
  makeDmc('950', 'Light Desert Sand', '#EED3C4'),
  makeDmc('3064', 'Desert Sand', '#C48E70'),
  makeDmc('407', 'Dark Desert Sand', '#BB8161'),

  // Yellows & Golds
  makeDmc('444', 'Dark Lemon', '#FFD600'),
  makeDmc('445', 'Light Lemon', '#FFFB8B'),
  makeDmc('307', 'Lemon', '#FDED54'),
  makeDmc('725', 'Medium Light Topaz', '#FFC840'),
  makeDmc('726', 'Light Topaz', '#FDD755'),
  makeDmc('727', 'Very Light Topaz', '#FFF1AF'),
  makeDmc('783', 'Medium Topaz', '#CE9124'),
  makeDmc('780', 'Ultra Very Dark Topaz', '#94631A'),
  makeDmc('3820', 'Dark Straw', '#DFB65F'),
  makeDmc('3821', 'Straw', '#F3CE75'),
  makeDmc('3822', 'Light Straw', '#F6DC98'),

  // Greens (Bright, Kelly, Parrot, Forest, Olive, Emerald)
  makeDmc('704', 'Bright Chartreuse', '#9ECF34'),
  makeDmc('703', 'Chartreuse', '#7BB547'),
  makeDmc('702', 'Kelly Green', '#47A72F'),
  makeDmc('701', 'Light Green', '#3F8F29'),
  makeDmc('700', 'Bright Green', '#07731B'),
  makeDmc('699', 'Green', '#056517'),
  makeDmc('907', 'Light Parrot Green', '#C7E666'),
  makeDmc('906', 'Medium Parrot Green', '#7FB335'),
  makeDmc('905', 'Dark Parrot Green', '#628A28'),
  makeDmc('904', 'Very Dark Parrot Green', '#557822'),
  makeDmc('989', 'Forest Green', '#8DA675'),
  makeDmc('988', 'Medium Forest Green', '#738B5B'),
  makeDmc('987', 'Dark Forest Green', '#587141'),
  makeDmc('986', 'Very Dark Forest Green', '#405230'),
  makeDmc('890', 'Ultra Dark Pistachio Green', '#174923'),
  makeDmc('319', 'Very Dark Pistachio Green', '#205F2E'),
  makeDmc('367', 'Dark Pistachio Green', '#617A52'),
  makeDmc('368', 'Light Pistachio Green', '#A6C298'),
  makeDmc('369', 'Very Light Pistachio Green', '#D7EDCC'),
  makeDmc('3818', 'Very Dark Emerald', '#115A3B'),
  makeDmc('910', 'Dark Emerald Green', '#187E56'),
  makeDmc('911', 'Medium Emerald Green', '#189065'),
  makeDmc('912', 'Light Emerald Green', '#1B9D6B'),
  makeDmc('913', 'Medium Nile Green', '#6DAB77'),
  makeDmc('954', 'Nile Green', '#88BA91'),
  makeDmc('955', 'Light Nile Green', '#A2D6AD'),
  makeDmc('3348', 'Light Yellow Green', '#CCD9B1'),
  makeDmc('3347', 'Medium Yellow Green', '#71935C'),
  makeDmc('3346', 'Hunter Green', '#406A3A'),
  makeDmc('3345', 'Dark Hunter Green', '#1B5915'),
  makeDmc('734', 'Light Olive Green', '#C7C077'),
  makeDmc('732', 'Olive Green', '#948C36'),
  makeDmc('730', 'Very Dark Olive Green', '#827B30'),

  // Teals, Cyans & Turquoise
  makeDmc('3846', 'Light Bright Turquoise', '#06E3E6'),
  makeDmc('3845', 'Medium Bright Turquoise', '#04C4CA'),
  makeDmc('3844', 'Dark Bright Turquoise', '#12AEBA'),
  makeDmc('3843', 'Electric Blue', '#14AAD0'),
  makeDmc('996', 'Medium Electric Blue', '#30C2EC'),
  makeDmc('995', 'Dark Electric Blue', '#2696B6'),
  makeDmc('3810', 'Dark Turquoise', '#488E9A'),
  makeDmc('3809', 'Very Dark Turquoise', '#1C6B79'),
  makeDmc('3808', 'Ultra Very Dark Turquoise', '#366970'),
  makeDmc('598', 'Light Turquoise', '#90C3CC'),
  makeDmc('597', 'Turquoise', '#5BA3B3'),
  makeDmc('3849', 'Light Teal Green', '#52B3A4'),
  makeDmc('3848', 'Medium Teal Green', '#419386'),
  makeDmc('3847', 'Dark Teal Green', '#347D75'),

  // Blues (Sky, Delft, Wedgewood, Royal, Navy)
  makeDmc('519', 'Sky Blue', '#7EB1C8'),
  makeDmc('518', 'Light Wedgewood', '#4F93A7'),
  makeDmc('517', 'Dark Wedgewood', '#3B768F'),
  makeDmc('312', 'Very Dark Baby Blue', '#35668B'),
  makeDmc('334', 'Medium Baby Blue', '#739FC1'),
  makeDmc('322', 'Dark Baby Blue', '#5A8FB8'),
  makeDmc('775', 'Very Light Baby Blue', '#D9EBF1'),
  makeDmc('800', 'Pale Delft Blue', '#C0CCDE'),
  makeDmc('809', 'Delft Blue', '#94A8C6'),
  makeDmc('799', 'Medium Delft Blue', '#748EB6'),
  makeDmc('798', 'Dark Delft Blue', '#466A8E'),
  makeDmc('797', 'Royal Blue', '#13477D'),
  makeDmc('796', 'Dark Royal Blue', '#11416D'),
  makeDmc('820', 'Very Dark Royal Blue', '#0E365C'),
  makeDmc('823', 'Dark Navy Blue', '#213063'),
  makeDmc('939', 'Very Dark Navy Blue', '#1B2853'),
  makeDmc('336', 'Navy Blue', '#253B73'),
  makeDmc('3838', 'Dark Lavender Blue', '#5C7294'),
  makeDmc('3839', 'Medium Lavender Blue', '#7B8EAB'),

  // Purples & Lavenders
  makeDmc('554', 'Light Violet', '#DBB3CB'),
  makeDmc('553', 'Violet', '#A3638B'),
  makeDmc('552', 'Medium Violet', '#803A6B'),
  makeDmc('550', 'Very Dark Violet', '#5C184E'),
  makeDmc('211', 'Light Lavender', '#E3CBE3'),
  makeDmc('210', 'Medium Lavender', '#C39FC3'),
  makeDmc('209', 'Dark Lavender', '#A37BA7'),
  makeDmc('208', 'Very Dark Lavender', '#835B8B'),
  makeDmc('3837', 'Ultra Dark Lavender', '#6C3A6E'),
  makeDmc('333', 'Very Dark Blue Violet', '#5C5478'),
  makeDmc('340', 'Medium Blue Violet', '#ADA7C7'),
  makeDmc('341', 'Light Blue Violet', '#B7BFDD'),

  // Tans & Browns
  makeDmc('739', 'Ultra Very Light Tan', '#F8E4C8'),
  makeDmc('738', 'Very Light Tan', '#ECCC9E'),
  makeDmc('437', 'Light Tan', '#E4BB8E'),
  makeDmc('436', 'Tan', '#CB9051'),
  makeDmc('435', 'Very Light Brown', '#B87748'),
  makeDmc('434', 'Light Brown', '#985E33'),
  makeDmc('433', 'Medium Brown', '#7A451F'),
  makeDmc('801', 'Dark Coffee Brown', '#653919'),
  makeDmc('898', 'Very Dark Coffee Brown', '#492A13'),
  makeDmc('938', 'Ultra Dark Coffee Brown', '#361F0E'),
  makeDmc('3371', 'Black Brown', '#1E1108'),
  makeDmc('422', 'Light Hazelnut Brown', '#C69F7B'),
  makeDmc('420', 'Dark Hazelnut Brown', '#A07042'),
  makeDmc('782', 'Dark Topaz', '#AE7720'),
  makeDmc('921', 'Copper', '#C66218'),
  makeDmc('919', 'Red Copper', '#A64510'),
];

const DMC_BY_CODE = new Map<string, DmcColor>(
  DMC_COLORS.map((color) => [color.code.toLowerCase(), color]),
);

export function getDmcByCode(code: string): DmcColor | undefined {
  return DMC_BY_CODE.get(code.toLowerCase());
}

export function findClosestDmcColor(
  r: number,
  g: number,
  b: number,
  excludeCodes?: Set<string>,
): DmcColor {
  const targetLab = rgbToLab(r, g, b);
  let best: DmcColor = DMC_COLORS[0];
  let bestDist = Infinity;

  for (const candidate of DMC_COLORS) {
    if (excludeCodes && excludeCodes.has(candidate.code)) {
      continue;
    }
    const dist = deltaE76(targetLab, candidate.lab);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }

  return best;
}

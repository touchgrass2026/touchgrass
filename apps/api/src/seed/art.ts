/**
 * Seed-only artwork (development and demo data, never production): abstract profile pictures for members.
 * Drawn as SVG and rasterised with sharp, so seeding works offline and every image is our own. Plans and crews
 * have no drawn covers (D-231): they show their category's stock photo.
 */

/** Small deterministic generator, so re-seeding draws the same art for the same input. */
function random(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const AVATAR_PALETTES: [string, string, string][] = [
  ['#0F4C3A', '#3FB984', '#E5FB46'],
  ['#2D1B69', '#8B5CF6', '#F472B6'],
  ['#7A2E0E', '#E8833A', '#FDE68A'],
  ['#123B5E', '#2FA7C9', '#A7F3D0'],
  ['#6B1E4F', '#F472B6', '#FBCFE8'],
  ['#14274E', '#4F7CAC', '#E5FB46'],
  ['#3A1C3E', '#B5627E', '#FDBA74'],
  ['#24470F', '#8CC63F', '#FEF08A'],
];

/** A square abstract profile picture: soft overlapping colour fields (radial gradients), different per person. */
export function avatarSvg(seed: number): Buffer {
  const rnd = random(seed);
  const [a, b, c] = AVATAR_PALETTES[seed % AVATAR_PALETTES.length] ?? [
    '#0F4C3A',
    '#3FB984',
    '#E5FB46',
  ];
  const fields = [b, c, b].map((colour, i) => {
    const id = `f${String(i)}`;
    return {
      def: `<radialGradient id="${id}"><stop offset="0" stop-color="${colour}" stop-opacity="0.95"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient>`,
      shape: `<circle cx="${String(Math.round(120 + rnd() * 560))}" cy="${String(Math.round(120 + rnd() * 560))}" r="${String(Math.round(300 + rnd() * 220))}" fill="url(#${id})"/>`,
    };
  });
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="540" viewBox="0 0 800 800">
  <defs>${fields.map((f) => f.def).join('')}</defs>
  <rect width="800" height="800" fill="${a}"/>
  ${fields.map((f) => f.shape).join('')}
</svg>`,
  );
}

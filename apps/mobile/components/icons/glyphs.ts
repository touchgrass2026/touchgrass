/**
 * The TouchGrass icon set (D-146): original line icons on a 24pt grid, 1.75pt round strokes, with a small inner
 * dot (ACCENT) on the icons people see most. Each value is the inner SVG markup; `CURRENT` is the icon colour and
 * `ACCENT` the dot's, which is the icon colour too unless a caller passes one (D-231: no lime decoration).
 * The same strings render the app icons and the design preview, so they never drift apart.
 */
export const GLYPHS = {
  // Dock
  explore:
    '<circle cx="12" cy="12" r="8.75"/><path d="M16.6 7.4 13.7 13.7 7.4 16.6 10.3 10.3Z"/><circle cx="12" cy="12" r="1.6" fill="ACCENT" stroke="none"/>',
  plans:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="15.5" cy="15.25" r="1.75" fill="ACCENT" stroke="none"/>',
  chats:
    '<path d="M20.5 11.5c0 4.14-3.8 7.5-8.5 7.5-1.2 0-2.35-.22-3.39-.62L4 19.5l1.3-3.7C4.2 14.6 3.5 13.1 3.5 11.5 3.5 7.36 7.3 4 12 4s8.5 3.36 8.5 7.5Z"/><circle cx="8.5" cy="11.5" r="1.1" fill="CURRENT" stroke="none"/><circle cx="12" cy="11.5" r="1.3" fill="ACCENT" stroke="none"/><circle cx="15.5" cy="11.5" r="1.1" fill="CURRENT" stroke="none"/>',
  squad:
    '<circle cx="9" cy="8.5" r="3.25"/><path d="M3.25 19.5c0-3.18 2.57-5.75 5.75-5.75s5.75 2.57 5.75 5.75"/><path d="M14.8 5.6a2.75 2.75 0 1 1 1.9 4.9"/><path d="M16.75 13.9c2.4.3 4 2.4 4 5.1"/><circle cx="21" cy="3.6" r="1.5" fill="ACCENT" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',

  // Header and actions
  bell: '<path d="M6 16.5v-5.25a6 6 0 0 1 12 0v5.25l1.5 2h-15Z"/><path d="M10 21.25h4"/><circle cx="18" cy="5.5" r="2" fill="ACCENT" stroke="none"/>',
  bellOff:
    '<path d="M6 16.5v-5.25a6 6 0 0 1 9.4-4.94M18 11.25v5.25l1.5 2h-15"/><path d="M10 21.25h4M3.5 3.5l17 17"/>',
  search:
    '<circle cx="10.75" cy="10.75" r="6.75"/><path d="M15.75 15.75 20.5 20.5"/><circle cx="10.75" cy="10.75" r="1.4" fill="ACCENT" stroke="none"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  arrowRight: '<path d="M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5"/>',
  arrowLeft: '<path d="M19 12H5.5M11 6.5 5.5 12l5.5 5.5"/>',
  // Setting rows: opens a sheet (right), expands in place (down).
  chevronRight: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  chevronDown: '<path d="M5.5 9.5 12 16l6.5-6.5"/>',

  // Plans
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.25" fill="ACCENT" stroke="none"/>',
  calendar:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="15.5" cy="15.25" r="1.75" fill="ACCENT" stroke="none"/>',
  clock:
    '<circle cx="12" cy="12" r="8.75"/><path d="M12 7v5l3.25 2"/><circle cx="12" cy="12" r="1.1" fill="ACCENT" stroke="none"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.5" r="1.6" fill="ACCENT" stroke="none"/>',
  people:
    '<circle cx="9" cy="8.5" r="3.25"/><path d="M3.25 19.5c0-3.18 2.57-5.75 5.75-5.75s5.75 2.57 5.75 5.75"/><path d="M14.8 5.6a2.75 2.75 0 1 1 1.9 4.9"/><path d="M16.75 13.9c2.4.3 4 2.4 4 5.1"/>',
  mystery:
    '<path d="M2.5 12s3.5-6.5 9.5-6.5c1.5 0 2.85.4 4.04 1.02M21.5 12s-3.5 6.5-9.5 6.5c-1.5 0-2.85-.4-4.04-1.02"/><path d="M9.6 14.4a3.4 3.4 0 0 1 4.8-4.8M4 20l16-16"/>',
  heart:
    '<path d="M12 20s-7.5-4.4-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.6 12 20 12 20Z"/>',
  ticket:
    '<path d="M4 6.5h16c.28 0 .5.22.5.5v3a2 2 0 0 0 0 4v3c0 .28-.22.5-.5.5H4a.5.5 0 0 1-.5-.5v-3a2 2 0 0 0 0-4V7c0-.28.22-.5.5-.5Z"/><path d="M14.5 8v1.5M14.5 11.25v1.5M14.5 14.5V16"/><circle cx="9" cy="12" r="1.6" fill="ACCENT" stroke="none"/>',
  map: '<path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2Z"/><path d="M9 4.5v13M15 6.5v13"/><circle cx="12" cy="11" r="1.5" fill="ACCENT" stroke="none"/>',

  // People and trust
  verified:
    '<path d="M12 2.75l2.2 1.6 2.7-.2.85 2.6 2.2 1.6-.85 2.6.85 2.6-2.2 1.6-.85 2.6-2.7-.2L12 21.25l-2.2-1.6-2.7.2-.85-2.6-2.2-1.6.85-2.6-.85-2.6 2.2-1.6.85-2.6 2.7.2Z"/><path d="M8.6 12.2l2.3 2.3 4.5-4.7"/>',
  shield:
    '<path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.2-7.5 9.5-4.4-1.3-7.5-4.9-7.5-9.5V6Z"/><path d="M8.75 12.25l2.25 2.25 4.25-4.5"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.15 1 5.85L12 16.9l-5.25 2.8 1-5.85L3.5 9.7l5.9-.9Z"/>',

  // Free now, streaks
  bolt: '<path d="M13 2.5 5 13.5h6l-.5 8 8.5-11h-6Z"/>',
  flame:
    '<path d="M12 21c3.6 0 6.5-2.7 6.5-6.3 0-3.4-2.3-5.3-3.6-7.7-.5 2-1.6 3.2-2.9 3.7C12.3 7.6 10.9 5 8.5 3.5c.3 3.4-3 5.9-3 10.7C5.5 18.1 8.4 21 12 21Z"/><circle cx="12" cy="16.5" r="1.6" fill="ACCENT" stroke="none"/>',
  snowflake:
    '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.75 4.5 12 6.5l2.25-2M9.75 19.5 12 17.5l2.25 2"/>',

  // Badges
  sprout:
    '<path d="M12 21v-7.5"/><path d="M12 13.5C12 9.6 9.1 7 5 7c0 3.9 2.9 6.5 7 6.5Z"/><path d="M12 11c0-3.3 2.4-5.5 6-5.5 0 3.3-2.4 5.5-6 5.5Z"/>',
  pine: '<path d="M12 3 6.5 10h3l-4 5.5h13l-4-5.5h3Z"/><path d="M12 15.5V21"/>',
  crown: '<path d="M4.25 17.25 3 7.5l5 4 4-6 4 6 5-4-1.25 9.75Z"/><path d="M4.75 20.5h14.5"/>',
  sunrise:
    '<path d="M3 17.5h18M6.5 17.5a5.5 5.5 0 0 1 11 0M12 4.5v3M5.3 9.3l2 2M18.7 9.3l-2 2M8.5 21h7"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  repeat:
    '<path d="M17 3.5l3 3-3 3"/><path d="M4 11.5v-1a4 4 0 0 1 4-4h12"/><path d="M7 20.5l-3-3 3-3"/><path d="M20 12.5v1a4 4 0 0 1-4 4H4"/>',
  trophy:
    '<path d="M8 4.5h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6.5H5.5a2.5 2.5 0 0 0 2.7 3.6M16 6.5h2.5a2.5 2.5 0 0 1-2.7 3.6M12 13.5v4M8.5 20.5h7M9.5 17.5h5"/>',
  plug: '<path d="M9 3.5v4M15 3.5v4"/><path d="M6.5 7.5h11v3a5.5 5.5 0 0 1-11 0Z"/><path d="M12 16v4.5"/>',
  medal:
    '<circle cx="12" cy="9" r="5.5"/><path d="M8.6 13.4 7 21l5-2.5 5 2.5-1.6-7.6"/><circle cx="12" cy="9" r="1.6" fill="ACCENT" stroke="none"/>',

  // Find-your-group signal
  leaf: '<path d="M5 19C5 10 10.5 4.5 19.5 4.5c0 9-5.5 14.5-14.5 14.5Z"/><path d="M5 19l8-8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.25M12 19.25v2.25M2.5 12h2.25M19.25 12h2.25M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10Z"/>',
  flower:
    '<circle cx="12" cy="7" r="3.25"/><circle cx="17" cy="12" r="3.25"/><circle cx="12" cy="17" r="3.25"/><circle cx="7" cy="12" r="3.25"/><circle cx="12" cy="12" r="1.75" fill="CURRENT" stroke="none"/>',
  wave: '<path d="M3 9.5c2.25 0 2.25-2.5 4.5-2.5s2.25 2.5 4.5 2.5 2.25-2.5 4.5-2.5 2.25 2.5 4.5 2.5M3 16c2.25 0 2.25-2.5 4.5-2.5S9.75 16 12 16s2.25-2.5 4.5-2.5S18.75 16 21 16"/>',
  photo:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.75"/><path d="M20.5 15.5 15.25 10.25 6.5 19"/>',
  // Stories
  send: '<path d="M20.5 3.5 10.25 13.75"/><path d="M20.5 3.5 14 20.5l-3.75-6.75L3.5 10Z"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.75"/><circle cx="12" cy="12" r="1.1" fill="ACCENT" stroke="none"/>',
  trash:
    '<path d="M4.5 6.5h15M9.5 6.5V4.75c0-.69.56-1.25 1.25-1.25h2.5c.69 0 1.25.56 1.25 1.25V6.5"/><path d="M6.5 6.5l.85 12.1a2 2 0 0 0 2 1.9h5.3a2 2 0 0 0 2-1.9l.85-12.1M10 10.5v6M14 10.5v6"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2.25 4 2.25 4h-11"/>',
  // More options (D-207): three dots in a row.
  more: '<circle cx="5.5" cy="12" r="1.6" fill="CURRENT" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="CURRENT" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="CURRENT" stroke="none"/>',
  pause:
    '<rect x="6.5" y="5" width="3.5" height="14" rx="1.25"/><rect x="14" y="5" width="3.5" height="14" rx="1.25"/>',
  play: '<path d="M7.5 4.75v14.5c0 .6.66.97 1.17.65l11.4-7.25a.77.77 0 0 0 0-1.3L8.67 4.1a.77.77 0 0 0-1.17.65Z"/>',
  // Categories
  bowl: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0Z"/><path d="M8 20.25h8M9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.2" fill="CURRENT" stroke="none"/><circle cx="15" cy="15" r="1.2" fill="CURRENT" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="ACCENT" stroke="none"/>',
  book: '<path d="M12 6.5c-2-1.5-4.75-2-8-1.75v13.5c3.25-.25 6 .25 8 1.75 2-1.5 4.75-2 8-1.75V4.75c-3.25-.25-6 .25-8 1.75Z"/><path d="M12 6.5v13.5"/>',
  // Creative plans: a pair of beamed notes.
  music:
    '<path d="M9 17.5V6l11-2.5v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="15" r="2.5"/>',
  // Interests (D-232): one glyph per main interest, so Filters, pills, pins and Plot tell them apart.
  // A cutting-chai glass with steam.
  chai: '<path d="M6.5 9h11l-1.35 10.4a1.5 1.5 0 0 1-1.5 1.35h-5.3a1.5 1.5 0 0 1-1.5-1.35Z"/><path d="M7.1 13.5h9.8"/><path d="M10 6.5c0-1.25 1.25-1.25 1.25-2.75M13.5 6.5c0-1.25 1.25-1.25 1.25-2.75"/>',
  // A mug with steam.
  coffee:
    '<path d="M4.5 9.5h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5Z"/><path d="M16.5 11h1.25a2.75 2.75 0 0 1 0 5.5H16"/><path d="M8.5 6.75c0-1.25 1.25-1.25 1.25-2.75M12.5 6.75c0-1.25 1.25-1.25 1.25-2.75"/>',
  // A handi with its lid, for biryani.
  pot: '<path d="M4.5 11h15"/><path d="M5.5 11c0 5.25 2.75 9.25 6.5 9.25s6.5-4 6.5-9.25"/><path d="M7.25 11a4.75 4.75 0 0 1 9.5 0"/><path d="M12 6.25V4.5M5.6 12.75H3M18.4 12.75H21"/>',
  // A paper cone of chaat.
  chaat:
    '<path d="M5 10h14l-7 11Z"/><path d="M5.5 10a2.25 2.25 0 0 1 4-1.5 2.5 2.5 0 0 1 5 0 2.25 2.25 0 0 1 4 1.5"/><path d="M8.5 14.5h7"/>',
  // A frying pan, seen from above.
  pan: '<circle cx="10" cy="12.5" r="6.75"/><path d="M16.75 12.5h4.75"/><circle cx="10" cy="12.5" r="2.25"/>',
  // An ice-cream cone.
  icecream:
    '<path d="M7.5 11.5h9L12 21Z"/><path d="M7.5 11.5a4.5 4.5 0 1 1 9 0"/><path d="M9.6 15.25h4.8"/>',
  // A running shoe.
  shoe: '<path d="M3.5 7.5c1.5 0 2.5 1 3 2.25 1.5.5 3 .25 4-.75l5.25 3.25 2.75.5a2.5 2.5 0 0 1 2 2.45V17h-17Z"/><path d="M3.5 17v2h17v-2M10 11l-1 1.5M12.5 12.5l-1 1.5"/>',
  bicycle:
    '<circle cx="6" cy="15.5" r="3.75"/><circle cx="18" cy="15.5" r="3.75"/><path d="M6 15.5 9.25 9h6.25M18 15.5 14.5 7.5M15.5 9l-4.5 6.5H6M8.25 7h2.5M13.5 7.5h2"/>',
  // Peaks and a sun, for treks and trips.
  mountain:
    '<path d="M2.5 19.5 9 8.5l3.5 5.5 2.5-3.5 6.5 9Z"/><path d="M7.4 11.2 9 12.5l1.6-1.3"/><circle cx="17.5" cy="5.5" r="1.75"/>',
  // A racquet: badminton, tennis, pickleball.
  racquet:
    '<ellipse cx="14.5" cy="9.5" rx="4.5" ry="5.75" transform="rotate(45 14.5 9.5)"/><path d="M10.43 13.57 4 20M11.53 12.47l5.94-5.94M12.24 7.24l4.52 4.52"/>',
  // A bat and ball.
  cricket:
    '<path d="M14.5 5.5 18.5 9.5 9 19a1.4 1.4 0 0 1-2 0l-2-2a1.4 1.4 0 0 1 0-2Z"/><path d="M16.5 7.5 20 4"/><circle cx="6.5" cy="6.5" r="2.25"/>',
  football:
    '<circle cx="12" cy="12" r="8.75"/><path d="M12 8.25l3.1 2.25-1.2 3.6h-3.8l-1.2-3.6Z"/><path d="M12 8.25V3.5M15.1 10.5l4.4-1.5M13.9 14.1l2.8 3.9M10.1 14.1l-2.8 3.9M8.9 10.5 4.5 9"/>',
  // Sitting cross-legged.
  yoga: '<circle cx="12" cy="5.25" r="2"/><path d="M12 8.75v5M7.5 13.25 12 10.5l4.5 2.75M4.5 18.5c2.5-1.5 5-2 7.5-2s5 .5 7.5 2M7.5 13.25 6 16.6M16.5 13.25 18 16.6"/>',
  dumbbell: '<path d="M6.5 7.5v9M17.5 7.5v9M3.5 10v4M20.5 10v4M6.5 12h11"/>',
  controller:
    '<path d="M7.5 7.5h9a4.5 4.5 0 0 1 4.4 3.6l.9 4.6a2.5 2.5 0 0 1-4.3 2.2L15.5 16h-7l-2 1.9a2.5 2.5 0 0 1-4.3-2.2l.9-4.6a4.5 4.5 0 0 1 4.4-3.6Z"/><path d="M8 10.25v3.5M6.25 12h3.5"/><circle cx="15.5" cy="11" r="1" fill="CURRENT" stroke="none"/><circle cx="17.25" cy="13" r="1" fill="CURRENT" stroke="none"/>',
  // A question in a circle, for quiz nights.
  quiz: '<circle cx="12" cy="12" r="8.75"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><circle cx="12" cy="17" r="1.1" fill="CURRENT" stroke="none"/>',
  // A handheld mic: live music, karaoke, singing.
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5V21M9 21h6"/>',
  // A mic on a stand: stand-up, open mics, public speaking.
  micStand:
    '<rect x="9.75" y="2.75" width="4.5" height="7" rx="2.25"/><path d="M12 9.75v7.75M12 17.5 8 21M12 17.5l4 3.5M12 17.5V21"/>',
  // A clapperboard.
  clapper:
    '<rect x="3.5" y="10" width="17" height="10.5" rx="2"/><path d="M3.9 10 3.2 7.2a1 1 0 0 1 .7-1.2l13.6-3.7a1 1 0 0 1 1.2.7l.7 2.6Z"/><path d="M8 5l2.2 3.6M12.6 3.8l2.2 3.6"/>',
  palette:
    '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.9-.9 1.6-2l-.3-1a1.75 1.75 0 0 1 1.7-2.25H17a3.5 3.5 0 0 0 3.5-3.5c0-4.5-3.8-8.25-8.5-8.25Z"/><circle cx="7.75" cy="11" r="1.1" fill="CURRENT" stroke="none"/><circle cx="10.5" cy="7.25" r="1.1" fill="CURRENT" stroke="none"/><circle cx="15" cy="7.75" r="1.1" fill="CURRENT" stroke="none"/>',
  // A vase, for pottery and crafts.
  vase: '<path d="M9 3.5h6M9.75 3.5c0 2-.5 3-2 4.5S5 11.5 5 14c0 4 3 6.5 7 6.5s7-2.5 7-6.5c0-2.5-1.25-4.5-2.75-6s-2-2.5-2-4.5"/><path d="M5.6 12.5h12.8"/>',
  dance:
    '<circle cx="13.5" cy="4.5" r="2"/><path d="M13 8l-2 5.5 3 2.5v4.5M11 13.5 8 20.5M6.5 9.5 9.5 8h3.5l4 3"/>',
  camera:
    '<path d="M3.5 8.5a2 2 0 0 1 2-2h2.25l1.5-2.25h5.5l1.5 2.25h2.25a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="3.75"/>',
  paw: '<path d="M12 12.5c-3 0-5.5 3-5.5 5.25 0 1.5 1.25 2.25 2.5 2.25 1.1 0 1.9-.6 3-.6s1.9.6 3 .6c1.25 0 2.5-.75 2.5-2.25 0-2.25-2.5-5.25-5.5-5.25Z"/><circle cx="5.5" cy="10.5" r="1.75"/><circle cx="9.25" cy="6.25" r="1.75"/><circle cx="14.75" cy="6.25" r="1.75"/><circle cx="18.5" cy="10.5" r="1.75"/>',
  // A heart over an open hand, for volunteering.
  handHeart:
    '<path d="M12 11.5s-4-2.4-4-5.3A2.2 2.2 0 0 1 12 5a2.2 2.2 0 0 1 4 1.2c0 2.9-4 5.3-4 5.3Z"/><path d="M3 15.5h3.5l4 1.5h3a1.5 1.5 0 0 1 0 3H9.5M14.5 18.75l4.6-2.2a1.6 1.6 0 0 1 1.6 2.7L15 21.5H8.5l-2-1H3"/>',
  // A potted plant.
  plant:
    '<path d="M6.5 13.5h11l-1.5 7h-8Z"/><path d="M12 13.5V9M12 9C12 6 10 4 6.5 4c0 3 2 5 5.5 5ZM12 10.5c0-2.5 1.75-4.25 5-4.25 0 2.5-1.75 4.25-5 4.25Z"/>',
  // A theatre mask.
  mask: '<path d="M4.5 4.5h15V11a7.5 7.5 0 0 1-15 0Z"/><path d="M8 9.25c.6-.6 1.9-.6 2.5 0M13.5 9.25c.6-.6 1.9-.6 2.5 0M9 13.5a3.5 3.5 0 0 0 6 0"/>',
  // Two minarets and an arch, for heritage walks and museums.
  monument:
    '<path d="M3.5 20.5h17M5.5 20.5V9M18.5 20.5V9M5.5 9h13M9.5 20.5v-4a2.5 2.5 0 0 1 5 0v4M5.5 9V5.5M18.5 9V5.5M4.5 5.5h2M17.5 5.5h2M8.5 9a3.5 3.5 0 0 1 7 0"/>',
  laptop: '<rect x="4.5" y="5" width="15" height="10.5" rx="1.75"/><path d="M2.5 19h19"/>',
  // A new version is ready (D-217).
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  // Rows of a list, for the Explore list/map switch (D-206).
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.75" cy="6.5" r="1.25" fill="ACCENT" stroke="none"/><circle cx="4.75" cy="12" r="1.25"/><circle cx="4.75" cy="17.5" r="1.25"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><circle cx="16.75" cy="16.75" r="3.25" fill="ACCENT" stroke="none"/>',
  // Calls (D-231): contacts and emergency numbers.
  phone:
    '<path d="M6.6 3.5h2.6l1.3 4-2 1.3a12 12 0 0 0 6.7 6.7l1.3-2 4 1.3v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z"/>',
  // Explore filters (D-231): two sliders.
  sliders:
    '<path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9"/><circle cx="15.25" cy="7.5" r="2.25"/><circle cx="8.75" cy="16.5" r="2.25"/>',
  // Chat polls: three answer bars, the leading one picked.
  poll: '<path d="M4 6h9M4 12h16M4 18h6"/><circle cx="19" cy="6" r="1.6" fill="ACCENT" stroke="none"/>',
  // Profile
  share:
    '<path d="M12 15.5V3.5M7.5 8 12 3.5 16.5 8"/><path d="M7 11.5H6a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.75v2.5M12 18.75v2.5M2.75 12h2.5M18.75 12h2.5M5.46 5.46l1.77 1.77M16.77 16.77l1.77 1.77M5.46 18.54l1.77-1.77M16.77 7.23l1.77-1.77"/><circle cx="12" cy="12" r="1.1" fill="ACCENT" stroke="none"/>',
} as const;

export type GlyphName = keyof typeof GLYPHS;

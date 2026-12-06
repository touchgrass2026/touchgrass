import type { ComponentType } from 'react';
import { SvgXml } from 'react-native-svg';
import { GLYPHS, type GlyphName } from './glyphs';

export interface GlyphProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Fill colour for the shape itself (a selected star); `none` draws the outline only. */
  fill?: string;
  /** Colour of the glyph's inner dot; defaults to the icon colour (D-231). */
  accent?: string;
  accessible?: boolean;
  importantForAccessibility?: 'auto' | 'yes' | 'no' | 'no-hide-descendants';
  accessibilityElementsHidden?: boolean;
}

export type GlyphIcon = ComponentType<GlyphProps>;

function glyph(name: GlyphName): GlyphIcon {
  function TouchGrassIcon({
    size = 24,
    color = '#ECECE6',
    strokeWidth = 1.75,
    fill = 'none',
    accent,
    ...a11y
  }: GlyphProps) {
    const inner = GLYPHS[name].replaceAll('ACCENT', accent ?? color).replaceAll('CURRENT', color);
    const xml = `<svg viewBox="0 0 24 24" fill="${fill}" stroke="${color}" stroke-width="${String(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    return <SvgXml xml={xml} width={size} height={size} {...a11y} />;
  }
  TouchGrassIcon.displayName = `Icon(${name})`;
  return TouchGrassIcon;
}

/*
 * The TouchGrass icon set (D-146). Exported under the names screens already use, so swapping a glyph is a
 * change in `glyphs.ts` only.
 */
export const Compass = glyph('explore');
export const CalendarDays = glyph('plans');
export const MessageCircle = glyph('chats');
export const Users = glyph('squad');
export const Plus = glyph('plus');
export const Bell = glyph('bell');
export const BellOff = glyph('bellOff');
export const Search = glyph('search');
export const X = glyph('close');
export const Check = glyph('check');
export const ArrowRight = glyph('arrowRight');
export const ArrowLeft = glyph('arrowLeft');
export const ChevronRight = glyph('chevronRight');
export const ChevronDown = glyph('chevronDown');
export const MapPin = glyph('pin');
export const Calendar = glyph('calendar');
export const Clock = glyph('clock');
export const Lock = glyph('lock');
export const People = glyph('people');
export const EyeOff = glyph('mystery');
export const Heart = glyph('heart');
export const Ticket = glyph('ticket');
export const MapFold = glyph('map');
export const BadgeCheck = glyph('verified');
export const Shield = glyph('shield');
export const Star = glyph('star');
export const Zap = glyph('bolt');
export const Flame = glyph('flame');
export const Snowflake = glyph('snowflake');
export const Sprout = glyph('sprout');
export const TreePine = glyph('pine');
export const Crown = glyph('crown');
export const Sunrise = glyph('sunrise');
export const Link = glyph('link');
export const Repeat = glyph('repeat');
export const Trophy = glyph('trophy');
export const Plug = glyph('plug');
export const Award = glyph('medal');
export const Leaf = glyph('leaf');
export const Sun = glyph('sun');
export const Moon = glyph('moon');
export const Flower2 = glyph('flower');
export const Waves = glyph('wave');
export const Send = glyph('send');
export const Photo = glyph('photo');
export const Eye = glyph('eye');
export const Trash = glyph('trash');
export const Flag = glyph('flag');
export const More = glyph('more');
export const Pause = glyph('pause');
export const Play = glyph('play');
export const Bowl = glyph('bowl');
export const Dice = glyph('dice');
export const Book = glyph('book');
export const Music = glyph('music');
export const Grid = glyph('grid');
export const ListIcon = glyph('list');
export const Download = glyph('download');
export const ShareIcon = glyph('share');
export const Gear = glyph('gear');
export const Poll = glyph('poll');
export const Sliders = glyph('sliders');
export const Phone = glyph('phone');
export const Chai = glyph('chai');
export const Coffee = glyph('coffee');
export const Pot = glyph('pot');
export const Chaat = glyph('chaat');
export const Pan = glyph('pan');
export const IceCream = glyph('icecream');
export const Shoe = glyph('shoe');
export const Bicycle = glyph('bicycle');
export const Mountain = glyph('mountain');
export const Racquet = glyph('racquet');
export const CricketBat = glyph('cricket');
export const Football = glyph('football');
export const Yoga = glyph('yoga');
export const Dumbbell = glyph('dumbbell');
export const Controller = glyph('controller');
export const Quiz = glyph('quiz');
export const Mic = glyph('mic');
export const MicStand = glyph('micStand');
export const Clapper = glyph('clapper');
export const Palette = glyph('palette');
export const Vase = glyph('vase');
export const Dance = glyph('dance');
export const Camera = glyph('camera');
export const Paw = glyph('paw');
export const HandHeart = glyph('handHeart');
export const Plant = glyph('plant');
export const Mask = glyph('mask');
export const Monument = glyph('monument');
export const Laptop = glyph('laptop');

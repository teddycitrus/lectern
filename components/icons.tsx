'use client';
/** Icon set: Phosphor, regular weight, with a few filled glyphs for playback. */
import {
  ArrowClockwise,
  ArrowLeft as PhArrowLeft,
  ArrowUp as PhArrowUp,
  Atom as PhAtom,
  BookOpenText,
  CaretDown,
  CaretLeft,
  CaretRight,
  ChatCircleText,
  Check as PhCheck,
  CornersIn,
  CornersOut,
  Eraser as PhEraser,
  FilePlus as PhFilePlus,
  HandPalm,
  Moon as PhMoon,
  PaperPlaneRight,
  Paperclip as PhPaperclip,
  Pause as PhPause,
  PencilSimple,
  Play as PhPlay,
  Plus as PhPlus,
  Repeat as PhRepeat,
  SidebarSimple,
  Sparkle,
  Sun as PhSun,
  Trash as PhTrash,
  X as PhX,
  type IconProps,
} from '@phosphor-icons/react';

type P = { size?: number; className?: string };
const w = (Icon: React.ComponentType<IconProps>, extra?: Partial<IconProps>) =>
  function I({ size = 16, className }: P) {
    return <Icon size={size} className={className} weight="regular" aria-hidden {...extra} />;
  };

export const Play = w(PhPlay, { weight: 'fill' });
export const Pause = w(PhPause, { weight: 'fill' });
export const ChevronLeft = w(CaretLeft);
export const ChevronRight = w(CaretRight);
export const ChevronDown = w(CaretDown);
export const ArrowLeft = w(PhArrowLeft);
export const ArrowUp = w(PhArrowUp, { weight: 'bold' });
export const Repeat = w(PhRepeat);
export const Pencil = w(PencilSimple);
export const Eraser = w(PhEraser);
export const X = w(PhX);
export const Maximize = w(CornersOut);
export const Minimize = w(CornersIn);
export const PanelLeft = w(SidebarSimple);
export const PanelRight = w(SidebarSimple, { mirrored: true });
export const Send = w(PaperPlaneRight, { weight: 'fill' });
export const Paperclip = w(PhPaperclip);
export const Atom = w(PhAtom);
export const Trash = w(PhTrash);
export const Sun = w(PhSun);
export const Moon = w(PhMoon);
export const Check = w(PhCheck, { weight: 'bold' });
export const Message = w(ChatCircleText);
export const Book = w(BookOpenText);
export const Hand = w(HandPalm, { weight: 'fill' });
export const Spark = w(Sparkle);
export const Refresh = w(ArrowClockwise);
export const Plus = w(PhPlus);
export const FilePlus = w(PhFilePlus);

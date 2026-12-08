import {
  AudioLines, Captions, CaptionsOff, Check, Copy, Download, EllipsisVertical, Hand, Info, Link, LogIn, LogOut,
  MessageSquare, Mic, MicOff, MonitorUp, MonitorOff, PhoneOff, Plus, RefreshCw, ScrollText, Send, Settings,
  ShieldOff, Users, Video, VideoOff, Volume2, X, Keyboard, Hash, Languages, ArrowDown, Pause, Play, MousePointer2,
  Lightbulb, LightbulbOff, BookOpen, Pencil, Trash2, ExternalLink, ChevronDown, Lock, ArrowLeft, Search,
} from 'lucide';

type IconNode = [string, Record<string, string | number>][];

const ICONS: Record<string, IconNode> = {
  mic: Mic, micOff: MicOff, cam: Video, camOff: VideoOff, share: MonitorUp, shareOff: MonitorOff,
  cc: Captions, ccOff: CaptionsOff, leave: PhoneOff, hand: Hand, chat: MessageSquare, people: Users,
  transcript: ScrollText, settings: Settings, more: EllipsisVertical, info: Info, send: Send,
  download: Download, copy: Copy, plus: Plus, x: X, check: Check, link: Link, speaker: Volume2,
  excluded: ShieldOff, audio: AudioLines, join: LogIn, logout: LogOut, refresh: RefreshCw, keyboard: Keyboard, hash: Hash,
  language: Languages, down: ArrowDown, pause: Pause, play: Play, pointer: MousePointer2,
  ctx: Lightbulb, ctxOff: LightbulbOff, book: BookOpen, edit: Pencil, trash: Trash2, external: ExternalLink, chevron: ChevronDown, lock: Lock, back: ArrowLeft, search: Search,
} as unknown as Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 20): string {
  const node = ICONS[name];
  const inner = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

export type WallpaperKey = 'default' | 'indigo' | 'emerald' | 'sunset' | 'slate';
export type FontSizeKey = 'sm' | 'base' | 'lg';
export type BubbleStyleKey = 'modern' | 'classic';

export const WALLPAPERS: Record<WallpaperKey, { label: string; className: string }> = {
  default: { label: 'Default', className: 'bg-zinc-50 dark:bg-zinc-950' },
  indigo: {
    label: 'Midnight Indigo',
    className: 'bg-gradient-to-b from-slate-950 via-indigo-950/60 to-zinc-950',
  },
  emerald: {
    label: 'Emerald Night',
    className: 'bg-gradient-to-b from-zinc-950 via-emerald-950/40 to-zinc-950',
  },
  sunset: {
    label: 'Sunset Glass',
    className: 'bg-gradient-to-b from-zinc-950 via-rose-950/35 to-amber-950/20',
  },
  slate: {
    label: 'Minimal Slate',
    className: 'bg-slate-100 dark:bg-slate-950',
  },
};

export function getUiPrefs() {
  return {
    wallpaper: (localStorage.getItem('cx_wallpaper') as WallpaperKey) || 'default',
    fontSize: (localStorage.getItem('cx_font_size') as FontSizeKey) || 'base',
    bubbleStyle: (localStorage.getItem('cx_bubble_style') as BubbleStyleKey) || 'modern',
  };
}

export function setUiPref(key: 'cx_wallpaper' | 'cx_font_size' | 'cx_bubble_style', val: string) {
  localStorage.setItem(key, val);
}

export function getStarredIds(): number[] {
  try {
    return JSON.parse(localStorage.getItem('cx_starred_msgs') || '[]');
  } catch {
    return [];
  }
}

export function toggleStarredId(id: number): number[] {
  const list = getStarredIds();
  const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  localStorage.setItem('cx_starred_msgs', JSON.stringify(next));
  return next;
}

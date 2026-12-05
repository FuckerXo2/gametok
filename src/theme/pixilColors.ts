// The Pixil star's colours (the app icon). Every player gets one of them, always the same one (from their id):
// the ring round their picture and the game they're in, on the Friends tab and their profile.
export const STAR = ['#ff3b5c', '#ff9f1a', '#ffd60a', '#2fd17a', '#2f8cff'] as const;
export const ONLINE_GREEN = '#2fd17a';
// the open tab's bar under the bottom nav
export const SPECTRUM = ['#ff3b5c', '#ff9f1a', '#ffd60a', '#2fd17a', '#2f8cff', '#a855f7'] as const;

export function colorFor(id?: string | null): string {
  if (!id) return STAR[1];
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return STAR[h % STAR.length];
}

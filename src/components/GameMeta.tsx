// The line under a game's picture: "● 8 playing now" while people are in it, else what kind of game it is
// ("Football · 5v5", the game's tagline from the server). Never lifetime plays: small numbers make the app look empty.
// The counts come from the backend (GET /api/games/live, which the online hub keeps fresh while anyone's on), so
// opening the app never wakes the game servers.
import React, { useEffect, useState } from 'react';
import { AppState, Text, View, StyleSheet, TextStyle, StyleProp } from 'react-native';
import { API_URL } from '../services/api';

let live: Record<string, number> = {};
const listeners = new Set<(l: Record<string, number>) => void>();
let timer: ReturnType<typeof setInterval> | null = null;

async function refresh() {
  try {
    const r = await fetch(`${API_URL}/games/live`);
    const d = await r.json();
    if (d && typeof d.playing === 'object') { live = d.playing; listeners.forEach((l) => l(live)); }
  } catch {}   // offline: keep the last counts
}
// polled only while something on screen shows a game, and the app is in front
function start() { if (!timer) { refresh(); timer = setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 30e3); } }
function stop() { if (timer && !listeners.size) { clearInterval(timer); timer = null; } }

export function useLivePlaying() {
  const [l, setL] = useState(live);
  useEffect(() => { listeners.add(setL); start(); return () => { listeners.delete(setL); stop(); }; }, []);
  return l;
}

const GREEN = '#2fd17a';
export function GameMeta({ game, playing, style }: { game: { id: string; tagline?: string | null }; playing: Record<string, number>; style?: StyleProp<TextStyle> }) {
  const n = playing[game.id] || 0;
  if (n > 0) return (
    <View style={styles.row}>
      <View style={styles.dot} />
      <Text style={[style, styles.live]} numberOfLines={1}>{n.toLocaleString()} playing now</Text>
    </View>
  );
  return game.tagline ? <Text style={style} numberOfLines={1}>{game.tagline}</Text> : null;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: GREEN, marginTop: 1 },
  live: { color: GREEN, fontWeight: '700' },
});

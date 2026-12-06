// GamesHome — the Games tab ("your lobby", design C of gametok/design/games-mocks): your avatar and a greeting at the
// top that follows who's online (nobody: invite; one friend: join them; several: "Join friends" opens the list of
// friends and the game each is in), then Jump back in (your recent games) and For you.

import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, useWindowDimensions, RefreshControl, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { CustomImage as Image } from './CustomImage';
import { useLayout } from '../theme/layout';
import { resolveGameThumbnail } from '../utils/thumbnails';
import { openAccountMenu } from './AccountMenu';
import { StageSlot } from './SharedStage';
import { TokBuxIcon } from './TokBuxIcon';
import { Avatar } from './Avatar';
import { useAvatarAccount } from '../avatar/store';
import { DEFAULT_AVATAR } from '../avatar/catalog';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { users as usersApi } from '../services/api';
import { SHOWCASE, SHOWCASE_FRIENDS, SHOWCASE_RECENT } from '../dev/showcase';
import { useNavigation } from '../context/NavigationContext';
import { useTheme } from '../context/ThemeContext';

const BG = '#08090a';   // same as the tab bar, so the lobby runs into it
const CARD = '#181a1c';
const TEXT = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.55)';
const TEAL = '#47ab9a';
const GREEN = '#22c55e';
const PAD = 16;
// the game Home pushes this week: the big card at the top of For you
const FEATURED_GAME = 'knockout';

export interface HomeGame {
  id: string;
  name: string;
  description?: string;
  thumbnail?: string;
  categories?: string[];
  plays?: number;
  createdAt?: string | null;
}

interface Props {
  games: HomeGame[];
  /** Ids of games this player opened recently, newest first. */
  recentIds: string[];
  activeCategory?: string | null;
  onCategory?: (slug: string | null) => void;
  onOpen: (game: HomeGame) => void;
  /** a friend's Join: open their game and land in their party / lobby */
  onJoinFriend?: (game: HomeGame, friendId: string) => void;
  onSearch: () => void;
  onFriends: () => void;
  /** message a friend (Connect) */
  onChat?: (userId: string) => void;
  onOpenShop?: () => void;
  refreshing: boolean;
  onRefresh: () => void;
}

// Built-in catalog so the screen is never empty while the list loads
const DEFAULT_CATALOG: HomeGame[] = [
  {
    id: 'no-rules-fc',
    name: 'No Rules FC',
    description: '5v5 hero football on the streets. No referee, no fouls, every player has a game-changing super move.',
    thumbnail: 'https://pub-b7694276c8f54290854b276638a93b62.r2.dev/web-games/no-rules-fc/thumb.jpg',
    categories: ['sports', 'action'],
    plays: 87000,
  },
];

interface Friend { id: string; name: string; avatar?: string; status: string; gameId?: string; lastAt?: string; lastGame?: string }

// "2h ago", "yesterday", "3 days ago"
const ago = (iso?: string) => {
  if (!iso) return '';
  const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, Math.round(m))}m ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)}h ago`;
  if (m < 48 * 60) return 'yesterday';
  return `${Math.round(m / 1440)} days ago`;
};

const thumb = (g: HomeGame) => resolveGameThumbnail(g.thumbnail, g.id, g as any);
const plays = (n?: number) => (!n ? '' : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K plays` : `${n} plays`);

export const GamesHome = ({ games, recentIds, onOpen, onJoinFriend, onSearch, onFriends, onChat, onOpenShop, refreshing, onRefresh }: Props) => {
  const { isDark } = useTheme();
  const bg = isDark ? '#08090a' : '#f8f9fa';
  const cardBg = isDark ? '#181a1c' : '#ffffff';
  const textColor = isDark ? '#ffffff' : '#111827';
  const mutedColor = isDark ? 'rgba(255,255,255,0.55)' : '#6b7280';
  const btnBg = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)';

  const { setActiveTab } = useNavigation();
  const insets = useSafeAreaInsets();
  const { width, wide } = useLayout();
  // iPad: a taller stage, bigger cards, 3-4 games a row (phones: exactly as before)
  const TOP = wide ? 380 : 236, cols = 2, recentW = wide ? 230 : 150;
  const account = useAvatarAccount();
  const { user } = useAuth();
  const { presenceMap, presenceGames } = useSocket();
  const [following, setFollowing] = useState<any[]>([]);
  const [seed, setSeed] = useState<{ statuses: Record<string, string>; games: Record<string, string>; last: Record<string, { at: string; gameId?: string }> }>({ statuses: {}, games: {}, last: {} });
  const [sheet, setSheet] = useState(false);

  const catalog = useMemo(() => {
    const out = [...games];
    for (const g of DEFAULT_CATALOG) if (!out.some((x) => x.id === g.id)) out.push(g);
    return out;
  }, [games]);
  const byId = (id?: string) => catalog.find((g) => g.id === id);
  // what you've played; For you: everything else, most played first, never a game twice on the
  // screen
  const recent = useMemo(() => {
    const r = (SHOWCASE ? SHOWCASE_RECENT : recentIds).map((id) => byId(id)).filter(Boolean) as HomeGame[];
    // nothing played yet (or not loaded): the most played games, leaving the Featured one for its big card
    return r.length ? r : [...catalog].filter((g) => g.id !== FEATURED_GAME).sort((a, b) => (b.plays || 0) - (a.plays || 0)).slice(0, 6);
  }, [recentIds, catalog]);
  const forYou = useMemo(() => {
    const rest = catalog.filter((g) => !recent.some((r) => r.id === g.id)).sort((a, b) => (b.plays || 0) - (a.plays || 0));
    return rest;
  }, [catalog, recent]);
  // one big Featured game at the top of For you (FEATURED_GAME, if it's not in Jump back in; else the first), the rest
  // in the grid under it
  const featured = forYou.find((g) => g.id === FEATURED_GAME) || forYou[0] || null;
  const grid = forYou.filter((g) => g !== featured);

  // who you follow, and who of them is on (seeded once, then live from the presence socket)
  const loadFriends = async () => {
    if (!user?.id) return;
    try {
      const list = await usersApi.following(user.id);
      const arr = Array.isArray(list) ? list : list?.users || [];
      setFollowing(arr);
      if (arr.length) {
        const p = await usersApi.presence(arr.map((f: any) => f.id));
        setSeed({ statuses: p.statuses || {}, games: p.games || {}, last: (p as any).last || {} });
      }
    } catch { /* offline: no friends row */ }
  };
  useEffect(() => { loadFriends(); }, [user?.id]);
  // everyone you follow: online ones first (in a game before just in the app), then offline by when they were last on
  const friends: Friend[] = useMemo(() => SHOWCASE ? SHOWCASE_FRIENDS : following.map((f: any) => {
    const status = presenceMap.get(f.id) || seed.statuses[f.id] || 'offline';
    const gameId = status === 'in-game' ? presenceGames.get(f.id) || seed.games[f.id] : undefined;
    const last = seed.last[f.id];
    return { id: f.id, name: f.displayName || f.username, avatar: f.avatar, status, gameId, lastAt: last?.at, lastGame: last?.gameId };
  }), [following, presenceMap, presenceGames, seed]);
  const isOn = (f: Friend) => f.status === 'online' || f.status === 'in-game';
  const online = useMemo(() => friends.filter(isOn).sort((a, b) => Number(!!b.gameId) - Number(!!a.gameId)), [friends]);
  const offline = useMemo(() => friends.filter((f) => !isOn(f)).sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || '')), [friends]);
  // all offline: the one most recently on in a game that's on GameTok ("tobi was in No Rules FC · 2h ago")
  const lastSeen = offline.find((f) => byId(f.lastGame));

  const firstName = (user?.displayName || user?.username || '').split(' ')[0];
  const join = (f: Friend) => {
    const g = byId(f.gameId);
    if (!g) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSheet(false);
    if (onJoinFriend) onJoinFriend(g, f.id); else onOpen(g);
  };
  const tap = (g: HomeGame) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onOpen(g); };
  const cell = (width - PAD * 2 - 10 * (cols - 1)) / cols;
  const cellH = wide ? Math.round(cell * 9 / 16) : 120;

  // the greeting follows who's online
  const one = online.length === 1 ? online[0] : null;
  const greeting = !friends.length ? (
    // nobody yet
    <>
      <Pressable style={styles.pill} onPress={onFriends}><Ionicons name="person-add-outline" size={14} color="#fff" /><Text style={styles.pillText}>Invite friends</Text></Pressable>
    </>
  ) : !online.length ? (
    // all offline: what they were last into
    lastSeen ? (
      <>
        <View style={[styles.row, { marginTop: 10, gap: 8 }]}>
          <Avatar uri={lastSeen.avatar} size={34} style={styles.offFace} />
          <Text style={[styles.greetSub2, { color: isDark ? 'rgba(255,255,255,0.65)' : '#6b7280' }]} numberOfLines={2}><Text style={{ fontWeight: '800', color: textColor }}>{lastSeen.name}</Text> was in{'\n'}{byId(lastSeen.lastGame)!.name} · {ago(lastSeen.lastAt)}</Text>
        </View>
        <Pressable style={styles.pill} onPress={() => tap(byId(lastSeen.lastGame)!)}><Ionicons name="play" size={13} color="#fff" /><Text style={styles.pillText}>Play {byId(lastSeen.lastGame)!.name}</Text></Pressable>
      </>
    ) : <Text style={[styles.greetSub, { color: isDark ? 'rgba(255,255,255,0.65)' : '#6b7280' }]}>None of your friends are on right now</Text>
  ) : one ? (
    <>
      <View style={[styles.row, { marginTop: 10, gap: 8 }]}>
        <Avatar uri={one.avatar} size={34} style={styles.onRing} />
        <Text style={[styles.greetSub2, { color: isDark ? 'rgba(255,255,255,0.65)' : '#6b7280' }]} numberOfLines={2}><Text style={{ fontWeight: '800', color: textColor }}>{one.name}</Text>{one.gameId ? ` is in ${byId(one.gameId)?.name ?? 'a game'}` : ' is online'}</Text>
      </View>
      {byId(one.gameId) ? <Pressable style={styles.pill} onPress={() => join(one)}><Text style={styles.pillText}>Join {one.name}</Text></Pressable> : null}
    </>
  ) : (
    <>
      <Text style={[styles.greetSub, { color: isDark ? 'rgba(255,255,255,0.65)' : '#6b7280' }]}>{online.length} friends online</Text>
      <View style={[styles.row, { marginTop: 10 }]}>
        {online.slice(0, 3).map((f, i) => <Avatar key={f.id} uri={f.avatar} size={30} style={[styles.stack, i > 0 && { marginLeft: -8 }]} />)}
        <Pressable style={[styles.pill, { marginTop: 0, marginLeft: 10 }]} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSheet(true); }}><Text style={styles.pillText}>{online.some((f) => byId(f.gameId)) ? 'Join friends' : 'See friends'}</Text></Pressable>
      </View>
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { onRefresh(); loadFriends(); }} tintColor={isDark ? '#fff' : '#47ab9a'} />}>
        {/* you */}
        <View style={{ height: insets.top + TOP, zIndex: 0 }}>
          {/* the 3D stage fills the top */}
          <View style={[styles.stageBox, { height: insets.top + TOP + 50 }]} pointerEvents="none">
            <StageSlot name="games" avatar={account?.avatar ?? DEFAULT_AVATAR} look={isDark ? 'dark' : 'light'} focus="lobby" passive />
            {isDark ? <LinearGradient colors={['rgba(11,12,13,0)', bg]} style={styles.fade} /> : null}
          </View>
          {/* tapping your avatar opens Me (like Roblox's home) */}
          <Pressable style={[styles.meTap, { top: insets.top + 56, height: TOP }]} onPress={() => setActiveTab('profile')} accessibilityLabel="Your avatar" />
          <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
            <Pressable style={[styles.round, { backgroundColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.06)' }]} onPress={openAccountMenu} accessibilityLabel="Menu" hitSlop={6}><Ionicons name="menu" size={22} color={textColor} /></Pressable>
            <View style={[styles.row, { gap: 10 }]}>
              <Pressable style={[styles.round, { backgroundColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.06)' }]} onPress={onSearch} accessibilityLabel="Search games" hitSlop={6}><Ionicons name="search" size={20} color={textColor} /></Pressable>
              <Pressable style={[styles.tb, { backgroundColor: isDark ? '#000' : 'rgba(0,0,0,0.06)' }]} onPress={onOpenShop} hitSlop={6}><TokBuxIcon size={24} /><Text style={[styles.tbText, { color: textColor }]}>{(account?.tokbux ?? 0).toLocaleString()}</Text><View style={styles.tbPlus}><Text style={styles.tbPlusText}>+</Text></View></Pressable>
            </View>
          </View>
          <View style={[styles.greet, { top: insets.top + (wide ? 140 : 86) }, wide && { left: 40 }]}>
            <Text style={[styles.hey, { color: textColor }, wide && styles.heyWide]}>Hey {firstName},{'\n'}ready?</Text>
            {greeting}
          </View>
        </View>

        {recent.length ? <Text style={[styles.heading, { color: textColor }]}>Jump back in</Text> : null}
        {recent.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 10 }}>
          {recent.map((g) => (
            <Pressable key={g.id} style={{ width: recentW }} onPress={() => tap(g)}>
              <Image source={{ uri: thumb(g) }} style={[styles.wide, { width: recentW, height: Math.round(recentW * 0.6), backgroundColor: cardBg }]} resizeMode="cover" />
              <Text style={[styles.name, { color: textColor }]} numberOfLines={1}>{g.name}</Text>
              {g.plays ? <Text style={[styles.meta, { color: mutedColor }]}>{plays(g.plays)}</Text> : null}
            </Pressable>
          ))}
        </ScrollView> : null}

        {forYou.length ? <View style={styles.headRow}>
          <Text style={[styles.heading, { marginHorizontal: 0, color: textColor }]}>For you</Text>
          <Pressable onPress={onSearch} hitSlop={8}><Text style={[styles.seeAll, { color: mutedColor }]}>See all</Text></Pressable>
        </View> : null}
        {featured && !wide ? <Pressable style={{ marginHorizontal: PAD, marginBottom: 14 }} onPress={() => tap(featured)}>
          <Image source={{ uri: thumb(featured) }} style={[styles.tall, { height: 120, backgroundColor: cardBg }]} resizeMode="cover" />
          <Text style={[styles.name, { color: textColor }, wide && styles.nameWide]} numberOfLines={1}>{featured.name}</Text>
          {featured.plays ? <Text style={[styles.meta, { color: mutedColor }]}>{plays(featured.plays)}</Text> : null}
        </Pressable> : null}
        <View style={styles.grid}>
          {(wide ? forYou : grid).map((g) => (
            <Pressable key={g.id} style={{ width: cell }} onPress={() => tap(g)}>
              <Image source={{ uri: thumb(g) }} style={[styles.tall, { height: cellH, backgroundColor: cardBg }]} resizeMode="cover" />
              <Text style={[styles.name, { color: textColor }, wide && styles.nameWide]} numberOfLines={1}>{g.name}</Text>
              {g.plays ? <Text style={[styles.meta, { color: mutedColor }]}>{plays(g.plays)}</Text> : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {/* Join friends: who's on, and the game each is in */}
      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <Pressable style={styles.dim} onPress={() => setSheet(false)} />
        <View style={[styles.sheet, { backgroundColor: cardBg, paddingBottom: insets.bottom + 16 }]}>
          <View style={[styles.grabber, { backgroundColor: isDark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)' }]} />
          <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false}>
          <Text style={[styles.label, { color: mutedColor }]}>ONLINE · {online.length}</Text>
          {online.map((f) => {
            const g = byId(f.gameId);
            return (
              <View key={f.id} style={[styles.row, styles.friendRow]}>
                <Avatar uri={f.avatar} size={44} style={styles.onRing} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.friendName, { color: textColor }]}>{f.name}</Text>
                  <Text style={[styles.meta, { color: mutedColor }]}>{f.gameId ? `In ${g?.name ?? 'a game'}` : 'In the app'}</Text>
                </View>
                {g ? <Image source={{ uri: thumb(g) }} style={[styles.friendGame, { backgroundColor: bg }]} resizeMode="cover" /> : null}
                {g ? <Pressable style={[styles.pill, { marginTop: 0, marginLeft: 10 }]} onPress={() => join(f)}><Text style={styles.pillText}>Join</Text></Pressable>
                  : <Pressable onPress={() => { setSheet(false); onChat?.(f.id); }} hitSlop={10}><Ionicons name="chatbubble-outline" size={22} color={mutedColor} /></Pressable>}
              </View>
            );
          })}
          {offline.length ? <Text style={[styles.label, { color: mutedColor }]}>OFFLINE · {offline.length}</Text> : null}
          {offline.map((f) => (
            <View key={f.id} style={[styles.row, styles.friendRow]}>
              <Avatar uri={f.avatar} size={44} style={styles.offFace} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.friendName, { color: isDark ? 'rgba(255,255,255,0.7)' : '#374151' }]}>{f.name}</Text>
                {f.lastAt ? <Text style={[styles.meta, { color: mutedColor }]}>Last on {ago(f.lastAt)}{byId(f.lastGame) ? ` · ${byId(f.lastGame)!.name}` : ''}</Text> : <Text style={[styles.meta, { color: mutedColor }]}>Offline</Text>}
              </View>
              <Pressable onPress={() => { setSheet(false); onChat?.(f.id); }} hitSlop={10}><Ionicons name="chatbubble-outline" size={22} color={mutedColor} /></Pressable>
            </View>
          ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  topBar: { position: 'absolute', left: PAD, right: PAD, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  tb: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 999, paddingVertical: 5, paddingLeft: 5, paddingRight: 5 },
  // the + to buy Pixils: a soft teal chip, part of the pill rather than a loud button on it
  tbPlus: { width: 26, height: 26, borderRadius: 9, backgroundColor: 'rgba(71,171,154,0.24)', alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  tbPlusText: { color: '#5fc7b4', fontSize: 20, fontWeight: '900', lineHeight: 22, marginTop: -1 },
  tbText: { color: TEXT, fontWeight: '800', fontSize: 15 },
  stageBox: { position: 'absolute', left: 0, right: 0, top: 0 },
  meTap: { position: 'absolute', right: 0, width: '45%', height: 236 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 60 },
  greet: { position: 'absolute', left: 18, right: '42%' },
  heyWide: { fontSize: 40, lineHeight: 44 },
  nameWide: { fontSize: 15 },
  hey: { color: TEXT, fontSize: 26, fontWeight: '900', letterSpacing: -0.6, lineHeight: 29 },
  greetSub: { color: MUTED, fontSize: 14, marginTop: 8 },
  greetSub2: { color: MUTED, fontSize: 13, flexShrink: 1 },
  onRing: { borderWidth: 2, borderColor: GREEN },
  offFace: { opacity: 0.45 },
  label: { color: 'rgba(255,255,255,0.45)', fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 12, marginBottom: 2 },
  stack: { borderWidth: 2, borderColor: BG },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: TEAL, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, marginTop: 12 },
  pillDim: { backgroundColor: 'rgba(255,255,255,0.12)' },
  pillText: { color: TEXT, fontWeight: '800', fontSize: 14 },
  heading: { color: TEXT, fontSize: 19, fontWeight: '800', letterSpacing: -0.2, marginHorizontal: PAD, marginTop: 20, marginBottom: 10 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginHorizontal: PAD },
  seeAll: { color: MUTED, fontSize: 14, fontWeight: '600' },
  wide: { width: 150, height: 90, borderRadius: 14, backgroundColor: CARD },
  tall: { width: '100%', borderRadius: 14, backgroundColor: CARD },
  name: { color: TEXT, fontWeight: '700', fontSize: 13, marginTop: 6 },
  meta: { color: MUTED, fontSize: 12, marginTop: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: PAD },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: CARD, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginBottom: 6 },
  friendRow: { paddingVertical: 10 },
  friendName: { color: TEXT, fontWeight: '800', fontSize: 16 },
  friendGame: { width: 56, height: 36, borderRadius: 8, backgroundColor: BG },
});

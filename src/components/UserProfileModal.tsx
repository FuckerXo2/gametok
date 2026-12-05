// A player's profile (tap anyone on the Friends tab, a shared pixil.fun/u/<name> link, ...).
// Design: design/games-mocks/friends.html (C): their 3D avatar on the Pixil glow stage, name, friends, Add friend /
// Message, the game they're in with Join, and ⋯ for report / block.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Modal, Pressable, ActivityIndicator, Alert, ActionSheetIOS, Platform, Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { CustomImage as Image } from './CustomImage';
import { users, moderation, friends as friendsApi, games as gamesApi } from '../services/api';
import { Avatar } from './Avatar';
import { AvatarStage } from './AvatarStage';
import { ReportModal } from './ReportModal';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useNavigation, useDeepLink } from '../context/NavigationContext';
import { resolveGameThumbnail } from '../utils/thumbnails';
import { colorFor, ONLINE_GREEN } from '../theme/pixilColors';

interface UserProfile {
  id: string;
  username?: string;
  displayName?: string;
  avatar?: string | null;
  isFriend?: boolean;
  [k: string]: any;
}

interface UserProfileModalProps {
  visible: boolean;
  onClose: () => void;
  user: UserProfile | null;
  /** after adding / accepting / removing (the list behind refreshes) */
  onFriendStatusChange?: (userId: string, isFriend: boolean) => void;
}

type Friendship = 'self' | 'friends' | 'sent' | 'incoming' | 'none';
const BG = '#0b0d10';

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ visible, onClose, user, onFriendStatusChange }) => {
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const { presenceMap, presenceGames } = useSocket();
  const { setActiveTab, setPendingChatUserId } = useNavigation();
  const { openSharedGame } = useDeepLink();

  const [info, setInfo] = useState<any>(null);
  const [friendship, setFriendship] = useState<Friendship>(user?.isFriend ? 'friends' : 'none');
  const [friendsCount, setFriendsCount] = useState<number | null>(null);
  const [look, setLook] = useState<any>(null);
  const [serverGame, setServerGame] = useState<string | null>(null);
  const [game, setGame] = useState<{ id: string; name: string; thumbnail?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    try {
      const r: any = await users.get(user.id);
      setInfo(r?.user || null);
      setFriendship(r?.friendship || (me?.id === user.id ? 'self' : r?.isMutual ? 'friends' : r?.isFollowing ? 'sent' : 'none'));
      setFriendsCount(typeof r?.friendsCount === 'number' ? r.friendsCount : null);
      setLook(r?.look || null);
      setServerGame(r?.presence?.status === 'in-game' ? r.presence.gameId || null : null);
    } catch (e) {
      console.log('[Profile] load failed', e);
    }
  }, [user?.id, me?.id]);

  useEffect(() => {
    if (!visible || !user) return;
    setInfo(null); setLook(null); setFriendsCount(null); setServerGame(null); setGame(null);
    setFriendship(me?.id === user.id ? 'self' : user.isFriend ? 'friends' : 'none');
    load();
  }, [visible, user?.id]);

  // the game they're in right now
  const status = (user && presenceMap.get(user.id)) || (serverGame ? 'in-game' : 'offline');
  const gameId = status === 'in-game' ? ((user && presenceGames.get(user.id)) || serverGame) : null;
  useEffect(() => {
    if (!gameId) { setGame(null); return; }
    gamesApi.get(gameId).then((r: any) => {
      const g = r?.game || r;
      if (g?.id) setGame({ id: g.id, name: g.name || g.title || g.id, thumbnail: resolveGameThumbnail(g.thumbnail, g.id, g) });
    }).catch(() => {});
  }, [gameId]);

  if (!user) return null;
  const name = info?.displayName || user.displayName || info?.username || user.username || '';
  const username = info?.username || user.username;
  const color = colorFor(user.id);
  const online = status !== 'offline';

  const changed = (isFriend: boolean) => onFriendStatusChange?.(user.id, isFriend);
  const act = async (fn: () => Promise<any>, next: Friendship) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setBusy(true);
    try { await fn(); setFriendship(next); changed(next === 'friends'); if (next === 'friends' || next === 'none') load(); }
    catch { Alert.alert('Something went wrong', 'Try again in a moment.'); }
    finally { setBusy(false); }
  };
  const add = () => act(() => friendsApi.add(user.id), 'sent');
  const accept = () => act(() => friendsApi.accept(user.id), 'friends');
  const cancelRequest = () => Alert.alert('Cancel friend request?', undefined, [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Cancel request', style: 'destructive', onPress: () => act(() => friendsApi.add(user.id), 'none') },   // (the add toggles off)
  ]);
  const removeFriend = () => Alert.alert(`Remove ${name} from your friends?`, undefined, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => act(() => friendsApi.add(user.id), 'incoming') },   // they still have you added
  ]);
  const message = () => { onClose(); setPendingChatUserId(user.id); setActiveTab('connect'); };
  const join = () => { if (!game) return; onClose(); setActiveTab('home'); openSharedGame(game.id, user.id); };
  const block = () => Alert.alert(`Block ${name}?`, "They won't be able to message you or see you on Pixil. You'll stop being friends.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Block', style: 'destructive', onPress: async () => {
        try { await moderation.block(user.id); changed(false); onClose(); }
        catch { Alert.alert("Couldn't block", 'Try again in a moment.'); }
      },
    },
  ]);
  const share = () => Share.share({ message: `${name} on Pixil: https://pixil.fun/u/${username}` }).catch(() => {});
  const more = () => {
    const options = [
      'Share profile',
      ...(friendship === 'friends' ? ['Remove friend'] : []),
      'Report', 'Block', 'Cancel',
    ];
    const run = (label: string) => {
      if (label === 'Share profile') share();
      else if (label === 'Remove friend') removeFriend();
      else if (label === 'Report') setReporting(true);
      else if (label === 'Block') block();
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: [options.indexOf('Report'), options.indexOf('Block')] },
        (i) => run(options[i]),
      );
    } else {
      Alert.alert(name, undefined, options.slice(0, -1).map((o) => ({ text: o, style: o === 'Block' || o === 'Report' ? 'destructive' as const : 'default' as const, onPress: () => run(o) })).concat([{ text: 'Cancel', style: 'cancel' as any, onPress: () => {} }]));
    }
  };

  const primary = (() => {
    switch (friendship) {
      case 'self': return null;
      case 'friends': return { label: 'Friends', icon: 'checkmark' as const, white: false, onPress: removeFriend };
      case 'sent': return { label: 'Requested', icon: 'time-outline' as const, white: false, onPress: cancelRequest };
      case 'incoming': return { label: 'Accept', icon: 'person-add' as const, white: true, onPress: accept };
      default: return { label: 'Add friend', icon: 'person-add' as const, white: true, onPress: add };
    }
  })();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={s.root}>
        {/* the stage: their avatar in the Pixil glow */}
        <View style={[s.stage, { paddingTop: insets.top }]}>
          <LinearGradient colors={['rgba(255,140,40,0.38)', 'rgba(255,140,40,0)']} start={{ x: 0.1, y: 0.6 }} end={{ x: 0.6, y: 0.2 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(47,120,255,0)', 'rgba(47,120,255,0.42)']} start={{ x: 0.4, y: 0.3 }} end={{ x: 1, y: 0.6 }} style={StyleSheet.absoluteFill} />
          {look ? (
            <AvatarStage avatar={look} focus="body" look="dark" passive style={StyleSheet.absoluteFill} />
          ) : (
            <View style={s.noLook}>
              {info ? <View style={[s.bigRing, { borderColor: color }]}><Avatar uri={info?.avatar ?? user.avatar} userId={user.id} size={150} /></View> : <ActivityIndicator color="#fff" />}
            </View>
          )}
          <View style={[s.bar, { top: insets.top + 8 }]}>
            <Pressable style={s.round} onPress={onClose} hitSlop={6}><Ionicons name="chevron-down" size={22} color="#fff" /></Pressable>
            {friendship !== 'self' ? <Pressable style={s.round} onPress={more} hitSlop={6}><Ionicons name="ellipsis-horizontal" size={20} color="#fff" /></Pressable> : null}
          </View>
        </View>

        <View style={{ alignItems: 'center', marginTop: 4, paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {online ? <View style={s.onDot} /> : null}
            <Text style={s.name} numberOfLines={1}>{name}</Text>
          </View>
          <Text style={s.sub}>
            {username ? `@${username}` : ''}{friendsCount !== null ? ` · ${friendsCount} ${friendsCount === 1 ? 'friend' : 'friends'}` : ''}
          </Text>
          {info?.bio ? <Text style={s.bio} numberOfLines={3}>{info.bio}</Text> : null}
        </View>

        {friendship === 'self' ? (
          <View style={s.buttons}>
            <Pressable style={[s.btn, s.ghost]} onPress={() => { onClose(); setActiveTab('profile'); }}>
              <Ionicons name="person-outline" size={19} color="#fff" /><Text style={s.ghostText}>Go to Me</Text>
            </Pressable>
          </View>
        ) : primary ? (
          <View style={s.buttons}>
            <Pressable style={[s.btn, primary.white ? s.white : s.ghost]} onPress={primary.onPress} disabled={busy}>
              {busy ? <ActivityIndicator color={primary.white ? BG : '#fff'} /> : (
                <>
                  <Ionicons name={primary.icon} size={20} color={primary.white ? BG : '#fff'} />
                  <Text style={primary.white ? s.whiteText : s.ghostText}>{primary.label}</Text>
                </>
              )}
            </Pressable>
            <Pressable style={[s.btn, friendship === 'friends' ? s.white : s.ghost]} onPress={message}>
              <Ionicons name="chatbubble-outline" size={19} color={friendship === 'friends' ? BG : '#fff'} />
              <Text style={friendship === 'friends' ? s.whiteText : s.ghostText}>Message</Text>
            </Pressable>
          </View>
        ) : null}

        {game ? (
          <>
            <Text style={s.h3}>Playing now</Text>
            <Pressable style={s.live} onPress={friendship === 'self' ? undefined : join}>
              {game.thumbnail ? <Image source={{ uri: game.thumbnail }} style={s.liveBg} /> : null}
              <View style={s.liveShade} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.liveName} numberOfLines={1}>{game.name}</Text>
                <Text style={[s.sub, { color: 'rgba(255,255,255,0.8)', marginTop: 2 }]}>{friendship === 'friends' ? 'Join them in their game' : 'Playing right now'}</Text>
              </View>
              {friendship !== 'self' ? <View style={s.chip}><Text style={s.chipText}>Join</Text></View> : null}
            </Pressable>
          </>
        ) : null}

        <ReportModal visible={reporting} onClose={() => setReporting(false)} userId={user.id} username={username || ''} contentType="profile" />
      </View>
    </Modal>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  stage: { height: 430, backgroundColor: BG, overflow: 'hidden' },
  noLook: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bigRing: { borderWidth: 4, borderRadius: 90, padding: 5 },
  bar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  name: { color: '#fff', fontSize: 28, fontWeight: '900', letterSpacing: -0.5, maxWidth: 300 },
  onDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: ONLINE_GREEN },
  sub: { color: 'rgba(255,255,255,0.55)', fontSize: 15, marginTop: 3 },
  bio: { color: 'rgba(255,255,255,0.75)', fontSize: 14.5, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 16 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, height: 50 },
  white: { backgroundColor: '#fff' },
  whiteText: { color: BG, fontWeight: '800', fontSize: 16 },
  ghost: { backgroundColor: 'rgba(255,255,255,0.1)' },
  ghostText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  h3: { color: '#fff', fontSize: 19, fontWeight: '800', paddingHorizontal: 16, marginTop: 22, marginBottom: 10 },
  live: { marginHorizontal: 16, borderRadius: 16, overflow: 'hidden', height: 84, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 12, backgroundColor: '#1b1e24' },
  liveBg: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  liveShade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  liveName: { color: '#fff', fontSize: 16, fontWeight: '800' },
  chip: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: '#fff' },
  chipText: { color: BG, fontWeight: '800', fontSize: 14 },
});

export default UserProfileModal;

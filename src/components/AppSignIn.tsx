// Sign in with the Pixil app (2026-12-02): another app of ours (No Rules FC) opens gametok://app-signin?h=ID and
// this sheet asks the player to let it in as their Pixil account. Yes: the backend marks the sign-in approved and we
// send them back to the game (its `back` link), which then collects the sign-in itself. See backend /api/auth/handoff.
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Image, Pressable, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import { API_URL, getToken } from '../services/api';
import { useAuth } from '../context/AuthContext';

const PICTURES: Record<string, string> = {
  'no-rules-fc': 'https://pub-b7694276c8f54290854b276638a93b62.r2.dev/web-games/no-rules-fc/thumb.jpg',
};

export const AppSignIn: React.FC<{ id: string; onDone: () => void }> = ({ id, onDone }) => {
  const { user } = useAuth();
  const [app, setApp] = useState<{ app: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/auth/handoff/${encodeURIComponent(id)}`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'This sign-in link has expired.'); setApp(d); })
      .catch((e) => setError(e.message || 'No connection. Try again from the game.'));
  }, [id]);

  const allow = async () => {
    setBusy(true);
    try {
      const token = await getToken();
      const r = await fetch(`${API_URL}/auth/handoff/${encodeURIComponent(id)}/approve`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not sign in. Try again from the game.');
      onDone();
      if (d.back) Linking.openURL(d.back).catch(() => {});
    } catch (e: any) {
      setError(e.message || 'No connection. Try again.');
      setBusy(false);
    }
  };

  const pic = app ? PICTURES[app.app] : null;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onDone}>
      <View style={s.dim}>
        <View style={s.sheet}>
          {!app && !error ? <ActivityIndicator color="#47ab9a" style={{ marginVertical: 60 }} /> : error ? (
            <>
              <Text style={s.title}>Can’t sign in</Text>
              <Text style={s.body}>{error}</Text>
              <Pressable style={[s.btn, s.ghost]} onPress={onDone}><Text style={s.ghostText}>Close</Text></Pressable>
            </>
          ) : (
            <>
              <View style={s.pair}>
                {pic ? <Image source={{ uri: pic }} style={s.game} /> : <View style={[s.game, { backgroundColor: '#ff3a6a' }]} />}
                <Text style={s.arrow}>⇄</Text>
                <View style={s.me}>
                  {user?.avatar ? <Image source={{ uri: user.avatar }} style={s.meImg} /> : <Text style={s.meLetter}>{(user?.displayName || user?.username || '?')[0].toUpperCase()}</Text>}
                </View>
              </View>
              <Text style={s.title}>Sign in to {app!.name}</Text>
              <Text style={s.body}>
                as <Text style={s.who}>@{user?.username}</Text>. You’ll play with your heroes, Pixils and friends from Pixil.
              </Text>
              <Pressable style={s.btn} onPress={allow} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Continue</Text>}
              </Pressable>
              <Pressable style={[s.btn, s.ghost]} onPress={onDone} disabled={busy}><Text style={s.ghostText}>Cancel</Text></Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const s = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#14161a', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 28, paddingBottom: 44, alignItems: 'center' },
  pair: { flexDirection: 'row', alignItems: 'center', marginBottom: 22, marginTop: 6 },
  game: { width: 72, height: 72, borderRadius: 18 },
  arrow: { color: 'rgba(255,255,255,0.45)', fontSize: 24, marginHorizontal: 16 },
  me: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#47ab9a', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  meImg: { width: 72, height: 72 },
  meLetter: { color: '#fff', fontSize: 30, fontWeight: '800' },
  title: { color: '#fff', fontSize: 24, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  body: { color: 'rgba(255,255,255,0.7)', fontSize: 16, lineHeight: 23, textAlign: 'center', marginBottom: 26, paddingHorizontal: 8 },
  who: { color: '#fff', fontWeight: '700' },
  btn: { alignSelf: 'stretch', backgroundColor: '#47ab9a', borderRadius: 16, height: 54, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  btnText: { color: '#fff', fontSize: 17, fontWeight: '800' },
  ghost: { backgroundColor: 'rgba(255,255,255,0.08)' },
  ghostText: { color: 'rgba(255,255,255,0.85)', fontSize: 17, fontWeight: '700' },
});

import React, { useState, useEffect, createContext, useContext, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View, Text, Linking, ActivityIndicator, Platform, DeviceEventEmitter } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalProvider } from 'react-native-teleport';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { useFonts } from 'expo-font';
import { Audio } from 'expo-av';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { BottomNav } from './src/components/BottomNav';
import { ConnectScreen } from './src/components/ConnectScreen';
import { ProfileScreen } from './src/components/ProfileScreen';
import { ExploreScreen } from './src/components/ExploreScreen';
import { OnboardingFlow } from './src/components/OnboardingFlow';
import { AccountMenu } from './src/components/AccountMenu';
import { AppSignIn } from './src/components/AppSignIn';
import { UpdateRequired, useUpdateRequired } from './src/components/UpdateRequired';
import { startPurchases } from './src/tokbux/purchases';
import { AnimatedSplash } from './src/components/AnimatedSplash';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { SharedStage, setStageSlot } from './src/components/SharedStage';
import { lockToPortrait } from './src/utils/orientationHelper';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { SocketProvider } from './src/context/SocketContext';

import { addNotificationResponseListener, addNotificationReceivedListener, registerForPushNotifications, savePushToken } from './src/services/notifications';
import { getToken, users as usersApi } from './src/services/api';
import { UserProfileModal } from './src/components/UserProfileModal';
import { startGameDownload } from './src/services/gameDownloader';

// Prevent native splash from auto-hiding
SplashScreen.preventAutoHideAsync();


import {
  TabName,
  DeepLinkContext,
  useDeepLink,
  AuthScreenContext,
  useAuthScreen,
  NavigationContext,
  useNavigation,
} from './src/context/NavigationContext';

export {
  TabName,
  DeepLinkContext,
  useDeepLink,
  AuthScreenContext,
  useAuthScreen,
  NavigationContext,
  useNavigation,
};

const MainApp = ({
  notifChatUserId = null,
  onNotifChatHandled,
  notifActivityNonce = 0,
  sharedProfile = null,
  onSharedProfileClose,
}: {
  notifChatUserId?: string | null;
  onNotifChatHandled?: () => void;
  notifActivityNonce?: number;
  /** a shared profile link's player (opens over the app, inside its navigation so Message / Join work) */
  sharedProfile?: any;
  onSharedProfileClose?: () => void;
}) => {
  const [activeTab, setActiveTab] = useState<TabName>('home');   // open on Games (like Roblox's Home)
  const [pendingChatUserId, setPendingChatUserId] = useState<string | null>(null);
  const [activityRequestNonce, setActivityRequestNonce] = useState(0);
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const { isDark, colors } = useTheme();

  const handleTabPress = (tab: TabName) => {
    // Me again: the avatar turns back to face you
    if (tab === 'profile' && activeTab === 'profile') DeviceEventEmitter.emit('gametok:stage-reset');

    setActiveTab(tab);
  };

  // Notification tap → open the Connect tab straight into the sender's DM.
  useEffect(() => {
    if (!notifChatUserId) return;
    setActiveTab('connect');
    setPendingChatUserId(notifChatUserId);
    onNotifChatHandled?.();
  }, [notifChatUserId]);

  // Follow / social notification tap → open Connect Activity feed
  useEffect(() => {
    if (!notifActivityNonce) return;
    setActiveTab('connect');
    setActivityRequestNonce((n) => n + 1);
  }, [notifActivityNonce]);

  // Deep-link shared game received → switch to home tab to show it
  const { sharedGameId } = useDeepLink();
  useEffect(() => {
    if (sharedGameId && activeTab !== 'home') {
      setActiveTab('home');
    }
  }, [sharedGameId, activeTab]);

  // the one 3D avatar goes to the tab on screen (Connect has none: it stays where it was)
  useEffect(() => {
    if (activeTab === 'profile') setStageSlot('me');
    else if (activeTab === 'home' || activeTab === 'explore') setStageSlot('games');
  }, [activeTab]);

  // Keep all screens mounted, just hide/show them
  return (
    <PortalProvider>
    <NavigationContext.Provider value={{ 
      activeTab, 
      setActiveTab, 
      pendingChatUserId, 
      setPendingChatUserId, 
      searchModalVisible, 
      setSearchModalVisible,
      activityRequestNonce
    }}>
      <StatusBar
        style={activeTab === 'profile' ? 'dark' : isDark ? 'light' : 'dark'}
        animated
      />
      <View style={[styles.content, { backgroundColor: colors.background }]}>
        {/* Home is the games library (ExploreScreen) */}
        <View style={[styles.screenContainer, { opacity: activeTab === 'home' || activeTab === 'explore' ? 1 : 0, zIndex: activeTab === 'home' || activeTab === 'explore' ? 1 : 0, display: activeTab === 'home' || activeTab === 'explore' ? 'flex' : 'none' }]} pointerEvents={activeTab === 'home' || activeTab === 'explore' ? 'auto' : 'none'}>
          <ExploreScreen />
        </View>

        {/* Connect (social + chat) - always mounted */}
        <View style={[styles.screenContainer, { opacity: activeTab === 'connect' ? 1 : 0, zIndex: activeTab === 'connect' ? 1 : 0, display: activeTab === 'connect' ? 'flex' : 'none' }]} pointerEvents={activeTab === 'connect' ? 'auto' : 'none'}>
          <ConnectScreen />
        </View>

        {/* Profile - always mounted */}
        <View style={[styles.screenContainer, { opacity: activeTab === 'profile' ? 1 : 0, zIndex: activeTab === 'profile' ? 1 : 0, display: activeTab === 'profile' ? 'flex' : 'none' }]} pointerEvents={activeTab === 'profile' ? 'auto' : 'none'}>
          <ProfileScreen isActive={activeTab === 'profile'} />
        </View>
      </View>
      
      <BottomNav activeTab={activeTab} onTabPress={handleTabPress} />
      {/* the account menu (the ☰ on Games and Me) */}
      <AccountMenu onMyItems={() => { setActiveTab('profile'); DeviceEventEmitter.emit('gametok:my-items'); }} />
      {/* the one avatar stage, shown in the slot of the tab on screen */}
      <SharedStage />
      <UserProfileModal visible={!!sharedProfile} onClose={() => onSharedProfileClose?.()} user={sharedProfile} />
    </NavigationContext.Provider>
    </PortalProvider>
  );
};

const AppContent = ({ onReady }: { onReady?: () => void }) => {
  const { isLoading: authLoading, isAuthenticated, user } = useAuth();
  const updateStoreUrl = useUpdateRequired();

  useEffect(() => {
    if (!authLoading) {
      onReady?.();
    }
  }, [authLoading, onReady]);

  // TokBux purchases are credited to whoever is signed in
  useEffect(() => { startPurchases(user?.id); }, [user?.id]);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [sharedGameId, setSharedGameId] = useState<string | null>(null);
  const [sharedGameQuery, setSharedGameQuery] = useState<string | null>(null);
  const [sharedJoinFriend, setSharedJoinFriend] = useState<string | null>(null);
  // Notification deep-links handed down to MainApp (which owns tab state).
  const [pendingChatNotifUserId, setPendingChatNotifUserId] = useState<string | null>(null);
  const [activityNotifNonce, setActivityNotifNonce] = useState(0);
  const [showAuth, setShowAuth] = useState(false);
  // another app of ours asking to sign in with this account (gametok://app-signin?h=ID); waits until signed in here
  const [handoffId, setHandoffId] = useState<string | null>(null);
  // a shared profile link (pixil.fun/u/<username>): that player's profile opens over the app
  const [sharedProfile, setSharedProfile] = useState<any>(null);
  const [startWithLogin, setStartWithLogin] = useState(false);
  // Like Roblox: sign up or log in first, then no gates anywhere. Stays up after the account exists until the
  // rest of onboarding (genres, profile) is done.
  const [onboarding, setOnboarding] = useState(false);
  const notificationListener = useRef<any>(null);
  const responseListener = useRef<any>(null);

  useEffect(() => {
    checkOnboarding();
    
    // Check if app was opened via deep link on cold launch
    Linking.getInitialURL().then((initialUrl) => {
      if (initialUrl) {
        console.log('[DeepLink] Cold start URL:', initialUrl);
        parseDeepLink(initialUrl);
      }
    }).catch((e) => console.log('[DeepLink] getInitialURL error:', e));

    // Listen for deep links while app is open / foregrounded
    const linkingSubscription = Linking.addEventListener('url', ({ url }) => {
      console.log('[DeepLink] Foreground event URL:', url);
      parseDeepLink(url);
    });

    setupNotifications();
    
    // Start background download of multiplayer games immediately on native.
    if (Platform.OS !== 'web') {
      startGameDownload().catch(e => console.log('[GameDownload] Background download error:', e));
      
      // Configure audio so WebViews can play sound even if iOS silent switch is ON
      Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
      }).catch(e => console.log('[AudioConfig] Error:', e));
    }

    // Request notification permission on app start (for existing users after update)
    if (isAuthenticated) {
      registerForPushNotifications().then(async (token) => {
        if (token) {
          const authToken = await getToken();
          if (authToken) {
            await savePushToken(token, authToken);
          }
        }
      }).catch(e => console.log('[Notifications] Registration error:', e));
    }

    return () => {
      linkingSubscription.remove();
      // Cleanup notification listeners
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
    };
  }, []);

  // Route a tapped notification's payload to the right screen.
  const handleNotificationData = (data: any) => {
    if (!data) return;
    if (data.type === 'game') {
      setSharedGameId(data.gameId as string);
    } else if (data.type === 'message') {
      // Open the Connect tab straight into the DM with the sender.
      if (data.userId) setPendingChatNotifUserId(String(data.userId));
    } else if (data.type === 'social') {
      // A follow / social event — open the Connect tab's Activity feed.
      setActivityNotifNonce((value) => value + 1);
    }
  };

  // Setup notification handlers
  const setupNotifications = () => {
    // Handle notification received while app is open
    notificationListener.current = addNotificationReceivedListener(notification => {
      console.log('[Notifications] Received:', notification);
    });

    // Handle notification tap (app already running / backgrounded)
    responseListener.current = addNotificationResponseListener(response => {
      console.log('[Notifications] Tapped:', response);
      handleNotificationData(response.notification.request.content.data);
    });

    // Handle the tap that cold-started the app from a killed state — the
    // listener above only fires for taps while the JS runtime is alive.
    Notifications.getLastNotificationResponseAsync()
      .then(response => {
        if (response) handleNotificationData(response.notification.request.content.data);
      })
      .catch(e => console.log('[Notifications] getLastResponse error:', e));
  };

  // Removed automatic hiding of auth screen so OnboardingFlow can manage its own lifecycle

  // Re-check onboarding when user logs out
  useEffect(() => {
    if (!isAuthenticated && !authLoading) {
      checkOnboarding();
    }
  }, [isAuthenticated, authLoading]);

  const checkOnboarding = async () => {
    await AsyncStorage.setItem('hasSeenOnboarding', 'true');
    setShowOnboarding(false);
  };

  useEffect(() => { if (!authLoading && !isAuthenticated) setOnboarding(true); }, [authLoading, isAuthenticated]);

  const parseDeepLink = (url: string) => {
    try {
      console.log('[DeepLink] Raw URL received:', url);
      const signIn = url.match(/app-signin\?(?:[^#]*&)?h=([A-Za-z0-9_-]{8,40})/);
      if (signIn) { setHandoffId(signIn[1]); return; }
      const profile = url.match(/^(?:https:\/\/(?:www\.)?(?:pixil\.fun|gametok\.co)\/|gametok:\/\/)u\/([A-Za-z0-9_]{1,30})/i);
      if (profile) {
        usersApi.get(profile[1]).then((r: any) => {
          const u = r?.user;
          if (u?.id) setSharedProfile({ id: u.id, username: u.username, displayName: u.displayName, avatar: u.avatar, isFriend: !!r.isMutual });
        }).catch((e: any) => console.log('[DeepLink] profile lookup failed:', e?.message));
        return;
      }
      let gameId: string | null = null;

      // 1. Query parameters (e.g. ?id=xyz or ?game=xyz or ?gameId=xyz from game.html?id=...)
      const queryMatch = url.match(/[?&](?:id|game|gameId)=([^&#]+)/i);
      if (queryMatch) {
        gameId = decodeURIComponent(queryMatch[1]);
      }

      // 2. Path-based (e.g. /game/xyz or gametok://game/xyz)
      if (!gameId) {
        const pathMatch = url.match(/(?:^|\/|gametok:\/\/)game\/([^/?&#]+)/i);
        if (pathMatch) {
          gameId = decodeURIComponent(pathMatch[1]);
        }
      }

      // 3. Fallback for custom scheme (e.g. gametok://xyz)
      if (!gameId) {
        const schemeMatch = url.match(/^gametok:\/\/([^/?&#]+)/i);
        if (schemeMatch) {
          const candidate = decodeURIComponent(schemeMatch[1]);
          const reserved = ['home', 'explore', 'connect', 'profile', 'login', 'signup'];
          if (!reserved.includes(candidate.toLowerCase())) {
            gameId = candidate;
          }
        }
      }

      if (gameId) {
        console.log('[DeepLink] Successfully parsed gameId:', gameId);
        // a squad / private-room invite from inside a game rides along to the game (pixil.fun/game/<id>?squad=…)
        const params = new URLSearchParams(url.split('?')[1]?.split('#')[0] || '');
        const keep = new URLSearchParams();
        for (const k of ['squad', 'room', 'with', 'from']) { const v = params.get(k); if (v) keep.set(k, v.slice(0, 80)); }
        setSharedGameQuery(keep.toString() || null);
        setSharedGameId(gameId);
      } else {
        console.log('[DeepLink] No game ID found in URL:', url);
      }
    } catch (e) {
      console.log('[DeepLink] Parse error:', e);
    }
  };

  const clearSharedGame = () => { setSharedGameId(null); setSharedGameQuery(null); setSharedJoinFriend(null); };
  const openSharedGame = (gameId: string, joinFriend?: string) => { setSharedGameQuery(null); setSharedJoinFriend(joinFriend || null); setSharedGameId(gameId); };

  const handleOnboardingComplete = () => {
    AsyncStorage.setItem('hasSeenOnboarding', 'true');
    setShowOnboarding(false);
  };

  // Still loading auth check (held smoothly underneath the splash screen)
  if (authLoading) {
    return <View style={{ flex: 1, backgroundColor: '#08090a' }} />;
  }

  // Too old to keep working: update first
  if (updateStoreUrl) return <UpdateRequired storeUrl={updateStoreUrl} />;

  // Signed out: the account comes first
  if (onboarding || !isAuthenticated) {
    return (
      <View style={{ flex: 1 }}>
        <OnboardingFlow onComplete={() => setOnboarding(false)} isAuthLoading={false} skipIntro={false} startWithLogin={false} />
      </View>
    );
  }

  // Show auth screen (triggered from AuthGate on locked tabs)
  if (showAuth) {
    return (
      <View style={{ flex: 1 }}>
        <OnboardingFlow
          onComplete={() => { setShowAuth(false); setStartWithLogin(false); }}
          isAuthLoading={false}
          skipIntro={false}
          startWithLogin={startWithLogin}
        />
      </View>
    );
  }

  // Signed in: the whole app
  return (
    <AuthScreenContext.Provider value={{
      showAuthScreen: () => { setStartWithLogin(false); setShowAuth(true); },
      showLoginScreen: () => { setStartWithLogin(true); setShowAuth(true); },
      hideAuthScreen: () => setShowAuth(false)
    }}>
      <DeepLinkContext.Provider value={{ sharedGameId, sharedGameQuery, sharedJoinFriend, clearSharedGame, openSharedGame }}>
        <View style={{ flex: 1 }}>
          <MainApp
            notifChatUserId={pendingChatNotifUserId}
            onNotifChatHandled={() => setPendingChatNotifUserId(null)}
            notifActivityNonce={activityNotifNonce}
            sharedProfile={sharedProfile}
            onSharedProfileClose={() => setSharedProfile(null)}
          />
          {handoffId && <AppSignIn id={handoffId} onDone={() => setHandoffId(null)} />}
        </View>
      </DeepLinkContext.Provider>
    </AuthScreenContext.Provider>
  );
};

export default function App() {
  const [showAnimatedSplash, setShowAnimatedSplash] = useState(true);
  const [isAppReady, setIsAppReady] = useState(false);
  // the app is portrait; only a landscape game turns the phone (GamePlayerModal)
  useEffect(() => { lockToPortrait(); }, []);

  // Load Graphik (legacy) + Inter (V2 design system) fonts
  const [fontsLoaded] = useFonts({
    'Graphik-Regular': require('./assets/fonts/graphik_arabic.otf'),
    'Graphik-Medium': require('./assets/fonts/graphik_arabic_medium.otf'),
    'Graphik-SemiBold': require('./assets/fonts/graphik_arabic_semibold.otf'),
    'Graphik-Bold': require('./assets/fonts/graphik_arabic_bold.otf'),
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  return (
    <View style={{ flex: 1, backgroundColor: '#08090a' }}>
      {fontsLoaded && (
        <ErrorBoundary>
          <SafeAreaProvider>
            <GestureHandlerRootView style={styles.container}>
              <ThemeProvider>
                <AuthProvider>
                  <SocketProvider>
                    <AppContent onReady={() => setIsAppReady(true)} />
                  </SocketProvider>
                </AuthProvider>
              </ThemeProvider>
            </GestureHandlerRootView>
          </SafeAreaProvider>
        </ErrorBoundary>
      )}

      {showAnimatedSplash && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 99999, elevation: 99999 }]} pointerEvents="none">
          <AnimatedSplash
            isReady={isAppReady && fontsLoaded}
            onAnimationComplete={() => setShowAnimatedSplash(false)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  screenContainer: {
    ...StyleSheet.absoluteFill,
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

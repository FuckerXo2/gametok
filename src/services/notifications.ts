// Push Notifications Service
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './api';

const API_ORIGIN = API_URL.replace(/\/api$/, '');

// Get cached push token from storage
export const getStoredPushToken = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem('@gametok_push_token');
  } catch {
    return null;
  }
};


// Configure notification behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Register for push notifications and get token
export const registerForPushNotifications = async (): Promise<string | null> => {
  if (!Device.isDevice) {
    console.log('[Notifications] Must use physical device for push notifications');
    return null;
  }

  try {
    // Android needs a channel before notifications are posted. Keeping this early
    // makes real-device Android less flaky than configuring it after token fetch.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Pixil',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#47ab9a',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }

    // Check existing permissions
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    // Request permissions if not granted
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('[Notifications] Permission not granted');
      return null;
    }

    // Get push token - must pass projectId for dev/Xcode builds
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? 'a8a4606e-1211-4011-ab35-08afb8194d9d';
    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    console.log('[Notifications] Push token:', token.data);

    if (token?.data) {
      await AsyncStorage.setItem('@gametok_push_token', token.data);
    }

    return token.data;
  } catch (error) {
    console.log('[Notifications] Error registering:', error);
    return null;
  }
};

// Save push token to backend
export const savePushToken = async (token: string, authToken: string): Promise<void> => {
  try {
    await fetch(`${API_ORIGIN}/api/notifications/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`,
      },
      body: JSON.stringify({ pushToken: token }),
    });
    console.log('[Notifications] Token saved to backend');
  } catch (error) {
    console.log('[Notifications] Failed to save token:', error);
  }
};

// Remove push token from backend (on logout)
export const removePushToken = async (authToken: string, pushToken?: string): Promise<void> => {
  try {
    await fetch(`${API_ORIGIN}/api/notifications/unregister`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`,
      },
      // Send this device's token so only it is detached (not the user's other devices).
      body: JSON.stringify(pushToken ? { pushToken } : {}),
    });
    console.log('[Notifications] Token removed from backend');
  } catch (error) {
    console.log('[Notifications] Failed to remove token:', error);
  }
};

// Handle notification tap
export const addNotificationResponseListener = (
  callback: (notification: Notifications.NotificationResponse) => void
) => {
  return Notifications.addNotificationResponseReceivedListener(callback);
};

// Handle notification received while app is open
export const addNotificationReceivedListener = (
  callback: (notification: Notifications.Notification) => void
) => {
  return Notifications.addNotificationReceivedListener(callback);
};

// Clear all notifications
export const clearAllNotifications = async (): Promise<void> => {
  await Notifications.dismissAllNotificationsAsync();
};

// Get badge count
export const getBadgeCount = async (): Promise<number> => {
  return await Notifications.getBadgeCountAsync();
};

// Set badge count
export const setBadgeCount = async (count: number): Promise<void> => {
  await Notifications.setBadgeCountAsync(count);
};

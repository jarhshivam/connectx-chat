import { Capacitor, registerPlugin } from '@capacitor/core';

interface CallNotificationPluginInterface {
  requestPermission(): Promise<{ requested: boolean }>;
  showIncomingCall(options: { callerName: string; callType: string }): Promise<void>;
  dismissIncomingCall(): Promise<void>;
  showMessageNotification(options: { senderName: string; body: string }): Promise<void>;
}

const CallNotification = registerPlugin<CallNotificationPluginInterface>('CallNotification');

export const nativeNotifications = {
  async requestPermission() {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await CallNotification.requestPermission();
    } catch {
      // ignore on web or unsupported OS
    }
  },

  async showIncomingCall(callerName: string, callType: 'voice' | 'video' = 'voice') {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await CallNotification.showIncomingCall({ callerName, callType });
    } catch {
      // ignore
    }
  },

  async dismissIncomingCall() {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await CallNotification.dismissIncomingCall();
    } catch {
      // ignore
    }
  },

  async showMessage(senderName: string, body: string) {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await CallNotification.showMessageNotification({ senderName, body });
    } catch {
      // ignore
    }
  },
};

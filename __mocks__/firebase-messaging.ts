export const AuthorizationStatus = { AUTHORIZED: 1, DENIED: 0, NOT_DETERMINED: -1, PROVISIONAL: 2 };

type Listener = (message: unknown) => void;
export const messagingListeners = { foreground: [] as Listener[], opened: [] as Listener[] };

export const getMessaging = jest.fn(() => ({}));
export const getToken = jest.fn(async () => 'fcm-test-token-aaaaaaaaaaaa');
export const requestPermission = jest.fn(async () => AuthorizationStatus.AUTHORIZED);
export const onTokenRefresh = jest.fn(() => () => undefined);
export const onMessage = jest.fn((_messaging: unknown, listener: Listener) => {
  messagingListeners.foreground.push(listener);
  return () => {
    messagingListeners.foreground = messagingListeners.foreground.filter((item) => item !== listener);
  };
});
export const onNotificationOpenedApp = jest.fn((_messaging: unknown, listener: Listener) => {
  messagingListeners.opened.push(listener);
  return () => {
    messagingListeners.opened = messagingListeners.opened.filter((item) => item !== listener);
  };
});
export const getInitialNotification = jest.fn(async () => null);
export const setBackgroundMessageHandler = jest.fn();

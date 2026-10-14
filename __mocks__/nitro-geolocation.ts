export const LocationErrorCodes = {
  INTERNAL_ERROR: 'internalError',
  PERMISSION_DENIED: 'permissionDenied',
  POSITION_UNAVAILABLE: 'positionUnavailable',
  TIMEOUT: 'timeout',
  PLAY_SERVICE_NOT_AVAILABLE: 'playServicesUnavailable',
  SETTINGS_NOT_SATISFIED: 'settingsNotSatisfied',
} as const;

export const setConfiguration = jest.fn();
export const requestPermission = jest.fn(async () => 'granted');
export const getPermissionDetails = jest.fn(async () => ({
  canAskAgain: true,
  settingsGuidance: 'requestPermission',
}));
export const hasServicesEnabled = jest.fn(async () => true);
export const getCurrentPosition = jest.fn(async () => ({
  coords: { latitude: 28.6139, longitude: 77.209 },
  timestamp: Date.now(),
}));
export const checkPermission = jest.fn(async () => 'granted');
export const getAccuracyAuthorization = jest.fn(async () => 'full');
export const requestLocationSettings = jest.fn(async () => ({
  outcome: 'satisfied',
  providerStatus: { backgroundModeEnabled: false, locationServicesEnabled: true },
}));
/** No cached fix by default. */
export const getLastKnownPositionAsync = jest.fn(async (): Promise<unknown> => undefined);
/** Delivers one 25 m fused fix right after starting (on a microtask, like a fast GPS). */
export const watchPosition = jest.fn(
  (success: (position: unknown) => void, _error?: (error: unknown) => void, _options?: unknown) => {
    Promise.resolve().then(() =>
      success({
        coords: { accuracy: 25, latitude: 28.6139, longitude: 77.209 },
        provider: 'fused',
        timestamp: Date.now(),
      }),
    );
    return 'watch-1';
  },
);
export const unwatch = jest.fn();

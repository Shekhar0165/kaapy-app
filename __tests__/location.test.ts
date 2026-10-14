import { PermissionsAndroid, Platform } from 'react-native';
import * as nitroGeolocation from 'react-native-nitro-geolocation';

import {
  FIX_TIMEOUT_MS,
  formatAccuracy,
  getCurrentLocation,
  LocationError,
} from '../src/services/location';
import { t } from '../src/i18n';

const units = {
  kilometers: (value: string) => t('location.kilometers', { value }),
  meters: (value: number) => t('location.meters', { value }),
};

jest.mock('../specs/NativeKaapyLoc', () => ({ __esModule: true, default: { debug: jest.fn() } }));
const mockDebug = jest.mocked(jest.requireMock('../specs/NativeKaapyLoc').default.debug as jest.Mock);

const geolocation = jest.mocked(nitroGeolocation);
const { ACCESS_FINE_LOCATION: FINE, ACCESS_COARSE_LOCATION: COARSE } = PermissionsAndroid.PERMISSIONS;
const originalOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

type Success = (position: unknown) => void;
type Failure = (error: unknown) => void;

function position(accuracy: number, ageMs = 0) {
  return {
    coords: { accuracy, latitude: 28.6139, longitude: 77.209 },
    provider: 'fused',
    timestamp: Date.now() - ageMs,
  };
}

/** Lets the test push fixes and errors into the active watch. */
function controlledWatch() {
  const watch: { success?: Success; error?: Failure } = {};
  geolocation.watchPosition.mockImplementation(((success: Success, error?: Failure) => {
    watch.success = success;
    watch.error = error;
    return 'watch-1';
  }) as any);
  return watch;
}

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

let check: jest.SpyInstance;
let requestMultiple: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  setOS('android');
  check = jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  requestMultiple = jest
    .spyOn(PermissionsAndroid, 'requestMultiple')
    .mockResolvedValue({ [FINE]: 'granted', [COARSE]: 'granted' } as any);
  geolocation.requestLocationSettings.mockResolvedValue({ outcome: 'satisfied' } as any);
  geolocation.getLastKnownPositionAsync.mockResolvedValue(undefined);
  geolocation.hasServicesEnabled.mockResolvedValue(true);
  // Default: one 25 m fix right away.
  geolocation.watchPosition.mockImplementation(((success: Success) => {
    Promise.resolve().then(() => success(position(25)));
    return 'watch-1';
  }) as any);
});

afterEach(() => {
  setOS(originalOS);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('asks for fine and coarse together, turns on location with high accuracy, returns the fix', async () => {
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  watch.success?.(position(25));

  await expect(pending).resolves.toEqual({
    accuracyM: 25,
    approximate: false,
    coords: { lat: 28.6139, lng: 77.209 },
    provider: 'fused',
  });
  expect(requestMultiple).toHaveBeenCalledWith([FINE, COARSE]);
  expect(geolocation.requestLocationSettings).toHaveBeenCalledWith({
    accuracy: { android: 'high' },
    alwaysShow: true,
  });
  expect(geolocation.watchPosition.mock.calls[0][2]).toMatchObject({
    accuracy: { android: 'high', ios: 'best' },
  });
  expect(geolocation.unwatch).toHaveBeenCalledWith('watch-1');
});

test('does not show the permission box again when fine location is already allowed', async () => {
  check.mockResolvedValue(true);
  await getCurrentLocation();
  expect(requestMultiple).not.toHaveBeenCalled();
});

test('approximate only (Android 12+) still works and takes the first fix', async () => {
  requestMultiple.mockResolvedValue({ [FINE]: 'denied', [COARSE]: 'granted' });
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  watch.success?.(position(2000));

  await expect(pending).resolves.toMatchObject({ accuracyM: 2000, approximate: true });
  expect(geolocation.requestLocationSettings).toHaveBeenCalledWith({
    accuracy: { android: 'balanced' },
    alwaysShow: true,
  });
});

test('denied once is permission_denied; "don\'t ask again" is permission_blocked', async () => {
  requestMultiple.mockResolvedValue({ [FINE]: 'denied', [COARSE]: 'denied' });
  await expect(getCurrentLocation()).rejects.toEqual(new LocationError('permission_denied'));

  requestMultiple.mockResolvedValue({ [FINE]: 'never_ask_again', [COARSE]: 'never_ask_again' });
  await expect(getCurrentLocation()).rejects.toEqual(new LocationError('permission_blocked'));
  expect(geolocation.watchPosition).not.toHaveBeenCalled();
});

test('GPS off: refusing the "turn on location" dialog is gps_off', async () => {
  geolocation.requestLocationSettings.mockResolvedValue({ outcome: 'cancelled' } as any);
  await expect(getCurrentLocation()).rejects.toEqual(new LocationError('gps_off'));
  expect(geolocation.watchPosition).not.toHaveBeenCalled();
});

test('without Play services the plain location switch is checked', async () => {
  geolocation.requestLocationSettings.mockResolvedValue({ outcome: 'unavailable' } as any);
  geolocation.hasServicesEnabled.mockResolvedValue(false);
  await expect(getCurrentLocation()).rejects.toEqual(new LocationError('gps_off'));
});

test('uses a good last known fix under 2 minutes old without starting GPS', async () => {
  geolocation.getLastKnownPositionAsync.mockResolvedValue(position(40, 60 * 1000) as any);
  await expect(getCurrentLocation()).resolves.toMatchObject({ accuracyM: 40 });
  expect(geolocation.watchPosition).not.toHaveBeenCalled();
});

test('ignores a last known fix older than 2 minutes', async () => {
  geolocation.getLastKnownPositionAsync.mockResolvedValue(position(40, 3 * 60 * 1000) as any);
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  watch.success?.(position(18));
  await expect(pending).resolves.toMatchObject({ accuracyM: 18 });
});

test('keeps listening while accuracy is worse than 200 m and takes the first good fix', async () => {
  jest.useFakeTimers();
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  let settled = false;
  pending.then(() => (settled = true));
  await flush();

  watch.success?.(position(900));
  watch.success?.(position(450));
  jest.advanceTimersByTime(5000);
  await flush();
  expect(settled).toBe(false);

  watch.success?.(position(30));
  await expect(pending).resolves.toMatchObject({ accuracyM: 30 });
  expect(geolocation.unwatch).toHaveBeenCalledWith('watch-1');
});

test('after 20 seconds of only poor fixes, returns the best one', async () => {
  jest.useFakeTimers();
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  watch.success?.(position(900));
  watch.success?.(position(350));
  watch.success?.(position(600));

  jest.advanceTimersByTime(FIX_TIMEOUT_MS);
  await expect(pending).resolves.toMatchObject({ accuracyM: 350 });
  expect(geolocation.unwatch).toHaveBeenCalledWith('watch-1');
});

test('no fix at all within 20 seconds is a timeout and stops listening', async () => {
  jest.useFakeTimers();
  controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  jest.advanceTimersByTime(FIX_TIMEOUT_MS - 1);
  await flush();
  jest.advanceTimersByTime(1);
  await expect(pending).rejects.toEqual(new LocationError('timeout'));
  expect(geolocation.unwatch).toHaveBeenCalledWith('watch-1');
});

test('a permission error from the location service is reported as permission_denied', async () => {
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  watch.error?.({ code: 'permissionDenied', message: 'no' });
  await expect(pending).rejects.toEqual(new LocationError('permission_denied'));
});

test('debug log has provider, accuracy, time and codes but never coordinates', async () => {
  const watch = controlledWatch();
  const pending = getCurrentLocation();
  await flush();
  watch.success?.(position(25.4));
  await pending;

  requestMultiple.mockResolvedValue({ [FINE]: 'never_ask_again', [COARSE]: 'never_ask_again' });
  await getCurrentLocation().catch(() => undefined);

  const lines = mockDebug.mock.calls.map(([line]) => line as string);
  expect(lines.some((line) => /^fix provider=fused accuracy=25m elapsed=\d+ms$/.test(line))).toBe(true);
  expect(lines.some((line) => line.includes('code=permission_blocked'))).toBe(true);
  const all = lines.join('\n');
  expect(all).not.toMatch(/28\.6|77\.2|lat|lng|longitude|latitude/);
});

test('formats accuracy in metres or kilometres', () => {
  expect(t('location.found', { accuracy: formatAccuracy(24.6, units) })).toBe(
    'Location found, about 25 m accuracy',
  );
  expect(formatAccuracy(1500, units)).toBe('1.5 km');
  expect(formatAccuracy(2000, units)).toBe('2 km');
  expect(formatAccuracy(12400, units)).toBe('12 km');
});

import { PermissionsAndroid, Platform } from 'react-native';

/**
 * granted: the camera may be used. denied: the person said no (asking again
 * may show the box). blocked: Android won't show the box any more; only the
 * phone's Settings can allow it.
 */
export type CameraPermission = 'granted' | 'denied' | 'blocked';

/**
 * Asks for the camera, only when the customer opens the QR scanner. On iOS
 * the system asks by itself the first time the camera view starts
 * (NSCameraUsageDescription), so this reports granted there.
 */
export async function askCameraPermission(): Promise<CameraPermission> {
  if (Platform.OS !== 'android') return 'granted';
  try {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    return result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
  } catch {
    return 'denied';
  }
}

/** Firebase is not set up in tests unless a test says so (google-services.json missing). */
export const firebaseState = { configured: false };

export function getApps() {
  return firebaseState.configured ? [{ name: '[DEFAULT]' }] : [];
}

import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Debug-only logcat output for the location flow (tag "KaapyLoc"). The native
 * side drops everything in release builds. Callers pass only provider, accuracy,
 * timing and error codes, never coordinates.
 */
export interface Spec extends TurboModule {
  debug(message: string): void;
}

// `get`, not `getEnforcing`: the module does not exist on iOS.
export default TurboModuleRegistry.get<Spec>('KaapyLoc');

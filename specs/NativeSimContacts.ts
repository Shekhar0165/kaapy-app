import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type SimContact = {
  name: string;
  number: string;
};

/**
 * Reads contacts stored on the SIM card (Android only). Phones that copy SIM
 * contacts into the system Contacts app already appear through
 * react-native-contacts; this covers phones that keep them only on the SIM.
 * Requires READ_CONTACTS. Resolves to [] when there is no readable SIM phonebook.
 */
export interface Spec extends TurboModule {
  getSimContacts(): Promise<SimContact[]>;
}

// `get`, not `getEnforcing`: the module does not exist on iOS.
export default TurboModuleRegistry.get<Spec>('SimContacts');

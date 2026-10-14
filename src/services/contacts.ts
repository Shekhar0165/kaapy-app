import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import Contacts from 'react-native-contacts';

import NativeSimContacts from '../../specs/NativeSimContacts';
import { toIndianMobile } from '../utils/phone';
import { t } from '../i18n';

// Privacy: contacts are read on the phone and never leave it. Only the single
// name, number and (optional) email the user picks are sent to the backend,
// and nothing here is logged.

export type ContactsAccess = 'granted' | 'denied' | 'blocked';

export type PhoneContact = {
  id: string;
  name: string;
  /** Distinct valid Indian mobile numbers, 10 digits each. */
  numbers: string[];
  emails: string[];
};

/** One raw record from any source (phone/Google accounts, no account, or the SIM). */
export type RawContact = {
  id: string;
  name: string;
  phones: string[];
  emails: string[];
};

const DISCLOSURE_KEY = '@kaapy/contacts-disclosure-accepted';

/**
 * In-app explanation shown once before the system permission request. Some
 * devices and emulators grant permissions at install time, so the system
 * dialog may never appear; this makes sure the owner always knows and agrees.
 */
async function confirmDisclosure(): Promise<boolean> {
  const accepted = await AsyncStorage.getItem(DISCLOSURE_KEY).catch(() => null);
  if (accepted === 'yes') return true;

  const agreed = await new Promise<boolean>((resolve) => {
    Alert.alert(
      t('contacts.disclosureTitle'),
      t('contacts.disclosureText'),
      [
        { onPress: () => resolve(false), style: 'cancel', text: t('common.notNow') },
        { onPress: () => resolve(true), text: t('common.continue') },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });

  if (agreed) await AsyncStorage.setItem(DISCLOSURE_KEY, 'yes').catch(() => undefined);
  return agreed;
}

/**
 * Explains, then asks for contacts permission. Call only after the user tapped
 * "Choose from contacts". Declining our explanation counts as "denied".
 */
export async function requestContactsAccess(): Promise<ContactsAccess> {
  if (!(await confirmDisclosure())) return 'denied';

  if (Platform.OS === 'android') {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS, {
      buttonNegative: t('contacts.rationaleDeny'),
      buttonPositive: t('common.allow'),
      message: t('contacts.rationaleText'),
      title: t('contacts.rationaleTitle'),
    });
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    return result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
  }

  const current = await Contacts.checkPermission();
  if (current === 'authorized' || current === 'limited') return 'granted';
  // iOS only shows the prompt once; after a "Don't Allow" only Settings can change it.
  if (current === 'denied') return 'blocked';

  const requested = await Contacts.requestPermission();
  return requested === 'authorized' || requested === 'limited' ? 'granted' : 'blocked';
}

/**
 * Turns raw records from every source into one list:
 * - keeps only valid Indian mobiles (compared by their last 10 digits),
 * - merges records that share any number (the same person on SIM and Google),
 * - hides records without a usable number, and sorts by name.
 */
export function mergeContacts(records: RawContact[]): PhoneContact[] {
  const merged: PhoneContact[] = [];
  const ownerOfNumber = new Map<string, PhoneContact>();
  // Contacts shown under their number because no source had a name (yet).
  const unnamed = new Set<PhoneContact>();

  for (const record of records) {
    const numbers = Array.from(
      new Set(
        record.phones
          .map((phone) => toIndianMobile(phone))
          .filter((number): number is string => number !== null),
      ),
    );
    if (numbers.length === 0) continue;

    const emails = record.emails.map((email) => email.trim().toLowerCase()).filter(Boolean);
    const name = record.name.trim();
    const existing = numbers.map((number) => ownerOfNumber.get(number)).find(Boolean);

    if (existing) {
      // Same person from another source: union the details; a real name beats a number.
      if (unnamed.has(existing) && name) {
        existing.name = name;
        unnamed.delete(existing);
      }
      for (const number of numbers) {
        if (!existing.numbers.includes(number)) existing.numbers.push(number);
        ownerOfNumber.set(number, existing);
      }
      for (const email of emails) {
        if (!existing.emails.includes(email)) existing.emails.push(email);
      }
      continue;
    }

    const contact: PhoneContact = {
      emails: Array.from(new Set(emails)),
      id: record.id,
      name: name || formatFallbackName(numbers[0]),
      numbers,
    };
    merged.push(contact);
    if (!name) unnamed.add(contact);
    numbers.forEach((number) => ownerOfNumber.set(number, contact));
  }

  // Latin names first (A-Z), then each Indian script in Unicode order, which follows its alphabet.
  return merged.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

function formatFallbackName(number: string): string {
  return `+91 ${number.slice(0, 5)} ${number.slice(5)}`;
}

async function readAddressBook(): Promise<RawContact[]> {
  // All accounts the system Contacts provider knows: phone, Google, other apps,
  // contacts with no account, and SIM contacts on phones that import them.
  const contacts = await Contacts.getAllWithoutPhotos();
  return contacts.map((contact) => ({
    emails: (contact.emailAddresses ?? []).map((entry) => entry.email),
    id: contact.recordID,
    name:
      contact.displayName?.trim() ||
      [contact.givenName, contact.middleName, contact.familyName].filter(Boolean).join(' ') ||
      contact.company?.trim() ||
      '',
    phones: (contact.phoneNumbers ?? []).map((entry) => entry.number),
  }));
}

async function readSimCard(): Promise<RawContact[]> {
  // Android only; phones that keep contacts only on the SIM are covered here.
  if (Platform.OS !== 'android' || !NativeSimContacts) return [];
  try {
    const records = await NativeSimContacts.getSimContacts();
    return records.map((record, index) => ({
      emails: [],
      id: `sim:${index}`,
      name: record.name,
      phones: [record.number],
    }));
  } catch {
    return [];
  }
}

/** Every contact with an Indian mobile number, merged across sources and sorted. */
export async function loadPhoneContacts(): Promise<PhoneContact[]> {
  const [addressBook, sim] = await Promise.all([readAddressBook(), readSimCard()]);
  // Address-book records first, so their (usually fuller) names win over SIM names.
  return mergeContacts([...addressBook, ...sim]);
}

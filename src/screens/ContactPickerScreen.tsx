import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '../components/Avatar';
import { BackButton } from '../components/BackButton';
import { ChevronRightIcon, SearchIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import type { CustomersStackParamList } from '../navigation';
import { loadPhoneContacts, type PhoneContact } from '../services/contacts';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatPhone } from '../utils/format';
import { t } from '../i18n';
import { isIndicLetterChar } from '../utils/grapheme';

type Props = NativeStackScreenProps<CustomersStackParamList, 'ContactPicker'>;

// Fixed row heights let FlatList jump straight to any row (getItemLayout).
const HEADER_HEIGHT = 36;
const CONTACT_HEIGHT = 64;
const NUMBER_HEIGHT = 52;

type Row =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'contact'; key: string; contact: PhoneContact; expanded: boolean }
  | { kind: 'number'; key: string; contact: PhoneContact; number: string };

const baseHeight = (row: Row) =>
  row.kind === 'header' ? HEADER_HEIGHT : row.kind === 'contact' ? CONTACT_HEIGHT : NUMBER_HEIGHT;

/**
 * Section header: the first Latin letter (A-Z), or the first letter of an Indic
 * name (its base consonant or vowel), otherwise "#".
 */
function sectionLetter(name: string): string {
  const first = Array.from(name.trim())[0] ?? '';
  const upper = first.toUpperCase();
  if (/[A-Z]/.test(upper)) return upper;
  const code = first.codePointAt(0) ?? 0;
  return code >= 0x0900 && code <= 0x0dff && isIndicLetterChar(first) ? first : '#';
}

/** Alphabetical rows with letter headers ("#" last), expanded numbers inline. */
function buildRows(contacts: PhoneContact[], expandedId: string | null): Row[] {
  const groups = new Map<string, PhoneContact[]>();
  for (const contact of contacts) {
    const letter = sectionLetter(contact.name);
    const group = groups.get(letter);
    if (group) group.push(contact);
    else groups.set(letter, [contact]);
  }
  const letters = Array.from(groups.keys()).sort((a, b) =>
    a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b),
  );

  const rows: Row[] = [];
  for (const letter of letters) {
    rows.push({ key: `h:${letter}`, kind: 'header', title: letter });
    for (const contact of groups.get(letter) ?? []) {
      const expanded = contact.id === expandedId && contact.numbers.length > 1;
      rows.push({ contact, expanded, key: `c:${contact.id}`, kind: 'contact' });
      if (expanded) {
        for (const number of contact.numbers) {
          rows.push({ contact, key: `n:${contact.id}:${number}`, kind: 'number', number });
        }
      }
    }
  }
  return rows;
}

/** Lists the phone's contacts (permission already granted) and returns one of them. */
export function ContactPickerScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const [contacts, setContacts] = useState<PhoneContact[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoadFailed(false);
    setContacts(null);
    // Start after the first frame so the spinner paints before the native read.
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      loadPhoneContacts()
        .then((loaded) => {
          if (!cancelled) setContacts(loaded);
        })
        .catch(() => {
          if (!cancelled) setLoadFailed(true);
        });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(load, [load]);

  const rows = useMemo(() => {
    if (!contacts) return [];
    const needle = deferredQuery.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    const matches = needle
      ? contacts.filter(
          (contact) =>
            contact.name.toLowerCase().includes(needle) ||
            (digits.length > 0 && contact.numbers.some((number) => number.includes(digits))),
        )
      : contacts;
    return buildRows(matches, expandedId);
  }, [contacts, deferredQuery, expandedId]);

  // Prefix sums of scaled row heights, for getItemLayout.
  const offsets = useMemo(() => {
    const result = new Array<number>(rows.length + 1);
    result[0] = 0;
    rows.forEach((row, index) => {
      result[index + 1] = result[index] + s.line(baseHeight(row));
    });
    return result;
  }, [rows, s]);

  function choose(contact: PhoneContact, number: string) {
    navigation.popTo('AddCustomer', {
      contact: { email: contact.emails[0], name: contact.name, phone: number },
    });
  }

  function onContactPress(contact: PhoneContact) {
    if (contact.numbers.length === 1) {
      choose(contact, contact.numbers[0]);
    } else {
      setExpandedId((current) => (current === contact.id ? null : contact.id));
    }
  }

  const goManual = () => navigation.popTo('AddCustomer', { manual: true });

  function renderRow({ item }: { item: Row }) {
    if (item.kind === 'header') {
      return (
        <Text accessibilityRole="header" style={styles.sectionHeader}>
          {item.title}
        </Text>
      );
    }

    if (item.kind === 'number') {
      return (
        <Pressable
          accessibilityLabel={t('contacts.useNumber', { number: formatPhone(item.number) })}
          accessibilityRole="button"
          onPress={() => choose(item.contact, item.number)}
          style={({ pressed }) => [styles.numberRow, pressed && styles.pressed]}
        >
          <Text style={styles.numberText}>{formatPhone(item.number)}</Text>
          <Text style={styles.useText}>{t('contacts.use')}</Text>
        </Pressable>
      );
    }

    const { contact, expanded } = item;
    const multiple = contact.numbers.length > 1;
    const detail = multiple ? t('contacts.numbers', { count: contact.numbers.length }) : formatPhone(contact.numbers[0]);
    return (
      <Pressable
        accessibilityHint={multiple ? t('contacts.showNumbers') : t('contacts.addThis')}
        accessibilityLabel={`${contact.name}, ${detail}`}
        accessibilityRole="button"
        accessibilityState={multiple ? { expanded } : undefined}
        onPress={() => onContactPress(contact)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Avatar name={contact.name} />
        <View style={styles.rowCopy}>
          <Text numberOfLines={1} style={styles.rowName}>
            {contact.name}
          </Text>
          <Text numberOfLines={1} style={styles.rowMeta}>
            {detail}
          </Text>
        </View>
        {multiple ? null : <ChevronRightIcon color={palette.muted} size={s(20)} />}
      </Pressable>
    );
  }

  let body;
  if (loadFailed) {
    body = (
      <View style={styles.state}>
        <Text style={styles.stateText}>{t('contacts.readFailed')}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={load} style={styles.stateButton} />
        <SecondaryButton label={t('common.enterManually')} onPress={goManual} style={styles.stateButton} />
      </View>
    );
  } else if (!contacts) {
    body = (
      <View style={styles.state}>
        <ActivityIndicator color={palette.accent} />
        <Text style={styles.stateText}>{t('contacts.loading')}</Text>
      </View>
    );
  } else if (contacts.length === 0) {
    body = (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>{t('contacts.noneTitle')}</Text>
        <Text style={styles.stateText}>
          {t('contacts.noneText')}
        </Text>
        <PrimaryButton label={t('common.enterManually')} onPress={goManual} style={styles.stateButton} />
      </View>
    );
  } else {
    body = (
      <FlatList
        contentContainerStyle={styles.listContent}
        data={rows}
        getItemLayout={(_data, index) => ({
          index,
          length: offsets[index + 1] - offsets[index],
          offset: offsets[index],
        })}
        initialNumToRender={20}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(row) => row.key}
        ListEmptyComponent={
          <Text style={styles.empty}>{t('contacts.noMatch', { search: deferredQuery.trim() })}</Text>
        }
        maxToRenderPerBatch={30}
        removeClippedSubviews
        renderItem={renderRow}
        windowSize={11}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <BackButton onPress={navigation.goBack} />
        <Text accessibilityRole="header" style={styles.title}>
          {t('contacts.title')}
        </Text>
      </View>

      {contacts && contacts.length > 0 ? (
        <View style={styles.search}>
          <SearchIcon color={palette.muted} size={s(20)} />
          <TextInput
            accessibilityLabel={t('contacts.searchLabel')}
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder={t('contacts.searchPlaceholder')}
            placeholderTextColor={palette.placeholder}
            returnKeyType="search"
            style={styles.searchInput}
            value={query}
          />
        </View>
      ) : null}

      {body}
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(4),
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(22),
      letterSpacing: -0.3,
    },
    search: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(4),
      minHeight: s.line(48),
      marginHorizontal: s(20),
      marginTop: s(12),
      paddingHorizontal: s(14),
    },
    searchInput: {
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(16),
      alignSelf: 'stretch',
      paddingVertical: s(6),
    },
    listContent: {
      paddingBottom: s(32),
      paddingHorizontal: s(20),
    },
    sectionHeader: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(13),
      height: s.line(HEADER_HEIGHT),
      letterSpacing: 0.4,
      paddingTop: s(14),
    },
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      height: s.line(CONTACT_HEIGHT),
    },
    pressed: {
      opacity: 0.6,
    },
    rowCopy: {
      flex: 1,
      gap: s(2),
    },
    rowName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    rowMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    numberRow: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      height: s.line(NUMBER_HEIGHT),
      justifyContent: 'space-between',
      paddingLeft: s(54),
      paddingRight: s(12),
    },
    numberText: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    useText: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    state: {
      alignItems: 'center',
      gap: s(12),
      paddingHorizontal: s(24),
      paddingTop: s(48),
    },
    stateTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(18),
      textAlign: 'center',
    },
    stateText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      textAlign: 'center',
    },
    stateButton: {
      alignSelf: 'stretch',
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      paddingVertical: s(24),
      textAlign: 'center',
    },
  });
}

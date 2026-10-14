import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { emitCustomersChanged } from '../api/customerEvents';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { createTransaction } from '../api/transactions';
import { CustomerHeader } from '../components/CustomerHeader';
import { ClockIcon, MessageIcon } from '../components/icons';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { PrimaryButton } from '../components/PrimaryButton';
import { useLedger } from '../hooks/useLedger';
import { notifyCustomer } from '../services/smsNotifier';
import { ensureSmsPermission } from '../services/smsPermission';
import type { CustomersStackParamList } from '../navigation';
import { entryColors, fonts, palette, radius, type EntryType } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { firstName } from '../utils/format';
import { uuidV4 } from '../utils/id';
import { parseRupeesToPaise, sanitizeRupeeInput } from '../utils/money';
import { t } from '../i18n';
import { useTranslation } from 'react-i18next';
import { useOptionalShop } from '../shop/ShopProvider';

type Props = NativeStackScreenProps<CustomersStackParamList, 'AddEntry'>;

const MAX_NOTE = 200;

const MODE_COPY: Record<EntryType, { label: string; noteLabel: string; notePlaceholder: string }> = {
  gave: { label: 'entry.youGave', noteLabel: 'entry.noteGave', notePlaceholder: 'entry.notePlaceholderGave' },
  got: { label: 'entry.youGot', noteLabel: 'entry.noteGot', notePlaceholder: 'entry.notePlaceholderGot' },
};

export function AddEntryScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  useTranslation();
  const { customerId } = route.params;
  const { customer } = useLedger(customerId);
  const shopContext = useOptionalShop();
  // Off in Settings: entries are saved without messaging the customer.
  const notifyCustomers = shopContext?.shop?.settings?.notifyCustomers !== false;
  const [mode, setMode] = useState<EntryType>(route.params.type);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // One id per entry: a retry after a network error reuses it, so the server
  // returns the already-saved entry instead of saving it twice. Opening this
  // screen again for the next entry mounts it fresh with a new id.
  const [clientRequestId] = useState(uuidV4);
  const savingRef = useRef(false);

  const colors = entryColors[mode];
  const copy = MODE_COPY[mode];
  const amountPaise = parseRupeesToPaise(amount);
  const customerName = customer?.name ?? t('entry.customerFallback');
  const canSave = amountPaise !== null && Boolean(customer) && !isSaving;

  function handleAmountChange(text: string) {
    setAmount(sanitizeRupeeInput(text));
    setErrorMessage('');
  }

  async function handleSave() {
    if (amountPaise === null || savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    setErrorMessage('');

    try {
      // First save of the session: explain and ask for SMS permission (Android).
      // A refusal is fine: the backend falls back to email.
      if (notifyCustomers) await ensureSmsPermission().catch(() => false);

      const saved = await createTransaction(customerId, {
        amountPaise,
        clientRequestId,
        note: note.trim() || undefined,
        type: mode,
      });
      // Sends from the owner's SIM in the background (outside this screen), then
      // reports the result. Nothing is shown to the owner about it.
      // Only while the server still waits for a result: a retried save that
      // returned an already-notified entry must not text the customer again.
      if (saved.transaction.notification.status === 'pending' && saved.messageText) {
        notifyCustomer({
          phone: saved.customerPhone,
          text: saved.messageText,
          transactionId: saved.transaction.id,
        });
      }
      // Refreshes the ledger (new entry on top, new balance) and the customer list.
      emitCustomersChanged();
      navigation.goBack();
    } catch (error) {
      // Keep everything the owner typed; the same clientRequestId is reused on retry.
      const { status } = parseApiError(error);
      setErrorMessage(
        status === 404
          ? t('entry.customerGone')
          : status === 400
            ? t('entry.checkInput')
            : friendlyErrorMessage(error, 'entry.saveFailed'),
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <CustomerHeader
            name={customerName}
            onBack={navigation.goBack}
            subtitle={t('entry.title')}
            tone={customer?.tone ?? 'accent'}
          />

          <View accessibilityRole="radiogroup" style={styles.toggle}>
            {(['gave', 'got'] as const).map((option) => {
              const isActive = option === mode;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isActive }}
                  onPress={() => setMode(option)}
                  style={[
                    styles.toggleOption,
                    isActive && { backgroundColor: entryColors[option].main },
                  ]}
                >
                  <Text style={[styles.toggleLabel, isActive && styles.toggleLabelActive]}>
                    {t(MODE_COPY[option].label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.amountField}>
            <Text style={styles.label}>{t('entry.amount')}</Text>
            <View style={[styles.amountBox, { borderColor: colors.main }]}>
              <Text style={[styles.amountText, { color: colors.main }]}>₹</Text>
              <TextInput
                accessibilityLabel={t('entry.amountA11y')}
                autoFocus
                keyboardType="decimal-pad"
                onChangeText={handleAmountChange}
                placeholder="0"
                placeholderTextColor={palette.placeholder}
                style={[styles.amountText, styles.amountInput, { color: colors.main }]}
                value={amount}
              />
            </View>
          </View>

          <View style={styles.field}>
            <FormInput
              label={t(copy.noteLabel)}
              maxLength={MAX_NOTE}
              onChangeText={setNote}
              placeholder={t(copy.notePlaceholder)}
              value={note}
            />
          </View>

          {/* No date input: the server stamps the entry when it is saved. */}
          <View accessible style={styles.dateLine}>
            <ClockIcon color={palette.muted} size={s(18)} />
            <Text style={styles.dateText}>{t('entry.dateAuto')}</Text>
          </View>

          {/* The real message text always comes from the server when the entry is saved. */}
          {notifyCustomers ? (
            <View style={styles.preview}>
              <MessageIcon color={palette.teal} size={s(18)} />
              <Text style={styles.previewText}>
                {t('entry.willGetMessage', { name: firstName(customerName) })}
              </Text>
            </View>
          ) : null}

          {errorMessage ? <FormMessage message={errorMessage} style={styles.message} /> : null}

          <View style={styles.spacer} />

          <PrimaryButton
            color={colors.main}
            disabled={!canSave}
            label={isSaving ? t('common.saving') : t('entry.save')}
            onPress={handleSave}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    flex: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      paddingBottom: s(32),
      paddingHorizontal: s(24),
      paddingTop: s(24),
    },
    toggle: {
      backgroundColor: palette.track,
      borderRadius: radius.button,
      flexDirection: 'row',
      gap: s(4),
      marginTop: s(20),
      minHeight: s(56),
      padding: s(4),
    },
    toggleOption: {
      alignItems: 'center',
      borderRadius: radius.sm,
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: s(6),
      paddingVertical: s(8),
    },
    toggleLabel: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(16),
      textAlign: 'center',
    },
    toggleLabelActive: {
      color: palette.onAccent,
      ...fonts.bold,
    },
    amountField: {
      gap: s(8),
      marginTop: s(24),
    },
    label: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(14),
    },
    amountBox: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderRadius: radius.button,
      borderWidth: 2,
      flexDirection: 'row',
      gap: s(6),
      minHeight: s.line(72),
      paddingHorizontal: s(18),
    },
    amountText: {
      ...fonts.extraBold,
      fontSize: s.font(32),
    },
    amountInput: {
      flex: 1,
      height: '100%',
      minWidth: 0,
      paddingVertical: 0,
    },
    field: {
      marginTop: s(18),
    },
    dateLine: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(8),
      marginTop: s(18),
    },
    dateText: {
      color: palette.muted,
      flex: 1,
      ...fonts.medium,
      fontSize: s.font(14),
    },
    preview: {
      alignItems: 'flex-start',
      backgroundColor: palette.tealSoft,
      borderRadius: radius.input,
      flexDirection: 'row',
      gap: s(10),
      marginTop: s(24),
      paddingHorizontal: s(16),
      paddingVertical: s(14),
    },
    previewText: {
      color: palette.tealDark,
      flex: 1,
      ...fonts.medium,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    message: {
      marginTop: s(16),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
  });
}

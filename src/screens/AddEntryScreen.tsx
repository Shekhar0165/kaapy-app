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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { emitCustomersChanged } from '../api/customerEvents';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { createTransaction } from '../api/transactions';
import { CustomerHeader } from '../components/CustomerHeader';
import { ClockIcon, MessageIcon } from '../components/icons';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { PrimaryButton } from '../components/PrimaryButton';
import { useLedger } from '../hooks/useLedger';
import type { CustomersStackParamList } from '../navigation';
import { entryColors, fonts, palette, radius, type EntryType } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { firstName } from '../utils/format';
import { uuidV4 } from '../utils/id';
import { formatPaise, parseRupeesToPaise, sanitizeRupeeInput } from '../utils/money';
import { checkSpend } from '../utils/spend';
import { t } from '../i18n';
import { useTranslation } from 'react-i18next';
import { useSuccess } from '../animations/Success';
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
  const insets = useSafeAreaInsets();
  useTranslation();
  const { customerId } = route.params;
  const { customer } = useLedger(customerId);
  const shopContext = useOptionalShop();
  // The server emails the customer about the entry when messages are on in
  // Settings and the customer has an email saved.
  const notifyOn = shopContext?.shop?.settings?.notifyCustomers !== false;
  // Customers with the Kaapy app get a notification there; others an email, if saved.
  const willNotify = notifyOn && Boolean(customer?.hasApp || customer?.email);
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
  const { celebrate } = useSuccess();

  const colors = entryColors[mode];
  const copy = MODE_COPY[mode];
  const amountPaise = parseRupeesToPaise(amount);
  const customerName = customer?.name ?? t('entry.customerFallback');
  // Udhaar for a customer with the app: checked live as the amount is typed (the server checks again).
  const spend = mode === 'gave' && customer?.credit ? checkSpend(customer.credit, customer.balance, amountPaise) : null;
  const canSave = amountPaise !== null && Boolean(customer) && !isSaving && !spend?.over;

  function handleAmountChange(text: string) {
    setAmount(sanitizeRupeeInput(text));
    setErrorMessage('');
  }

  async function handleSave() {
    if (amountPaise === null || savingRef.current || spend?.over) return;
    savingRef.current = true;
    setIsSaving(true);
    setErrorMessage('');

    try {
      // The server emails the customer (when they have an email); nothing is sent from the phone.
      const { transaction } = await createTransaction(customerId, {
        amountPaise,
        clientRequestId,
        note: note.trim() || undefined,
        type: mode,
      });
      // Refreshes the ledger (new entry on top, new balance) and the customer list.
      emitCustomersChanged();
      celebrate({
        amount: formatPaise(amountPaise),
        // Kaapy-credit udhaar is paid into the shop's Kaapy wallet at once; cash for it comes back out.
        note: transaction?.toShopWallet
          ? t('entry.toWallet', { amount: formatPaise(transaction.toShopWallet) })
          : transaction?.fromShopWallet
            ? t('entry.fromWallet', { amount: formatPaise(transaction.fromShopWallet) })
            : undefined,
        title: t('success.entrySaved'),
        tone: mode === 'gave' ? 'due' : 'good',
      });
      navigation.goBack();
    } catch (error) {
      // Keep everything the owner typed; the same clientRequestId is reused on retry.
      const { status, code, body } = parseApiError(error);
      const available = (body as { available?: unknown } | null)?.available;
      const max = (body as { max?: unknown } | null)?.max;
      setErrorMessage(
        code === 'credit_limit' || code === 'credit_blocked'
          ? // Spent elsewhere meanwhile: what they can take now (never why).
            t('entry.overSpend', {
              entered: formatPaise(amountPaise),
              max: formatPaise((typeof available === 'number' ? available : 0) + Math.max(0, -(customer?.balance ?? 0))),
              name: firstName(customerName),
            })
          : code === 'credit_off'
            ? t('entry.creditOff', { name: firstName(customerName) })
          : code === 'shop_balance_low'
            ? // Cash beyond what they owe goes into their Kaapy wallet, paid from the shop's own Kaapy balance.
              t('entry.walletTopUpLow', {
                balance: formatPaise(typeof available === 'number' ? available : 0),
                max: formatPaise(typeof max === 'number' ? max : 0),
                name: firstName(customerName),
              })
          : status === 404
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
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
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
                  style={[styles.toggleOption, isActive && { backgroundColor: entryColors[option].main }]}
                >
                  <Text style={[styles.toggleLabel, isActive && styles.toggleLabelActive]}>
                    {t(MODE_COPY[option].label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.big}>
            <Text style={styles.label}>{t('entry.amount')}</Text>
            <View style={styles.amountRow}>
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
            <Text style={styles.effect}>
              {t(mode === 'gave' ? 'entry.effectGave' : 'entry.effectGot', { name: firstName(customerName) })}
            </Text>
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

          {/* Udhaar for a customer with the app: only what they can spend, checked as you type. */}
          {spend && customer?.credit ? (
            <View
              accessibilityLiveRegion="polite"
              accessible
              style={[styles.creditLine, spend.over && styles.creditLineOver]}
              testID="spend-line"
            >
              <Text style={[styles.creditText, spend.over && styles.creditTextOver]}>
                {customer.credit.status === 'off' && spend.maxEntry === 0
                  ? t('entry.creditOffLine', { name: firstName(customer.name) })
                  : spend.over && spend.maxEntry > 0
                    ? t('entry.overSpend', {
                        entered: formatPaise(amountPaise ?? 0),
                        max: formatPaise(spend.maxEntry),
                        name: firstName(customer.name),
                      })
                    : t('entry.canSpendOnly', { amount: formatPaise(spend.canSpend), name: firstName(customer.name) })}
              </Text>
            </View>
          ) : null}

          {/* Cash for udhaar Kaapy already paid the shop (and it withdrew): Kaapy takes the same back. Said before saving. */}
          {mode === 'got' && customer && (customer.receivedFromKaapy ?? 0) > 0 ? (
            <View accessibilityLiveRegion="polite" accessible style={styles.kaapyPaidWarning} testID="kaapy-paid-warning">
              <Text style={styles.kaapyPaidWarningText}>
                {t('entry.cashForKaapyPaid', {
                  amount: formatPaise(Math.min(amountPaise ?? customer.receivedFromKaapy ?? 0, customer.receivedFromKaapy ?? 0)),
                  name: firstName(customer.name),
                })}
              </Text>
            </View>
          ) : null}

          {/* No date input: the server stamps the entry when it is saved. */}
          <View accessible style={styles.dateLine}>
            <ClockIcon color={palette.muted} size={s(18)} />
            <Text style={styles.dateText}>{t('entry.dateAuto')}</Text>
          </View>

          {/* The message itself is written and sent by the server when the entry is saved. */}
          {willNotify ? (
            <View style={styles.preview}>
              <MessageIcon color={palette.teal} size={s(18)} />
              <Text style={styles.previewText}>
                {customer?.hasApp
                  ? t('entry.willGetApp', { name: firstName(customerName) })
                  : t('entry.willGetEmail', { name: firstName(customerName) })}
              </Text>
            </View>
          ) : null}

          {errorMessage ? <FormMessage message={errorMessage} style={styles.message} /> : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(s(26), insets.bottom) }]}>
          <PrimaryButton
            color={colors.main}
            disabled={!canSave}
            label={isSaving ? t('common.saving') : t('entry.save')}
            onPress={handleSave}
          />
        </View>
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
      paddingBottom: s(16),
      paddingHorizontal: s(20),
    },
    // Segmented You gave / You got on a green-tint track.
    toggle: {
      backgroundColor: palette.accentSoft,
      borderRadius: radius.button,
      flexDirection: 'row',
      marginBottom: s(10),
      padding: s(4),
    },
    toggleOption: {
      alignItems: 'center',
      borderRadius: radius.input,
      flex: 1,
      justifyContent: 'center',
      padding: s(11),
    },
    toggleLabel: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(15),
      textAlign: 'center',
    },
    toggleLabelActive: {
      color: palette.onAccent,
    },
    // Design .big: muted label over a 40px centred amount.
    big: {
      alignItems: 'center',
      paddingBottom: s(14),
      paddingTop: s(6),
    },
    label: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
    },
    kaapyPaidWarning: {
      backgroundColor: palette.goldSoft,
      borderColor: palette.gold,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      padding: s(12),
    },
    kaapyPaidWarningText: {
      color: palette.text,
      ...fonts.medium,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    effect: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(14),
      marginTop: s(4),
      textAlign: 'center',
    },
    amountRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(4),
      justifyContent: 'center',
      maxWidth: '100%',
      minHeight: s.line(56),
    },
    amountText: {
      ...fonts.extraBold,
      fontSize: s.font(40),
    },
    amountInput: {
      flexShrink: 1,
      minWidth: s(32),
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    field: {
      marginBottom: s(12),
    },
    creditLine: {
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      padding: s(13),
    },
    creditText: {
      color: palette.accentDeep,
      ...fonts.semiBold,
      fontSize: s.font(13),
      lineHeight: s.line(19),
    },
    creditLineOver: {
      backgroundColor: palette.dangerSoft,
      borderColor: palette.danger,
    },
    creditTextOver: {
      color: palette.danger,
    },
    dateLine: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(8),
    },
    dateText: {
      color: palette.muted,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    preview: {
      alignItems: 'flex-start',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(10),
      marginTop: s(12),
      padding: s(14),
    },
    previewText: {
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(13),
      lineHeight: s.line(19),
    },
    message: {
      marginTop: s(12),
    },
    // Design .ft
    footer: {
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
  });
}

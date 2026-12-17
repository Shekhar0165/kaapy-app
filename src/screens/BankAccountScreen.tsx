import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage, parseApiError } from '../api/errors';
import {
  ACCOUNT_NUMBER_PATTERN,
  fetchBank,
  IFSC_PATTERN,
  lookupIfsc,
  saveBank,
  type AccountType,
  type BankDetails,
  type IfscDetails,
} from '../api/withdrawals';
import { FadeIn, motion } from '../animations/motion';
import { useSuccess } from '../animations/Success';
import { Chips } from '../components/Chips';
import { FormInput } from '../components/FormInput';
import { kycNeededPopup } from '../components/KycBanner';
import { usePopup } from '../components/Popup';
import { FormMessage } from '../components/FormMessage';
import { BankIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { SecondaryButton } from '../components/SecondaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { Bone, BoneCircle, BoneText, Skeleton } from '../components/Skeleton';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'BankAccount'>;

const ACCOUNT_TYPES: AccountType[] = ['savings', 'current'];

/** What the IFSC field knows: checking, found (bank, branch, city), or an error message. */
type IfscState =
  | { status: 'idle' }
  | { status: 'checking'; ifsc: string }
  | { status: 'found'; details: IfscDetails }
  | { status: 'error'; ifsc: string; message: string };

type FieldErrors = Partial<Record<'holderName' | 'accountNumber' | 'confirmNumber' | 'ifsc', string>>;

/**
 * The bank account Kaapy pays the shop's withdrawals to. Saved details show
 * masked (only the last 4 digits ever reach the app) with an Edit button.
 */
export function BankAccountScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { celebrate } = useSuccess();
  const { showPopup } = usePopup();
  const fromWithdraw = route.params?.fromWithdraw ?? false;
  const [saved, setSaved] = useState<BankDetails | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [holderName, setHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmNumber, setConfirmNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('savings');
  const [ifscState, setIfscState] = useState<IfscState>({ status: 'idle' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Only the answer for the IFSC typed last counts.
  const latestIfsc = useRef('');

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const bank = await fetchBank();
      setSaved(bank);
      setIsEditing(!bank);
    } catch (failure) {
      setLoadError(friendlyErrorMessage(failure, 'bank.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function checkIfsc(code: string) {
    latestIfsc.current = code;
    setIfscState({ ifsc: code, status: 'checking' });
    try {
      const details = await lookupIfsc(code);
      if (latestIfsc.current === code) setIfscState({ details, status: 'found' });
    } catch (failure) {
      if (latestIfsc.current === code) {
        setIfscState({ ifsc: code, message: friendlyErrorMessage(failure, 'bank.ifscInvalid'), status: 'error' });
      }
    }
  }

  function changeIfsc(text: string) {
    const code = text.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 11);
    setIfsc(code);
    setErrors((current) => ({ ...current, ifsc: undefined }));
    if (IFSC_PATTERN.test(code)) {
      if (code !== latestIfsc.current) checkIfsc(code);
    } else {
      latestIfsc.current = '';
      setIfscState({ status: 'idle' });
    }
  }

  function startEdit() {
    // The account number is never sent back, so it is typed again; the rest starts as saved.
    if (saved) {
      setHolderName(saved.holderName);
      setAccountType(saved.accountType);
      setIfsc(saved.ifsc);
      latestIfsc.current = saved.ifsc;
      setIfscState({
        details: { bank: saved.bankName, branch: saved.branch, city: saved.city, ifsc: saved.ifsc, state: '' },
        status: 'found',
      });
    }
    setAccountNumber('');
    setConfirmNumber('');
    setErrors({});
    setError(null);
    setIsEditing(true);
  }

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    const name = holderName.trim();
    if (name.length < 2 || name.length > 100) next.holderName = t('bank.holderInvalid');
    if (!ACCOUNT_NUMBER_PATTERN.test(accountNumber)) next.accountNumber = t('bank.accountInvalid');
    else if (confirmNumber !== accountNumber) next.confirmNumber = t('bank.mismatch');
    if (!IFSC_PATTERN.test(ifsc)) next.ifsc = t('bank.ifscInvalid');
    else if (ifscState.status === 'error') next.ifsc = ifscState.message;
    return next;
  }

  async function save() {
    const next = validate();
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setIsSaving(true);
    setError(null);
    try {
      const result = await saveBank({ accountNumber, accountType, holderName: holderName.trim(), ifsc });
      setSaved(result);
      setIsEditing(false);
      setAccountNumber('');
      setConfirmNumber('');
      celebrate({ title: t('success.bankSaved') });
      if (fromWithdraw) navigation.goBack();
    } catch (failure) {
      if (parseApiError(failure).code === 'kyc_required') {
        showPopup(kycNeededPopup(t('kyc.requiredShop'), () => navigation.navigate('Kyc')));
      }
      setError(friendlyErrorMessage(failure, 'bank.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  }

  const header = <ScreenHeader onBack={navigation.goBack} title={t('bank.title')} />;

  if (saved === undefined) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          {header}
          {loadError ? (
            <View style={styles.errorState}>
              <Text style={styles.paragraph}>{loadError}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={load} />
            </View>
          ) : (
            // The saved-account card: bank badge, holder and number, then its four rows.
            <Skeleton label={t('common.loading')}>
              <View style={styles.paragraphSkeleton}>
                <BoneText />
              </View>
              <View style={styles.savedCard}>
                <View style={styles.savedTop}>
                  <BoneCircle />
                  <View style={styles.savedCopy}>
                    <Bone height={16} width="50%" />
                    <Bone height={14} width="35%" />
                  </View>
                </View>
                {[0, 1, 2, 3].map((index) => (
                  <View key={index} style={[styles.row, index === 3 && styles.rowLast]}>
                    <Bone height={14} width="25%" />
                    <Bone height={14} width="40%" />
                  </View>
                ))}
              </View>
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (saved && !isEditing) {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          {header}
          <Text style={styles.paragraph}>{t('bank.subtitle')}</Text>
          <FadeIn from="scale">
            <View accessible style={styles.savedCard}>
              <View style={styles.savedTop}>
                <View style={styles.bankIcon}>
                  <BankIcon color={palette.accent} size={s(22)} />
                </View>
                <View style={styles.savedCopy}>
                  <Text style={styles.savedHolder}>{saved.holderName}</Text>
                  <Text style={styles.savedNumber}>{t('bank.masked', { last4: saved.accountNumberLast4 })}</Text>
                </View>
              </View>
              <Row label={t('bank.bankLabel')} styles={styles} value={saved.bankName} />
              <Row label={t('bank.branchLabel')} styles={styles} value={[saved.branch, saved.city].filter(Boolean).join(', ')} />
              <Row label={t('bank.ifsc')} styles={styles} value={saved.ifsc} />
              <Row isLast label={t('bank.accountType')} styles={styles} value={t(`bank.${saved.accountType}`)} />
            </View>
          </FadeIn>
          <Text style={styles.hint}>{t('bank.onlyLast4')}</Text>
          <View style={styles.spacer} />
          <FadeIn delay={motion.stagger * 2} distance={16}>
            <SecondaryButton label={t('bank.edit')} onPress={startEdit} />
          </FadeIn>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const ifscHint =
    ifscState.status === 'checking'
      ? t('bank.ifscChecking')
      : ifscState.status === 'found'
        ? t('bank.ifscFound', {
            bank: ifscState.details.bank,
            branch: ifscState.details.branch,
            city: ifscState.details.city,
          })
        : t('bank.ifscHint');
  const ifscError = errors.ifsc ?? (ifscState.status === 'error' ? ifscState.message : undefined);

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {header}
        <Text style={styles.paragraph}>{t('bank.subtitle')}</Text>

        <View style={styles.fields}>
          <FormInput
            autoCapitalize="words"
            autoComplete="name"
            error={errors.holderName}
            label={t('bank.holderName')}
            maxLength={100}
            onChangeText={(value) => {
              setHolderName(value);
              setErrors((current) => ({ ...current, holderName: undefined }));
            }}
            placeholder={t('bank.holderPlaceholder')}
            value={holderName}
          />
          <FormInput
            error={errors.accountNumber}
            keyboardType="number-pad"
            label={t('bank.accountNumber')}
            maxLength={18}
            onChangeText={(value) => {
              setAccountNumber(value.replace(/\D/g, ''));
              setErrors((current) => ({ ...current, accountNumber: undefined, confirmNumber: undefined }));
            }}
            value={accountNumber}
          />
          <FormInput
            contextMenuHidden
            error={errors.confirmNumber}
            keyboardType="number-pad"
            label={t('bank.confirmAccountNumber')}
            maxLength={18}
            onChangeText={(value) => {
              setConfirmNumber(value.replace(/\D/g, ''));
              setErrors((current) => ({ ...current, confirmNumber: undefined }));
            }}
            value={confirmNumber}
          />
          <View>
            <FormInput
              autoCapitalize="characters"
              autoCorrect={false}
              error={ifscError}
              hint={ifscHint}
              label={t('bank.ifsc')}
              maxLength={11}
              onChangeText={changeIfsc}
              placeholder="SBIN0001234"
              value={ifsc}
            />
            {ifscState.status === 'checking' ? (
              <ActivityIndicator color={palette.accent} size="small" style={styles.ifscSpinner} />
            ) : null}
          </View>
          <View>
            <SectionLabel style={styles.sectionLabel}>{t('bank.accountType')}</SectionLabel>
            <Chips
              labels={ACCOUNT_TYPES.map((type) => t(`bank.${type}`))}
              onSelect={(index) => setAccountType(ACCOUNT_TYPES[index])}
              selected={ACCOUNT_TYPES.indexOf(accountType)}
            />
          </View>
        </View>

        {error ? <FormMessage message={error} style={styles.message} /> : null}
        <View style={styles.spacer} />
        <PrimaryButton
          disabled={isSaving || ifscState.status === 'checking'}
          label={isSaving ? t('common.saving') : t('bank.save')}
          onPress={save}
        />
        {saved ? (
          <SecondaryButton label={t('common.cancel')} onPress={() => setIsEditing(false)} style={styles.cancel} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  label,
  value,
  isLast,
  styles,
}: {
  label: string;
  value: string;
  isLast?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={[styles.row, isLast && styles.rowLast]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(16), paddingHorizontal: s(20) },
    paragraph: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21), marginBottom: s(14) },
    hint: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19), marginTop: s(8) },
    fields: { gap: s(12) },
    ifscSpinner: { position: 'absolute', right: s(14), top: s(18) },
    sectionLabel: { marginBottom: s(8) },
    message: { marginTop: s(12) },
    spacer: { flex: 1, minHeight: s(16) },
    cancel: { marginTop: s(10) },
    paragraphSkeleton: { marginBottom: s(14), paddingVertical: s(4) },
    errorState: { gap: s(12), paddingTop: s(16) },
    // Design .card with .bk2 rows, a green bank badge on top.
    savedCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      paddingHorizontal: s(14),
      paddingVertical: s(4),
    },
    savedTop: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    bankIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    savedCopy: { flex: 1, gap: s(2) },
    savedHolder: { color: palette.text, ...fonts.bold, fontSize: s.font(16) },
    savedNumber: { color: palette.accent, ...fonts.bold, fontSize: s.font(15), letterSpacing: 1 },
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      justifyContent: 'space-between',
      paddingVertical: s(11),
    },
    rowLast: { borderBottomWidth: 0 },
    rowLabel: { color: palette.muted, ...fonts.regular, fontSize: s.font(14) },
    rowValue: { color: palette.text, flexShrink: 1, ...fonts.semiBold, fontSize: s.font(14), textAlign: 'right' },
  });
}

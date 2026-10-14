import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, StyleSheet, Text, View } from 'react-native';
import type { TextInputInstance } from 'react-native';

import { emitCustomersChanged } from '../api/customerEvents';
import { createCustomer, existingCustomerFromError } from '../api/customers';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { FormScreen } from '../components/FormScreen';
import { ContactBookIcon, MessageIcon, PencilIcon } from '../components/icons';
import { OptionCard } from '../components/OptionCard';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import type { CustomersStackParamList } from '../navigation';
import { requestContactsAccess } from '../services/contacts';
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { containsHtml } from '../utils/address';
import { isValidIndianMobile, toIndianMobile } from '../utils/phone';
import { t } from '../i18n';

type Props = NativeStackScreenProps<CustomersStackParamList, 'AddCustomer'>;

const MIN_NAME = 2;
const MAX_NAME = 60;
const MOBILE_LENGTH = 10;

function nameError(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed.length < MIN_NAME) return t('addCustomer.errors.nameShort', { min: MIN_NAME });
  if (trimmed.length > MAX_NAME) return t('addCustomer.errors.nameLong', { max: MAX_NAME });
  if (containsHtml(trimmed)) return t('addCustomer.errors.nameHtml');
  return undefined;
}

// Same rule the backend applies; only checked when something was typed.
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const MAX_EMAIL = 100;

function emailError(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_EMAIL) return t('addCustomer.errors.emailLong', { max: MAX_EMAIL });
  if (!EMAIL_PATTERN.test(trimmed)) return t('addCustomer.errors.emailInvalid');
  return undefined;
}

function mobileError(mobile: string): string | undefined {
  if (mobile.length !== MOBILE_LENGTH) return t('addCustomer.errors.mobileLength');
  if (!isValidIndianMobile(mobile)) return t('addCustomer.errors.mobileStart');
  return undefined;
}

export function AddCustomerScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const [step, setStep] = useState<'choose' | 'form'>('choose');
  const [source, setSource] = useState<'contacts' | 'manual'>('manual');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState({ email: false, mobile: false, name: false });
  const [serverErrors, setServerErrors] = useState<{ name?: string; mobile?: string; email?: string }>(
    {},
  );
  const [isRequestingContacts, setIsRequestingContacts] = useState(false);
  const [contactsBlocked, setContactsBlocked] = useState(false);
  const [info, setInfo] = useState('');
  const [saveError, setSaveError] = useState('');
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Guards against a double tap before the disabled state renders.
  const savingRef = useRef(false);
  const mobileRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);

  function openForm(
    nextSource: 'contacts' | 'manual',
    prefill?: { name: string; phone: string; email?: string },
  ) {
    setSource(nextSource);
    setName(prefill?.name ?? '');
    setMobile(prefill?.phone ?? '');
    setEmail(prefill?.email ?? '');
    setTouched({ email: Boolean(prefill), mobile: Boolean(prefill), name: Boolean(prefill) });
    setServerErrors({});
    setSaveError('');
    setDuplicate(null);
    setStep('form');
  }

  // Coming back from the contact picker.
  const pickedContact = route.params?.contact;
  const switchToManual = route.params?.manual;
  useEffect(() => {
    if (!pickedContact && !switchToManual) return;
    if (pickedContact) {
      setInfo('');
      openForm('contacts', pickedContact);
    } else {
      openForm('manual');
    }
    navigation.setParams({ contact: undefined, manual: undefined });
  }, [navigation, pickedContact, switchToManual]);

  // On the form step, Android back returns to the two options.
  useEffect(() => {
    if (step !== 'form') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep('choose');
      return true;
    });
    return () => subscription.remove();
  }, [step]);

  async function chooseFromContacts() {
    setContactsBlocked(false);
    setInfo('');
    setIsRequestingContacts(true);
    try {
      const access = await requestContactsAccess().catch(() => 'denied' as const);
      if (access === 'granted') {
        navigation.navigate('ContactPicker');
      } else if (access === 'blocked') {
        setContactsBlocked(true);
      } else {
        openForm('manual');
        setInfo(t('addCustomer.contactsDenied'));
      }
    } finally {
      setIsRequestingContacts(false);
    }
  }

  function enterManually() {
    setInfo('');
    setContactsBlocked(false);
    openForm('manual');
  }

  function onMobileChange(text: string) {
    // Accept pasted numbers like "+91 98765 43210" as well as typing.
    setMobile(toIndianMobile(text) ?? text.replace(/\D/g, '').slice(0, MOBILE_LENGTH));
    setServerErrors((previous) => ({ ...previous, mobile: undefined }));
    setDuplicate(null);
  }

  const localNameError = nameError(name);
  const localMobileError = mobileError(mobile);
  const localEmailError = emailError(email);
  const isValid = !localNameError && !localMobileError && !localEmailError;

  async function handleSave() {
    if (!isValid || savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    setSaveError('');
    setDuplicate(null);

    try {
      const trimmedEmail = email.trim();
      const customer = await createCustomer({
        name: name.trim(),
        phone: mobile,
        source,
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
      });
      emitCustomersChanged();
      // Replace this screen so Back from the ledger returns to the list.
      navigation.replace('Ledger', { customerId: customer.id });
    } catch (error) {
      const { status, messages, body } = parseApiError(error);
      const existing = status === 409 ? existingCustomerFromError(body) : null;
      if (existing) {
        setDuplicate(existing);
      } else if (status === 400 && messages.length > 0) {
        // Only which field failed is used; the server's English text is never shown.
        const failed = (field: string) => messages.some((message) => message.startsWith(field));
        setServerErrors({
          email: failed('email') ? t('addCustomer.errors.emailServer') : undefined,
          mobile: failed('phone') ? t('addCustomer.errors.mobileServer') : undefined,
          name: failed('name') ? t('addCustomer.errors.nameServer') : undefined,
        });
      } else {
        setSaveError(friendlyErrorMessage(error, 'addCustomer.saveFailed'));
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  const note = (
    <View style={styles.note}>
      <View style={styles.noteIcon}>
        <MessageIcon color={palette.teal} size={s(20)} />
      </View>
      <Text style={styles.noteText}>
        {t('addCustomer.smsNote')}
      </Text>
    </View>
  );

  if (step === 'choose') {
    return (
      <FormScreen
        onBack={navigation.goBack}
        subtitle={t('addCustomer.subtitle')}
        title={t('addCustomer.title')}
      >
        <View style={styles.options}>
          <OptionCard
            busy={isRequestingContacts}
            description={t('addCustomer.fromContactsHint')}
            disabled={isRequestingContacts}
            icon={<ContactBookIcon color={palette.teal} size={s(24)} />}
            iconBackground={palette.tealSoft}
            onPress={chooseFromContacts}
            title={t('addCustomer.fromContacts')}
          />
          <OptionCard
            description={t('addCustomer.manualHint')}
            disabled={isRequestingContacts}
            icon={<PencilIcon color={palette.accent} size={s(24)} />}
            iconBackground={palette.accentSoft}
            onPress={enterManually}
            title={t('addCustomer.manual')}
          />
        </View>

        {contactsBlocked ? (
          <View style={styles.issue}>
            <FormMessage message={t('addCustomer.contactsBlocked')} />
            <SecondaryButton label={t('common.openSettings')} onPress={() => Linking.openSettings()} />
          </View>
        ) : null}

        {note}
      </FormScreen>
    );
  }

  return (
    <FormScreen
      footer={
        <PrimaryButton
          disabled={!isValid || isSaving}
          label={isSaving ? t('addCustomer.saving') : t('addCustomer.save')}
          onPress={handleSave}
        />
      }
      onBack={() => setStep('choose')}
      subtitle={
        source === 'contacts' ? t('addCustomer.checkContact') : t('addCustomer.subtitle')
      }
      title={t('addCustomer.title')}
    >
      {info ? <FormMessage message={info} style={styles.info} tone="info" /> : null}

      <View style={styles.form}>
        <FormInput
          autoCapitalize="words"
          autoComplete="name"
          blurOnSubmit={false}
          error={serverErrors.name ?? (touched.name ? localNameError : undefined)}
          label={t('addCustomer.name')}
          maxLength={MAX_NAME + 10}
          onBlur={() => setTouched((previous) => ({ ...previous, name: true }))}
          onChangeText={(text) => {
            setName(text);
            setServerErrors((previous) => ({ ...previous, name: undefined }));
          }}
          onSubmitEditing={() => mobileRef.current?.focus()}
          placeholder={t('addCustomer.namePlaceholder')}
          returnKeyType="next"
          value={name}
        />
        <FormInput
          ref={mobileRef}
          autoComplete="tel"
          error={serverErrors.mobile ?? (touched.mobile ? localMobileError : undefined)}
          keyboardType="phone-pad"
          label={t('addCustomer.mobile')}
          onBlur={() => setTouched((previous) => ({ ...previous, mobile: true }))}
          onChangeText={onMobileChange}
          onSubmitEditing={() => emailRef.current?.focus()}
          placeholder={t('addCustomer.mobilePlaceholder')}
          prefix="+91"
          returnKeyType="next"
          textContentType="telephoneNumber"
          value={mobile}
        />
        <FormInput
          ref={emailRef}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          error={serverErrors.email ?? (touched.email ? localEmailError : undefined)}
          hint={t('addCustomer.emailHint')}
          keyboardType="email-address"
          label={t('addCustomer.email')}
          maxLength={MAX_EMAIL + 10}
          onBlur={() => setTouched((previous) => ({ ...previous, email: true }))}
          onChangeText={(text) => {
            setEmail(text);
            setServerErrors((previous) => ({ ...previous, email: undefined }));
          }}
          onSubmitEditing={handleSave}
          placeholder={t('addCustomer.emailPlaceholder')}
          returnKeyType="done"
          textContentType="emailAddress"
          value={email}
        />
      </View>

      {note}

      {duplicate ? (
        <View style={styles.issue}>
          <FormMessage message={t('addCustomer.exists', { name: duplicate.name })} />
          <SecondaryButton
            label={t('addCustomer.openExisting')}
            onPress={() => navigation.replace('Ledger', { customerId: duplicate.id })}
          />
        </View>
      ) : null}

      {saveError ? <FormMessage message={saveError} style={styles.info} /> : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    options: {
      gap: s(12),
      marginTop: s(28),
    },
    form: {
      gap: s(18),
      marginTop: s(28),
    },
    issue: {
      gap: s(12),
      marginTop: s(20),
    },
    info: {
      marginTop: s(20),
    },
    note: {
      alignItems: 'flex-start',
      backgroundColor: palette.tealSoft,
      borderRadius: 16,
      flexDirection: 'row',
      gap: s(10),
      marginTop: s(20),
      paddingHorizontal: s(16),
      paddingVertical: s(14),
    },
    noteIcon: {
      marginTop: 1,
    },
    noteText: {
      color: palette.smsText,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
  });
}

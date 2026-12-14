import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TextInputInstance } from 'react-native';

import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { reverseGeocode, saveShopAddress, type Coordinates } from '../api/shop';
import { useAuth } from '../auth';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { FormScreen } from '../components/FormScreen';
import { LocateIcon, PencilIcon } from '../components/icons';
import { OptionCard } from '../components/OptionCard';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { useToast } from '../components/Toast';
import type { ProfileStackParamList } from '../navigation';
import {
  formatAccuracy,
  geocodeErrorCode,
  getCurrentLocation,
  LocationError,
  type LocationErrorCode,
  type LocationFix,
} from '../services/location';
import { logLocation } from '../services/locationLog';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { containsHtml, formatAddress, PINCODE_PATTERN } from '../utils/address';
import { t } from '../i18n';

type Fields = { line1: string; line2: string; city: string; state: string; pincode: string };
type FieldName = keyof Fields;
type FieldErrors = Partial<Record<FieldName, string>>;

const ACCURACY_UNITS = {
  kilometers: (value: string) => t('location.kilometers', { value }),
  meters: (value: number) => t('location.meters', { value }),
};

/**
 * - profile: from Profile, with a back arrow.
 * - signup: right after a new shop was created; required, no back, no skip.
 * - onboarding: an existing shop without an address; can be skipped.
 */
export type AddressMode = 'profile' | 'signup' | 'onboarding';

const EMPTY_FIELDS: Fields = { city: '', line1: '', line2: '', pincode: '', state: '' };
const MAX_LENGTH: Record<FieldName, number> = { city: 60, line1: 120, line2: 120, pincode: 6, state: 60 };

/** Location problems shown on the first step (address lookup problems show on the form). */
type LocationIssue = Exclude<LocationErrorCode, 'geocode_failed' | 'network_error'>;

function validate(fields: Fields): FieldErrors {
  const errors: FieldErrors = {};
  const required: [FieldName, string][] = [
    ['line1', t('address.errors.line1')],
    ['city', t('address.errors.city')],
    ['state', t('address.errors.state')],
  ];
  for (const [name, message] of required) {
    if (!fields[name].trim()) errors[name] = message;
  }
  for (const name of Object.keys(fields) as FieldName[]) {
    const value = fields[name].trim();
    if (!errors[name] && value.length > MAX_LENGTH[name]) {
      errors[name] = t('address.errors.tooLong', { max: MAX_LENGTH[name] });
    } else if (!errors[name] && containsHtml(value)) {
      errors[name] = t('address.errors.html');
    }
  }
  if (!PINCODE_PATTERN.test(fields.pincode.trim())) {
    errors.pincode = t('address.errors.pincode');
  }
  return errors;
}

/**
 * Marks the fields the backend rejected ("pincode must be ..."). Only the field
 * name is used; the (English) server text is never shown.
 */
function serverFieldErrors(messages: string[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const message of messages) {
    const field = (Object.keys(EMPTY_FIELDS) as FieldName[]).find((name) =>
      message.startsWith(`${name} `),
    );
    if (field && !errors[field]) errors[field] = t(`address.errors.${field}`);
  }
  return errors;
}

type Props = NativeStackScreenProps<ProfileStackParamList, 'ShopAddress'>;

/** Profile > Shop address. */
export function ShopAddressScreen({ navigation }: Props) {
  return <ShopAddressFlow mode="profile" onBack={navigation.goBack} onSaved={navigation.goBack} />;
}

/**
 * Shown by the navigator instead of the app while the shop has no address.
 * Saving (or "Skip for now") updates shop/session state and the navigator
 * moves on to Home by itself.
 */
export function AddressSetupScreen() {
  const { isNewSignup, skipAddress } = useAuth();
  return isNewSignup ? (
    <ShopAddressFlow mode="signup" />
  ) : (
    <ShopAddressFlow mode="onboarding" onSkip={skipAddress} />
  );
}

export function ShopAddressFlow({
  mode,
  onBack,
  onSaved,
  onSkip,
}: {
  mode: AddressMode;
  onBack?: () => void;
  onSaved?: () => void;
  onSkip?: () => void;
}) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { shop, setShop } = useShop();
  const { showToast } = useToast();
  const isSetup = mode !== 'profile';

  const [step, setStep] = useState<'choose' | 'form'>('choose');
  const [source, setSource] = useState<'gps' | 'manual'>('manual');
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [locationIssue, setLocationIssue] = useState<LocationIssue | null>(null);
  const [lookupIssue, setLookupIssue] = useState<'geocode_failed' | 'network_error' | null>(null);
  const [fields, setFields] = useState<Fields>(EMPTY_FIELDS);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isMounted = useRef(true);

  const inputRefs = {
    city: useRef<TextInputInstance>(null),
    line2: useRef<TextInputInstance>(null),
    pincode: useRef<TextInputInstance>(null),
    state: useRef<TextInputInstance>(null),
  };

  useEffect(
    () => () => {
      isMounted.current = false;
    },
    [],
  );

  // On the form step, Android back returns to the two options instead of leaving.
  // This screen never pushes another screen, so "mounted" means "focused".
  useEffect(() => {
    if (step !== 'form') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep('choose');
      return true;
    });
    return () => subscription.remove();
  }, [step]);

  function openForm(nextSource: 'gps' | 'manual', initial: Fields) {
    setSource(nextSource);
    setFields(initial);
    setErrors({});
    setFormError('');
    setStep('form');
  }

  function startManual() {
    setLocationIssue(null);
    setLookupIssue(null);
    setFix(null);
    const saved = shop?.address;
    openForm(
      'manual',
      saved
        ? {
            city: saved.city,
            line1: saved.line1,
            line2: saved.line2 ?? '',
            pincode: saved.pincode,
            state: saved.state,
          }
        : EMPTY_FIELDS,
    );
  }

  /** Looks up the address for a fix. Returns the suggestion, or null if it failed. */
  async function lookUp(coords: Coordinates): Promise<Fields | null> {
    setIsLookingUp(true);
    try {
      const found = await reverseGeocode(coords);
      if (isMounted.current) setLookupIssue(null);
      return {
        city: found.city,
        line1: found.line1,
        line2: found.area,
        pincode: found.pincode,
        state: found.state,
      };
    } catch (error) {
      const code = geocodeErrorCode(error);
      logLocation('geocode_error', { code });
      if (isMounted.current) setLookupIssue(code);
      return null;
    } finally {
      if (isMounted.current) setIsLookingUp(false);
    }
  }

  async function startCurrentLocation() {
    setLocationIssue(null);
    setLookupIssue(null);
    setIsLocating(true);

    let found: LocationFix;
    try {
      found = await getCurrentLocation();
    } catch (error) {
      if (isMounted.current) {
        const code = error instanceof LocationError ? error.code : 'timeout';
        setLocationIssue(code === 'geocode_failed' || code === 'network_error' ? 'timeout' : code);
        setIsLocating(false);
      }
      return;
    }

    const suggestion = await lookUp(found.coords);
    if (!isMounted.current) return;
    setFix(found);
    setIsLocating(false);
    openForm('gps', suggestion ?? EMPTY_FIELDS);
  }

  /** "Try again" for a failed address lookup: same position, fields only filled if still empty. */
  async function retryLookup() {
    if (!fix) return;
    const suggestion = await lookUp(fix.coords);
    if (!suggestion || !isMounted.current) return;
    setFields((previous) => {
      const isEmpty = Object.values(previous).every((value) => !value.trim());
      return isEmpty ? suggestion : previous;
    });
  }

  function updateField(name: FieldName, value: string) {
    setFields((previous) => ({ ...previous, [name]: value }));
    if (errors[name]) setErrors((previous) => ({ ...previous, [name]: undefined }));
  }

  async function handleSave() {
    const fieldErrors = validate(fields);
    setErrors(fieldErrors);
    setFormError('');
    if (Object.keys(fieldErrors).length > 0) return;

    setIsSaving(true);
    try {
      const line2 = fields.line2.trim();
      const updated = await saveShopAddress({
        city: fields.city.trim(),
        line1: fields.line1.trim(),
        ...(line2 ? { line2 } : {}),
        pincode: fields.pincode.trim(),
        source,
        state: fields.state.trim(),
        ...(source === 'gps' && fix ? { location: fix.coords } : {}),
      });
      showToast(t('address.saved'));
      // In setup mode this swaps the navigator to Home and unmounts this screen.
      setShop(updated);
      onSaved?.();
    } catch (error) {
      const { status, messages } = parseApiError(error);
      const mapped = status === 400 ? serverFieldErrors(messages) : {};
      if (Object.keys(mapped).length > 0) {
        setErrors(mapped);
      } else {
        setFormError(friendlyErrorMessage(error, 'address.saveFailed'));
      }
    } finally {
      if (isMounted.current) setIsSaving(false);
    }
  }

  const title = isSetup ? t('address.onboardingTitle') : t('address.title');
  const eyebrow =
    mode === 'signup' ? t('address.signupProgress') : mode === 'onboarding' ? t('address.onboardingProgress') : undefined;

  if (step === 'choose') {
    const current = shop?.address ? formatAddress(shop.address) : shop?.legacyAddress;
    const subtitle = isSetup
      ? t('address.onboardingSubtitle')
      : current
        ? t('address.current', { address: current })
        : t('address.addPrompt');

    return (
      <FormScreen
        eyebrow={eyebrow}
        footer={
          onSkip ? (
            <Pressable
              accessibilityLabel={t('address.skip')}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onSkip}
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
            >
              <Text style={styles.skipText}>{t('address.skip')}</Text>
            </Pressable>
          ) : undefined
        }
        onBack={onBack}
        relaxedSubtitle
        subtitle={subtitle}
        title={title}
      >
        <View style={styles.options}>
          <OptionCard
            busy={isLocating}
            description={isLocating ? t('location.finding') : t('address.useLocationHint')}
            disabled={isLocating}
            icon={<LocateIcon color={palette.teal} size={s(24)} />}
            iconBackground={palette.tealSoft}
            onPress={startCurrentLocation}
            title={t('address.useLocation')}
          />
          <OptionCard
            description={t('address.manualHint')}
            disabled={isLocating}
            icon={<PencilIcon color={palette.accent} size={s(24)} />}
            iconBackground={palette.accentSoft}
            onPress={startManual}
            title={t('address.manual')}
          />
        </View>

        {locationIssue ? (
          <LocationIssueActions
            issue={locationIssue}
            onEnterManually={startManual}
            onRetry={startCurrentLocation}
            s={s}
          />
        ) : null}
      </FormScreen>
    );
  }

  return (
    <FormScreen
      eyebrow={eyebrow}
      footer={
        <PrimaryButton
          accessibilityLabel={t('address.save')}
          disabled={isSaving}
          label={isSaving ? t('address.saving') : t('address.save')}
          onPress={handleSave}
        />
      }
      onBack={() => setStep('choose')}
      subtitle={source === 'gps' ? t('address.fromLocation') : t('address.typeAddress')}
      title={title}
    >
      {source === 'gps' && fix ? (
        <View style={styles.notes}>
          <FormMessage
            message={t('location.found', { accuracy: formatAccuracy(fix.accuracyM, ACCURACY_UNITS) })}
            tone="info"
          />
          {fix.approximate ? <FormMessage message={t('location.approximate')} tone="info" /> : null}
          {lookupIssue ? (
            <>
              <FormMessage message={t(`location.errors.${lookupIssue}`)} />
              <SecondaryButton
                accessibilityLabel={t('common.tryAgain')}
                disabled={isLookingUp}
                label={t('common.tryAgain')}
                onPress={retryLookup}
              />
            </>
          ) : (
            <FormMessage message={t('location.filledIn')} tone="info" />
          )}
        </View>
      ) : null}

      <View style={styles.form}>
        <FormInput
          autoCapitalize="words"
          blurOnSubmit={false}
          error={errors.line1}
          label={t('address.fields.line1')}
          onChangeText={(value) => updateField('line1', value)}
          onSubmitEditing={() => inputRefs.line2.current?.focus()}
          placeholder={t('address.fields.line1Placeholder')}
          returnKeyType="next"
          value={fields.line1}
        />
        <FormInput
          ref={inputRefs.line2}
          autoCapitalize="words"
          blurOnSubmit={false}
          error={errors.line2}
          label={t('address.fields.line2')}
          onChangeText={(value) => updateField('line2', value)}
          onSubmitEditing={() => inputRefs.city.current?.focus()}
          placeholder={t('address.fields.line2Placeholder')}
          returnKeyType="next"
          value={fields.line2}
        />
        <FormInput
          ref={inputRefs.city}
          autoCapitalize="words"
          blurOnSubmit={false}
          error={errors.city}
          label={t('address.fields.city')}
          onChangeText={(value) => updateField('city', value)}
          onSubmitEditing={() => inputRefs.state.current?.focus()}
          placeholder={t('address.fields.cityPlaceholder')}
          returnKeyType="next"
          value={fields.city}
        />
        <FormInput
          ref={inputRefs.state}
          autoCapitalize="words"
          blurOnSubmit={false}
          error={errors.state}
          label={t('address.fields.state')}
          onChangeText={(value) => updateField('state', value)}
          onSubmitEditing={() => inputRefs.pincode.current?.focus()}
          placeholder={t('address.fields.statePlaceholder')}
          returnKeyType="next"
          value={fields.state}
        />
        <FormInput
          ref={inputRefs.pincode}
          error={errors.pincode}
          keyboardType="number-pad"
          label={t('address.fields.pincode')}
          maxLength={6}
          onChangeText={(value) => updateField('pincode', value.replace(/\D/g, ''))}
          onSubmitEditing={handleSave}
          placeholder={t('address.fields.pincodePlaceholder')}
          returnKeyType="done"
          value={fields.pincode}
        />
      </View>

      {formError ? <FormMessage message={formError} style={styles.message} /> : null}
    </FormScreen>
  );
}

/** The message for a location problem plus what the owner can do about it. */
function LocationIssueActions({
  issue,
  onRetry,
  onEnterManually,
  s,
}: {
  issue: LocationIssue;
  onRetry: () => void;
  onEnterManually: () => void;
  s: Scale;
}) {
  const styles = createStyles(s);
  const actions: { label: string; onPress: () => void }[] = [];

  if (issue === 'permission_blocked' || (issue === 'gps_off' && Platform.OS === 'ios')) {
    actions.push({ label: t('common.openSettings'), onPress: () => Linking.openSettings() });
  } else if (issue === 'gps_off') {
    // Shows the "Turn on location" dialog again.
    actions.push({ label: t('location.turnOnLocation'), onPress: onRetry });
  } else {
    actions.push({ label: t('common.tryAgain'), onPress: onRetry });
  }
  actions.push({ label: t('common.enterManually'), onPress: onEnterManually });

  return (
    <View style={styles.issue}>
      <FormMessage message={t(`location.errors.${issue}`)} />
      {actions.map((action) => (
        <SecondaryButton
          key={action.label}
          accessibilityLabel={action.label}
          label={action.label}
          onPress={action.onPress}
        />
      ))}
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    // Design board .card stack: 12 apart, right under the .pp subtitle.
    options: {
      gap: s(12),
    },
    issue: {
      gap: s(10),
      marginTop: s(12),
    },
    notes: {
      gap: s(10),
      marginBottom: s(14),
    },
    // Design board .f fields: 12 apart.
    form: {
      gap: s(12),
    },
    message: {
      marginTop: s(12),
    },
    skip: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: s(48),
    },
    skipText: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    pressed: {
      opacity: 0.7,
    },
  });
}

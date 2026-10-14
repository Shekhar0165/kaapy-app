import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { updateShopSettings, type ShopSettings } from '../api/shop';
import { BackButton } from '../components/BackButton';
import { CheckIcon, ChevronRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { useToast } from '../components/Toast';
import appInfo from '../config/appInfo.json';
import { ABOUT_LINKS } from '../config/links';
import { useLanguage } from '../i18n/useLanguage';
import type { ProfileStackParamList } from '../navigation';
import { askStep, isStepGranted, stepsForPlatform, type PermissionStepId } from '../services/permissions';
import { getSimInventory, loadSavedSim, saveSim, simLabel, type ActiveSim } from '../services/simChoice';
import { sendTestSms } from '../services/smsNotifier';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette, radius } from '../theme/theme';
import { setTextSize, TEXT_SIZES, useTextSize, type TextSize } from '../theme/textSize';
import { useScale, type Scale } from '../theme/useScale';
import { isValidIndianMobile } from '../utils/phone';

type Props = NativeStackScreenProps<ProfileStackParamList, 'Settings'>;

const DEFAULT_SETTINGS: ShopSettings = {
  emailFallback: true,
  includeNote: true,
  messageLanguage: 'en',
  notifyCustomers: true,
};
const TEST_COOLDOWN_MS = 30000;
// Remembered for the app session so leaving and reopening Settings can't skip the wait.
let lastTestAt = 0;

/** Test hook. */
export function resetTestSmsCooldownForTests(): void {
  lastTestAt = 0;
}

type SimState =
  | { kind: 'loading' }
  | { kind: 'needsPermission'; blocked: boolean }
  | { kind: 'none' }
  | { kind: 'sims'; sims: ActiveSim[]; selectedId: number | null };

type TestResult = { key: string; code?: number; tone: 'ok' | 'problem' };

function testResultKey(result: string): string {
  switch (result) {
    case 'sent':
      return 'settings.test.sent';
    case 'no_sim':
    case 'sim_not_ready':
      return 'settings.test.noSim';
    case 'permission_denied':
      return 'settings.test.permission';
    case 'no_service':
    case 'radio_off':
      return 'settings.test.noSignal';
    default:
      return 'settings.test.failed';
  }
}

/** Re-runs `check` when the screen comes back into view or the app returns from the background. */
function useRecheck(navigation: Props['navigation'], check: () => void) {
  const latest = useRef(check);
  latest.current = check;
  useEffect(() => navigation.addListener('focus', () => latest.current()), [navigation]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') latest.current();
    });
    return () => subscription.remove();
  }, []);
}

export function SettingsScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { shop, setShop } = useShop();
  const { showToast } = useToast();
  const textSize = useTextSize();
  const settings = { ...DEFAULT_SETTINGS, ...(shop?.settings ?? {}) };
  const isAndroid = Platform.OS === 'android';

  // --- Message settings (saved on the server, read there when an entry is saved)
  async function changeSetting(update: Partial<ShopSettings>) {
    if (!shop) return;
    const previous = shop;
    setShop({ ...shop, settings: { ...settings, ...update } });
    try {
      setShop(await updateShopSettings(update));
    } catch {
      setShop(previous);
      showToast(t('settings.saveFailed'));
    }
  }

  // --- SMS SIM
  const [sim, setSim] = useState<SimState>({ kind: 'loading' });
  const loadSims = useCallback(async () => {
    if (!isAndroid) return;
    if (!(await isStepGranted('phone'))) {
      setSim((current) => ({ blocked: current.kind === 'needsPermission' && current.blocked, kind: 'needsPermission' }));
      return;
    }
    const [inventory, saved] = await Promise.all([getSimInventory(), loadSavedSim()]);
    if (!inventory.canList) {
      setSim({ blocked: false, kind: 'needsPermission' });
    } else if (inventory.sims.length === 0) {
      setSim({ kind: 'none' });
    } else {
      const stillActive = inventory.sims.find((item) => item.subscriptionId === saved?.subscriptionId);
      setSim({ kind: 'sims', selectedId: stillActive?.subscriptionId ?? null, sims: inventory.sims });
    }
  }, [isAndroid]);

  async function allowPhoneState() {
    const result = await askStep('phone');
    if (result === 'not_shown') setSim({ blocked: true, kind: 'needsPermission' });
    await loadSims();
  }

  async function chooseSim(chosen: ActiveSim) {
    await saveSim(chosen);
    setSim((current) => (current.kind === 'sims' ? { ...current, selectedId: chosen.subscriptionId } : current));
  }

  // --- Permissions
  const steps = stepsForPlatform();
  const [granted, setGranted] = useState<Partial<Record<PermissionStepId, boolean>>>({});
  const [blocked, setBlocked] = useState<Partial<Record<PermissionStepId, boolean>>>({});
  const checkPermissions = useCallback(async () => {
    const results = await Promise.all(steps.map((step) => isStepGranted(step)));
    setGranted(Object.fromEntries(steps.map((step, index) => [step, results[index]])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- steps depends only on the platform
  }, []);

  async function allow(step: PermissionStepId) {
    const result = await askStep(step);
    if (result === 'not_shown') setBlocked((current) => ({ ...current, [step]: true }));
    await checkPermissions();
    if (step === 'phone') await loadSims();
  }

  const recheck = useCallback(() => {
    checkPermissions();
    loadSims();
  }, [checkPermissions, loadSims]);
  useEffect(() => {
    recheck();
  }, [recheck]);
  useRecheck(navigation, recheck);

  // --- Test SMS
  const [testNumber, setTestNumber] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  async function sendTest() {
    const wait = Math.ceil((lastTestAt + TEST_COOLDOWN_MS - Date.now()) / 1000);
    if (wait > 0) {
      setTestResult({ key: 'settings.test.wait', code: wait, tone: 'problem' });
      return;
    }
    if (!isValidIndianMobile(testNumber)) {
      setTestResult({ key: 'settings.test.badNumber', tone: 'problem' });
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      if (!(await isStepGranted('sms')) && (await askStep('sms')) !== 'granted') {
        setTestResult({ key: 'settings.test.permission', tone: 'problem' });
        return;
      }
      lastTestAt = Date.now();
      const outcome = await sendTestSms(`+91${testNumber}`, t('settings.test.message'));
      setTestResult({
        code: outcome.result === 'sent' ? undefined : outcome.errorCode,
        key: testResultKey(outcome.result),
        tone: outcome.result === 'sent' ? 'ok' : 'problem',
      });
    } finally {
      setIsTesting(false);
    }
  }

  const permissionTitle: Record<PermissionStepId, string> = {
    contacts: t('settings.permissions.contacts'),
    location: t('settings.permissions.location'),
    phone: t('settings.permissions.phone'),
    sms: t('settings.permissions.sms'),
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackButton onPress={navigation.goBack} />
        <Text accessibilityRole="header" style={styles.title}>
          {t('settings.title')}
        </Text>

        {/* 1. Messages to customers */}
        <SectionLabel style={styles.sectionLabel}>{t('settings.messages.title')}</SectionLabel>
        <View style={styles.card}>
          <SwitchRow
            label={t('settings.messages.notify')}
            onChange={(value) => changeSetting({ notifyCustomers: value })}
            s={s}
            value={settings.notifyCustomers}
          />

          {isAndroid ? (
            <View style={[styles.block, styles.divider]}>
              <Text style={styles.rowTitle}>{t('settings.sim.title')}</Text>
              {sim.kind === 'loading' ? (
                <ActivityIndicator color={palette.accent} style={styles.inlineSpinner} />
              ) : sim.kind === 'needsPermission' ? (
                <>
                  <Text style={styles.muted}>{t('permissions.phone.why')}</Text>
                  {sim.blocked ? (
                    <SecondaryButton label={t('common.openSettings')} onPress={() => Linking.openSettings()} style={styles.inlineButton} />
                  ) : (
                    <SecondaryButton label={t('common.allow')} onPress={allowPhoneState} style={styles.inlineButton} />
                  )}
                </>
              ) : sim.kind === 'none' ? (
                <Text style={styles.muted}>{t('settings.sim.none')}</Text>
              ) : sim.sims.length === 1 ? (
                <Text style={styles.value}>{t('settings.sim.single', { sim: simLabel(sim.sims[0]) })}</Text>
              ) : (
                <View accessibilityRole="radiogroup" style={styles.choices}>
                  {sim.sims.map((item) => (
                    <ChoiceRow
                      key={item.subscriptionId}
                      label={simLabel(item)}
                      onPress={() => chooseSim(item)}
                      s={s}
                      selected={item.subscriptionId === sim.selectedId}
                    />
                  ))}
                  {sim.selectedId === null ? <Text style={styles.muted}>{t('settings.sim.notChosen')}</Text> : null}
                </View>
              )}
            </View>
          ) : null}

          <SwitchRow
            divider
            label={t('settings.messages.emailFallback')}
            onChange={(value) => changeSetting({ emailFallback: value })}
            s={s}
            value={settings.emailFallback}
          />
          <SwitchRow
            divider
            label={t('settings.messages.includeNote')}
            onChange={(value) => changeSetting({ includeNote: value })}
            s={s}
            value={settings.includeNote}
          />

          <View style={[styles.block, styles.divider]}>
            <Text style={styles.rowTitle}>{t('settings.messageLanguage.title')}</Text>
            <View accessibilityRole="radiogroup" style={styles.choices}>
              <ChoiceRow
                hint={t('settings.messageLanguage.cheapest')}
                label={t('settings.messageLanguage.english')}
                onPress={() => changeSetting({ messageLanguage: 'en' })}
                s={s}
                selected={settings.messageLanguage === 'en'}
              />
              <ChoiceRow
                label={t('settings.messageLanguage.app', { language: language.nativeName })}
                onPress={() => changeSetting({ messageLanguage: 'app' })}
                s={s}
                selected={settings.messageLanguage === 'app'}
              />
            </View>
            <Text style={styles.muted}>{t('settings.messageLanguage.note')}</Text>
          </View>

          {isAndroid ? (
            <View style={[styles.block, styles.divider]}>
              <Text style={styles.rowTitle}>{t('settings.test.title')}</Text>
              <Text style={styles.muted}>{t('settings.test.hint')}</Text>
              <View style={styles.testRow}>
                <Text style={styles.prefix}>+91</Text>
                <TextInput
                  accessibilityLabel={t('settings.test.numberLabel')}
                  keyboardType="phone-pad"
                  maxLength={10}
                  onChangeText={(text) => setTestNumber(text.replace(/\D/g, ''))}
                  placeholder={t('addCustomer.mobilePlaceholder')}
                  placeholderTextColor={palette.placeholder}
                  style={styles.testInput}
                  value={testNumber}
                />
              </View>
              <PrimaryButton
                disabled={isTesting}
                label={isTesting ? t('settings.test.sending') : t('settings.test.send')}
                onPress={sendTest}
                style={styles.inlineButton}
              />
              {testResult ? (
                <View accessibilityLiveRegion="polite" style={styles.testResult}>
                  <Text style={[styles.testResultText, testResult.tone === 'ok' ? styles.ok : styles.problem]}>
                    {t(testResult.key, { count: testResult.code })}
                  </Text>
                  {testResult.code !== undefined && testResult.key !== 'settings.test.wait' ? (
                    <Text style={styles.code}>{t('settings.test.code', { code: testResult.code })}</Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* 2. App */}
        <SectionLabel style={styles.sectionLabel}>{t('settings.app.title')}</SectionLabel>
        <View style={styles.card}>
          <LinkRow
            label={t('settings.app.language')}
            onPress={() => navigation.navigate('SettingsLanguage')}
            s={s}
            value={language.nativeName}
          />
          <View style={[styles.block, styles.divider]}>
            <Text style={styles.rowTitle}>{t('settings.app.textSize')}</Text>
            <View accessibilityRole="radiogroup" style={styles.segments}>
              {TEXT_SIZES.map(({ value }) => {
                const isActive = value === textSize;
                return (
                  <Pressable
                    key={value}
                    accessibilityLabel={t(`settings.app.size.${value}`)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isActive, selected: isActive }}
                    onPress={() => setTextSize(value as TextSize)}
                    style={[styles.segment, isActive && styles.segmentActive]}
                  >
                    <Text
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      style={[styles.segmentLabel, isActive && styles.segmentLabelActive]}
                    >
                      {t(`settings.app.size.${value}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.sample}>{t('settings.app.sample')}</Text>
          </View>
        </View>

        {/* 3. Permissions */}
        <SectionLabel style={styles.sectionLabel}>{t('settings.permissions.title')}</SectionLabel>
        <View style={styles.card}>
          {steps.map((step, index) => {
            const isAllowed = granted[step] === true;
            return (
              <View key={step} style={[styles.block, index > 0 && styles.divider]}>
                <View style={styles.permissionHeader}>
                  <Text style={[styles.rowTitle, styles.flex]}>{permissionTitle[step]}</Text>
                  <Text style={[styles.status, isAllowed ? styles.ok : styles.mutedStatus]}>
                    {isAllowed ? t('permissions.allowed') : t('permissions.notAllowed')}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  {step === 'contacts' && Platform.OS === 'ios' ? t('permissions.contacts.whyIos') : t(`permissions.${step}.why`)}
                </Text>
                {isAllowed ? null : blocked[step] ? (
                  <SecondaryButton label={t('common.openSettings')} onPress={() => Linking.openSettings()} style={styles.inlineButton} />
                ) : (
                  <SecondaryButton
                    accessibilityLabel={t('permissions.allowFor', { title: permissionTitle[step] })}
                    label={t('common.allow')}
                    onPress={() => allow(step)}
                    style={styles.inlineButton}
                  />
                )}
              </View>
            );
          })}
        </View>

        {/* 4. About */}
        <SectionLabel style={styles.sectionLabel}>{t('settings.about.title')}</SectionLabel>
        <View style={styles.card}>
          <View style={styles.block}>
            <Text style={styles.rowTitle}>{t('settings.about.version')}</Text>
            <Text style={styles.value}>{t('settings.about.versionValue', { build: appInfo.build, version: appInfo.version })}</Text>
          </View>
          <LinkRow divider label={t('settings.about.licenses')} onPress={() => navigation.navigate('Licenses')} s={s} />
          {ABOUT_LINKS.privacyPolicyUrl ? (
            <LinkRow divider label={t('settings.about.privacy')} onPress={() => Linking.openURL(ABOUT_LINKS.privacyPolicyUrl)} s={s} />
          ) : null}
          {ABOUT_LINKS.sourceCodeUrl ? (
            <LinkRow divider label={t('settings.about.source')} onPress={() => Linking.openURL(ABOUT_LINKS.sourceCodeUrl)} s={s} />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SwitchRow({
  label,
  value,
  onChange,
  divider,
  s,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  divider?: boolean;
  s: Scale;
}) {
  const styles = createStyles(s);
  return (
    <View style={[styles.switchRow, divider && styles.divider]}>
      <Text style={[styles.switchLabel, styles.flex]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        accessibilityRole="switch"
        accessibilityState={{ checked: value }}
        onValueChange={onChange}
        thumbColor={palette.surface}
        trackColor={{ false: palette.border, true: palette.accent }}
        value={value}
      />
    </View>
  );
}

function ChoiceRow({
  label,
  hint,
  selected,
  onPress,
  s,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
  s: Scale;
}) {
  const styles = createStyles(s);
  return (
    <Pressable
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.choiceSelected, pressed && styles.pressed]}
    >
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <CheckIcon color={palette.onAccent} size={s(12)} strokeWidth={3} /> : null}
      </View>
      <View style={styles.flex}>
        <Text style={styles.choiceLabel}>{label}</Text>
        {hint ? <Text style={styles.choiceHint}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

function LinkRow({
  label,
  value,
  onPress,
  divider,
  s,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  divider?: boolean;
  s: Scale;
}): ReactNode {
  const styles = createStyles(s);
  return (
    <Pressable
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.linkRow, divider && styles.divider, pressed && styles.pressed]}
    >
      <Text style={[styles.switchLabel, styles.flex]}>{label}</Text>
      {value ? <Text style={styles.linkValue}>{value}</Text> : null}
      <ChevronRightIcon color={palette.muted} size={s(20)} />
    </Pressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { paddingBottom: s(40), paddingHorizontal: s(20), paddingTop: s(16) },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(28),
      lineHeight: s.line(36),
      marginTop: s(8),
    },
    sectionLabel: { marginBottom: s(8), marginTop: s(28) },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      paddingHorizontal: s(16),
    },
    divider: { borderTopColor: palette.border, borderTopWidth: 1 },
    flex: { flex: 1 },
    pressed: { opacity: 0.7 },
    block: { gap: s(8), paddingVertical: s(14) },
    switchRow: { alignItems: 'center', flexDirection: 'row', gap: s(12), minHeight: s(60), paddingVertical: s(10) },
    switchLabel: { color: palette.text, ...fonts.semiBold, fontSize: s.font(16), lineHeight: s.line(22) },
    linkRow: { alignItems: 'center', flexDirection: 'row', gap: s(10), minHeight: s(56), paddingVertical: s(10) },
    linkValue: { color: palette.muted, ...fonts.medium, flexShrink: 1, fontSize: s.font(15) },
    rowTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(16), lineHeight: s.line(22) },
    value: { color: palette.text, ...fonts.regular, fontSize: s.font(15), lineHeight: s.line(21) },
    muted: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(20) },
    inlineSpinner: { alignSelf: 'flex-start' },
    inlineButton: { marginTop: s(4) },
    choices: { gap: s(8) },
    choice: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(12),
      minHeight: s(52),
      paddingHorizontal: s(14),
      paddingVertical: s(10),
    },
    choiceSelected: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    radio: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: s(11),
      borderWidth: 2,
      height: s(22),
      justifyContent: 'center',
      width: s(22),
    },
    radioSelected: { backgroundColor: palette.accent, borderColor: palette.accent },
    choiceLabel: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(21) },
    choiceHint: { color: palette.teal, ...fonts.medium, fontSize: s.font(13), lineHeight: s.line(18) },
    testRow: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(8),
      minHeight: s(52),
      paddingHorizontal: s(14),
    },
    prefix: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(16) },
    testInput: { color: palette.text, flex: 1, ...fonts.medium, fontSize: s.font(16), minHeight: s(48), padding: 0 },
    testResult: { gap: s(2) },
    testResultText: { ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(21) },
    ok: { color: palette.teal },
    problem: { color: palette.accent },
    code: { color: palette.muted, ...fonts.regular, fontSize: s.font(12) },
    segments: { flexDirection: 'row', gap: s(8) },
    segment: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1.5,
      flex: 1,
      justifyContent: 'center',
      minHeight: s(48),
      paddingHorizontal: s(6),
    },
    segmentActive: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    segmentLabel: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(14) },
    segmentLabelActive: { color: palette.accent },
    sample: { color: palette.text, ...fonts.regular, fontSize: s.font(16), lineHeight: s.line(24) },
    permissionHeader: { alignItems: 'center', flexDirection: 'row', gap: s(8) },
    status: { ...fonts.bold, fontSize: s.font(13) },
    mutedStatus: { color: palette.muted },
  });
}

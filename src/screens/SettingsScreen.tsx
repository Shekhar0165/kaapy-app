import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { updateShopSettings, type ShopSettings } from '../api/shop';
import { CheckIcon, ChevronRightIcon, QrCodeIcon } from '../components/icons';
import { ScreenHeader } from '../components/ScreenHeader';
import { SecondaryButton } from '../components/SecondaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { useToast } from '../components/Toast';
import appInfo from '../config/appInfo.json';
import { ABOUT_LINKS } from '../config/links';
import { useLanguage } from '../i18n/useLanguage';
import type { ProfileStackParamList } from '../navigation';
import { askStep, isStepGranted, stepsForPlatform, type PermissionStepId } from '../services/permissions';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette, radius } from '../theme/theme';
import { setTextSize, TEXT_SIZES, useTextSize, type TextSize } from '../theme/textSize';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<ProfileStackParamList, 'Settings'>;

const DEFAULT_SETTINGS: ShopSettings = {
  emailFallback: true,
  includeNote: true,
  messageLanguage: 'en',
  notifyCustomers: true,
};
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
  }

  const recheck = useCallback(() => {
    checkPermissions();
  }, [checkPermissions]);
  useEffect(() => {
    recheck();
  }, [recheck]);
  useRecheck(navigation, recheck);

  const permissionTitle: Record<PermissionStepId, string> = {
    location: t('settings.permissions.location'),
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/*
          The design's bar: back + title, with the Show QR pill on the right. The pill comes
          first in the tree (row-reverse) so it is still read before the title, as before.
        */}
        <View style={styles.topBar}>
          {/* Customers scan this to ask for a khata. */}
          <Pressable
            accessibilityHint={t('settings.showQrHint')}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => navigation.navigate('ShopQr')}
            style={({ pressed }) => [styles.qrButton, pressed && styles.qrButtonPressed]}
          >
            <QrCodeIcon color={palette.onGold} size={s(16)} />
            <Text style={styles.qrButtonText}>{t('settings.showQr')}</Text>
          </Pressable>
          <View style={styles.flex}>
            <ScreenHeader onBack={navigation.goBack} title={t('settings.title')} />
          </View>
        </View>

        {/* 1. Messages to customers */}
        <SectionLabel style={styles.sectionLabel}>{t('settings.messages.title')}</SectionLabel>
        <View>
          <SwitchRow
            label={t('settings.messages.notifyEmail')}
            onChange={(value) => changeSetting({ notifyCustomers: value })}
            s={s}
            value={settings.notifyCustomers}
          />
          <SwitchRow
            label={t('settings.messages.includeNote')}
            onChange={(value) => changeSetting({ includeNote: value })}
            s={s}
            value={settings.includeNote}
          />

          <View style={styles.block}>
            <Text style={styles.rowTitle}>{t('settings.messageLanguage.title')}</Text>
            <View accessibilityRole="radiogroup" style={styles.choices}>
              <ChoiceRow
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
          </View>
        </View>

        {/* 2. App */}
        <SectionLabel style={styles.sectionLabel}>{t('settings.app.title')}</SectionLabel>
        <View>
          <LinkRow
            label={t('settings.app.language')}
            onPress={() => navigation.navigate('SettingsLanguage')}
            s={s}
            value={language.nativeName}
          />
          <View style={styles.block}>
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
        <View>
          {steps.map((step) => {
            const isAllowed = granted[step] === true;
            return (
              <View key={step} style={styles.block}>
                <View style={styles.permissionHeader}>
                  <Text style={[styles.rowTitle, styles.flex]}>{permissionTitle[step]}</Text>
                  <Text style={[styles.status, isAllowed ? styles.ok : styles.mutedStatus]}>
                    {isAllowed ? t('permissions.allowed') : t('permissions.notAllowed')}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  {t(`permissions.${step}.why`)}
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
        <View>
          <View style={styles.block}>
            <Text style={styles.rowTitle}>{t('settings.about.version')}</Text>
            <Text style={styles.value}>{t('settings.about.versionValue', { build: appInfo.build, version: appInfo.version })}</Text>
          </View>
          <LinkRow label={t('settings.about.licenses')} onPress={() => navigation.navigate('Licenses')} s={s} />
          {ABOUT_LINKS.privacyPolicyUrl ? (
            <LinkRow label={t('settings.about.privacy')} onPress={() => Linking.openURL(ABOUT_LINKS.privacyPolicyUrl)} s={s} />
          ) : null}
          {ABOUT_LINKS.sourceCodeUrl ? (
            <LinkRow label={t('settings.about.source')} onPress={() => Linking.openURL(ABOUT_LINKS.sourceCodeUrl)} s={s} />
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
  s,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  s: Scale;
}) {
  const styles = createStyles(s);
  return (
    <View style={styles.switchRow}>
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
        <Text style={[styles.choiceLabel, selected && styles.choiceLabelSelected]}>{label}</Text>
        {hint ? <Text style={styles.choiceHint}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

function LinkRow({
  label,
  value,
  onPress,
  s,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  s: Scale;
}): ReactNode {
  const styles = createStyles(s);
  return (
    <Pressable
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
    >
      <Text style={[styles.switchLabel, styles.flex]}>{label}</Text>
      {value ? <Text style={styles.linkValue}>{value}</Text> : null}
      <ChevronRightIcon color={palette.muted} size={s(20)} />
    </Pressable>
  );
}

function createStyles(s: Scale) {
  // Design board .tg: every row 14 tall padding with a bottom border, no cards.
  const tg = { borderBottomColor: palette.border, borderBottomWidth: 1, paddingVertical: s(14) };
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { paddingBottom: s(40), paddingHorizontal: s(20), paddingTop: s(4) },
    topBar: { alignItems: 'center', flexDirection: 'row-reverse', gap: s(10) },
    qrButton: {
      alignItems: 'center',
      backgroundColor: palette.gold,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(6),
      // The bar has 8 above and 12 below its row: lift the pill to the row's middle.
      marginBottom: s(4),
      paddingHorizontal: s(14),
      paddingVertical: s(8),
    },
    qrButtonPressed: { opacity: 0.8 },
    qrButtonText: { color: palette.onGold, ...fonts.semiBold, fontSize: s.font(13) },
    // Design board .dh: small bold muted heading above each group.
    sectionLabel: { fontSize: s.font(12), paddingBottom: s(2), paddingTop: s(18) },
    flex: { flex: 1 },
    pressed: { opacity: 0.7 },
    block: { ...tg, gap: s(10) },
    switchRow: { ...tg, alignItems: 'center', flexDirection: 'row', gap: s(12) },
    switchLabel: { color: palette.text, ...fonts.regular, fontSize: s.font(15), lineHeight: s.line(21) },
    linkRow: { ...tg, alignItems: 'center', flexDirection: 'row', gap: s(10) },
    linkValue: { color: palette.muted, ...fonts.regular, flexShrink: 1, fontSize: s.font(13) },
    rowTitle: { color: palette.text, ...fonts.regular, fontSize: s.font(15), lineHeight: s.line(21) },
    value: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19) },
    muted: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19) },
    inlineButton: { marginTop: s(2) },
    choices: { gap: s(10) },
    choice: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      padding: s(14),
    },
    // Design board .lg selected card: 2px green border, green tint, green text.
    choiceSelected: { backgroundColor: palette.accentSoft, borderColor: palette.accent, borderWidth: 2, padding: s(13) },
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
    choiceLabelSelected: { color: palette.accent },
    choiceHint: { color: palette.teal, ...fonts.medium, fontSize: s.font(13), lineHeight: s.line(18) },
    ok: { color: palette.teal },
    segments: { flexDirection: 'row', gap: s(10) },
    segment: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: s(46),
      paddingHorizontal: s(6),
    },
    segmentActive: { backgroundColor: palette.accentSoft, borderColor: palette.accent, borderWidth: 2 },
    segmentLabel: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(14) },
    segmentLabelActive: { color: palette.accent },
    sample: { color: palette.text, ...fonts.regular, fontSize: s.font(16), lineHeight: s.line(24) },
    permissionHeader: { alignItems: 'center', flexDirection: 'row', gap: s(8) },
    status: { ...fonts.bold, fontSize: s.font(12) },
    mutedStatus: { color: palette.muted },
  });
}

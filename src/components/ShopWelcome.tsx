import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type ScrollViewInstance,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useOptionalShop } from '../shop/ShopProvider';
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { BookIcon, QrCodeIcon, WalletIcon } from './icons';
import { PrimaryButton } from './PrimaryButton';

const welcomeKey = (shopId: string) => `kaapy.welcome.${shopId}.seen`;
const tipKey = (shopId: string, tip: 'khata') => `kaapy.tip.${shopId}.${tip}`;

const SLIDES = [
  { icon: BookIcon, key: 'khata', tone: 'accent' },
  { icon: QrCodeIcon, key: 'qr', tone: 'teal' },
  { icon: WalletIcon, key: 'paid', tone: 'gold' },
] as const;

/**
 * Whether to show the welcome slides on Home: once, for a new shop (no
 * customers yet). Shops that already have customers are marked as seen.
 */
export function useShopWelcome(totalCustomers: number | null) {
  const shopId = useOptionalShop()?.shop?.id;
  const [show, setShow] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (!shopId || totalCustomers === null || checked.current) return;
    checked.current = true;
    AsyncStorage.getItem(welcomeKey(shopId))
      .then((seen) => {
        if (seen) return;
        if (totalCustomers > 0) AsyncStorage.setItem(welcomeKey(shopId), '1').catch(() => undefined);
        else setShow(true);
      })
      .catch(() => undefined);
  }, [shopId, totalCustomers]);

  const done = () => {
    setShow(false);
    if (shopId) AsyncStorage.setItem(welcomeKey(shopId), '1').catch(() => undefined);
  };
  return { done, show };
}

/** A one-time tip: shown until the owner taps Got it. */
export function useOneTimeTip(tip: 'khata', ready: boolean) {
  const shopId = useOptionalShop()?.shop?.id ?? 'shop';
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    AsyncStorage.getItem(tipKey(shopId, tip))
      .then((seen) => {
        if (live && !seen) setShow(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ready, shopId, tip]);
  const dismiss = () => {
    setShow(false);
    AsyncStorage.setItem(tipKey(shopId, tip), '1').catch(() => undefined);
  };
  return { dismiss, show };
}

/** Three slides on how Kaapy works for a shop. Swipe or tap Next; Skip or Start closes. */
export function ShopWelcome({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const isLast = index === SLIDES.length - 1;

  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);

  function goTo(next: number) {
    setIndex(next);
    scroller.current?.scrollTo({ animated: true, x: next * width });
  }

  function onScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  const tones = {
    accent: { color: palette.accent, soft: palette.accentSoft },
    gold: { color: palette.onGold, soft: palette.goldSoft },
    teal: { color: palette.teal, soft: palette.tealSoft },
  };

  return (
    <Modal animationType="fade" onRequestClose={onDone} statusBarTranslucent visible={visible}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.top}>
          {isLast ? null : (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={onDone}>
              <Text style={styles.skip}>{t('welcomeShop.skip')}</Text>
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          onMomentumScrollEnd={onScrollEnd}
          pagingEnabled
          ref={scroller}
          showsHorizontalScrollIndicator={false}
          style={styles.pager}
        >
          {SLIDES.map((slide) => {
            const tone = tones[slide.tone];
            const Icon = slide.icon;
            return (
              <View key={slide.key} style={[styles.slide, { width }]}>
                <View style={[styles.iconCircle, { backgroundColor: tone.soft }]}>
                  <Icon color={tone.color} size={s(56)} />
                </View>
                <Text accessibilityRole="header" style={styles.title}>
                  {t(`welcomeShop.${slide.key}.title`)}
                </Text>
                <Text style={styles.text}>{t(`welcomeShop.${slide.key}.text`)}</Text>
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.bottom}>
          <View style={styles.dots}>
            {SLIDES.map((slide, dot) => (
              <View key={slide.key} style={[styles.dot, dot === index && styles.dotActive]} />
            ))}
          </View>
          <PrimaryButton
            label={isLast ? t('welcomeShop.start') : t('welcomeShop.next')}
            onPress={isLast ? onDone : () => goTo(index + 1)}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** A small speech bubble pointing down at the buttons below it, with Got it. */
export function TipBubble({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  return (
    <View accessibilityLiveRegion="polite" style={styles.bubbleWrap}>
      <View style={styles.bubble}>
        <Text style={styles.bubbleText}>{children}</Text>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={onDismiss} style={styles.gotIt}>
          <Text style={styles.gotItText}>{t('tips.gotIt')}</Text>
        </Pressable>
      </View>
      <View style={styles.bubbleArrow} />
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    top: {
      alignItems: 'flex-end',
      minHeight: s(44),
      paddingHorizontal: s(22),
      paddingTop: s(10),
    },
    skip: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(16),
    },
    pager: {
      flex: 1,
    },
    slide: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: s(32),
    },
    iconCircle: {
      alignItems: 'center',
      borderRadius: s(64),
      height: s(128),
      justifyContent: 'center',
      marginBottom: s(28),
      width: s(128),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(26),
      lineHeight: s.line(32),
      marginBottom: s(12),
      textAlign: 'center',
    },
    text: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(17),
      lineHeight: s.line(25),
      textAlign: 'center',
    },
    bottom: {
      gap: s(20),
      paddingBottom: s(24),
      paddingHorizontal: s(22),
    },
    dots: {
      alignSelf: 'center',
      flexDirection: 'row',
      gap: s(8),
    },
    dot: {
      backgroundColor: palette.border,
      borderRadius: s(4),
      height: s(8),
      width: s(8),
    },
    dotActive: {
      backgroundColor: palette.accent,
      width: s(24),
    },
    bubbleWrap: {
      paddingHorizontal: s(16),
    },
    bubble: {
      backgroundColor: palette.text,
      borderRadius: s(14),
      gap: s(8),
      padding: s(14),
    },
    bubbleText: {
      color: palette.surface,
      ...fonts.medium,
      fontSize: s.font(15),
      lineHeight: s.line(22),
    },
    gotIt: {
      alignSelf: 'flex-end',
    },
    gotItText: {
      color: palette.gold,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    bubbleArrow: {
      alignSelf: 'center',
      borderLeftColor: 'transparent',
      borderLeftWidth: s(10),
      borderRightColor: 'transparent',
      borderRightWidth: s(10),
      borderTopColor: palette.text,
      borderTopWidth: s(10),
      height: 0,
      width: 0,
    },
  });
}

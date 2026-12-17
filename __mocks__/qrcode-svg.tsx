import { useEffect } from 'react';
import { Text } from 'react-native';

type Props = { value: string; getRef?: (ref: { toDataURL: (callback: (base64: string) => void) => void }) => void };

/** Shows the encoded text so tests can check what the QR code holds; getRef hands out a fake PNG. */
export default function QRCode({ value, getRef }: Props) {
  useEffect(() => {
    getRef?.({ toDataURL: (callback) => callback('UVJQTkc=') });
  }, [getRef]);
  return <Text testID="qr-code">{value}</Text>;
}

import { Text } from 'react-native';

/** Shows the encoded text so tests can check what the QR code holds. */
export default function QRCode({ value }: { value: string }) {
  return <Text testID="qr-code">{value}</Text>;
}

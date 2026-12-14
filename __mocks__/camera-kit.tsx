import { View } from 'react-native';

type ReadEvent = { nativeEvent: { codeStringValue: string; codeFormat: string } };

/** The last scanner shown; tests call `scan(text)` to read a code. */
export const cameraKitMock: { onReadCode: ((event: ReadEvent) => void) | null } = { onReadCode: null };

export function scan(text: string): void {
  cameraKitMock.onReadCode?.({ nativeEvent: { codeFormat: 'qr', codeStringValue: text } });
}

export function Camera(props: { onReadCode?: (event: ReadEvent) => void }) {
  cameraKitMock.onReadCode = props.onReadCode ?? null;
  return <View testID="camera" />;
}

export const CameraType = { Back: 'back', Front: 'front' } as const;

export default {};

/** react-native-image-picker in tests: tests set what the camera or gallery returns. */
export const launchCamera = jest.fn(async () => ({ didCancel: true }));
export const launchImageLibrary = jest.fn(async () => ({ didCancel: true }));

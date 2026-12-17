module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/test-utils/cleanup.ts'],
  moduleNameMapper: {
    '^@react-native-async-storage/async-storage$':
      '<rootDir>/__mocks__/async-storage.ts',
    '^lucide-react-native$': '<rootDir>/__mocks__/lucide-react-native.ts',
    '^@env$': '<rootDir>/__mocks__/env.ts',
    '^react-native-camera-kit$': '<rootDir>/__mocks__/camera-kit.tsx',
    '^react-native-qrcode-svg$': '<rootDir>/__mocks__/qrcode-svg.tsx',
    '^react-native-nitro-geolocation$': '<rootDir>/__mocks__/nitro-geolocation.ts',
    '^@react-native-google-signin/google-signin$':
      '<rootDir>/__mocks__/google-signin.ts',
    '^@react-native-firebase/app$': '<rootDir>/__mocks__/firebase-app.ts',
    '^@react-native-firebase/auth$': '<rootDir>/__mocks__/firebase-auth.ts',
    '^@react-native-firebase/messaging$': '<rootDir>/__mocks__/firebase-messaging.ts',
    '^react-native-razorpay$': '<rootDir>/__mocks__/razorpay.ts',
    '^react-native-image-picker$': '<rootDir>/__mocks__/image-picker.ts',
    '^react-native-share$': '<rootDir>/__mocks__/react-native-share.ts',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(@react-native|react-native|@react-navigation|react-native-screens|react-native-safe-area-context|lucide-react-native)/)',
  ],
};

module.exports = {
  preset: '@react-native/jest-preset',
  moduleNameMapper: {
    '^@react-native-async-storage/async-storage$':
      '<rootDir>/__mocks__/async-storage.ts',
    '^lucide-react-native$': '<rootDir>/__mocks__/lucide-react-native.ts',
    '^@env$': '<rootDir>/__mocks__/env.ts',
    '^react-native-nitro-geolocation$': '<rootDir>/__mocks__/nitro-geolocation.ts',
    '^react-native-contacts$': '<rootDir>/__mocks__/react-native-contacts.ts',
    '^@react-native-google-signin/google-signin$':
      '<rootDir>/__mocks__/google-signin.ts',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(@react-native|react-native|@react-navigation|react-native-screens|react-native-safe-area-context|lucide-react-native)/)',
  ],
};

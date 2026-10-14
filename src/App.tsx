import { DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './auth';
import { ToastProvider } from './components/Toast';
import { RootNavigator } from './navigation';
import { palette } from './theme/theme';

const navigationTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: palette.background,
    border: palette.border,
    card: palette.surface,
    primary: palette.accent,
    text: palette.text,
  },
};

function App() {
  return (
    <AuthProvider>
      <SafeAreaProvider>
        <ToastProvider>
          {/* Every screen uses the light background, so status bar icons stay dark. */}
          <StatusBar barStyle="dark-content" />
          <NavigationContainer theme={navigationTheme}>
            <RootNavigator />
          </NavigationContainer>
        </ToastProvider>
      </SafeAreaProvider>
    </AuthProvider>
  );
}

export default App;

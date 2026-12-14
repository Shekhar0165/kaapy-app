/**
 * @format
 */

// First: set up translations before any screen renders (Metro inlines other
// requires, so a plain import elsewhere would run too late).
import './src/i18n';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { registerBackgroundPushHandler } from './src/services/firebase';

// Khata pushes carry a notification, which Android shows by itself while the
// app is in the background; there is nothing else to do then.
registerBackgroundPushHandler();

AppRegistry.registerComponent(appName, () => App);

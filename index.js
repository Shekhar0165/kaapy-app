/**
 * @format
 */

// First: set up translations before any screen renders (Metro inlines other
// requires, so a plain import elsewhere would run too late).
import './src/i18n';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);

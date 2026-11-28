import { readFileSync } from 'node:fs';
const config = JSON.parse(readFileSync('app.json', 'utf8'));
const plugins = config.expo?.plugins ?? [];
if (!plugins.some(plugin => (Array.isArray(plugin) ? plugin[0] : plugin) === 'expo-local-authentication')) {
  throw new Error('The native app must include the device-authentication config plugin.');
}
const settings = readFileSync('android/gradle.properties', 'utf8');
if (!/^expo\.sqlite\.useSQLCipher=true\s*$/m.test(settings)) throw new Error('The generated Android client does not enable SQLCipher.');
console.log('Android native configuration enables SQLCipher and device authentication.');

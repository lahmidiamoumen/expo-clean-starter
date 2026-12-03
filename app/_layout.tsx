import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { access } from '../src/composition-root/container';
import { AccessContext } from '../src/presentation/accessContext';
import { ThemeProvider } from '../src/shared/ui/theme';
import { ShellSessionOwner, useShellSession } from '../src/presentation/ShellSession';

function RootNavigator() {
  const { workspace } = useShellSession();
  return (
    <Stack>
      <Stack.Protected guard={!workspace}>
        <Stack.Screen name="index" options={{ title: 'Sign in' }} />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(workspace)}>
        <Stack.Screen name="(protected)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => access.start(), []);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AccessContext.Provider value={access}>
          <ShellSessionOwner>
            <RootNavigator />
          </ShellSessionOwner>
        </AccessContext.Provider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

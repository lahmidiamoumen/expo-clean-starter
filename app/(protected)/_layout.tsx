import { Stack } from 'expo-router';

export default function ProtectedLayout() {
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="feature/[featureId]" options={{ title: 'Feature' }} />
      <Stack.Screen name="evidence/[id]" options={{ title: 'Evidence detail' }} />
    </Stack>
  );
}

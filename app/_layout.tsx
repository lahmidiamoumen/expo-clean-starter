import { useEffect } from 'react';
import { Slot } from 'expo-router';
import { access } from '../src/composition-root/container';
import { AccessContext } from '../src/presentation/accessContext';
export default function RootLayout() {
  useEffect(() => access.start(), []);
  return (
    <AccessContext.Provider value={access}>
      <Slot />
    </AccessContext.Provider>
  );
}

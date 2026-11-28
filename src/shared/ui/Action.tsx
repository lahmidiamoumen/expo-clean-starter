import { Pressable, Text } from 'react-native';
import { styles } from './styles';

export function Action({ label, run, disabled = false }: { label: string; run: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={run}
      style={({ pressed }) => [styles.button, { opacity: disabled || pressed ? 0.65 : 1 }]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

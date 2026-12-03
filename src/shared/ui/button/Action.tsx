import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme';

type ActionVariant = 'primary' | 'secondary' | 'danger';

interface ActionProps {
  readonly label: string;
  readonly run: () => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly variant?: ActionVariant;
}

export function Action({ label, run, disabled = false, loading = false, variant = 'primary' }: ActionProps) {
  const theme = useTheme();
  let colors: { backgroundColor: string; borderColor: string; textColor: string } = {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    textColor: theme.colors.text,
  };
  if (variant === 'primary')
    colors = {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
      textColor: theme.colors.onPrimary,
    };
  if (variant === 'danger')
    colors = {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.danger,
      textColor: theme.colors.danger,
    };
  const unavailable = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: unavailable, busy: loading }}
      disabled={unavailable}
      onPress={run}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.backgroundColor, borderColor: colors.borderColor },
        pressed && !unavailable && styles.pressed,
      ]}>
      {loading ? <ActivityIndicator color={colors.textColor} /> : null}
      <Text style={[styles.label, { color: colors.textColor }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  label: { flexShrink: 1, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  pressed: { borderWidth: 2 },
});

import { Pressable, StyleSheet, View } from 'react-native';
import { UIText, useTheme } from '../theme';

interface ListRowProps {
  readonly title: string;
  readonly description?: string;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
}

export function ListRow({ title, description, onPress, disabled = false }: ListRowProps) {
  const theme = useTheme();
  const content = (
    <View style={styles.content}>
      <UIText variant="body">{title}</UIText>
      {description ? (
        <UIText variant="caption" style={{ color: theme.colors.textSecondary }}>
          {description}
        </UIText>
      ) : null}
    </View>
  );
  const style = [styles.row, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }];
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && !disabled && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: 8, borderWidth: 1, justifyContent: 'center', minHeight: 44, padding: 12 },
  content: { gap: 4 },
  pressed: { borderWidth: 2 },
});

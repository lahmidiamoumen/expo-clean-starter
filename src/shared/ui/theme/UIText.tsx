import { Text, StyleSheet, type TextProps } from 'react-native';
import { useTheme } from './ThemeProvider';

type UITextVariant = 'title' | 'heading' | 'subheading' | 'body' | 'label' | 'caption';
type UITextTone = 'primary' | 'secondary' | 'danger' | 'warning';

interface UITextProps extends TextProps {
  readonly variant?: UITextVariant;
  readonly tone?: UITextTone;
}

const headingVariants: readonly UITextVariant[] = ['title', 'heading', 'subheading'];

export function UIText({ variant = 'body', tone = 'primary', accessibilityRole, style, ...props }: UITextProps) {
  const theme = useTheme();
  const isHeading = headingVariants.includes(variant);
  const fontSize = theme.typography[variant];
  const lineHeight = variant === 'title' ? theme.typography.titleLineHeight : Math.ceil(fontSize * 1.5);
  let color: string = theme.colors.text;
  if (tone === 'danger') color = theme.colors.danger;
  if (tone === 'warning') color = theme.colors.warning;
  if (tone === 'secondary') color = theme.colors.textSecondary;
  return (
    <Text
      {...props}
      accessibilityRole={accessibilityRole ?? (isHeading ? 'header' : undefined)}
      style={[styles.text, { color, fontSize, lineHeight }, style]}
    />
  );
}

const styles = StyleSheet.create({ text: { flexShrink: 1 } });

import { Text, StyleSheet, type TextProps } from 'react-native';
import { useTheme } from './ThemeProvider';

type UITextVariant = 'title' | 'heading' | 'subheading' | 'body' | 'label' | 'caption';

interface UITextProps extends TextProps {
  readonly variant?: UITextVariant;
}

const headingVariants: readonly UITextVariant[] = ['title', 'heading', 'subheading'];

export function UIText({ variant = 'body', accessibilityRole, style, ...props }: UITextProps) {
  const theme = useTheme();
  const isHeading = headingVariants.includes(variant);
  const fontSize = theme.typography[variant];
  const lineHeight = variant === 'title' ? theme.typography.titleLineHeight : Math.ceil(fontSize * 1.5);
  return (
    <Text
      {...props}
      accessibilityRole={accessibilityRole ?? (isHeading ? 'header' : undefined)}
      style={[styles.text, { color: theme.colors.text, fontSize, lineHeight }, style]}
    />
  );
}

const styles = StyleSheet.create({ text: { flexShrink: 1 } });

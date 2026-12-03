import { StyleSheet, View } from 'react-native';
import { UIText } from '../theme';
import { useTheme } from '../theme';

type BannerTone = 'info' | 'success' | 'warning' | 'error';

export function Banner({ message, tone = 'info' }: { message: string; tone?: BannerTone }) {
  const theme = useTheme();
  const toneColors: Record<BannerTone, string> = {
    error: theme.colors.danger,
    warning: theme.colors.warning,
    success: theme.colors.primary,
    info: theme.colors.focus,
  };
  const color = toneColors[tone];
  return (
    <View style={[styles.banner, { backgroundColor: theme.colors.surfaceElevated, borderColor: color }]}>
      <UIText variant="body" accessibilityRole={tone === 'error' || tone === 'warning' ? 'alert' : undefined}>
        {message}
      </UIText>
    </View>
  );
}

const styles = StyleSheet.create({ banner: { borderLeftWidth: 4, borderRadius: 8, padding: 12 } });

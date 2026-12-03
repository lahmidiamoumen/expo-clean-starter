import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edges } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

type ScreenMode = 'static' | 'scroll' | 'list';

interface ScreenProps {
  readonly mode?: ScreenMode;
  readonly children: ReactNode;
  readonly edges?: Edges;
  readonly contentStyle?: StyleProp<ViewStyle>;
  readonly scrollProps?: Omit<ScrollViewProps, 'children' | 'contentContainerStyle'>;
}

const defaultEdges: Edges = ['left', 'right', 'bottom'];

export function Screen({ mode = 'static', children, edges = defaultEdges, contentStyle, scrollProps }: ScreenProps) {
  const theme = useTheme();
  const spacing = theme.spacing.lg;

  if (mode === 'scroll') {
    return (
      <SafeAreaView edges={edges} style={[styles.safeArea, { backgroundColor: theme.colors.canvas }]}>
        <ScrollView
          {...scrollProps}
          contentContainerStyle={[styles.scrollContent, { gap: theme.spacing.md, padding: spacing }, contentStyle]}>
          {children}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={edges} style={[styles.safeArea, { backgroundColor: theme.colors.canvas }]}>
      <View
        style={[
          mode === 'list' ? styles.listContent : styles.staticContent,
          { gap: theme.spacing.md, padding: spacing },
          contentStyle,
        ]}>
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  staticContent: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  listContent: { flex: 1 },
});

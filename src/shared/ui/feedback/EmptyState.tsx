import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { UIText } from '../theme';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.container}>
      <UIText variant="heading">{title}</UIText>
      {description ? <UIText variant="body">{description}</UIText> : null}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({ container: { alignItems: 'flex-start', gap: 8, paddingVertical: 16 } });

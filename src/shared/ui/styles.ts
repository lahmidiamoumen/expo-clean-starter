import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 56, backgroundColor: '#f4f3ed' },
  column: { width: '100%', maxWidth: 540, alignSelf: 'center', gap: 16 },
  heading: { fontSize: 38, fontWeight: '700', color: '#182f2b' },
  description: { fontSize: 16, color: '#354d45', lineHeight: 24 },
  input: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#82978a',
    color: '#17291e',
  },
  button: { padding: 14, borderRadius: 8, backgroundColor: '#1e4b3d', alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  row: { paddingVertical: 12, borderBottomWidth: 1, borderColor: '#c9d0c6', fontSize: 17, color: '#183428' },
  error: { color: '#8a2924', lineHeight: 22 },
});

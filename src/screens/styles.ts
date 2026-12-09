import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#121418' },
  content: { padding: 20, paddingBottom: 48, gap: 16 },
  heading: { color: '#f5f7fa', fontSize: 26, fontWeight: 'bold' },
  title: { color: '#f5f7fa', fontSize: 18, fontWeight: '600' },
  text: { color: '#d2d9e3', fontSize: 16 },
  notice: { color: '#ffcd9e', fontSize: 16 },
  row: { backgroundColor: '#222730', borderRadius: 8, padding: 16, gap: 8 },
  header: { paddingHorizontal: 20, paddingVertical: 12, gap: 8 },
  dialogPanel: { marginHorizontal: 20, maxHeight: '45%', flexGrow: 0 },
  input: {
    backgroundColor: '#222730', color: '#f5f7fa', borderRadius: 8, padding: 10,
    minHeight: 44, maxHeight: 112, fontSize: 16, textAlignVertical: 'top',
  },
  option: { backgroundColor: '#333e52', borderRadius: 8, padding: 12 },
  stack: { gap: 8 },
  badges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  chip: { color: '#121418', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  disclosure: { color: '#a9caff', fontSize: 16, paddingVertical: 6 },
  code: { color: '#d2d9e3', fontFamily: 'monospace', fontSize: 14 },
  error: { color: '#ffaaa5', fontSize: 16 },
  camera: { aspectRatio: 1, overflow: 'hidden', borderRadius: 8, backgroundColor: '#000' },
});

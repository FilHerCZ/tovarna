// The screen: what you see. All decisions about the list live in ../core/items.ts; this file only draws and forwards taps.
import { useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';
import { addItem, countOpen, removeItem, toggleItem } from '../core/items';
import type { Item } from '../core/items';
import { isPaidReturn } from '../core/payments';
import { PayButton } from './PayButton';
import { pickLang, TEXTS } from './texts';

const t = TEXTS[pickLang([Intl.DateTimeFormat().resolvedOptions().locale])];
let counter = 0;
const nextId = () => `${Date.now().toString(36)}-${(counter += 1)}`;

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState('');
  const [thanks, setThanks] = useState(false); // Stripe sent the person back with ?paid=1 (the web export; a phone needs the app's link scheme, see docs/platby.md)
  useEffect(() => { Linking.getInitialURL().then((u) => setThanks(isPaidReturn(u ?? ''))).catch(() => { /* no address: no thanks */ }); }, []);
  const submit = () => { setItems((cur) => addItem(cur, draft, nextId())); setDraft(''); };
  return (
    <SafeAreaView style={styles.page}>
      <Text style={styles.title}>{t.title}</Text>
      {thanks ? (
        <View style={styles.thanks} accessibilityRole="alert">
          <Text style={styles.thanksTitle}>{t.thanks}</Text>
          <Text>{t.thanksHint}</Text>
          <Pressable onPress={() => setThanks(false)} accessibilityRole="button"><Text style={styles.muted}>{t.dismiss}</Text></Pressable>
        </View>
      ) : null}
      <Text style={styles.muted}>{t.open(countOpen(items))}</Text>
      <View style={styles.row}>
        <TextInput style={styles.input} value={draft} onChangeText={setDraft} onSubmitEditing={submit} placeholder={t.placeholder} accessibilityLabel={t.placeholder} />
        <Pressable style={styles.button} onPress={submit} accessibilityRole="button"><Text style={styles.buttonText}>{t.add}</Text></Pressable>
      </View>
      <PayButton label={t.pay} />
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        ListEmptyComponent={<Text style={styles.muted}>{t.empty}</Text>}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable style={styles.grow} onPress={() => setItems((cur) => toggleItem(cur, item.id))} accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}>
              <Text style={[styles.item, item.done && styles.done]}>{item.text}</Text>
            </Pressable>
            <Pressable onPress={() => setItems((cur) => removeItem(cur, item.id))} accessibilityRole="button" accessibilityLabel={t.remove}><Text style={styles.muted}>✕</Text></Pressable>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 20, backgroundColor: '#ffffff' },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 4 },
  muted: { color: '#6b7280', marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  grow: { flex: 1 },
  input: { flex: 1, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, padding: 10, fontSize: 16 },
  button: { backgroundColor: '#2b6cb0', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { color: '#ffffff', fontWeight: '600' },
  item: { fontSize: 18, paddingVertical: 6 },
  thanks: { borderWidth: 1, borderColor: '#2f855a', backgroundColor: '#f0fff4', borderRadius: 8, padding: 12, marginBottom: 12 },
  thanksTitle: { fontWeight: '700', marginBottom: 4 },
  done: { textDecorationLine: 'line-through', color: '#9ca3af' },
});

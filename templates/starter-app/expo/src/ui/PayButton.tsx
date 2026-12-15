// "Pay" button: opens the Stripe Payment Link from config.ts in the browser. Nothing is sent by the app; Stripe's own page takes the payment.
// An empty or unsafe link (see ../core/payments.ts) shows nothing.
import { Linking, Pressable, StyleSheet, Text } from 'react-native';
import { paymentLink } from '../core/payments';
import { PAYMENT_LINK } from './config';

export function PayButton({ label }: { label: string }) {
  const href = paymentLink(PAYMENT_LINK);
  if (href === '') return null;
  return (
    <Pressable style={styles.button} onPress={() => { Linking.openURL(href).catch(() => { /* no browser: nothing to do */ }); }} accessibilityRole="link">
      <Text style={styles.text}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: '#2b6cb0', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, alignSelf: 'flex-start', marginVertical: 8 },
  text: { color: '#ffffff', fontWeight: '600' },
});

import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Session } from '@simon/contracts';
import { ApiError, createApi } from '@simon/api-client';
import { API_URL } from '../lib/config';
import { colors } from '../theme';

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const session = await createApi(API_URL).login(email.trim(), password);
      setPassword('');
      await onLogin(session);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.status === 429 ? 'Demasiados intentos. Espera un minuto.' : 'Credenciales incorrectas.'
          : 'No se pudo conectar con el servidor.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.root}>
      <Text style={s.brand}>SIMON / FLEET</Text>
      <Text style={s.title}>Centro de operaciones</Text>
      <View style={s.card}>
        <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" placeholder="Correo" placeholderTextColor={colors.muted} testID="email" />
        <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry
          placeholder="Contraseña" placeholderTextColor={colors.muted} testID="password" />
        {error ? <Text style={s.error}>{error}</Text> : null}
        <Pressable style={[s.button, busy && { opacity: 0.6 }]} onPress={() => void submit()} disabled={busy || !email || !password}>
          {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={s.buttonText}>Iniciar sesión</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24, gap: 12 },
  brand: { color: colors.accent, fontWeight: 'bold', letterSpacing: 2 },
  title: { color: colors.text, fontSize: 26, fontWeight: 'bold', marginBottom: 12 },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 12 },
  input: { color: colors.text, backgroundColor: colors.bg, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.border },
  error: { color: colors.danger },
  button: { backgroundColor: colors.accent, borderRadius: 10, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.bg, fontWeight: 'bold' },
});

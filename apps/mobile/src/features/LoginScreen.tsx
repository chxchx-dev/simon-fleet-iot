import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Eye, EyeOff, Moon, Sun } from 'lucide-react-native';
import { RoadsArt } from './RoadsArt';
import { BrandLogo } from './BrandLogo';
import type { Session } from '@simon/contracts';
import { ApiError, createApi } from '@simon/api-client';
import { API_URL } from '../lib/config';
import { radius, useTheme, type Palette } from '../theme';

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => Promise<void> }) {
  const { colors, mode, toggle } = useTheme();
  const heroBg = colors.hero;
  const heroText = colors.onHero;
  const { width, height } = useWindowDimensions();
  // Everything scales with the screen: hero is ~34% of the height; the sheet stacks from the top.
  const heroH = Math.round(Math.min(Math.max(height * 0.34, 190), 340));
  const unit = Math.min(Math.max(width / 390, 0.85), 1.35);
  const s = useMemo(() => makeStyles(colors, heroBg, heroText, heroH, unit), [colors, heroBg, heroText, heroH, unit]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const session = await createApi(API_URL).login(email.trim(), password);
      setPassword('');
      await onLogin(session);
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'push-revoke-failed'
          ? 'No se pudo limpiar un registro de notificaciones anterior. Revisa la conexión e inténtalo otra vez.'
          : e instanceof ApiError
          ? e.status === 429 ? 'Demasiados intentos. Espera un minuto.' : 'Credenciales incorrectas.'
          : 'No se pudo conectar con el servidor.',
      );
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = !busy && email.trim() !== '' && password !== '';
  const logoSize = Math.round(64 * unit);

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={s.root} keyboardShouldPersistTaps="handled" bounces={false}>
        {/* 1. Hero: purely visual, roads animation */}
        <View style={s.hero}>
          <RoadsArt color={heroText} shift={0.14} />
          <Pressable onPress={toggle} hitSlop={8} style={s.themeBtn} accessibilityRole="button" accessibilityLabel={mode === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}>
            {mode === 'dark' ? <Sun size={17} color={heroText} /> : <Moon size={17} color={heroText} />}
          </Pressable>
        </View>

        {/* 2. Sheet: logo badge straddles the edge, then identity, then form */}
        <View style={s.sheet}>
          <View style={[s.badge, { marginTop: -(logoSize / 2 + 8) }]}>
            <BrandLogo size={logoSize} bg={colors.accent} fg={colors.onAccent} />
          </View>
          <Text style={s.brand}>SIMON / FLEET</Text>
          <Text style={s.title}>Bienvenido</Text>
          <Text style={s.subtitle}>Inicia sesión para ver tu flota</Text>

          <View style={s.form}>
            <View style={s.field}>
              <Text style={s.label}>Correo</Text>
              <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
                keyboardType="email-address" autoComplete="email" placeholder="nombre@empresa.com" placeholderTextColor={colors.muted} testID="email" />
            </View>
            <View style={s.field}>
              <Text style={s.label}>Contraseña</Text>
              <View style={s.pwRow}>
                <TextInput style={[s.input, s.pwInput]} value={password} onChangeText={setPassword} secureTextEntry={!showPw}
                  autoCapitalize="none" autoComplete="password" placeholder="••••••••" placeholderTextColor={colors.muted} testID="password"
                  onSubmitEditing={() => { if (canSubmit) void submit(); }} />
                <Pressable onPress={() => setShowPw((v) => !v)} hitSlop={10} style={s.pwToggle} accessibilityRole="button" accessibilityLabel={showPw ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                  {showPw ? <EyeOff size={19} color={colors.muted} /> : <Eye size={19} color={colors.muted} />}
                </Pressable>
              </View>
            </View>
            {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
            <Pressable style={[s.button, !canSubmit && s.buttonOff]} onPress={() => void submit()} disabled={!canSubmit} accessibilityRole="button">
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={s.buttonText}>Iniciar sesión</Text>}
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (colors: Palette, heroBg: string, heroText: string, heroH: number, u: number) => StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.card },
  root: { flexGrow: 1, backgroundColor: colors.card },
  hero: { height: heroH, backgroundColor: heroBg, overflow: 'hidden' },
  themeBtn: { position: 'absolute', top: (StatusBar.currentHeight ?? 24) + 12, right: 18, width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  // flexGrow lets the sheet reach the bottom edge; content stays top-aligned, so nothing sinks.
  sheet: { flexGrow: 1, marginTop: -32, backgroundColor: colors.card, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 24, paddingBottom: 32, alignItems: 'center' },
  badge: { padding: 8, borderRadius: 26 * u, backgroundColor: colors.card, shadowColor: '#0f1b2e', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  brand: { marginTop: 10 * u, color: colors.accent, fontWeight: '800', letterSpacing: 3.5, fontSize: 11 * u },
  title: { marginTop: 14 * u, color: colors.text, fontSize: 26 * u, fontWeight: '800', textAlign: 'center' },
  subtitle: { marginTop: 4, color: colors.muted, fontSize: 14 * u, textAlign: 'center' },
  form: { width: '100%', maxWidth: 420, marginTop: 26 * u, gap: 16 * u },
  field: { gap: 6 },
  label: { color: colors.text, fontSize: 13 * u, fontWeight: '700' },
  input: { color: colors.text, backgroundColor: colors.cardAlt, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 * u, fontSize: 15 * u, borderWidth: 1, borderColor: colors.border },
  pwRow: { justifyContent: 'center' },
  pwInput: { paddingRight: 52 },
  pwToggle: { position: 'absolute', right: 14, padding: 4 },
  error: { color: colors.alert, fontSize: 13 * u, textAlign: 'center' },
  button: { marginTop: 4, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 16 * u, alignItems: 'center' },
  buttonOff: { opacity: 0.5 },
  buttonText: { color: colors.onAccent, fontWeight: '800', fontSize: 16 * u },
});

import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { Session } from '@simon/contracts';
import { clearCache } from './lib/cache';
import { endSession, loadSession, saveSession } from './features/sessionStore';
import { LoginScreen } from './features/LoginScreen';
import { Dashboard } from './features/Dashboard';
import { ThemeProvider, useTheme } from './theme';

export default function App() {
  return <ThemeProvider><Root /></ThemeProvider>;
}

function Root() {
  const { colors } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => { void loadSession().then((s) => { setSession(s); setReady(true); }); }, []);

  const logout = useCallback(async () => { setSession(null); await endSession(); }, []);

  const login = useCallback(async (next: Session) => {
    // Never reuse cached data from another identity.
    await clearCache();
    await saveSession(next);
    setSession(next);
  }, []);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.accent} /></View>;
  return session
    ? <Dashboard session={session} onLogout={() => void logout()} onUnauthorized={() => void logout()} />
    : <LoginScreen onLogin={login} />;
}

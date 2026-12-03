import { createContext, useContext, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccessContext } from './accessContext';
import { SignIn } from './SignIn';
import { useDeviceLock } from './useDeviceLock';
import { useWorkspaceSession } from './useWorkspaceSession';
import type { Login } from './workspace';
import { Action } from '../shared/ui/button';
import { Screen } from '../shared/ui/screen';
import { useTheme } from '../shared/ui/theme';
import type { Access } from './workspace';

type SessionState = ReturnType<typeof useWorkspaceSession> & { access: Access };

const ShellSessionContext = createContext<SessionState | null>(null);

export function useShellSession() {
  const session = useContext(ShellSessionContext);
  if (!session) throw new Error('Missing shell session owner.');
  return session;
}

export function ShellSessionOwner({ children }: { children: ReactNode }) {
  const access = useContext(AccessContext);
  if (!access) throw new Error('Missing access provider.');
  const session = useWorkspaceSession();
  const lock = useDeviceLock(access);
  const theme = useTheme();
  const value = useMemo(() => ({ ...session, access }), [session, access]);
  const covered = lock.covered || !lock.unlocked || session.recoveryRequired;

  return (
    <ShellSessionContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={covered}
          importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
          {children}
        </View>
        {(covered || session.busy) && (
          <View
            accessibilityViewIsModal
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.colors.canvas,
              padding: theme.spacing.lg,
            }}>
            {covered ? (
              <SessionCoverContent session={session} lock={lock} />
            ) : (
              <ActivityIndicator accessibilityLabel="Closing workspace" />
            )}
          </View>
        )}
      </View>
    </ShellSessionContext.Provider>
  );
}

function SessionCoverContent({
  session,
  lock,
}: {
  session: ReturnType<typeof useWorkspaceSession>;
  lock: ReturnType<typeof useDeviceLock>;
}) {
  const theme = useTheme();
  return (
    <Screen mode="static">
      <View style={{ gap: theme.spacing.md }}>
        <Text style={{ color: theme.colors.text, fontSize: theme.typography.title, fontWeight: '700' }}>
          Protected workspace
        </Text>
        {session.recoveryRequired ? (
          <>
            <Text
              accessibilityRole="alert"
              style={{ color: theme.colors.textSecondary, fontSize: theme.typography.body }}>
              {session.error} Protected workspace cleanup must finish before continuing.
            </Text>
            <Action label="Retry cleanup" disabled={session.busy} run={() => void session.retryClose()} />
          </>
        ) : (
          <>
            <Text style={{ color: theme.colors.textSecondary, fontSize: theme.typography.body }}>
              Use your device authentication to continue.
            </Text>
            <Action label={lock.busy ? 'Unlocking…' : 'Unlock'} disabled={lock.busy} run={() => void lock.unlock()} />
          </>
        )}
      </View>
    </Screen>
  );
}

function WorkspaceChooser({
  login,
  error,
  select,
  close,
}: {
  login: Login;
  error: string;
  select: (membership: Login['memberships'][number]) => void;
  close: () => void;
}) {
  return (
    <Screen mode="scroll">
      <Text>Your workspaces</Text>
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {login.memberships.map((membership) => (
        <Action
          key={membership.tenantId}
          label={`${membership.name} · ${membership.role}`}
          run={() => select(membership)}
        />
      ))}
      {login.memberships.length === 0 ? <Text>Ask an owner to add your membership.</Text> : null}
      <Action label="Sign out" run={close} />
    </Screen>
  );
}

export function SessionEntryScreen() {
  const router = useRouter();
  const session = useShellSession();
  const theme = useTheme();
  useEffect(() => {
    if (session.workspace) router.replace('/(protected)/(tabs)/features');
  }, [router, session.workspace]);

  if (session.login)
    return (
      <WorkspaceChooser
        login={session.login}
        error={session.error}
        select={(membership) => void session.select(membership)}
        close={() => void session.close(true)}
      />
    );

  return (
    <Screen mode="scroll">
      {session.error ? (
        <Text accessibilityRole="alert" style={{ color: theme.colors.danger }}>
          {session.error}
        </Text>
      ) : null}
      {session.notice ? <Text accessibilityRole="alert">{session.notice}</Text> : null}
      <SignIn access={session.access} enter={session.setLogin} />
    </Screen>
  );
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { workspace } = useShellSession();
  useEffect(() => {
    if (!workspace) router.replace('/');
  }, [router, workspace]);
  return workspace ? children : null;
}

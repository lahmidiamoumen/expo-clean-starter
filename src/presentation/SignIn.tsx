import { useState, useRef } from 'react';
import { TextInput } from 'react-native';
import type { Access, Login } from './workspace';
import { Action } from '../shared/ui/button';
import { Banner } from '../shared/ui/feedback';
import { UIText, useTheme } from '../shared/ui/theme';

function useSignIn(access: Access, enter: (value: Login) => void) {
  const working = useRef(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await access.open(email.trim(), password);
      if (result.ok) {
        setPassword('');
        enter(result.value);
      } else
        setError(
          result.error === 'invalid-credentials' ? 'Check your email and password.' : 'Unable to sign in. Try again.',
        );
    } catch {
      setError('Unable to sign in. Try again.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function resume() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const result = await access.resume();
      if (result.ok) enter(result.value);
      else setError('No saved workspace is available on this device.');
    } catch {
      setError('Unable to open saved workspace. Try again.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function diagnose() {
    try {
      setError(await access.testStorage());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Storage diagnostic failed.');
    }
  }
  return { email, setEmail, password, setPassword, busy, error, submit, resume, diagnose };
}

export function SignIn({ access, enter }: { access: Access; enter: (value: Login) => void }) {
  const { email, setEmail, password, setPassword, busy, error, submit, resume, diagnose } = useSignIn(access, enter);
  const theme = useTheme();
  const inputStyle = {
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    borderColor: theme.colors.border,
    padding: theme.spacing.sm + 6,
    borderRadius: theme.spacing.sm,
    borderWidth: 1,
  };
  if (access.mode === 'configuration-error')
    return <Banner message="This application is missing a valid backend configuration." tone="error" />;
  const preview = access.mode === 'preview';
  return (
    <>
      <UIText variant="title">Architecture starter</UIText>
      <UIText variant="body">
        {preview ? 'Development preview. Items last until you leave.' : 'Sign in and choose a workspace.'}
      </UIText>
      {!preview && (
        <>
          <TextInput
            style={inputStyle}
            placeholderTextColor={theme.colors.textSecondary}
            accessibilityLabel="Email"
            placeholder="Email"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={inputStyle}
            placeholderTextColor={theme.colors.textSecondary}
            accessibilityLabel="Password"
            placeholder="Password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </>
      )}
      {error ? <Banner message={error} tone="error" /> : null}
      <Action label={preview ? 'Open preview' : 'Sign in'} run={() => void submit()} disabled={busy} />
      <Action label="Open saved workspace" run={() => void resume()} disabled={busy} />
      {__DEV__ && <Action label="Verify SQLCipher" run={() => void diagnose()} />}
    </>
  );
}

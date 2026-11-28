import { useState, useRef } from 'react';
import { Text, TextInput } from 'react-native';
import type { Access, Login } from './workspace';
import { Action } from '../shared/ui/Action';
import { styles } from '../shared/ui/styles';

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
  if (access.mode === 'configuration-error')
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        This application is missing a valid backend configuration.
      </Text>
    );
  const preview = access.mode === 'preview';
  return (
    <>
      <Text style={styles.heading}>Architecture starter</Text>
      <Text style={styles.description}>
        {preview ? 'Development preview. Items last until you leave.' : 'Sign in and choose a workspace.'}
      </Text>
      {!preview && (
        <>
          <TextInput
            style={styles.input}
            accessibilityLabel="Email"
            placeholder="Email"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            accessibilityLabel="Password"
            placeholder="Password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Action label={preview ? 'Open preview' : 'Sign in'} run={() => void submit()} disabled={busy} />
      <Action label="Open saved workspace" run={() => void resume()} disabled={busy} />
      {__DEV__ && <Action label="Verify SQLCipher" run={() => void diagnose()} />}
    </>
  );
}

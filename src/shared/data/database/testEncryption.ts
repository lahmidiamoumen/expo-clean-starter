import { openDatabaseSync, deleteDatabaseSync } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
export async function testEncryption(): Promise<string> {
  const name = 'cipher-probe-' + randomUUID() + '.db';
  try {
    const first = openDatabaseSync(name, { useNewConnection: true });
    try {
      if (!first.getFirstSync('PRAGMA cipher_version'))
        throw new Error('SQLCipher missing. Use a rebuilt native development client.');
      first.execSync(
        "PRAGMA key='correct-probe-key'; CREATE TABLE probe(value TEXT); INSERT INTO probe VALUES('saved');",
      );
    } finally {
      first.closeSync();
    }
    const second = openDatabaseSync(name, { useNewConnection: true });
    let rejected = false;
    try {
      second.execSync("PRAGMA key='wrong-probe-key'");
      second.getFirstSync('SELECT * FROM probe');
    } catch {
      rejected = true;
    } finally {
      second.closeSync();
    }
    if (!rejected) throw new Error('Opening an encrypted database with the wrong key succeeded.');
    return await Promise.resolve('SQLCipher present; the wrong key was rejected.');
  } finally {
    deleteDatabaseSync(name);
  }
}

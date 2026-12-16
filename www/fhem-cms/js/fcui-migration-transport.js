import { BACKUP_NAME, isValidName } from './fhem-client.js';

function requireToken(token) {
  if (typeof token !== 'string' || token.length !== 64 || /[^0-9a-f]/.test(token)) {
    throw new Error('Ungültige Vorschau-Bestätigung');
  }
}

export function createBackupRestoreTransport(client) {
  if (!client || !isValidName(client.cmsDevice) || typeof client.command !== 'function'
    || typeof client.previewBackupRestore !== 'function') {
    throw new Error('Gültiger FHEM-Client erforderlich');
  }
  async function commit(token, backupName) {
    requireToken(token);
    const text = await client.command(`set ${client.cmsDevice} restorecommit ${token} ${backupName}`);
    if (typeof text !== 'string') throw new Error('Ungültige Antwort auf Restore');
    let result;
    try {
      result = JSON.parse(text);
    } catch {
      throw new Error(text || 'Restore lieferte keine Bestätigung');
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || typeof result.backup !== 'string' || !BACKUP_NAME.test(result.backup)) {
      throw new Error('Ungültige Restore-Bestätigung');
    }
    return result.backup;
  }
  return {
    previewRestore: (name) => client.previewBackupRestore(name),
    restore: async (name, token) => {
      if (typeof name !== 'string' || !BACKUP_NAME.test(name)) throw new Error('Ungültiger Backup-Name');
      return commit(token, name);
    },
  };
}

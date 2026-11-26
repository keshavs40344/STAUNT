// =============================================================================
// STAUNT DESKTOP — HARDENED PASSWORD VAULT ARCHITECTURE (v2)
// AES-256-GCM DEK + Scrypt KDF / OS DPAPI safeStorage Wrapping
// Zero Plaintext on Disk • Zero Master Password Hash Stored • Fail Closed
// =============================================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeStorage } = require('electron');

const VAULT_FORMAT_VERSION = 2;
const SCRYPT_PARAMS = Object.freeze({
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024 // 32 MB limit
});

class VaultManager {
  /**
   * @param {string} userDataPath Path to application user data directory
   */
  constructor(userDataPath) {
    this.userDataPath = userDataPath;
    this.vaultFilePath = path.join(userDataPath, 'staunt_credentials.json');
    this.legacySettingsPath = path.join(userDataPath, 'staunt_settings.json');
    
    // In-memory key state (kept in memory ONLY while unlocked)
    this._activeDek = null; // Buffer (32 bytes)
    this._isUnlocked = false;
    this._vaultMeta = null;
    this._credentials = []; // Decrypted or wrapped in-memory cache
    this._failedUnlockAttempts = 0;
    this._lastFailedAttemptTime = 0;
  }

  // ===========================================================================
  // 1. CRYPTOGRAPHIC PRIMITIVES
  // ===========================================================================

  /**
   * Generate a fresh 256-bit cryptographically secure random DEK
   * @returns {Buffer} 32-byte key
   */
  generateDek() {
    return crypto.randomBytes(32);
  }

  /**
   * Encrypt a plaintext string using AES-256-GCM with a fresh 96-bit nonce
   * @param {Buffer} dek 32-byte data encryption key
   * @param {string} plaintext Secret text to encrypt
   * @returns {{ v: number, nonce: string, ciphertext: string, tag: string }}
   */
  encryptPassword(dek, plaintext) {
    if (!Buffer.isBuffer(dek) || dek.length !== 32) {
      throw new Error('Invalid DEK buffer: must be 32 bytes');
    }
    const nonce = crypto.randomBytes(12); // 96-bit nonce
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, nonce);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
      v: VAULT_FORMAT_VERSION,
      nonce: nonce.toString('hex'),
      ciphertext: ciphertext.toString('hex'),
      tag: tag.toString('hex')
    };
  }

  /**
   * Decrypt an encrypted password object using AES-256-GCM
   * @param {Buffer} dek 32-byte data encryption key
   * @param {{ v: number, nonce: string, ciphertext: string, tag: string }} encObj
   * @returns {string|null} Plaintext password or null if authentication fails
   */
  decryptPassword(dek, encObj) {
    if (!Buffer.isBuffer(dek) || dek.length !== 32) return null;
    if (!encObj || typeof encObj !== 'object') return null;
    try {
      const nonce = Buffer.from(encObj.nonce, 'hex');
      const ciphertext = Buffer.from(encObj.ciphertext, 'hex');
      const tag = Buffer.from(encObj.tag, 'hex');
      if (nonce.length !== 12 || tag.length !== 16) return null;

      const decipher = crypto.createDecipheriv('aes-256-gcm', dek, nonce);
      decipher.setAuthTag(tag);
      const plaintext = decipher.update(ciphertext, null, 'utf8') + decipher.final('utf8');
      return plaintext;
    } catch (_) {
      return null;
    }
  }

  /**
   * Derive a 256-bit wrapping key from master password using Scrypt
   */
  deriveWrappingKey(masterPassword, salt) {
    return crypto.scryptSync(masterPassword, salt, 32, {
      N: SCRYPT_PARAMS.N,
      r: SCRYPT_PARAMS.r,
      p: SCRYPT_PARAMS.p,
      maxmem: SCRYPT_PARAMS.maxmem
    });
  }

  /**
   * Wrap (encrypt) the DEK using a master password with AES-256-GCM
   */
  wrapDekWithPassword(dek, masterPassword) {
    const salt = crypto.randomBytes(16);
    const wrappingKey = this.deriveWrappingKey(masterPassword, salt);
    const nonce = crypto.randomBytes(12);

    const cipher = crypto.createCipheriv('aes-256-gcm', wrappingKey, nonce);
    const wrappedDek = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();

    // Clean up wrapping key buffer
    wrappingKey.fill(0);

    return {
      dekProtection: 'master_password',
      salt: salt.toString('hex'),
      nonce: nonce.toString('hex'),
      wrappedDek: wrappedDek.toString('hex'),
      tag: tag.toString('hex'),
      kdfParams: { ...SCRYPT_PARAMS }
    };
  }

  /**
   * Unwrap (decrypt & authenticate) the DEK using the master password
   * Returns DEK Buffer if authentic, null if password incorrect or tampered
   */
  unwrapDekWithPassword(wrapMeta, masterPassword) {
    try {
      const salt = Buffer.from(wrapMeta.salt, 'hex');
      const nonce = Buffer.from(wrapMeta.nonce, 'hex');
      const wrappedDek = Buffer.from(wrapMeta.wrappedDek, 'hex');
      const tag = Buffer.from(wrapMeta.tag, 'hex');

      const wrappingKey = this.deriveWrappingKey(masterPassword, salt);
      const decipher = crypto.createDecipheriv('aes-256-gcm', wrappingKey, nonce);
      decipher.setAuthTag(tag);

      const dek = Buffer.concat([decipher.update(wrappedDek), decipher.final()]);
      wrappingKey.fill(0);

      if (dek.length !== 32) {
        dek.fill(0);
        return null;
      }
      return dek;
    } catch (_) {
      return null;
    }
  }

  /**
   * Wrap DEK using OS-protected safeStorage (DPAPI on Windows)
   */
  wrapDekWithSafeStorage(dek) {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      throw new Error('OS-level secure credential storage (DPAPI) is not available on this machine.');
    }
    const encryptedBuf = safeStorage.encryptString(dek.toString('hex'));
    return {
      dekProtection: 'os_safe_storage',
      wrappedDek: encryptedBuf.toString('hex')
    };
  }

  /**
   * Unwrap DEK using OS-protected safeStorage
   */
  unwrapDekWithSafeStorage(wrapMeta) {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) return null;
    try {
      const encryptedBuf = Buffer.from(wrapMeta.wrappedDek, 'hex');
      const dekHex = safeStorage.decryptString(encryptedBuf);
      const dek = Buffer.from(dekHex, 'hex');
      if (dek.length !== 32) return null;
      return dek;
    } catch (_) {
      return null;
    }
  }

  // ===========================================================================
  // 2. VAULT INITIALIZATION & LIFECYCLE
  // ===========================================================================

  /**
   * Initialize vault on application startup.
   * Handles legacy detection, format upgrade, and initial lock status.
   */
  initialize() {
    if (!fs.existsSync(this.vaultFilePath)) {
      // Empty new vault
      this._vaultMeta = null;
      this._credentials = [];
      this._isUnlocked = false;
      return { initialized: true, state: 'empty' };
    }

    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(this.vaultFilePath, 'utf8'));
    } catch (err) {
      console.error('[VAULT] Corrupt vault file detected:', err.message);
      return { initialized: false, error: 'Vault file corrupt or unreadable' };
    }

    // Check if legacy format (Array of entries)
    if (Array.isArray(raw)) {
      console.log('[VAULT] Detected legacy v1 vault format. Preparing for migration...');
      return this._handleLegacyStartup(raw);
    }

    // Hardened v2 Vault Format
    if (raw && raw.version === VAULT_FORMAT_VERSION && raw.meta) {
      this._vaultMeta = raw.meta;
      this._credentials = Array.isArray(raw.credentials) ? raw.credentials : [];

      if (this._vaultMeta.dekProtection === 'master_password') {
        // Vault has master password: Start LOCKED
        this._isUnlocked = false;
        this._zeroiseDek();
        console.log('[VAULT] Vault initialized in LOCKED state (Master Password configured).');
        return { initialized: true, state: 'locked_master_password' };
      } else if (this._vaultMeta.dekProtection === 'os_safe_storage') {
        // OS protected storage: Try to unwrap DEK automatically
        const dek = this.unwrapDekWithSafeStorage(this._vaultMeta);
        if (dek) {
          this._activeDek = dek;
          this._isUnlocked = true;
          console.log('[VAULT] Vault unlocked via OS safeStorage (DPAPI).');
          return { initialized: true, state: 'unlocked_os_storage' };
        } else {
          this._isUnlocked = false;
          this._zeroiseDek();
          console.warn('[VAULT] OS safeStorage failed to decrypt DEK. Vault locked.');
          return { initialized: true, state: 'locked_os_storage_failed' };
        }
      }
    }

    return { initialized: false, error: 'Unrecognized vault schema format' };
  }

  /**
   * Unlock the vault
   * @param {string} [masterPassword] Required if master password is configured
   */
  unlock(masterPassword = '') {
    // Failed attempt throttling: exponential delay if repeated failures
    const now = Date.now();
    if (this._failedUnlockAttempts >= 3) {
      const waitTime = Math.min(5000, Math.pow(2, this._failedUnlockAttempts - 3) * 500);
      if (now - this._lastFailedAttemptTime < waitTime) {
        const remainingSec = Math.ceil((waitTime - (now - this._lastFailedAttemptTime)) / 1000);
        return { ok: false, error: `Too many failed unlock attempts. Please wait ${remainingSec}s.` };
      }
    }

    if (!this._vaultMeta) {
      // No vault configuration yet
      this._isUnlocked = true;
      return { ok: true };
    }

    if (this._vaultMeta.dekProtection === 'master_password') {
      if (!masterPassword || typeof masterPassword !== 'string') {
        this._recordFailedUnlock();
        return { ok: false, error: 'Master password required' };
      }
      const dek = this.unwrapDekWithPassword(this._vaultMeta, masterPassword);
      if (!dek) {
        this._recordFailedUnlock();
        return { ok: false, error: 'Incorrect master password' };
      }
      this._zeroiseDek();
      this._activeDek = dek;
      this._isUnlocked = true;
      this._failedUnlockAttempts = 0;
      return { ok: true };
    }

    if (this._vaultMeta.dekProtection === 'os_safe_storage') {
      const dek = this.unwrapDekWithSafeStorage(this._vaultMeta);
      if (!dek) {
        return { ok: false, error: 'Failed to access OS-protected encryption key.' };
      }
      this._zeroiseDek();
      this._activeDek = dek;
      this._isUnlocked = true;
      return { ok: true };
    }

    return { ok: false, error: 'Unknown DEK protection type' };
  }

  /**
   * Lock the vault and zeroise DEK from memory
   */
  lock() {
    this._zeroiseDek();
    this._isUnlocked = false;
    return { ok: true, locked: true };
  }

  isUnlocked() {
    return Boolean(this._isUnlocked && this._activeDek && this._activeDek.length === 32);
  }

  hasMasterPassword() {
    return Boolean(this._vaultMeta && this._vaultMeta.dekProtection === 'master_password');
  }

  isVaultLocked() {
    return !this.isUnlocked();
  }

  _recordFailedUnlock() {
    this._failedUnlockAttempts++;
    this._lastFailedAttemptTime = Date.now();
  }

  _zeroiseDek() {
    if (this._activeDek && Buffer.isBuffer(this._activeDek)) {
      try {
        this._activeDek.fill(0);
      } catch (_) {}
    }
    this._activeDek = null;
  }

  // ===========================================================================
  // 3. MASTER PASSWORD MANAGEMENT
  // ===========================================================================

  /**
   * Set or update the Master Password.
   * If a master password exists, currentPassword must unwrap the DEK first.
   */
  setMasterPassword(currentPassword, newPassword) {
    const cleanNew = String(newPassword || '').trim();

    // 1. Ensure we have an active DEK or can unlock it
    let dek = null;
    if (this.hasMasterPassword()) {
      dek = this.unwrapDekWithPassword(this._vaultMeta, String(currentPassword || ''));
      if (!dek) {
        return { ok: false, error: 'Current master password incorrect' };
      }
    } else if (this._vaultMeta && this._vaultMeta.dekProtection === 'os_safe_storage') {
      dek = this.unwrapDekWithSafeStorage(this._vaultMeta);
      if (!dek && this._activeDek) dek = Buffer.from(this._activeDek);
    } else if (this._activeDek) {
      dek = Buffer.from(this._activeDek);
    } else {
      dek = this.generateDek();
    }

    if (!dek || dek.length !== 32) {
      return { ok: false, error: 'Unable to derive or unwrap Vault DEK' };
    }

    try {
      if (cleanNew) {
        // Configure/Change Master Password
        const newWrap = this.wrapDekWithPassword(dek, cleanNew);
        this._vaultMeta = newWrap;
        this._zeroiseDek();
        this._activeDek = dek;
        this._isUnlocked = true;
        this._failedUnlockAttempts = 0;
        this._saveVaultToDisk();

        // Clear legacy master password hashes from settings if present
        this._cleanLegacySettings();

        return { ok: true, hasMasterPassword: true };
      } else {
        // Remove Master Password -> Switch to OS safeStorage protection
        const osWrap = this.wrapDekWithSafeStorage(dek);
        this._vaultMeta = osWrap;
        this._zeroiseDek();
        this._activeDek = dek;
        this._isUnlocked = true;
        this._saveVaultToDisk();
        this._cleanLegacySettings();

        return { ok: true, hasMasterPassword: false };
      }
    } catch (err) {
      if (dek) dek.fill(0);
      return { ok: false, error: err.message };
    }
  }

  // ===========================================================================
  // 4. CREDENTIAL CRUD OPERATIONS (ENFORCES VAULT LOCK)
  // ===========================================================================

  /**
   * Save or update a credential
   */
  saveCredential(origin, username, password) {
    if (!this.isUnlocked()) {
      return { ok: false, error: 'Vault is locked. Unlock vault before saving credentials.' };
    }
    const org = String(origin || '').trim().toLowerCase().slice(0, 512);
    const user = String(username || '').trim().slice(0, 256);
    const pass = String(password || '').slice(0, 1024);
    if (!org || !pass) return { ok: false, error: 'Origin and password required' };

    // Ensure DEK is available
    if (!this._activeDek) {
      return { ok: false, error: 'Vault DEK not active in memory' };
    }

    const encObj = this.encryptPassword(this._activeDek, pass);
    const now = Date.now();
    const existingIdx = this._credentials.findIndex(c => c.origin === org && c.username === user);

    if (existingIdx !== -1) {
      this._credentials[existingIdx].encPassword = encObj;
      this._credentials[existingIdx].updatedAt = now;
    } else {
      this._credentials.unshift({
        id: now.toString(36) + Math.random().toString(36).substr(2, 6),
        origin: org,
        username: user,
        encPassword: encObj,
        createdAt: now,
        updatedAt: now
      });
    }

    this._saveVaultToDisk();
    return { ok: true };
  }

  /**
   * Retrieve credentials for a given origin (usernames only, passwords remain encrypted)
   */
  getCredentialsForOrigin(origin) {
    if (!this.isUnlocked()) return [];
    const org = String(origin || '').trim().toLowerCase();
    if (!org) return [];
    return this._credentials
      .filter(c => c.origin === org)
      .map(c => ({ id: c.id, origin: c.origin, username: c.username, createdAt: c.createdAt, updatedAt: c.updatedAt }));
  }

  /**
   * Retrieve all saved credentials (usernames and origins only)
   */
  getAllCredentials() {
    if (!this.isUnlocked()) return [];
    return this._credentials.map(c => ({
      id: c.id,
      origin: c.origin,
      username: c.username,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }));
  }

  /**
   * Check if credential exists for an origin
   */
  hasCredential(origin) {
    if (!this.isUnlocked()) return false;
    const org = String(origin || '').trim().toLowerCase();
    return this._credentials.some(c => c.origin === org);
  }

  /**
   * Decrypt and retrieve password for a specific credential ID
   */
  getPassword(id) {
    if (!this.isUnlocked() || !this._activeDek) return null;
    const cleanId = String(id || '').trim();
    const cred = this._credentials.find(c => c.id === cleanId);
    if (!cred || !cred.encPassword) return null;

    return this.decryptPassword(this._activeDek, cred.encPassword);
  }

  /**
   * Delete a credential by ID
   */
  deleteCredential(id) {
    if (!this.isUnlocked()) return { ok: false, error: 'Vault is locked' };
    const cleanId = String(id || '').trim();
    const before = this._credentials.length;
    this._credentials = this._credentials.filter(c => c.id !== cleanId);
    if (this._credentials.length < before) {
      this._saveVaultToDisk();
      return { ok: true };
    }
    return { ok: false, error: 'Credential not found' };
  }

  /**
   * Delete all credentials
   */
  deleteAllCredentials() {
    if (!this.isUnlocked()) return { ok: false, error: 'Vault is locked' };
    this._credentials = [];
    this._saveVaultToDisk();
    return { ok: true };
  }

  // ===========================================================================
  // 5. SAFE ATOMIC DISK PERSISTENCE & VERIFICATION
  // ===========================================================================

  _saveVaultToDisk() {
    // If we have no meta yet, generate default OS safeStorage wrap
    if (!this._vaultMeta) {
      if (!this._activeDek) this._activeDek = this.generateDek();
      this._vaultMeta = this.wrapDekWithSafeStorage(this._activeDek);
    }

    const payload = {
      version: VAULT_FORMAT_VERSION,
      updatedAt: Date.now(),
      meta: this._vaultMeta,
      credentials: this._credentials
    };

    const serialized = JSON.stringify(payload, null, 2);
    const tmpPath = `${this.vaultFilePath}.${Date.now()}.tmp`;
    const bakPath = `${this.vaultFilePath}.bak`;

    try {
      // 1. Write to temporary file
      fs.writeFileSync(tmpPath, serialized, 'utf8');

      // 2. Validate temporary file parses back cleanly
      const verifyParsed = JSON.parse(fs.readFileSync(tmpPath, 'utf8'));
      if (verifyParsed.version !== VAULT_FORMAT_VERSION) {
        throw new Error('Temporary vault validation check failed');
      }

      // 3. Backup existing vault file
      if (fs.existsSync(this.vaultFilePath)) {
        fs.copyFileSync(this.vaultFilePath, bakPath);
      }

      // 4. Atomic rename replacement
      fs.renameSync(tmpPath, this.vaultFilePath);
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch (_) {}
      }
      console.error('[VAULT] Atomic write failed:', err);
      throw err;
    }
  }

  // ===========================================================================
  // 6. SAFE LEGACY MIGRATION (v1 -> v2)
  // ===========================================================================

  _getLegacyKey() {
    const seed = crypto.createHash('sha256')
      .update(this.userDataPath + 'STAUNT_VAULT_V1_KEY')
      .digest();
    return crypto.scryptSync(seed, 'staunt-credentials-salt-v1', 32);
  }

  _decryptLegacyPassword(stored) {
    try {
      const key = this._getLegacyKey();
      const { iv, enc, tag } = JSON.parse(stored);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
      decipher.setAuthTag(Buffer.from(tag, 'hex'));
      return decipher.update(Buffer.from(enc, 'hex')) + decipher.final('utf8');
    } catch (_) {
      return null;
    }
  }

  _handleLegacyStartup(legacyArray) {
    // Check if legacy settings contained a master password hash
    let hasLegacyMasterPassword = false;
    let legacyHash = null;
    let legacySalt = null;

    if (fs.existsSync(this.legacySettingsPath)) {
      try {
        const settings = JSON.parse(fs.readFileSync(this.legacySettingsPath, 'utf8'));
        if (settings && settings.masterPasswordHash) {
          hasLegacyMasterPassword = true;
          legacyHash = settings.masterPasswordHash;
          legacySalt = settings.masterPasswordSalt || 'staunt-master-salt-v1';
        }
      } catch (_) {}
    }

    if (hasLegacyMasterPassword) {
      // Requires legacy password before migrating!
      this._legacyPendingMigration = {
        credentials: legacyArray,
        legacyHash,
        legacySalt
      };
      this._isUnlocked = false;
      return { initialized: true, state: 'migration_pending_password' };
    } else {
      // No legacy master password: Migrate immediately using safeStorage
      return this.migrateLegacyVault(null, legacyArray);
    }
  }

  /**
   * Migrate legacy records to v2 vault format
   */
  migrateLegacyVault(masterPassword = null, legacyArray = null) {
    const sourceRecords = legacyArray || (this._legacyPendingMigration ? this._legacyPendingMigration.credentials : []);
    if (!Array.isArray(sourceRecords) || sourceRecords.length === 0) {
      // Nothing to migrate, establish fresh v2 vault
      this._activeDek = this.generateDek();
      this._vaultMeta = masterPassword ? this.wrapDekWithPassword(this._activeDek, masterPassword) : this.wrapDekWithSafeStorage(this._activeDek);
      this._credentials = [];
      this._isUnlocked = true;
      this._saveVaultToDisk();
      return { ok: true, migratedCount: 0 };
    }

    // Verify old password if pending password was required
    if (this._legacyPendingMigration && this._legacyPendingMigration.legacyHash) {
      const inputHash = crypto.scryptSync(String(masterPassword || ''), this._legacyPendingMigration.legacySalt, 32).toString('hex');
      if (inputHash !== this._legacyPendingMigration.legacyHash) {
        return { ok: false, error: 'Incorrect master password for legacy vault migration' };
      }
    }

    // Preserve forensic backup of legacy credentials before modifying anything
    const backupLegacyPath = path.join(this.userDataPath, `staunt_credentials_legacy_backup_${Date.now()}.json`);
    try {
      fs.writeFileSync(backupLegacyPath, JSON.stringify(sourceRecords, null, 2), 'utf8');
    } catch (_) {}

    // Decrypt all legacy records first
    const decryptedList = [];
    for (const item of sourceRecords) {
      let plain = null;
      if (item.encryptedPassword) {
        plain = this._decryptLegacyPassword(item.encryptedPassword);
      }
      if (plain === null) {
        console.warn(`[VAULT MIGRATION] Warning: record ${item.id} could not be decrypted with legacy key.`);
      }
      decryptedList.push({
        id: item.id || Date.now().toString(36) + Math.random().toString(36).substr(2, 6),
        origin: item.origin,
        username: item.username,
        plaintext: plain,
        createdAt: item.createdAt || Date.now(),
        updatedAt: item.updatedAt || Date.now()
      });
    }

    // Generate new random 256-bit DEK
    const newDek = this.generateDek();
    let newMeta;
    try {
      if (masterPassword) {
        newMeta = this.wrapDekWithPassword(newDek, masterPassword);
      } else {
        newMeta = this.wrapDekWithSafeStorage(newDek);
      }
    } catch (err) {
      newDek.fill(0);
      return { ok: false, error: `Failed to wrap new DEK: ${err.message}` };
    }

    // Encrypt all records into v2 format with fresh 96-bit nonces
    const migratedCredentials = [];
    for (const item of decryptedList) {
      if (item.plaintext !== null) {
        const encObj = this.encryptPassword(newDek, item.plaintext);
        migratedCredentials.push({
          id: item.id,
          origin: item.origin,
          username: item.username,
          encPassword: encObj,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt
        });
      }
    }

    // Atomic write of new vault file
    this._vaultMeta = newMeta;
    this._credentials = migratedCredentials;
    this._activeDek = newDek;
    this._isUnlocked = true;
    this._failedUnlockAttempts = 0;
    this._legacyPendingMigration = null;

    try {
      this._saveVaultToDisk();

      // Independent verification: Re-read file from disk and verify every record decrypts cleanly
      const diskVault = JSON.parse(fs.readFileSync(this.vaultFilePath, 'utf8'));
      if (diskVault.version !== VAULT_FORMAT_VERSION) {
        throw new Error('Verification check failed: file version mismatch on disk');
      }
      for (const cred of diskVault.credentials) {
        const check = this.decryptPassword(this._activeDek, cred.encPassword);
        if (check === null) {
          throw new Error(`Integrity check failed: Record ${cred.id} failed independent decryption.`);
        }
      }

      console.log(`[VAULT MIGRATION] Successfully migrated and verified ${migratedCredentials.length} credentials into v2 format.`);
      this._cleanLegacySettings();

      return { ok: true, migratedCount: migratedCredentials.length };
    } catch (err) {
      // Migration failed: Rollback from forensic backup
      if (fs.existsSync(backupLegacyPath)) {
        fs.copyFileSync(backupLegacyPath, this.vaultFilePath);
      }
      return { ok: false, error: `Migration failed and rolled back: ${err.message}` };
    }
  }

  _cleanLegacySettings() {
    if (fs.existsSync(this.legacySettingsPath)) {
      try {
        const settings = JSON.parse(fs.readFileSync(this.legacySettingsPath, 'utf8'));
        if (settings && (settings.masterPasswordHash || settings.masterPasswordSalt)) {
          delete settings.masterPasswordHash;
          delete settings.masterPasswordSalt;
          fs.writeFileSync(this.legacySettingsPath, JSON.stringify(settings, null, 2), 'utf8');
        }
      } catch (_) {}
    }
  }
}

module.exports = {
  VaultManager,
  VAULT_FORMAT_VERSION,
  SCRYPT_PARAMS
};

// =============================================================================
// STAUNT DESKTOP — STORAGE INTEGRITY MANAGEMENT ENGINE
// Atomic File I/O • Backup Verification • Corruption Recovery • Forensic Copies
// =============================================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class StorageIntegrity {
  constructor(userDataPath, healthMonitor = null) {
    this.userDataPath = userDataPath;
    this.healthMonitor = healthMonitor;
    this._writeQueues = new Map(); // path -> Promise queue to serialize concurrent writes
  }

  setHealthMonitor(monitor) {
    this.healthMonitor = monitor;
  }

  /**
   * Calculate SHA256 checksum of a buffer or string
   */
  checksum(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Read JSON file with automated backup recovery and forensic preservation
   * @param {string} filePath Absolute path to file
   * @param {*} defaultFallback Default value if file missing
   * @returns {*} Parsed data or fallback
   */
  readJsonSafe(filePath, defaultFallback = null) {
    if (!fs.existsSync(filePath)) {
      return defaultFallback;
    }

    let raw;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
      if (!raw || !raw.trim()) {
        throw new Error('File is empty or whitespace only');
      }
      return JSON.parse(raw);
    } catch (parseErr) {
      console.error(`[STORAGE INTEGRITY] Corruption detected in ${path.basename(filePath)}: ${parseErr.message}`);

      // 1. Preserve forensic copy of corrupt data
      const timestamp = Date.now();
      const forensicPath = `${filePath}.corrupt.${timestamp}`;
      try {
        if (raw !== undefined) {
          fs.writeFileSync(forensicPath, raw, 'utf8');
        } else {
          fs.copyFileSync(filePath, forensicPath);
        }
        console.warn(`[STORAGE INTEGRITY] Forensic copy saved to ${path.basename(forensicPath)}`);
      } catch (copyErr) {
        console.error('[STORAGE INTEGRITY] Failed to write forensic copy:', copyErr);
      }

      // 2. Attempt recovery from .bak file
      const bakPath = `${filePath}.bak`;
      if (fs.existsSync(bakPath)) {
        try {
          const bakRaw = fs.readFileSync(bakPath, 'utf8');
          const bakData = JSON.parse(bakRaw);
          console.log(`[STORAGE INTEGRITY] Successfully recovered ${path.basename(filePath)} from verified backup.`);

          // Re-establish recovered data as primary
          this.writeJsonAtomicSync(filePath, bakData);

          if (this.healthMonitor) {
            this.healthMonitor.recordEvent({
              subsystem: 'storage',
              type: 'recovery',
              severity: 'warning',
              message: `Corrupted file ${path.basename(filePath)} was safely restored from verified backup.`,
              file: filePath
            });
          }
          return bakData;
        } catch (bakErr) {
          console.error(`[STORAGE INTEGRITY] Backup file ${path.basename(bakPath)} is also corrupt: ${bakErr.message}`);
        }
      }

      // 3. If no valid backup, report critical condition but NEVER delete original
      if (this.healthMonitor) {
        this.healthMonitor.recordEvent({
          subsystem: 'storage',
          type: 'corruption',
          severity: 'critical',
          message: `Unrecoverable corruption in ${path.basename(filePath)}. Original preserved as forensic copy.`,
          file: filePath,
          forensicPath
        });
      }

      return defaultFallback;
    }
  }

  /**
   * Atomic serialized JSON file write with validation and automatic .bak retention
   * @param {string} filePath Target file path
   * @param {*} data Data object to serialize
   * @returns {Promise<boolean>}
   */
  async writeJsonAtomic(filePath, data) {
    const queue = this._writeQueues.get(filePath) || Promise.resolve();
    const writeOp = queue.then(async () => {
      return this._executeAtomicWrite(filePath, data);
    }).catch(err => {
      console.error(`[STORAGE INTEGRITY] Write queue error on ${path.basename(filePath)}:`, err);
      return false;
    });

    this._writeQueues.set(filePath, writeOp);
    return writeOp;
  }

  /**
   * Synchronous atomic JSON write (for shutdown or synchronous operations)
   */
  writeJsonAtomicSync(filePath, data) {
    return this._executeAtomicWrite(filePath, data);
  }

  _executeAtomicWrite(filePath, data) {
    const serialized = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    const tmpPath = `${filePath}.${Date.now()}.${Math.random().toString(36).substr(2, 5)}.tmp`;
    const bakPath = `${filePath}.bak`;

    try {
      // 1. Ensure directory exists
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // 2. Write to temporary file
      fs.writeFileSync(tmpPath, serialized, 'utf8');

      // 3. Verify written temporary file can be parsed
      JSON.parse(fs.readFileSync(tmpPath, 'utf8'));

      // 4. Update backup copy if target file currently exists
      if (fs.existsSync(filePath)) {
        fs.copyFileSync(filePath, bakPath);
      }

      // 5. Atomic rename to target
      fs.renameSync(tmpPath, filePath);
      return true;
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch (_) {}
      }
      console.error(`[STORAGE INTEGRITY] Failed atomic write for ${path.basename(filePath)}:`, err.message);
      if (this.healthMonitor) {
        this.healthMonitor.recordEvent({
          subsystem: 'storage',
          type: 'write_failure',
          severity: 'warning',
          message: `Atomic write failed for ${path.basename(filePath)}: ${err.message}`,
          file: filePath
        });
      }
      return false;
    }
  }
}

module.exports = {
  StorageIntegrity
};

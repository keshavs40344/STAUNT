// =============================================================================
// STAUNT DESKTOP — DIAGNOSTICS & FAILURE CLASSIFIER
// Failure Categorization • Sanitized Telemetry • Zero Secret Exposure
// =============================================================================

const os = require('os');

const FailureCategory = Object.freeze({
  RECOVERABLE: 'recoverable',
  USER_CONFIRMATION: 'user_confirmation',
  CRITICAL: 'critical',
  EXTERNAL: 'external',
  UNKNOWN: 'unknown'
});

class DiagnosticsEngine {
  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
    this.events = [];
  }

  /**
   * Classify an error or event based on subsystem and error characteristics
   * @param {string} subsystem Subsystem identifier
   * @param {Error|string|object} error Error or details
   * @returns {string} FailureCategory
   */
  classifyFailure(subsystem, error) {
    const message = (error && error.message) ? error.message : String(error || '');
    const code = (error && error.code) ? String(error.code) : '';
    const lower = message.toLowerCase();

    // 1. External Network & Remote Web Failures
    if (
      code === 'ENOTFOUND' ||
      code === 'ERR_NAME_NOT_RESOLVED' ||
      code === 'ERR_CONNECTION_REFUSED' ||
      code === 'ERR_CONNECTION_RESET' ||
      code === 'ERR_INTERNET_DISCONNECTED' ||
      code === 'ETIMEDOUT' ||
      code === 'ERR_CERT_COMMON_NAME_INVALID' ||
      code === 'ERR_CERT_DATE_INVALID' ||
      code === 'ERR_CERT_AUTHORITY_INVALID' ||
      lower.includes('cert_') ||
      lower.includes('status code 500') ||
      lower.includes('status code 502') ||
      lower.includes('status code 503') ||
      lower.includes('status code 504')
    ) {
      return FailureCategory.EXTERNAL;
    }

    // 2. Critical Security & Data Integrity Failures
    if (
      subsystem === 'vault' &&
      (lower.includes('auth tag') || lower.includes('tamper') || lower.includes('corrupt') || lower.includes('decryption failed'))
    ) {
      return FailureCategory.CRITICAL;
    }
    if (lower.includes('enospc') || lower.includes('disk full') || lower.includes('out of memory')) {
      return FailureCategory.CRITICAL;
    }

    // 3. User Confirmation Required
    if (
      subsystem === 'tabs' &&
      (lower.includes('unresponsive') || lower.includes('unsaved') || lower.includes('form dirty'))
    ) {
      return FailureCategory.USER_CONFIRMATION;
    }

    // 4. Recoverable Failures
    if (
      lower.includes('enoent') || // missing directory or file
      lower.includes('recovered from backup') ||
      lower.includes('orphaned view') ||
      lower.includes('interrupted download') ||
      lower.includes('stale progress') ||
      lower.includes('renderer crash')
    ) {
      return FailureCategory.RECOVERABLE;
    }

    return FailureCategory.UNKNOWN;
  }

  /**
   * Sanitize an object or string to remove sensitive keys, credentials and tokens
   */
  sanitize(input) {
    if (!input) return input;
    if (typeof input === 'string') {
      return input
        .replace(/(password|passwd|pwd|token|auth|key|secret|credential)=[^&\s]+/gi, '$1=[REDACTED]')
        .replace(/("password"|"token"|"secret"|"dek"):\s*"[^"]+"/gi, '$1:"[REDACTED]"');
    }
    if (typeof input === 'object') {
      try {
        const copy = JSON.parse(JSON.stringify(input));
        this._scrubObject(copy);
        return copy;
      } catch (_) {
        return '[UNSERIALIZABLE DATA]';
      }
    }
    return input;
  }

  _scrubObject(obj) {
    if (!obj || typeof obj !== 'object') return;
    const sensitiveKeys = ['password', 'passwd', 'pwd', 'token', 'auth', 'key', 'secret', 'credential', 'dek', 'plaintext'];
    for (const k of Object.keys(obj)) {
      if (sensitiveKeys.some(sk => k.toLowerCase().includes(sk))) {
        obj[k] = '[REDACTED]';
      } else if (typeof obj[k] === 'object') {
        this._scrubObject(obj[k]);
      }
    }
  }

  /**
   * Record a diagnostic event into the bounded ring buffer
   */
  logEvent(subsystem, severity, message, metadata = null) {
    const classification = this.classifyFailure(subsystem, metadata || message);
    const sanitizedMeta = this.sanitize(metadata);
    const entry = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2, 4),
      timestamp: new Date().toISOString(),
      subsystem,
      severity, // 'info', 'warning', 'critical'
      classification,
      message: typeof message === 'string' ? this.sanitize(message) : String(message),
      metadata: sanitizedMeta
    };

    this.events.unshift(entry);
    if (this.events.length > this.maxEntries) {
      this.events.pop();
    }
    return entry;
  }

  /**
   * Generate a full, sanitized diagnostic report for export
   */
  generateReport(healthSummary = {}) {
    return {
      appName: 'Staunt Browser Ultra',
      reportVersion: '2.0.2',
      generatedAt: new Date().toISOString(),
      system: {
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
        totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
        freeMemoryMB: Math.round(os.freemem() / (1024 * 1024)),
        nodeVersion: process.versions.node,
        electronVersion: process.versions.electron,
        chromeVersion: process.versions.chrome
      },
      health: healthSummary,
      recentEvents: this.events.slice(0, 50)
    };
  }
}

module.exports = {
  DiagnosticsEngine,
  FailureCategory
};

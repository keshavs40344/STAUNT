// =============================================================================
// STAUNT DESKTOP — CENTRAL HEALTH MANAGEMENT & AUTOMATION ENGINE
// Subsystem Health Tracking • Startup Self-Check • Auto Diagnostics • Event Bus
// =============================================================================

const fs = require('fs');
const path = require('path');
let electronApp = null;
try {
  const electron = require('electron');
  if (electron && typeof electron === 'object' && electron.app) {
    electronApp = electron.app;
  }
} catch (_) {}

const SubsystemStatus = Object.freeze({
  HEALTHY: 'healthy',
  WARNING: 'warning',
  REPAIRING: 'repairing',
  RECOVERED: 'recovered',
  ACTION_REQUIRED: 'action_required',
  CRITICAL: 'critical'
});

class HealthMonitor {
  constructor(userDataPath, diagnostics, storageIntegrity, selfHealing, vaultManager) {
    this.userDataPath = userDataPath;
    this.diagnostics = diagnostics;
    this.storageIntegrity = storageIntegrity;
    this.selfHealing = selfHealing;
    this.vaultManager = vaultManager;

    this.subsystems = {
      runtime: { status: SubsystemStatus.HEALTHY, message: 'Electron/Chromium runtime normal', lastCheck: Date.now() },
      storage: { status: SubsystemStatus.HEALTHY, message: 'All storage vaults verified', lastCheck: Date.now() },
      vault: { status: SubsystemStatus.HEALTHY, message: 'Password vault secure', lastCheck: Date.now() },
      ipc: { status: SubsystemStatus.HEALTHY, message: 'IPC communication healthy', lastCheck: Date.now() },
      tabs: { status: SubsystemStatus.HEALTHY, message: 'All renderers active', lastCheck: Date.now() },
      downloads: { status: SubsystemStatus.HEALTHY, message: 'Download subsystem ready', lastCheck: Date.now() },
      memory: { status: SubsystemStatus.HEALTHY, message: 'Memory working set within bounds', lastCheck: Date.now() },
      recovery: { status: SubsystemStatus.HEALTHY, message: 'Self-healing engine active', lastCheck: Date.now() }
    };

    this._listeners = new Set();
    this._periodicTimer = null;
    this._appStartTime = Date.now();
  }

  // ===========================================================================
  // 1. STARTUP SELF-CHECK
  // ===========================================================================

  async runStartupSelfCheck(options = {}) {
    console.log('[HEALTH MONITOR] Executing startup self-check...');
    const issuesFound = [];
    const repairsPerformed = [];

    // 1. Verify required folder structure
    const requiredDirs = [
      this.userDataPath,
      path.join(this.userDataPath, 'Crashpad'),
      path.join(this.userDataPath, 'backups'),
      options.downloadPath || (electronApp && typeof electronApp.getPath === 'function' ? path.join(electronApp.getPath('downloads'), 'Staunt') : path.join(this.userDataPath, 'downloads'))
    ];
    const dirRepair = await this.selfHealing.repairMissingDirectories(requiredDirs);
    if (dirRepair.success && dirRepair.details && dirRepair.details.some(d => d.recreated)) {
      repairsPerformed.push('Recreated missing directories');
    }

    // 2. Storage Vaults verification
    const storageFiles = [
      { name: 'settings', path: path.join(this.userDataPath, 'staunt_settings.json') },
      { name: 'history', path: path.join(this.userDataPath, 'staunt_history_vault.json') },
      { name: 'bookmarks', path: path.join(this.userDataPath, 'staunt_bookmarks_vault.json') },
      { name: 'downloads', path: path.join(this.userDataPath, 'staunt_downloads_vault.json') },
      { name: 'readingList', path: path.join(this.userDataPath, 'staunt_reading_list.json') }
    ];

    for (const item of storageFiles) {
      if (fs.existsSync(item.path)) {
        try {
          const raw = fs.readFileSync(item.path, 'utf8');
          JSON.parse(raw);
        } catch (err) {
          issuesFound.push(`Corrupt ${item.name} file`);
          // Self-heal via StorageIntegrity
          this.storageIntegrity.readJsonSafe(item.path, null);
          repairsPerformed.push(`Restored ${item.name} from backup`);
        }
      }
    }

    // 3. Password Vault verification
    if (this.vaultManager) {
      const vInit = this.vaultManager.initialize();
      if (!vInit.initialized) {
        this.updateSubsystem('vault', SubsystemStatus.CRITICAL, vInit.error || 'Vault initialization failed');
        issuesFound.push(`Vault error: ${vInit.error}`);
      } else {
        if (vInit.state === 'locked_master_password') {
          this.updateSubsystem('vault', SubsystemStatus.HEALTHY, 'Vault locked with Master Password (awaiting unlock)');
        } else if (vInit.state === 'unlocked_os_storage') {
          this.updateSubsystem('vault', SubsystemStatus.HEALTHY, 'Vault unlocked via OS safeStorage (DPAPI)');
        } else {
          this.updateSubsystem('vault', SubsystemStatus.HEALTHY, 'Vault ready');
        }
      }
    }

    // 4. Memory baseline check
    const memUsage = process.memoryUsage();
    const rssMb = Math.round(memUsage.rss / (1024 * 1024));
    this.updateSubsystem('memory', SubsystemStatus.HEALTHY, `Startup RSS: ${rssMb} MB`);

    // 5. Update overall health statuses
    if (issuesFound.length > 0) {
      if (repairsPerformed.length >= issuesFound.length) {
        this.updateSubsystem('storage', SubsystemStatus.RECOVERED, `Startup auto-repaired: ${repairsPerformed.join(', ')}`);
      } else {
        this.updateSubsystem('storage', SubsystemStatus.WARNING, `Startup detected issues: ${issuesFound.join(', ')}`);
      }
    } else {
      this.updateSubsystem('storage', SubsystemStatus.HEALTHY, 'All storage vaults intact');
    }

    this.startPeriodicChecks();
    return {
      success: true,
      issuesFound,
      repairsPerformed,
      summary: this.getHealthSummary()
    };
  }

  // ===========================================================================
  // 2. SUBSYSTEM STATE MANAGEMENT
  // ===========================================================================

  updateSubsystem(subsystemKey, status, message = '', details = null) {
    if (!this.subsystems[subsystemKey]) return;
    const prev = this.subsystems[subsystemKey];
    this.subsystems[subsystemKey] = {
      status,
      message: message || prev.message,
      lastCheck: Date.now(),
      details: details || prev.details
    };

    if (this.diagnostics && (status === SubsystemStatus.WARNING || status === SubsystemStatus.CRITICAL || status === SubsystemStatus.RECOVERED)) {
      const severity = status === SubsystemStatus.CRITICAL ? 'critical' : 'warning';
      this.diagnostics.logEvent(subsystemKey, severity, message, details);
    }

    this._notifyListeners();
  }

  recordEvent(event) {
    const { subsystem, severity = 'info', message, details } = event;
    if (subsystem && this.subsystems[subsystem]) {
      let nextStatus = this.subsystems[subsystem].status;
      if (severity === 'critical') nextStatus = SubsystemStatus.CRITICAL;
      else if (severity === 'warning') nextStatus = SubsystemStatus.WARNING;
      else if (event.type === 'healing' || event.type === 'recovery') nextStatus = SubsystemStatus.RECOVERED;

      this.updateSubsystem(subsystem, nextStatus, message, details);
    } else if (this.diagnostics) {
      this.diagnostics.logEvent(subsystem || 'runtime', severity, message, details);
    }
  }

  handleIpcError(channel, sender, err) {
    const errMsg = (err && err.message) ? err.message : String(err || '');
    this.updateSubsystem('ipc', SubsystemStatus.WARNING, `IPC error on '${channel}': ${errMsg}`, { channel, error: errMsg });
  }

  handleRendererCrash(tabObj, wakeFn) {
    this.updateSubsystem('tabs', SubsystemStatus.WARNING, `Renderer crashed on tab ${tabObj ? tabObj.id : 'unknown'}`);
    if (this.selfHealing) {
      return this.selfHealing.recoverCrashedTab(tabObj, wakeFn);
    }
    return { success: false };
  }

  handleUnresponsiveTab(tabObj) {
    this.updateSubsystem('tabs', SubsystemStatus.ACTION_REQUIRED, `Tab ${tabObj ? tabObj.id : 'unknown'} is unresponsive`);
  }

  // ===========================================================================
  // 3. PERIODIC MONITORING & CLEANUP (EVENT-DRIVEN & LOW OVERHEAD)
  // ===========================================================================

  startPeriodicChecks() {
    if (this._periodicTimer) return;
    this._periodicTimer = setInterval(() => {
      this._runIdleHealthCheck();
    }, 45000); // 45 seconds idle cadence
    if (this._periodicTimer.unref) {
      this._periodicTimer.unref(); // Prevent timer from keeping app open during quit
    }
  }

  stop() {
    if (this._periodicTimer) {
      clearInterval(this._periodicTimer);
      this._periodicTimer = null;
    }
  }

  _runIdleHealthCheck() {
    try {
      // 1. Memory Working Set Check
      let totalMemoryMB = 0;
      if (electronApp && typeof electronApp.getAppMetrics === 'function') {
        const metrics = electronApp.getAppMetrics();
        let totalKb = 0;
        metrics.forEach(m => {
          if (m.memory && m.memory.workingSetSize) totalKb += m.memory.workingSetSize;
        });
        totalMemoryMB = Math.round(totalKb / 1024);
      } else {
        totalMemoryMB = Math.round(process.memoryUsage().rss / (1024 * 1024));
      }

      if (totalMemoryMB > 3000) {
        this.updateSubsystem('memory', SubsystemStatus.WARNING, `High memory pressure: ${totalMemoryMB} MB`);
      } else {
        this.updateSubsystem('memory', SubsystemStatus.HEALTHY, `Total working set: ${totalMemoryMB} MB`);
      }

      // 2. Storage Directory Accessibility
      if (!fs.existsSync(this.userDataPath)) {
        this.updateSubsystem('storage', SubsystemStatus.CRITICAL, 'User data directory missing');
      }
    } catch (_) {}
  }

  // ===========================================================================
  // 4. SUMMARY & REPORTING
  // ===========================================================================

  getHealthSummary() {
    let overall = SubsystemStatus.HEALTHY;
    const values = Object.values(this.subsystems);

    if (values.some(v => v.status === SubsystemStatus.CRITICAL)) {
      overall = SubsystemStatus.CRITICAL;
    } else if (values.some(v => v.status === SubsystemStatus.ACTION_REQUIRED)) {
      overall = SubsystemStatus.ACTION_REQUIRED;
    } else if (values.some(v => v.status === SubsystemStatus.WARNING)) {
      overall = SubsystemStatus.WARNING;
    } else if (values.some(v => v.status === SubsystemStatus.REPAIRING)) {
      overall = SubsystemStatus.REPAIRING;
    } else if (values.some(v => v.status === SubsystemStatus.RECOVERED)) {
      overall = SubsystemStatus.RECOVERED;
    }

    return {
      overall,
      uptimeSeconds: Math.floor((Date.now() - this._appStartTime) / 1000),
      subsystems: { ...this.subsystems }
    };
  }

  exportDiagnosticReport() {
    const summary = this.getHealthSummary();
    if (this.diagnostics) {
      return this.diagnostics.generateReport(summary);
    }
    return { summary, timestamp: new Date().toISOString() };
  }

  onHealthUpdated(listener) {
    if (typeof listener === 'function') {
      this._listeners.add(listener);
    }
  }

  _notifyListeners() {
    const summary = this.getHealthSummary();
    for (const fn of this._listeners) {
      try { fn(summary); } catch (_) {}
    }
  }
}

module.exports = {
  HealthMonitor,
  SubsystemStatus
};

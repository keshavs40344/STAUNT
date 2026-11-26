// =============================================================================
// STAUNT DESKTOP — INTERNAL AUTOMATION ENGINE (FACADE)
// =============================================================================

const { VaultManager, VAULT_FORMAT_VERSION, SCRYPT_PARAMS } = require('./vault');
const { StorageIntegrity } = require('./storage-integrity');
const { DiagnosticsEngine, FailureCategory } = require('./diagnostics');
const { SelfHealingEngine } = require('./self-healing');
const { HealthMonitor, SubsystemStatus } = require('./health-monitor');

function createAutomationEngine(userDataPath) {
  const diagnostics = new DiagnosticsEngine();
  const storageIntegrity = new StorageIntegrity(userDataPath);
  const selfHealing = new SelfHealingEngine();
  const vaultManager = new VaultManager(userDataPath);

  const healthMonitor = new HealthMonitor(
    userDataPath,
    diagnostics,
    storageIntegrity,
    selfHealing,
    vaultManager
  );

  storageIntegrity.setHealthMonitor(healthMonitor);
  selfHealing.setDependencies(healthMonitor, diagnostics);

  return {
    diagnostics,
    storageIntegrity,
    selfHealing,
    vaultManager,
    healthMonitor,
    FailureCategory,
    SubsystemStatus,
    VAULT_FORMAT_VERSION,
    SCRYPT_PARAMS
  };
}

module.exports = {
  createAutomationEngine,
  VaultManager,
  StorageIntegrity,
  DiagnosticsEngine,
  SelfHealingEngine,
  HealthMonitor,
  FailureCategory,
  SubsystemStatus,
  VAULT_FORMAT_VERSION,
  SCRYPT_PARAMS
};

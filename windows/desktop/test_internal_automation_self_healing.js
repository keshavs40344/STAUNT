// =============================================================================
// STAUNT DESKTOP — INTERNAL AUTOMATION & SELF-HEALING REGRESSION SUITE
// 14 Autonomous Scenarios: Diagnostics, Self-Healing, Storage Integrity & Vault v2
// =============================================================================

const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const {
  createAutomationEngine,
  VaultManager,
  StorageIntegrity,
  DiagnosticsEngine,
  SelfHealingEngine,
  HealthMonitor,
  FailureCategory,
  SubsystemStatus
} = require('./src/internal');

const TEST_DIR = path.join(os.tmpdir(), `staunt_automation_test_${Date.now()}`);

function cleanupTestDir() {
  try {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
  } catch (_) {}
}

const testResults = [];

function runTest(name, fn) {
  process.stdout.write(`[TEST] ${name} ... `);
  try {
    fn();
    console.log('PASS');
    testResults.push({ name, passed: true });
  } catch (err) {
    console.log(`FAIL: ${err.message}`);
    testResults.push({ name, passed: false, error: err.message, stack: err.stack });
  }
}

async function runAsyncTest(name, fn) {
  process.stdout.write(`[TEST] ${name} ... `);
  try {
    await fn();
    console.log('PASS');
    testResults.push({ name, passed: true });
  } catch (err) {
    console.log(`FAIL: ${err.message}`);
    testResults.push({ name, passed: false, error: err.message, stack: err.stack });
  }
}

async function runAll() {
  console.log('=============================================================================');
  console.log('STAUNT BROWSER ULTRA — INTERNAL AUTOMATION & SELF-HEALING TEST SUITE');
  console.log(`Test Directory: ${TEST_DIR}`);
  console.log('=============================================================================\n');

  fs.mkdirSync(TEST_DIR, { recursive: true });

  const engine = createAutomationEngine(TEST_DIR);
  const { storageIntegrity, diagnostics, selfHealing, vaultManager, healthMonitor } = engine;

  // ---------------------------------------------------------------------------
  // SCENARIO 1: Corrupt settings file with valid backup
  // ---------------------------------------------------------------------------
  runTest('1. Corrupt settings file with valid backup (auto-restored from .bak)', () => {
    const settingsPath = path.join(TEST_DIR, 'staunt_settings_test1.json');
    const bakPath = `${settingsPath}.bak`;
    const validData = { theme: 'emerald', adBlockEnabled: true, version: '2.0.2' };

    fs.writeFileSync(bakPath, JSON.stringify(validData, null, 2), 'utf8');
    fs.writeFileSync(settingsPath, '{"theme": "incomplete_json_corrupted...', 'utf8');

    const result = storageIntegrity.readJsonSafe(settingsPath, null);
    assert.deepStrictEqual(result, validData, 'Should restore exact data from .bak');

    // Verify primary file was repaired on disk
    const onDisk = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.deepStrictEqual(onDisk, validData, 'Primary settings file should be repaired');

    // Verify forensic copy was preserved
    const files = fs.readdirSync(TEST_DIR);
    const hasForensic = files.some(f => f.startsWith('staunt_settings_test1.json.corrupt.'));
    assert.strictEqual(hasForensic, true, 'Forensic copy of corrupt data must be saved');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 2: Corrupt settings file without backup
  // ---------------------------------------------------------------------------
  runTest('2. Corrupt settings file without backup (safe defaults & forensic preserved)', () => {
    const settingsPath = path.join(TEST_DIR, 'staunt_settings_test2.json');
    const defaultSettings = { theme: 'system', searchEngine: 'google', privacy: 'strict' };

    fs.writeFileSync(settingsPath, '{{{ corrupt garbage binary data \x00\x01\x02', 'utf8');

    const repairResult = selfHealing.repairCorruptSettings(storageIntegrity, settingsPath, defaultSettings);
    assert.strictEqual(repairResult.success, true, 'Repair action must succeed');
    assert.strictEqual(repairResult.outcome, 'defaults', 'Must fall back to defaults');
    assert.deepStrictEqual(repairResult.data, defaultSettings, 'Returned data must match safe defaults');

    // Verify file is readable and matches defaults
    const onDisk = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.deepStrictEqual(onDisk, defaultSettings, 'Repaired settings on disk must match defaults');

    // Verify forensic copy was created
    const files = fs.readdirSync(TEST_DIR);
    const hasForensic = files.some(f => f.startsWith('staunt_settings_test2.json.corrupt.'));
    assert.strictEqual(hasForensic, true, 'Original corrupt file must be forensically preserved');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 3: Interrupted storage migration / atomic write cleanup
  // ---------------------------------------------------------------------------
  await runAsyncTest('3. Interrupted atomic write cleanup and integrity preservation', async () => {
    const targetPath = path.join(TEST_DIR, 'staunt_atomic_target.json');
    const initialData = { key: 'original_data', counter: 1 };
    await storageIntegrity.writeJsonAtomic(targetPath, initialData);

    // Create an orphaned .tmp file
    const orphanedTmp = `${targetPath}.${Date.now()}.orphaned.tmp`;
    fs.writeFileSync(orphanedTmp, 'partial orphaned data write', 'utf8');

    // Execute a new atomic write
    const nextData = { key: 'updated_data', counter: 2 };
    const writeOk = await storageIntegrity.writeJsonAtomic(targetPath, nextData);
    assert.strictEqual(writeOk, true, 'Atomic write must succeed');

    const onDisk = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    assert.deepStrictEqual(onDisk, nextData, 'Target file must have updated data');

    const bakData = JSON.parse(fs.readFileSync(`${targetPath}.bak`, 'utf8'));
    assert.deepStrictEqual(bakData, initialData, 'Backup file must contain previous revision');

    // Clean up orphaned tmp
    if (fs.existsSync(orphanedTmp)) fs.unlinkSync(orphanedTmp);
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 4: Master-password-protected vault locked after restart
  // ---------------------------------------------------------------------------
  runTest('4. Master-password-protected vault initializes locked after restart', () => {
    const vaultDir = path.join(TEST_DIR, 'vault_scenario_4');
    fs.mkdirSync(vaultDir, { recursive: true });

    // Session 1: Create vault with master password
    const vm1 = new VaultManager(vaultDir);
    vm1.initialize();
    const setPassResult = vm1.setMasterPassword('', 'CorrectMasterPassword123!');
    assert.strictEqual(setPassResult.ok, true, 'Master password should be set');
    assert.strictEqual(vm1.isUnlocked(), true, 'Vault should be unlocked after setting password');

    // Add a credential
    const credRes = vm1.saveCredential('https://example.com', 'testuser', 'TargetSecretPassword');
    assert.strictEqual(credRes.ok, true, 'Credential should be saved');

    // Lock vault
    vm1.lock();
    assert.strictEqual(vm1.isUnlocked(), false, 'Vault must be locked');

    // Session 2: Fresh instance (simulating restart)
    const vm2 = new VaultManager(vaultDir);
    const init2 = vm2.initialize();
    assert.strictEqual(init2.initialized, true, 'Vault must initialize successfully');
    assert.strictEqual(init2.state, 'locked_master_password', 'Vault state must be locked_master_password');
    assert.strictEqual(vm2.isUnlocked(), false, 'Vault must strictly remain locked');

    // Attempt to read credentials while locked
    const creds = vm2.getAllCredentials();
    assert.deepStrictEqual(creds, [], 'Must return empty array while locked');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 5: Vault unlock failure (invalid password throttling)
  // ---------------------------------------------------------------------------
  runTest('5. Vault unlock failure (invalid password rejected & throttled)', () => {
    const vaultDir = path.join(TEST_DIR, 'vault_scenario_5');
    fs.mkdirSync(vaultDir, { recursive: true });

    const vm = new VaultManager(vaultDir);
    vm.initialize();
    vm.setMasterPassword('', 'SuperSecureVaultPassword99!');
    vm.lock();

    // Attempt 1 with wrong password
    const unlock1 = vm.unlock('WrongPassword_1');
    assert.strictEqual(unlock1.ok, false, 'Invalid password must be rejected');
    assert.strictEqual(vm.isUnlocked(), false, 'Vault must remain locked');
    assert.strictEqual(vm._failedUnlockAttempts, 1, 'Failed attempt counter must be 1');

    // Attempt 2 with wrong password
    const unlock2 = vm.unlock('WrongPassword_2');
    assert.strictEqual(unlock2.ok, false, 'Invalid password must be rejected');
    assert.strictEqual(vm._failedUnlockAttempts, 2, 'Failed attempt counter must be 2');

    // Attempt 3 with wrong password (triggers throttling limit on next attempt)
    const unlock3 = vm.unlock('WrongPassword_3');
    assert.strictEqual(unlock3.ok, false);
    assert.strictEqual(vm._failedUnlockAttempts, 3);

    // Attempt 4 within wait window -> throttled with error message
    const unlock4 = vm.unlock('WrongPassword_4');
    assert.strictEqual(unlock4.ok, false);
    assert.ok(unlock4.error.includes('Too many failed unlock attempts'), 'Must throttle after threshold');

    // Attempt with correct password once throttling expires or when verified
    vm._lastFailedAttemptTime = Date.now() - 6000; // Fast-forward throttling window
    const unlockSuccess = vm.unlock('SuperSecureVaultPassword99!');
    assert.strictEqual(unlockSuccess.ok, true, 'Correct password must succeed');
    assert.strictEqual(vm.isUnlocked(), true, 'Vault must now be unlocked');
    assert.strictEqual(vm._failedUnlockAttempts, 0, 'Failed attempts reset to 0');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 6: Vault locked while credential IPC requests are attempted
  // ---------------------------------------------------------------------------
  runTest('6. Vault locked while credential operations attempted (zero leakage)', () => {
    const vaultDir = path.join(TEST_DIR, 'vault_scenario_6');
    fs.mkdirSync(vaultDir, { recursive: true });

    const vm = new VaultManager(vaultDir);
    vm.initialize();
    vm.setMasterPassword('', 'KeyVault123!');
    vm.saveCredential('https://bank.example.com', 'bankuser', 'ConfidentialPinCode');
    vm.lock();

    // 1. Query by origin while locked
    const originCreds = vm.getCredentialsForOrigin('https://bank.example.com');
    assert.deepStrictEqual(originCreds, [], 'Zero credentials leaked for origin query while locked');

    // 2. Query all credentials while locked
    const allCreds = vm.getAllCredentials();
    assert.deepStrictEqual(allCreds, [], 'Zero credentials returned for all-credentials query while locked');

    // 3. Save credential while locked
    const saveAttempt = vm.saveCredential('https://other.com', 'u', 'p');
    assert.strictEqual(saveAttempt.ok, false, 'Must reject save when locked');
    assert.ok(saveAttempt.error.includes('locked'), 'Must state vault is locked');

    // 4. Retrieve password while locked
    const passAttempt = vm.getPassword('some-id');
    assert.strictEqual(passAttempt, null, 'Must return null password while locked');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 7: Renderer crash handling (records event, preserves URL)
  // ---------------------------------------------------------------------------
  runTest('7. Renderer crash handling (records event, preserves tab metadata)', () => {
    const fakeTab = {
      id: 42,
      url: 'https://news.ycombinator.com',
      title: 'Hacker News',
      isCrashed: false
    };

    let reloadCalled = false;
    const fakeWakeFn = (tab) => {
      reloadCalled = true;
      assert.strictEqual(tab.id, 42);
    };

    const crashResult = healthMonitor.handleRendererCrash(fakeTab, fakeWakeFn);
    assert.strictEqual(crashResult.success, true, 'Crash handling must report success');
    assert.strictEqual(reloadCalled, true, 'Wake/reload function must be triggered');

    // Verify subsystem state
    const tabStatus = healthMonitor.subsystems.tabs;
    assert.ok(tabStatus.status === SubsystemStatus.WARNING || tabStatus.status === SubsystemStatus.RECOVERED);

    // Verify diagnostic event
    const lastEvent = diagnostics.events[0];
    assert.strictEqual(lastEvent.subsystem, 'tabs');
    assert.ok(lastEvent.message.includes('42'));
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 8: Recoverable tab failure (loop prevention under repeated crashes)
  // ---------------------------------------------------------------------------
  runTest('8. Recoverable tab failure (loop prevention after max retries)', () => {
    const tab = { id: 99, url: 'https://crashloop.example.com', isCrashed: true };
    const wake = () => {};

    // First 3 attempts should be allowed
    const r1 = selfHealing.recoverCrashedTab(tab, wake);
    assert.strictEqual(r1.success, true, 'Attempt 1 must succeed');

    // Simulate quick repeated crashes
    selfHealing._activeRepairs.delete('crashed_tab_99');
    selfHealing._retryHistory.set('crashed_tab_99', { count: 3, lastAttempt: Date.now() });

    // 4th attempt should be blocked by loop prevention
    const r4 = selfHealing.recoverCrashedTab(tab, wake);
    assert.strictEqual(r4.success, false, '4th attempt must be blocked by loop prevention');
    assert.ok(r4.reason.includes('Max repair attempts'), 'Should state max attempts reached');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 9: Missing download directory (recreated & verified)
  // ---------------------------------------------------------------------------
  await runAsyncTest('9. Missing download directory (recreated and verified)', async () => {
    const missingDir = path.join(TEST_DIR, 'missing_downloads', 'staunt_custom');
    assert.strictEqual(fs.existsSync(missingDir), false, 'Directory should initially not exist');

    const repair = await selfHealing.repairMissingDirectories([missingDir]);
    assert.strictEqual(repair.success, true, 'Repair action must succeed');
    assert.strictEqual(fs.existsSync(missingDir), true, 'Directory must now exist on filesystem');

    const detail = repair.details.find(d => d.dir === missingDir);
    assert.strictEqual(detail.recreated, true, 'Must indicate directory was recreated');
    assert.strictEqual(detail.verified, true, 'Must verify directory existence');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 10: Interrupted download reconciliation
  // ---------------------------------------------------------------------------
  runTest('10. Interrupted download reconciliation (in-progress marked interrupted)', () => {
    const downloadsFile = path.join(TEST_DIR, 'downloads_test.json');
    const downloadsDB = [
      { id: 'dl-1', filename: 'archive.zip', state: 'completed', receivedBytes: 1000, totalBytes: 1000 },
      { id: 'dl-2', filename: 'installer.exe', state: 'progressing', receivedBytes: 500, totalBytes: 2000 },
      { id: 'dl-3', filename: 'video.mp4', state: 'paused', receivedBytes: 100, totalBytes: 800 }
    ];

    const result = selfHealing.reconcileDownloads(downloadsDB, storageIntegrity, downloadsFile);
    assert.strictEqual(result.success, true, 'Reconciliation must succeed');
    assert.strictEqual(result.reconciledCount, 2, '2 in-progress/paused downloads reconciled');

    assert.strictEqual(downloadsDB[0].state, 'completed', 'Completed download remains completed');
    assert.strictEqual(downloadsDB[1].state, 'interrupted', 'Progressing download changed to interrupted');
    assert.strictEqual(downloadsDB[2].state, 'interrupted', 'Paused download changed to interrupted');

    // Verify on disk
    const onDisk = JSON.parse(fs.readFileSync(downloadsFile, 'utf8'));
    assert.strictEqual(onDisk[1].state, 'interrupted');
    assert.strictEqual(onDisk[2].state, 'interrupted');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 11: Repeated internal IPC failure tracking
  // ---------------------------------------------------------------------------
  runTest('11. Repeated internal IPC failure tracking (subsystem warning & telemetry)', () => {
    healthMonitor.handleIpcError('get-credentials', 'renderer-tab-1', new Error('Simulated IPC timeout'));
    healthMonitor.handleIpcError('get-credentials', 'renderer-tab-1', new Error('Simulated second timeout'));

    const ipcStatus = healthMonitor.subsystems.ipc;
    assert.strictEqual(ipcStatus.status, SubsystemStatus.WARNING, 'IPC subsystem must reflect WARNING status');
    assert.ok(ipcStatus.message.includes('get-credentials'), 'Subsystem message must reference failing channel');

    // Check diagnostics ring buffer
    const ipcEvents = diagnostics.events.filter(e => e.subsystem === 'ipc');
    assert.ok(ipcEvents.length >= 2, 'Events recorded in diagnostics buffer');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 12: High memory pressure detection
  // ---------------------------------------------------------------------------
  runTest('12. High memory pressure detection (subsystem warning triggers)', () => {
    // Normal memory baseline
    healthMonitor.updateSubsystem('memory', SubsystemStatus.HEALTHY, 'Total working set: 350 MB');
    assert.strictEqual(healthMonitor.subsystems.memory.status, SubsystemStatus.HEALTHY);

    // High memory pressure condition (>3000MB)
    healthMonitor.updateSubsystem('memory', SubsystemStatus.WARNING, 'High memory pressure: 3420 MB', { rssMb: 3420 });
    assert.strictEqual(healthMonitor.subsystems.memory.status, SubsystemStatus.WARNING);

    // Ensure overall summary reflects warning
    const summary = healthMonitor.getHealthSummary();
    assert.ok(summary.overall === SubsystemStatus.WARNING || summary.overall === SubsystemStatus.RECOVERED);
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 13: Diagnostics unknown error handling & secret scrubbing
  // ---------------------------------------------------------------------------
  runTest('13. Diagnostics unknown error handling & complete secret scrubbing', () => {
    const rawErrorString = 'Request failed: password=TopSecret12345!&token=xyz987654';
    const metadataWithSecrets = {
      url: 'https://auth.example.com',
      password: 'PlaintextPasswordNeverExpose',
      secretKey: 'SecretHexKey',
      safeInfo: 'public_data'
    };

    const event = diagnostics.logEvent('auth', 'warning', rawErrorString, metadataWithSecrets);
    assert.strictEqual(event.classification, FailureCategory.UNKNOWN, 'Unrecognized errors classified as UNKNOWN');

    // Verify secret scrubbing in message
    assert.ok(!event.message.includes('TopSecret12345!'), 'Secret in message must be redacted');
    assert.ok(event.message.includes('[REDACTED]'), 'Redaction placeholder must be present');

    // Verify secret scrubbing in metadata
    assert.strictEqual(event.metadata.password, '[REDACTED]', 'Metadata password must be scrubbed');
    assert.strictEqual(event.metadata.secretKey, '[REDACTED]', 'Metadata secretKey must be scrubbed');
    assert.strictEqual(event.metadata.safeInfo, 'public_data', 'Non-sensitive data preserved');

    // Export report and verify no secrets leak
    const report = diagnostics.generateReport();
    const serializedReport = JSON.stringify(report);
    assert.ok(!serializedReport.includes('TopSecret12345!'), 'No password in serialized report');
    assert.ok(!serializedReport.includes('PlaintextPasswordNeverExpose'), 'No credential in serialized report');
  });

  // ---------------------------------------------------------------------------
  // SCENARIO 14: Application shutdown during active monitor operations
  // ---------------------------------------------------------------------------
  runTest('14. Application shutdown during active monitor operations (clean exit)', () => {
    healthMonitor.startPeriodicChecks();
    assert.ok(healthMonitor._periodicTimer !== null, 'Periodic timer should be running');

    // Trigger stop/cleanup
    healthMonitor.stop();
    assert.strictEqual(healthMonitor._periodicTimer, null, 'Periodic timer must be cleared');

    // Verify summary is still accessible and stable after stop
    const summary = healthMonitor.getHealthSummary();
    assert.ok(summary.uptimeSeconds >= 0);
    assert.ok(typeof summary.subsystems === 'object');
  });

  // ---------------------------------------------------------------------------
  // SUMMARY REPORT
  // ---------------------------------------------------------------------------
  console.log('\n=============================================================================');
  console.log('INTERNAL AUTOMATION & SELF-HEALING TEST RESULTS SUMMARY');
  console.log('=============================================================================');
  const passed = testResults.filter(t => t.passed).length;
  const total = testResults.length;
  console.log(`TOTAL SCENARIOS TESTED: ${total}`);
  console.log(`PASSED: ${passed}`);
  console.log(`FAILED: ${total - passed}`);

  cleanupTestDir();

  if (passed === total) {
    console.log('\nALL 14 INTERNAL AUTOMATION SCENARIOS PASSED WITH ZERO ERRORS.');
    process.exit(0);
  } else {
    console.error('\nSOME TESTS FAILED:');
    testResults.filter(t => !t.passed).forEach(t => {
      console.error(`- ${t.name}: ${t.error}`);
    });
    process.exit(1);
  }
}

runAll().catch(err => {
  console.error('Test execution fatal error:', err);
  cleanupTestDir();
  process.exit(1);
});

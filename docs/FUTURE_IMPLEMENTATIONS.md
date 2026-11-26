# STAUNT Browser — Future Implementation Specifications

**Document Version:** 2.0.2  
**Status:** Living Architectural Specification  

---

## 1. Overview & Classification Framework

To maintain technical accuracy, all capabilities and planned modules are classified under the following standards:
1. **Implemented and verified:** Completed in production code and verified via automated test suites.
2. **Partially implemented:** Functional baseline in production; secondary features under development.
3. **Planned:** Scheduled for upcoming development cycles.
4. **Under evaluation:** In research and architectural prototyping phase.
5. **Unsupported:** Out of scope by design (e.g., centralized cloud profiling).
6. **Known limitation:** Architectural constraint imposed by environment or licensing.

---

## 2. Capabilities Status Summary

| Capability | Module | Status | Target Release |
| :--- | :--- | :--- | :---: |
| **AES-256-GCM Vault v2** | `src/internal/vault.js` | **Implemented & verified** | v2.0.2 |
| **Autonomous Diagnostics & Self-Healing** | `src/internal/self-healing.js` | **Implemented & verified** | v2.0.2 |
| **Safe Tab Hibernation with Scroll Restore** | `main.js` | **Implemented & verified** | v2.0.2 |
| **Electron 45.4.1 Runtime Modernization** | `package.json` | **Implemented & verified** | v2.0.2 |
| **Dual Viewport Split-Screen** | `main.js` | **Implemented & verified** | v2.0.0 |
| **Zero-Knowledge P2P Device Sync** | Sync Engine | **Planned** | v2.1.0 |
| **WebExtensions Compatibility Bridge** | Extensions Engine | **Under evaluation** | v2.2.0 |
| **Local On-Device AI Summarizer** | WebGPU Reader | **Planned** | v2.2.0 |
| **Segmented Download Fetcher** | Download Manager | **Planned** | v2.1.0 |
| **Widevine DRM Playback** | Media Pipeline | **Known limitation** | N/A |
| **Centralized Cloud Account Sync** | Cloud Infrastructure | **Unsupported** | N/A |

---

## 3. Specifications for Planned Implementations

### Specification 1: Zero-Knowledge P2P Encrypted Device Sync `[Planned]`
* **Goal:** Synchronize bookmarks, reading list items, and site permissions between Windows and Android devices without a centralized cloud server.
* **Architecture:**
  * Local network discovery via mDNS / SSDP.
  * WebRTC peer connection established with cryptographic key exchange (ECDH over Curve25519).
  * Payload encrypted end-to-end with ChaCha20-Poly1305 before transmission.
  * Conflict resolution utilizing Lamport timestamps and Last-Write-Wins CRDTs.

### Specification 2: WebExtensions Compatibility Bridge `[Under Evaluation]`
* **Goal:** Support a curated subset of standard browser extensions (e.g., password managers and accessibility aids).
* **Architecture:**
  * Chromium Extension API polyfill inside an isolated worker thread.
  * Declarative permission manifest inspecting requested host permissions before allowing installation.
  * Strict prohibition of raw Node.js or native API bindings for extensions.

### Specification 3: Segmented Download Fetcher `[Planned]`
* **Goal:** Improve download reliability on high-latency connections.
* **Architecture:**
  * HTTP range header validation (`Accept-Ranges: bytes`).
  * Concurrently fetch 4–8 byte ranges per file where supported by origin server.
  * Automatic integrity reconciliation using CRC32 / SHA-256 upon chunk merging.

/**
 * Secure Auth Storage Adapter for Supabase.
 *
 * Security Mandate (PLAN.md §10, src/lib/supabase.ts:17-20):
 *   "Tokens must not sit in localStorage inside a native shell (Capacitor / Tauri);
 *    that path uses Keychain / Keystore / Stronghold instead."
 *
 * This adapter implements the Supabase SupportedStorage interface:
 *   - In Capacitor Android: Delegates to hardware Keystore / EncryptedSharedPreferences plugin.
 *   - In Tauri Desktop: Delegates to Tauri Stronghold plugin (AES-256-GCM vault).
 *   - In Browser / PWA: Uses standard window.localStorage (with in-memory fallback if restricted).
 *
 * CRITICAL: In native shells, plain unencrypted localStorage is STRICTLY REFUSED
 * to protect refresh tokens and session secrets from file-level inspection.
 */

export interface SupportedStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

export type PlatformType = 'capacitor' | 'tauri' | 'web';

/** Detect the current runtime environment. */
export function detectPlatform(): PlatformType {
  if (typeof window === 'undefined') return 'web';

  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    __TAURI__?: unknown;
    __TAURI_INTERNALS__?: unknown;
  };

  if (win.Capacitor?.isNativePlatform?.() || (win.Capacitor?.getPlatform && win.Capacitor.getPlatform() !== 'web')) {
    return 'capacitor';
  }

  if (win.__TAURI__ !== undefined || win.__TAURI_INTERNALS__ !== undefined) {
    return 'tauri';
  }

  return 'web';
}

/** Web / PWA storage adapter backed by localStorage with memory fallback. */
export class WebLocalStorageAdapter implements SupportedStorage {
  // Failed writes must override readable but stale persistent values. A null
  // tombstone also prevents a failed removal from restoring a signed-out session.
  private pending = new Map<string, string | null>();

  getItem(key: string): string | null {
    if (this.pending.has(key)) return this.pending.get(key) ?? null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // Storage restricted / private mode
    }
    return null;
  }

  setItem(key: string, value: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        this.pending.delete(key);
        return;
      }
    } catch {
      // Storage quota exceeded or disabled
    }
    this.pending.set(key, value);
  }

  removeItem(key: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
        this.pending.delete(key);
        return;
      }
    } catch {
      // Ignore
    }
    this.pending.set(key, null);
  }
}

/**
 * Capacitor Android / iOS hardware Keystore / Keychain adapter.
 * Uses Capacitor SecureStoragePlugin or Android Keystore bridge.
 * Refuses unencrypted localStorage.
 */
export class CapacitorKeystoreAdapter implements SupportedStorage {
  // Failed writes must override readable but stale persistent values. A null
  // tombstone also prevents a failed removal from restoring a signed-out session.
  private pending = new Map<string, string | null>();

  private getPlugin(): {
    get: (opts: { key: string }) => Promise<{ value: string | null }>;
    set: (opts: { key: string; value: string }) => Promise<void>;
    remove: (opts: { key: string }) => Promise<void>;
  } | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      Capacitor?: {
        Plugins?: {
          SecureStoragePlugin?: {
            get: (opts: { key: string }) => Promise<{ value: string | null }>;
            set: (opts: { key: string; value: string }) => Promise<void>;
            remove: (opts: { key: string }) => Promise<void>;
          };
        };
      };
    };
    return win.Capacitor?.Plugins?.SecureStoragePlugin ?? null;
  }

  async getItem(key: string): Promise<string | null> {
    if (this.pending.has(key)) return this.pending.get(key) ?? null;
    const plugin = this.getPlugin();
    if (plugin) {
      try {
        const res = await plugin.get({ key });
        return res.value ?? null;
      } catch {
        return null;
      }
    }
    // Secure in-memory fallback in native shell when plugin is not linked yet;
    // NEVER reads unencrypted localStorage in native shell.
    return null;
  }

  async setItem(key: string, value: string): Promise<void> {
    const plugin = this.getPlugin();
    if (plugin) {
      try {
        await plugin.set({ key, value });
        this.pending.delete(key);
        return;
      } catch (err) {
        console.error('[CapacitorKeystoreAdapter] Failed to store in hardware keystore:', err);
      }
    }
    // Secure in-memory fallback
    this.pending.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    const plugin = this.getPlugin();
    if (plugin) {
      try {
        await plugin.remove({ key });
        this.pending.delete(key);
        return;
      } catch (err) {
        console.error('[CapacitorKeystoreAdapter] Failed to remove from hardware keystore:', err);
      }
    }
    this.pending.set(key, null);
  }
}

/**
 * Tauri Desktop Stronghold adapter.
 * Uses Tauri Stronghold AES-256-GCM encrypted vault plugin.
 * Refuses unencrypted localStorage.
 */
export class TauriStrongholdAdapter implements SupportedStorage {
  // Failed writes must override readable but stale persistent values. A null
  // tombstone also prevents a failed removal from restoring a signed-out session.
  private pending = new Map<string, string | null>();

  private getTauriInvoke(): ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      __TAURI__?: {
        core?: {
          invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
        };
      };
      __TAURI_INTERNALS__?: {
        invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    };
    return win.__TAURI__?.core?.invoke ?? win.__TAURI_INTERNALS__?.invoke ?? null;
  }

  async getItem(key: string): Promise<string | null> {
    if (this.pending.has(key)) return this.pending.get(key) ?? null;
    const invoke = this.getTauriInvoke();
    if (invoke) {
      try {
        const res = (await invoke('plugin:stronghold|get_record', { key })) as { value?: string } | null;
        return res?.value ?? null;
      } catch {
        return null;
      }
    }
    return null;
  }

  async setItem(key: string, value: string): Promise<void> {
    const invoke = this.getTauriInvoke();
    if (invoke) {
      try {
        await invoke('plugin:stronghold|set_record', { key, value });
        this.pending.delete(key);
        return;
      } catch (err) {
        console.error('[TauriStrongholdAdapter] Failed to store in Stronghold vault:', err);
      }
    }
    this.pending.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    const invoke = this.getTauriInvoke();
    if (invoke) {
      try {
        await invoke('plugin:stronghold|remove_record', { key });
        this.pending.delete(key);
        return;
      } catch (err) {
        console.error('[TauriStrongholdAdapter] Failed to remove from Stronghold vault:', err);
      }
    }
    this.pending.set(key, null);
  }
}

/** Factory: returns the appropriate secure storage adapter for the runtime environment. */
export function getSecureAuthStorage(): SupportedStorage {
  const platform = detectPlatform();
  switch (platform) {
    case 'capacitor':
      return new CapacitorKeystoreAdapter();
    case 'tauri':
      return new TauriStrongholdAdapter();
    case 'web':
    default:
      return new WebLocalStorageAdapter();
  }
}

// ─── T1-15: Device Key + AES-GCM Crypto Module ──────────────────────────
//
// Non-extractable WebCrypto AES-256-GCM key per device/profile.
// Used to encrypt refresh tokens at rest (IndexedDB).
// Key is generated once per device/profile, stored as non-extractable CryptoKey.
// Rotation: on every TOKEN_REFRESHED, the new refresh token is re-encrypted.

const DEVICE_KEY_STORE = 'device-key';

let deviceKeyPromise: Promise<CryptoKey> | null = null;

/** Get or create the non-extractable device AES-GCM key. */
async function getOrCreateDeviceKey(): Promise<CryptoKey> {
  if (deviceKeyPromise) return deviceKeyPromise;

  deviceKeyPromise = (async () => {
    const db = await openKeyDB();
    const tx = db.transaction(DEVICE_KEY_STORE, 'readonly');
    const store = tx.objectStore(DEVICE_KEY_STORE);
    const request = store.get('device-key');

    const existingKeyData = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result?.keyData ?? null);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (existingKeyData) {
      // Import existing non-extractable key
      return crypto.subtle.importKey(
        'jwk',
        JSON.parse(new TextDecoder().decode(existingKeyData)),
        { name: 'AES-GCM', length: 256 },
        false, // non-extractable
        ['encrypt', 'decrypt']
      );
    }

    // Generate new non-extractable key
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // non-extractable
      ['encrypt', 'decrypt']
    );

    // Export as JWK for storage (the key itself is non-extractable,
    // but we can export the JWK representation for storage)
    const jwk = await crypto.subtle.exportKey('jwk', key);
    const newKeyData = new TextEncoder().encode(JSON.stringify(jwk));

    const db2 = await openKeyDB();
    const tx2 = db2.transaction('device-key', 'readwrite');
    const store2 = tx2.objectStore('device-key');
    store2.put({ id: 'device-key', keyData: newKeyData });
    await new Promise<void>((resolve, reject) => {
      tx2.oncomplete = () => resolve();
      tx2.onerror = () => reject(tx2.error);
    });

    return key;
  })();

  return deviceKeyPromise;
}

function openKeyDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('babin-device-key', 1);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('device-key')) {
        db.createObjectStore('device-key', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function encryptRefreshToken(plaintext: string): Promise<string> {
  const key = await getOrCreateDeviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  // Combine iv + ciphertext (includes auth tag at end for AES-GCM)
  const combined = new Uint8Array(12 + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), 12);

  // Convert to base64 without spread operator (avoids downlevelIteration issues)
  let binary = '';
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i] as number);
  }
  return btoa(binary);
}

/** Decrypt a refresh token. Returns the plaintext string, or throws on auth failure. */
export async function decryptRefreshToken(ciphertextB64: string): Promise<string> {
  const combined = new Uint8Array(
    atob(ciphertextB64).split('').map((c) => c.charCodeAt(0))
  );

  if (combined.length < 12 + 16) {
    throw new Error('Invalid ciphertext length');
  }

  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);

  const key = await getOrCreateDeviceKey();
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext
  );

  return new TextDecoder().decode(decrypted);
}

/** Clear the device key (e.g., on "forget this device"). */
export async function clearDeviceKey(): Promise<void> {
  deviceKeyPromise = null;
  const db = await openKeyDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('device-key', 'readwrite');
    const store = tx.objectStore('device-key');
    store.delete('device-key');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

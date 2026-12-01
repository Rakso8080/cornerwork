/**
 * Keeps the last loaded view of a conversation on the device so a chat still
 * opens in a gym basement. Nothing is written back to the server from here.
 */
import type { ConversationData } from '../types.ts';

const DB_NAME = 'cornerwork-chat-cache';
const STORE = 'chats';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('No local cache available.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open the local cache.'));
  });
}

export async function saveChat(id: string, data: ConversationData) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ data, savedAt: new Date().toISOString() }, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Could not save the chat.'));
    });
    db.close();
  } catch {
    /* caching is best effort */
  }
}

export async function readChat(id: string): Promise<{ data: ConversationData; savedAt: string } | null> {
  try {
    const db = await openDb();
    const value = await new Promise<{ data: ConversationData; savedAt: string } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(id);
        request.onsuccess = () => resolve(request.result as { data: ConversationData; savedAt: string } | undefined);
        request.onerror = () => reject(request.error ?? new Error('Could not read the chat.'));
      },
    );
    db.close();
    return value?.data ? value : null;
  } catch {
    return null;
  }
}

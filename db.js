/**
 * AcademicAssistantDB wrapper for client-side storage using IndexedDB.
 */
const DB_NAME = 'AcademicAssistantDB';
const DB_VERSION = 1;

let dbPromise = null;

function getDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      
      // Store user profile info (name, email, roll number, branch, etc.)
      if (!db.objectStoreNames.contains('profile')) {
        db.createObjectStore('profile');
      }
      
      // Store documents (Almanac, Holiday list, timetables)
      // Object format: { id, type, fileName, fileBlob, uploadDate, academicYear }
      if (!db.objectStoreNames.contains('documents')) {
        db.createObjectStore('documents', { keyPath: 'id' });
      }
      
      // Store extracted events
      // Object format: { id, documentId, title, date, time, location, type, details }
      if (!db.objectStoreNames.contains('events')) {
        db.createObjectStore('events', { keyPath: 'id' });
      }
      
      // Store configurations (Notification settings, Calendar integrations)
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings');
      }
      
      // Store notifications/reminder logs
      if (!db.objectStoreNames.contains('reminders')) {
        db.createObjectStore('reminders', { keyPath: 'id', autoIncrement: true });
      }
    };
    
    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = (event) => reject(event.target.error);
  });
  return dbPromise;
}

const AcademicDB = {
  // Profile methods
  getProfile: async () => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('profile', 'readonly');
      const store = tx.objectStore('profile');
      const req = store.get('user');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  },

  saveProfile: async (profile) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('profile', 'readwrite');
      const store = tx.objectStore('profile');
      const req = store.put(profile, 'user');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  // Document methods
  getDocument: async (id) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('documents', 'readonly');
      const store = tx.objectStore('documents');
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  },

  getAllDocuments: async () => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('documents', 'readonly');
      const store = tx.objectStore('documents');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  },

  saveDocument: async (doc) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('documents', 'readwrite');
      const store = tx.objectStore('documents');
      const req = store.put(doc);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  deleteDocument: async (id) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('documents', 'readwrite');
      const store = tx.objectStore('documents');
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  // Event methods
  saveEvents: async (events) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('events', 'readwrite');
      const store = tx.objectStore('events');
      events.forEach(event => {
        store.put(event);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  deleteEventsByDocument: async (documentId) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('events', 'readwrite');
      const store = tx.objectStore('events');
      const req = store.getAll();
      req.onsuccess = () => {
        const allEvents = req.result || [];
        const toDelete = allEvents.filter(e => e.documentId === documentId);
        toDelete.forEach(e => store.delete(e.id));
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  getAllEvents: async () => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('events', 'readonly');
      const store = tx.objectStore('events');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  },

  // Settings methods
  getSetting: async (key) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('settings', 'readonly');
      const store = tx.objectStore('settings');
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  },

  saveSetting: async (key, value) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('settings', 'readwrite');
      const store = tx.objectStore('settings');
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  // Reminders / Notification Logs methods
  addReminder: async (reminder) => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('reminders', 'readwrite');
      const store = tx.objectStore('reminders');
      const req = store.add(reminder);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  getReminders: async () => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction('reminders', 'readonly');
      const store = tx.objectStore('reminders');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  },

  // Clear everything
  clearAllData: async () => {
    const dbInstance = await getDB();
    return new Promise((resolve, reject) => {
      const tx = dbInstance.transaction(['profile', 'documents', 'events', 'settings', 'reminders'], 'readwrite');
      tx.objectStore('profile').clear();
      tx.objectStore('documents').clear();
      tx.objectStore('events').clear();
      tx.objectStore('settings').clear();
      tx.objectStore('reminders').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
};

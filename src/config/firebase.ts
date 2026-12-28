import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const requiredEnvEntries = Object.entries(firebaseConfig) as Array<
  [keyof typeof firebaseConfig, string | undefined]
>;

export const missingFirebaseConfigKeys = requiredEnvEntries
  .filter(([, value]) => !value || value.trim() === '')
  .map(([key]) => key);

if (missingFirebaseConfigKeys.length > 0) {
  throw new Error(
    `Thiếu cấu hình Firebase trong biến môi trường (.env): ${missingFirebaseConfigKeys.join(', ')}. ` +
      'Hãy sao chép .env.example thành .env và điền đủ giá trị VITE_FIREBASE_*.',
  );
}

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(firebaseApp);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

function createFirestoreInstance(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Firestore is already initialized on this app instance (e.g., Vite HMR reload).
    return getFirestore(app);
  }
}

export const db: Firestore = createFirestoreInstance(firebaseApp);

export const firebaseProjectId = firebaseConfig.projectId;

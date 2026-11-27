import { Capacitor } from "@capacitor/core";
import { usePersistentFirestoreCache } from "./firestore-cache-policy";
import { initializeApp } from "firebase/app";

import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence } from "firebase/auth";

import {
  initializeFirestore,
  connectFirestoreEmulator,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

import { getStorage, connectStorageEmulator } from "firebase/storage";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";

const useFirebaseEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true";

const firebaseConfig = {
  apiKey: "AIzaSyBk775KTH959oIIEqnWiJRFW7Fo-1AX5AY",
  authDomain: "totem-park.firebaseapp.com",
  projectId: useFirebaseEmulators ? (import.meta.env.VITE_FIREBASE_PROJECT_ID || "demo-totem-billing-ux") : "totem-park",
  storageBucket: useFirebaseEmulators ? ((import.meta.env.VITE_FIREBASE_PROJECT_ID || "demo-totem-billing-ux") + ".appspot.com") : "totem-park.firebasestorage.app",
  messagingSenderId: "442546117681",
  appId: "1:442546117681:web:10106346df8cd91d198910",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
if (useFirebaseEmulators) connectAuthEmulator(auth, ("http://127.0.0.1:" + (import.meta.env.VITE_AUTH_EMULATOR_PORT || "9198")), { disableWarnings: true });
// Auth observers must not decide routing before durable browser persistence is ready.
// Keeping this promise exported also makes the boot order explicit for route guards.
export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.error("Nao foi possivel configurar a persistencia local do login:", error);
  throw error;
});
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
  localCache: usePersistentFirestoreCache({
    native: Capacitor.isNativePlatform(),
    mode: import.meta.env.VITE_APP_MODE,
    pathname: typeof window !== "undefined" ? window.location.pathname : "/",
  }) ? persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }) : memoryLocalCache(),
});
if (useFirebaseEmulators) connectFirestoreEmulator(db, "127.0.0.1", Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT || 8189));
export const storage = getStorage(app);
if (useFirebaseEmulators) connectStorageEmulator(storage, "127.0.0.1", 9199);
export const functions = getFunctions(app, "us-central1");
if (useFirebaseEmulators) connectFunctionsEmulator(functions, "127.0.0.1", 5002);

export default app;

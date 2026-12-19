import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';

const app = getApps().find(app => app.name === '[DEFAULT]') ?? initializeApp({
  credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')),
  databaseURL: 'https://malvin-df21d-default-rtdb.firebaseio.com'
});

export const adminDb = getDatabase(app);
export const adminAuth = getAuth(app);
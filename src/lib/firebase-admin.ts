import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const hasProjectId =
  typeof firebaseConfig?.projectId === 'string' &&
  firebaseConfig.projectId.trim().length > 0 &&
  firebaseConfig.projectId !== 'remixed-project-id';

const adminApp = hasProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({
        projectId: firebaseConfig.projectId,
      })
  : null;

export const isFirebaseConfigured = Boolean(adminApp);
export const adminAuth = adminApp ? getAuth(adminApp) : null;
export const firebaseProjectId = hasProjectId ? firebaseConfig.projectId : null;

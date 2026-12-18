import { onRequest } from 'firebase-functions/v2/https';
import type { Express } from 'express';

let appPromise: Promise<Express> | null = null;

function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = import('../../server/createApp').then(({ createApp }) => createApp());
  }
  return appPromise;
}

export const api = onRequest(
  {
    region: 'us-central1',
    memory: '512MiB',
    timeoutSeconds: 120,
    maxInstances: 10,
    invoker: 'public',
  },
  async (req, res) => {
    const app = await getApp();
    return app(req, res);
  }
);

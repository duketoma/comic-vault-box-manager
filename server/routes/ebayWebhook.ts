import crypto from 'crypto';
import express from 'express';
import { FIREBASE_PROJECT_ID } from '../firebaseAdmin';

export const ebayWebhookRouter = express.Router();

const DEFAULT_ENDPOINT_URL = `https://${FIREBASE_PROJECT_ID}.web.app/api/ebay/account-deletion`;

/**
 * eBay Marketplace Account Deletion / Closure Notification Verification Handshake.
 * Must be publicly reachable without Firebase Auth (eBay calls this directly when saving the endpoint).
 * Spec: SHA-256(challengeCode + verificationToken + endpoint) -> { challengeResponse }
 */
ebayWebhookRouter.get('/api/ebay/account-deletion', (req, res) => {
  const challengeCode = typeof req.query.challenge_code === 'string' ? req.query.challenge_code : '';
  const verificationToken = (process.env.EBAY_VERIFICATION_TOKEN || '').trim();
  const endpointUrl = (process.env.EBAY_ACCOUNT_DELETION_ENDPOINT || DEFAULT_ENDPOINT_URL).trim();

  if (!challengeCode) {
    return res.status(400).json({ error: 'Missing challenge_code query parameter.' });
  }
  if (!verificationToken) {
    console.error('[eBay Webhook] EBAY_VERIFICATION_TOKEN is not configured.');
    return res.status(503).json({ error: 'eBay verification token is not configured on server.' });
  }

  const challengeResponse = crypto
    .createHash('sha256')
    .update(challengeCode)
    .update(verificationToken)
    .update(endpointUrl)
    .digest('hex');

  res.setHeader('Content-Type', 'application/json');
  return res.status(200).json({ challengeResponse });
});

/**
 * eBay Marketplace Account Deletion / Closure Notification Receiver.
 * This app only queries public Browse API pricing and stores no eBay user PII,
 * so acknowledging receipt with HTTP 200 satisfies eBay compliance.
 */
ebayWebhookRouter.post('/api/ebay/account-deletion', (req, res) => {
  const notificationId = req.body?.notification?.notificationId;
  if (notificationId) {
    console.log(`[eBay Webhook] Acknowledged marketplace account deletion notice ${String(notificationId)}.`);
  }
  return res.status(200).json({ received: true });
});

import express from 'express';
import { getFirestoreDb, isFirestoreConfigured } from '../firebaseAdmin.ts';
import { optionalAuth, requireAdmin } from '../middleware/auth.ts';
import { pool } from '../db';
import { EventProfile } from '../../src/types';
import { slugifyEvent } from '../../src/utils/eventUtils';

export const eventsRouter = express.Router();

function sanitizeStringArray(raw: unknown, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
    if (out.length >= maxLen) break;
  }
  return out;
}

function rowToEvent(row: any): EventProfile {
  return {
    slug: String(row.slug || ''),
    name: String(row.name || ''),
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    blurb: typeof row.blurb === 'string' ? row.blurb : '',
    publisher: row.publisher || null,
    startYear:
      row.start_year != null && !Number.isNaN(Number(row.start_year))
        ? Number(row.start_year)
        : null,
    endYear:
      row.end_year != null && !Number.isNaN(Number(row.end_year))
        ? Number(row.end_year)
        : null,
    accentColor: row.accent_color || '#9333EA',
    issueOrder: Array.isArray(row.issue_order) ? row.issue_order : [],
    updatedByUid: row.updated_by_uid || undefined,
    updatedByName: row.updated_by_name || undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

function parseOptionalYear(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.round(num) : null;
}

/**
 * GET /api/events
 * Returns canonical master-DB event profiles (blurbs & canonical reading orders).
 */
eventsRouter.get('/api/events', optionalAuth, async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');

    if (isFirestoreConfigured()) {
      const db = getFirestoreDb();
      const snap = await db.collection('events').get();
      if (!snap.empty) {
        const events = snap.docs
          .map((d) => d.data() as EventProfile)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        return res.json({ events });
      }
      return res.json({ events: [] });
    }

    if (pool) {
      const result = await pool.query(
        'SELECT slug, name, aliases, blurb, publisher, start_year, end_year, accent_color, issue_order, updated_by_uid, updated_by_name, created_at, updated_at FROM events ORDER BY LOWER(name) ASC'
      );
      return res.json({ events: result.rows.map(rowToEvent) });
    }

    return res.json({ events: [] });
  } catch (err: any) {
    console.error('[Events] GET failed:', err.message);
    return res.status(500).json({ error: `Failed to load events: ${err.message}` });
  }
});

/**
 * PUT /api/events/:slug (Admin only)
 * Creates or updates a canonical event profile and reading order in the master DB.
 */
eventsRouter.put('/api/events/:slug', requireAdmin, async (req, res) => {
  try {
    const rawSlug = String(req.params.slug || '').trim();
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!name) {
      return res.status(400).json({ error: 'Event name is required.' });
    }

    const slug = slugifyEvent(rawSlug || name);
    const aliases = sanitizeStringArray(body.aliases, 30);
    const blurb = typeof body.blurb === 'string' ? body.blurb.slice(0, 10000) : '';
    const publisher =
      typeof body.publisher === 'string' && body.publisher.trim()
        ? body.publisher.trim().slice(0, 200)
        : null;
    const startYear = parseOptionalYear(body.startYear);
    const endYear = parseOptionalYear(body.endYear);
    const accentColor =
      typeof body.accentColor === 'string' && body.accentColor.trim()
        ? body.accentColor.trim().slice(0, 30)
        : '#9333EA';
    const issueOrder = sanitizeStringArray(body.issueOrder, 2000);
    const updatedByUid = req.user?.uid || null;
    const updatedByName = req.user?.displayName || req.user?.email || null;
    const nowIso = new Date().toISOString();

    if (isFirestoreConfigured()) {
      const db = getFirestoreDb();
      const docRef = db.collection('events').doc(slug);
      const snap = await docRef.get();
      const existing = snap.exists ? (snap.data() as EventProfile) : null;

      const record: EventProfile = {
        slug,
        name,
        aliases,
        blurb,
        publisher,
        startYear,
        endYear,
        accentColor,
        issueOrder,
        ...(updatedByUid ? { updatedByUid } : {}),
        ...(updatedByName ? { updatedByName } : {}),
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      await docRef.set(record, { merge: true });
      return res.json({ success: true, event: record });
    }

    if (pool) {
      const result = await pool.query(
        `INSERT INTO events (slug, name, aliases, blurb, publisher, start_year, end_year, accent_color, issue_order, updated_by_uid, updated_by_name, created_at, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, NOW(), NOW())
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name,
           aliases = EXCLUDED.aliases,
           blurb = EXCLUDED.blurb,
           publisher = EXCLUDED.publisher,
           start_year = EXCLUDED.start_year,
           end_year = EXCLUDED.end_year,
           accent_color = EXCLUDED.accent_color,
           issue_order = EXCLUDED.issue_order,
           updated_by_uid = EXCLUDED.updated_by_uid,
           updated_by_name = EXCLUDED.updated_by_name,
           updated_at = NOW()
         RETURNING slug, name, aliases, blurb, publisher, start_year, end_year, accent_color, issue_order, updated_by_uid, updated_by_name, created_at, updated_at`,
        [
          slug,
          name,
          JSON.stringify(aliases),
          blurb,
          publisher,
          startYear,
          endYear,
          accentColor,
          JSON.stringify(issueOrder),
          updatedByUid,
          updatedByName,
        ]
      );
      return res.json({ success: true, event: rowToEvent(result.rows[0]) });
    }

    return res.status(503).json({ error: 'No database backend is configured.' });
  } catch (err: any) {
    console.error('[Events] PUT failed:', err.message);
    return res.status(500).json({ error: `Failed to save event: ${err.message}` });
  }
});

/**
 * DELETE /api/events/:slug (Admin only)
 */
eventsRouter.delete('/api/events/:slug', requireAdmin, async (req, res) => {
  try {
    const slug = slugifyEvent(String(req.params.slug || ''));

    if (isFirestoreConfigured()) {
      const db = getFirestoreDb();
      await db.collection('events').doc(slug).delete();
      return res.json({ success: true, slug });
    }

    if (pool) {
      await pool.query('DELETE FROM events WHERE slug = $1', [slug]);
      return res.json({ success: true, slug });
    }

    return res.status(503).json({ error: 'No database backend is configured.' });
  } catch (err: any) {
    console.error('[Events] DELETE failed:', err.message);
    return res.status(500).json({ error: `Failed to delete event: ${err.message}` });
  }
});

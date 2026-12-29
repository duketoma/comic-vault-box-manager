import express from 'express';
import fs from 'fs';
import path from 'path';
import { getFirestoreDb, getFirebaseStorageBucket, isFirestoreConfigured } from '../firebaseAdmin.ts';
import { optionalAuth, requireAdmin } from '../middleware/auth.ts';
import { pool } from '../db';
import { processPublisherLogo } from '../services/publisherLogoProcessor.ts';
import { PublisherProfile } from '../../src/types';
import { slugifyPublisher } from '../../src/utils/publisherUtils';

export const publishersRouter = express.Router();

function getSeedManifestPath(): string {
  return path.join(process.cwd(), 'public', 'publisher-logos', 'seed-publishers.json');
}

function loadSeedPublishersFallback(): PublisherProfile[] {
  try {
    const manifestPath = getSeedManifestPath();
    if (!fs.existsSync(manifestPath)) return [];
    const raw = fs.readFileSync(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseBase64Image(dataUriOrBase64: string): Buffer {
  const matches = dataUriOrBase64.match(/^data:([A-Za-z0-9\-+/]+);base64,(.+)$/);
  const rawBase64 = matches ? matches[2] : dataUriOrBase64;
  return Buffer.from(rawBase64, 'base64');
}

function sanitizeAliases(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
    if (out.length >= 30) break;
  }
  return out;
}

function rowToPublisher(row: any): PublisherProfile {
  return {
    slug: String(row.slug || ''),
    name: String(row.name || ''),
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    logoUrl: row.logo_url || null,
    accentColor: row.accent_color || '#6366F1',
    blurb: typeof row.blurb === 'string' ? row.blurb : '',
    foundedYear: row.founded_year != null && !Number.isNaN(Number(row.founded_year))
      ? Number(row.founded_year)
      : null,
    headquarters: row.headquarters || null,
    websiteUrl: row.website_url || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

/**
 * GET /api/publishers
 * Returns canonical publisher profiles (logos, accent colors, editorial blurbs).
 */
publishersRouter.get('/api/publishers', optionalAuth, async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');

    if (isFirestoreConfigured()) {
      const db = getFirestoreDb();
      const snap = await db.collection('publishers').get();
      if (!snap.empty) {
        const publishers = snap.docs
          .map((d) => d.data() as PublisherProfile)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        return res.json({ publishers });
      }
      const fallback = loadSeedPublishersFallback();
      return res.json({ publishers: fallback });
    }

    if (pool) {
      const result = await pool.query(
        'SELECT slug, name, aliases, logo_url, accent_color, blurb, founded_year, headquarters, website_url, created_at, updated_at FROM publishers ORDER BY LOWER(name) ASC'
      );
      if (result.rows.length > 0) {
        return res.json({ publishers: result.rows.map(rowToPublisher) });
      }
      return res.json({ publishers: loadSeedPublishersFallback() });
    }

    return res.json({ publishers: loadSeedPublishersFallback() });
  } catch (err: any) {
    console.error('[Publishers] GET failed:', err.message);
    return res.status(500).json({ error: `Failed to load publishers: ${err.message}` });
  }
});

/**
 * PUT /api/publishers/:slug (Admin only)
 * Creates or updates a canonical publisher profile.
 */
publishersRouter.put('/api/publishers/:slug', requireAdmin, async (req, res) => {
  try {
    const rawSlug = String(req.params.slug || '').trim();
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!name) {
      return res.status(400).json({ error: 'Publisher name is required.' });
    }

    const slug = slugifyPublisher(rawSlug || name);
    const aliases = sanitizeAliases(body.aliases);
    const blurb = typeof body.blurb === 'string' ? body.blurb.slice(0, 10000) : '';
    const accentColor =
      typeof body.accentColor === 'string' && body.accentColor.trim()
        ? body.accentColor.trim().slice(0, 30)
        : '#6366F1';
    const rawYear = body.foundedYear;
    const parsedYear =
      rawYear !== undefined && rawYear !== null && rawYear !== '' && Number.isFinite(Number(rawYear))
        ? Math.round(Number(rawYear))
        : null;
    const headquarters =
      typeof body.headquarters === 'string' && body.headquarters.trim()
        ? body.headquarters.trim().slice(0, 200)
        : null;
    const websiteUrl =
      typeof body.websiteUrl === 'string' && body.websiteUrl.trim()
        ? body.websiteUrl.trim().slice(0, 500)
        : null;
    const hasLogoField = Object.prototype.hasOwnProperty.call(body, 'logoUrl');
    const logoUrl =
      hasLogoField && typeof body.logoUrl === 'string' && body.logoUrl.trim()
        ? body.logoUrl.trim().slice(0, 2048)
        : hasLogoField
        ? null
        : undefined;

    const nowIso = new Date().toISOString();

    if (isFirestoreConfigured()) {
      const db = getFirestoreDb();
      const docRef = db.collection('publishers').doc(slug);
      const snap = await docRef.get();
      const existing = snap.exists ? (snap.data() as PublisherProfile) : null;

      const record: PublisherProfile = {
        slug,
        name,
        aliases,
        logoUrl: logoUrl !== undefined ? logoUrl : existing?.logoUrl ?? null,
        accentColor,
        blurb,
        foundedYear: parsedYear,
        headquarters,
        websiteUrl,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      await docRef.set(record, { merge: true });
      return res.json({ success: true, publisher: record });
    }

    if (pool) {
      const finalLogoSql = logoUrl !== undefined ? logoUrl : null;
      const result = await pool.query(
        `INSERT INTO publishers (slug, name, aliases, logo_url, accent_color, blurb, founded_year, headquarters, website_url, created_at, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, NOW(), NOW())
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name,
           aliases = EXCLUDED.aliases,
           logo_url = CASE WHEN $10::boolean THEN EXCLUDED.logo_url ELSE publishers.logo_url END,
           accent_color = EXCLUDED.accent_color,
           blurb = EXCLUDED.blurb,
           founded_year = EXCLUDED.founded_year,
           headquarters = EXCLUDED.headquarters,
           website_url = EXCLUDED.website_url,
           updated_at = NOW()
         RETURNING slug, name, aliases, logo_url, accent_color, blurb, founded_year, headquarters, website_url, created_at, updated_at`,
        [
          slug,
          name,
          JSON.stringify(aliases),
          finalLogoSql,
          accentColor,
          blurb,
          parsedYear,
          headquarters,
          websiteUrl,
          hasLogoField,
        ]
      );
      return res.json({ success: true, publisher: rowToPublisher(result.rows[0]) });
    }

    return res.status(503).json({ error: 'No database backend is configured.' });
  } catch (err: any) {
    console.error('[Publishers] PUT failed:', err.message);
    return res.status(500).json({ error: `Failed to save publisher: ${err.message}` });
  }
});

/**
 * POST /api/publishers/:slug/logo (Admin only)
 * Normalizes an uploaded logo image via sharp (trim + bounded WebP) and saves it.
 */
publishersRouter.post('/api/publishers/:slug/logo', requireAdmin, async (req, res) => {
  try {
    const slug = slugifyPublisher(String(req.params.slug || ''));
    const { imageBufferBase64, name } = req.body || {};

    if (!imageBufferBase64 || typeof imageBufferBase64 !== 'string') {
      return res.status(400).json({ error: 'imageBufferBase64 string is required.' });
    }

    const inputBuffer = parseBase64Image(imageBufferBase64);
    const processed = await processPublisherLogo(inputBuffer);
    const nowIso = new Date().toISOString();
    const version = Date.now();

    if (isFirestoreConfigured()) {
      const bucket = getFirebaseStorageBucket();
      const storagePath = `publishers/logos/${slug}.webp`;
      const file = bucket.file(storagePath);

      await file.save(processed.buffer, {
        resumable: false,
        metadata: {
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      const logoUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
        storagePath
      )}?alt=media&v=${version}`;

      const db = getFirestoreDb();
      const docRef = db.collection('publishers').doc(slug);
      const snap = await docRef.get();
      const existing = snap.exists ? snap.data() : null;

      await docRef.set(
        {
          slug,
          name: existing?.name || (typeof name === 'string' && name.trim() ? name.trim() : slug),
          logoUrl,
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      return res.json({
        success: true,
        logoUrl,
        width: processed.width,
        height: processed.height,
        sizeBytes: processed.sizeBytes,
        hasAlpha: processed.hasAlpha,
      });
    }

    // Local filesystem fallback for PostgreSQL / local mode
    const publicDir = path.join(process.cwd(), 'public', 'publisher-logos');
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(path.join(publicDir, `${slug}.webp`), processed.buffer);

    const distDir = path.join(process.cwd(), 'dist', 'publisher-logos');
    if (fs.existsSync(path.join(process.cwd(), 'dist'))) {
      fs.mkdirSync(distDir, { recursive: true });
      fs.writeFileSync(path.join(distDir, `${slug}.webp`), processed.buffer);
    }

    const logoUrl = `/publisher-logos/${slug}.webp?v=${version}`;

    if (pool) {
      await pool.query(
        `INSERT INTO publishers (slug, name, logo_url, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW())
         ON CONFLICT (slug) DO UPDATE SET logo_url = EXCLUDED.logo_url, updated_at = NOW()`,
        [slug, typeof name === 'string' && name.trim() ? name.trim() : slug, logoUrl]
      );
    }

    return res.json({
      success: true,
      logoUrl,
      width: processed.width,
      height: processed.height,
      sizeBytes: processed.sizeBytes,
      hasAlpha: processed.hasAlpha,
    });
  } catch (err: any) {
    console.error('[Publishers] Logo upload failed:', err.message);
    return res.status(500).json({ error: `Failed to upload publisher logo: ${err.message}` });
  }
});

/**
 * DELETE /api/publishers/:slug (Admin only)
 */
publishersRouter.delete('/api/publishers/:slug', requireAdmin, async (req, res) => {
  try {
    const slug = slugifyPublisher(String(req.params.slug || ''));

    if (isFirestoreConfigured()) {
      const db = getFirestoreDb();
      await db.collection('publishers').doc(slug).delete();
      return res.json({ success: true, slug });
    }

    if (pool) {
      await pool.query('DELETE FROM publishers WHERE slug = $1', [slug]);
      return res.json({ success: true, slug });
    }

    return res.status(503).json({ error: 'No database backend is configured.' });
  } catch (err: any) {
    console.error('[Publishers] DELETE failed:', err.message);
    return res.status(500).json({ error: `Failed to delete publisher: ${err.message}` });
  }
});

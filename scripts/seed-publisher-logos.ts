import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { processPublisherLogo } from '../server/services/publisherLogoProcessor';
import { PublisherProfile } from '../src/types';

dotenv.config();

interface SeedPublisherDef {
  file: string;
  slug: string;
  name: string;
  aliases: string[];
  accentColor: string;
  foundedYear: number;
  headquarters: string;
  blurb: string;
}

const SEED_PUBLISHERS: SeedPublisherDef[] = [
  {
    file: 'Aircel-Comics-Logo.png',
    slug: 'aircel-comics',
    name: 'Aircel Comics',
    aliases: ['Aircel'],
    accentColor: '#DC2626',
    foundedYear: 1985,
    headquarters: 'Canada',
    blurb:
      'Founded in 1985, Aircel Comics became a cult favorite independent publisher known for black-and-white action, horror, and sci-fi series like Elflord and Samurai. Its bold creator-owned slate helped shape the mid-1980s indie comic boom before later joining Malibu Graphics.',
  },
  {
    file: 'Amalgam-Comics-Logo.jpg',
    slug: 'amalgam-comics',
    name: 'Amalgam Comics',
    aliases: ['Amalgam'],
    accentColor: '#7C3AED',
    foundedYear: 1996,
    headquarters: 'New York, NY',
    blurb:
      'Created as a historic 1996 crossover imprint shared by DC Comics and Marvel Comics, Amalgam merged iconic heroes and villains into mash-up characters like Dark Claw and Super-Soldier. Across two brief publishing waves, it produced some of the most memorable one-shots of the 1990s.',
  },
  {
    file: 'Apple-Comics-Logo.jpg',
    slug: 'apple-comics',
    name: 'Apple Comics',
    aliases: ['Apple', 'Apple Press'],
    accentColor: '#16A34A',
    foundedYear: 1986,
    headquarters: 'Chicago, IL',
    blurb:
      'Apple Comics launched in 1986 as a Chicago-based independent press championing diverse genres from war drama to sci-fi and underground fantasy. Titles such as Vietnam Journal and its creator-driven anthologies earned critical acclaim for grounded storytelling.',
  },
  {
    file: 'Continuity-Comics-Logo.jpg',
    slug: 'continuity-comics',
    name: 'Continuity Comics',
    aliases: ['Continuity'],
    accentColor: '#D97706',
    foundedYear: 1984,
    headquarters: 'New York, NY',
    blurb:
      'Founded by legendary artist Neal Adams in 1984, Continuity Comics showcased kinetic illustration and ambitious superhero sagas like Megalith, Bucky O’Hare, and Armor. Its high-energy artwork and Deathwatch 2000 event left a lasting mark on independent 1980s and 1990s comics.',
  },
  {
    file: 'Dark Horse-Comics-Logo.png',
    slug: 'dark-horse-comics',
    name: 'Dark Horse Comics',
    aliases: ['Dark Horse'],
    accentColor: '#1E293B',
    foundedYear: 1986,
    headquarters: 'Milwaukie, OR',
    blurb:
      'Established in 1986 by Mike Richardson, Dark Horse Comics rose to become North America’s powerhouse home for creator-owned epics and acclaimed licensed worlds. From Hellboy and Sin City to Aliens and Star Wars, it helped redefine what independent publishing could achieve.',
  },
  {
    file: 'DC-Comics-Logo.png',
    slug: 'dc-comics',
    name: 'DC Comics',
    aliases: ['DC', 'DC Entertainment', 'Detective Comics', 'National Comics'],
    accentColor: '#0476F2',
    foundedYear: 1934,
    headquarters: 'Burbank, CA',
    blurb:
      'Tracing its roots to 1934, DC Comics pioneered the modern superhero genre with icons like Superman, Batman, and Wonder Woman. Spanning Golden Age legends, Crisis crossovers, and Vertigo’s literary breakthroughs, its universe remains a cornerstone of comic book history.',
  },
  {
    file: 'Defiant-Comics-Logo.jpg',
    slug: 'defiant-comics',
    name: 'Defiant Comics',
    aliases: ['Defiant'],
    accentColor: '#B91C1C',
    foundedYear: 1993,
    headquarters: 'New York, NY',
    blurb:
      'Launched in 1993 by former Marvel editor-in-chief Jim Shooter, Defiant Comics set out to build a tightly interwoven superhero universe with Warriors of Plasm and Charlemagne. Though short-lived, its ambitious world-building and polished production made it a notable chapter in the 1990s comics boom.',
  },
  {
    file: 'Eagle-Comics-Logo.jpg',
    slug: 'eagle-comics',
    name: 'Eagle Comics',
    aliases: ['Eagle'],
    accentColor: '#0284C7',
    foundedYear: 1983,
    headquarters: 'United Kingdom',
    blurb:
      'Eagle Comics brought landmark British science fiction and action strips—most famously Judge Dredd and Rogue Trooper—to North American direct-market readers in the 1980s. Its vibrant reprints introduced a generation of American fans to 2000 AD talent and gritty European storytelling.',
  },
  {
    file: 'Image-Comics-Logo.png',
    slug: 'image-comics',
    name: 'Image Comics',
    aliases: ['Image'],
    accentColor: '#2563EB',
    foundedYear: 1992,
    headquarters: 'Portland, OR',
    blurb:
      'Founded in 1992 by seven superstar artists leaving Marvel, Image Comics revolutionized the industry around true creator ownership and blockbuster visuals. From Spawn and Savage Dragon to Saga and Invincible, it continues to be the premier launchpad for bold, uncompromised storytelling.',
  },
  {
    file: 'Malibu-Comics-Logo.png',
    slug: 'malibu-comics',
    name: 'Malibu Comics',
    aliases: ['Malibu', 'Malibu Graphics', 'Ultraverse'],
    accentColor: '#EA580C',
    foundedYear: 1986,
    headquarters: 'Calabasas, CA',
    blurb:
      'Starting in 1986, Malibu Comics grew from an indie distributor into a major 1990s player with pioneering color technology, licensed hits like Men in Black, and the ambitious Ultraverse superhero line. Before its 1994 acquisition by Marvel, Malibu also helped launch the earliest Image Comics titles.',
  },
  {
    file: 'Marvel-Comics-Logo.jpg',
    slug: 'marvel-comics',
    name: 'Marvel Comics',
    aliases: ['Marvel', 'Marvel Entertainment', 'Timely Comics', 'Atlas Comics'],
    accentColor: '#ED1D24',
    foundedYear: 1939,
    headquarters: 'New York, NY',
    blurb:
      'Originally founded as Timely Comics in 1939, Marvel sparked a storytelling revolution in the 1960s with flawed, relatable heroes like Spider-Man, the X-Men, and the Fantastic Four. Known as the House of Ideas, its interconnected universe spans decades of iconic creators and landmark events.',
  },
  {
    file: 'Power Records-Logo.webp',
    slug: 'power-records',
    name: 'Power Records',
    aliases: ['Power Records Comics', 'Peter Pan Records'],
    accentColor: '#E11D48',
    foundedYear: 1974,
    headquarters: 'Newark, NJ',
    blurb:
      'A beloved label of Peter Pan Records during the 1970s, Power Records paired dramatized vinyl audio adventures with illustrated book-and-record comics. Featuring heroes like Spider-Man, Batman, and Star Trek, these nostalgic editions brought comic books to life with full voice casts and sound effects.',
  },
];

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const localOnly = args.includes('--local-only');

  const assetsDir = path.join(process.cwd(), 'assets');
  const outDir = path.join(process.cwd(), 'public', 'publisher-logos');

  if (!dryRun) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log(`Seeding ${SEED_PUBLISHERS.length} publisher logos (dryRun=${dryRun}, localOnly=${localOnly})...`);

  const manifest: PublisherProfile[] = [];
  const processedBuffers = new Map<string, Buffer>();
  const nowIso = new Date().toISOString();

  let totalRawBytes = 0;
  let totalWebpBytes = 0;

  for (const def of SEED_PUBLISHERS) {
    const srcPath = path.join(assetsDir, def.file);
    if (!fs.existsSync(srcPath)) {
      console.warn(`  [SKIP] Missing asset: ${def.file}`);
      continue;
    }
    const rawBuffer = fs.readFileSync(srcPath);
    totalRawBytes += rawBuffer.length;

    const processed = await processPublisherLogo(rawBuffer);
    totalWebpBytes += processed.sizeBytes;
    processedBuffers.set(def.slug, processed.buffer);

    const outPath = path.join(outDir, `${def.slug}.webp`);
    if (!dryRun) {
      fs.writeFileSync(outPath, processed.buffer);
    }

    const profile: PublisherProfile = {
      slug: def.slug,
      name: def.name,
      aliases: def.aliases,
      logoUrl: `/publisher-logos/${def.slug}.webp`,
      accentColor: def.accentColor,
      blurb: def.blurb,
      foundedYear: def.foundedYear,
      headquarters: def.headquarters,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    manifest.push(profile);

    console.log(
      `  [OK] ${def.name.padEnd(20)} ${processed.width}x${processed.height} alpha=${String(processed.hasAlpha).padEnd(5)} ${(rawBuffer.length / 1024).toFixed(1)}KB -> ${(processed.sizeBytes / 1024).toFixed(1)}KB`
    );
  }

  console.log(
    `\nTotal logo size: ${(totalRawBytes / 1024).toFixed(1)}KB -> ${(totalWebpBytes / 1024).toFixed(1)}KB (${Math.round((1 - totalWebpBytes / Math.max(1, totalRawBytes)) * 100)}% reduction)`
  );

  if (dryRun) {
    console.log('Dry run complete. No files or databases were written.');
    return;
  }

  const manifestPath = path.join(outDir, 'seed-publishers.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
  console.log(`Wrote manifest: ${manifestPath}`);

  if (localOnly) {
    console.log('Local-only seed complete.');
    return;
  }

  // Optional Firestore + Firebase Storage sync
  try {
    const { isFirestoreConfigured, getFirestoreDb, getFirebaseStorageBucket } = await import('../server/firebaseAdmin');
    if (isFirestoreConfigured()) {
      console.log('\nSyncing to Firebase Storage & Cloud Firestore...');
      const db = getFirestoreDb();
      const bucket = getFirebaseStorageBucket();

      for (const profile of manifest) {
        const buffer = processedBuffers.get(profile.slug);
        if (!buffer) continue;

        const storagePath = `publishers/logos/${profile.slug}.webp`;
        const file = bucket.file(storagePath);
        await file.save(buffer, {
          resumable: false,
          metadata: {
            contentType: 'image/webp',
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });
        const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(storagePath)}?alt=media`;

        const docRef = db.collection('publishers').doc(profile.slug);
        const snap = await docRef.get();
        const existingData = snap.exists ? snap.data() : null;
        const preserveBlurb = existingData && typeof existingData.blurb === 'string' && existingData.blurb.trim().length > 0;

        await docRef.set(
          {
            slug: profile.slug,
            name: profile.name,
            aliases: profile.aliases || [],
            logoUrl: publicUrl,
            accentColor: profile.accentColor,
            blurb: preserveBlurb ? existingData.blurb : profile.blurb,
            foundedYear: profile.foundedYear ?? null,
            headquarters: profile.headquarters ?? null,
            websiteUrl: existingData?.websiteUrl ?? null,
            createdAt: existingData?.createdAt || nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
        console.log(`  [Firestore] ${profile.slug} (blurb ${preserveBlurb ? 'preserved' : 'seeded'})`);
      }
    } else {
      console.log('\nFirestore not configured; skipping cloud upload.');
    }
  } catch (err: any) {
    console.warn(`Firestore seed skipped: ${err?.message || err}`);
  }

  // Optional PostgreSQL sync
  try {
    const { pool, initDatabase } = await import('../server/db');
    if (pool) {
      console.log('\nSyncing to PostgreSQL...');
      await initDatabase(pool);
      for (const profile of manifest) {
        await pool.query(
          `INSERT INTO publishers (slug, name, aliases, logo_url, accent_color, blurb, founded_year, headquarters, created_at, updated_at)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, NOW(), NOW())
           ON CONFLICT (slug) DO UPDATE SET
             name = EXCLUDED.name,
             aliases = EXCLUDED.aliases,
             logo_url = COALESCE(NULLIF(EXCLUDED.logo_url, ''), publishers.logo_url),
             accent_color = COALESCE(NULLIF(EXCLUDED.accent_color, ''), publishers.accent_color),
             blurb = CASE WHEN COALESCE(TRIM(publishers.blurb), '') = '' THEN EXCLUDED.blurb ELSE publishers.blurb END,
             founded_year = COALESCE(publishers.founded_year, EXCLUDED.founded_year),
             headquarters = COALESCE(NULLIF(publishers.headquarters, ''), publishers.headquarters),
             updated_at = NOW()`,
          [
            profile.slug,
            profile.name,
            JSON.stringify(profile.aliases || []),
            profile.logoUrl || null,
            profile.accentColor || '#6366F1',
            profile.blurb || '',
            profile.foundedYear ?? null,
            profile.headquarters || null,
          ]
        );
        console.log(`  [Postgres] ${profile.slug}`);
      }
      await pool.end();
    } else {
      console.log('PostgreSQL pool not configured; skipping Postgres seed.');
    }
  } catch (err: any) {
    console.warn(`PostgreSQL seed skipped: ${err?.message || err}`);
  }
}

main().catch((err) => {
  console.error('Publisher seed failed:', err);
  process.exit(1);
});

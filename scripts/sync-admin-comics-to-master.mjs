import dotenv from 'dotenv';
import {
  getFirestoreDb,
  getFirebaseAdminAuth,
  getAdminEmails,
  FIREBASE_PROJECT_ID,
} from '../server/firebaseAdmin.ts';
import { splitComicIntoMasterAndUserInstance } from '../server/services/firestoreMigrationTransform.ts';

dotenv.config({ path: ['.env.local', '.env'] });

const isDryRun = process.argv.includes('--dry-run');

function isSyntheticTestId(id) {
  const lower = String(id || '').trim().toLowerCase();
  return lower.startsWith('test-') || lower.startsWith('stamp-test-') || lower.startsWith('e2e-');
}

async function resolveAdminUid(db) {
  const explicitUid = (process.env.ADMIN_FIREBASE_UID || '').trim();
  if (explicitUid) return explicitUid;

  const adminEmails = getAdminEmails();
  if (adminEmails.length > 0) {
    try {
      const auth = getFirebaseAdminAuth();
      const userRecord = await auth.getUserByEmail(adminEmails[0]);
      if (userRecord?.uid) return userRecord.uid;
    } catch {
      // Fall through to Firestore role lookup
    }
  }

  const adminUsersSnap = await db.collection('users').where('role', '==', 'admin').limit(1).get();
  if (!adminUsersSnap.empty) {
    return adminUsersSnap.docs[0].id;
  }

  return 'admin-primary';
}

async function main() {
  const db = getFirestoreDb();
  const adminUid = await resolveAdminUid(db);

  console.log('====================================================================');
  console.log(' Comic Vault — Sync Missing Admin Comics to master_comics');
  console.log(` Mode:       ${isDryRun ? 'DRY RUN (No Writes)' : 'LIVE SYNC'}`);
  console.log(` Project ID: ${FIREBASE_PROJECT_ID}`);
  console.log(` Admin UID:  ${adminUid}`);
  console.log('====================================================================\n');

  const userComicsRef = db.collection('users').doc(adminUid).collection('comics');
  const [masterSnap, adminSnap] = await Promise.all([
    db.collection('master_comics').get(),
    userComicsRef.get(),
  ]);

  const masterIds = new Set(masterSnap.docs.map((d) => d.id));
  const missingDocs = adminSnap.docs.filter(
    (d) => !masterIds.has(d.id) && !isSyntheticTestId(d.id)
  );

  console.log(`[Scan] master_comics: ${masterSnap.size}`);
  console.log(`[Scan] users/${adminUid}/comics: ${adminSnap.size}`);
  console.log(`[Scan] Missing from master_comics: ${missingDocs.length}\n`);

  if (missingDocs.length === 0) {
    console.log('All Admin comics are already present in master_comics. Nothing to sync.');
    return;
  }

  const nowIso = new Date().toISOString();
  const masterComicsToWrite = missingDocs.map((doc) => {
    const data = doc.data() || {};
    return splitComicIntoMasterAndUserInstance({ ...data, id: doc.id }, adminUid, nowIso)
      .masterComic;
  });

  masterComicsToWrite.forEach((c, idx) => {
    console.log(
      `  ${idx + 1}. ${c.title} #${c.issueNumber}${c.volume ? ` (Vol. ${c.volume})` : ''} [${c.id}] -> cover: ${c.coverImage}`
    );
  });

  if (isDryRun) {
    console.log(`\nDry run complete. ${masterComicsToWrite.length} comic(s) would be synced to master_comics.`);
    return;
  }

  console.log(`\nWriting ${masterComicsToWrite.length} comic(s) to master_comics in batches of 200...`);
  for (let offset = 0; offset < masterComicsToWrite.length; offset += 200) {
    const chunk = masterComicsToWrite.slice(offset, offset + 200);
    const batch = db.batch();
    for (const masterComic of chunk) {
      batch.set(db.collection('master_comics').doc(masterComic.id), masterComic, { merge: true });
      batch.set(userComicsRef.doc(masterComic.id), { masterComicId: masterComic.id }, { merge: true });
    }
    await batch.commit();
  }

  console.log(`Sync complete! Added ${masterComicsToWrite.length} comic(s) to master_comics.`);
}

main().catch((err) => {
  console.error('Sync Admin comics to master_comics failed:', err);
  process.exit(1);
});

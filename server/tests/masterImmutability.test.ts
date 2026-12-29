import assert from 'node:assert/strict';
import test from 'node:test';
import { applyMasterImmutability } from '../services/masterImmutability.ts';

test('applyMasterImmutability pins all canonical fields and master cover URLs while preserving ownership fields', () => {
  const masterDoc = {
    id: 'master-asm-300',
    title: 'The Amazing Spider-Man',
    issueNumber: '300',
    volume: 'Vol. 1',
    seriesName: 'The Amazing Spider-Man (1963 - 1998)',
    fullTitle: 'The Amazing Spider-Man #300',
    publisher: 'Marvel Comics',
    publicationYear: 1988,
    publicationMonth: 'May',
    publicationDate: '1988-05-01',
    genre: 'Superhero',
    writer: 'David Michelinie',
    artist: 'Todd McFarlane',
    coverArtist: 'Todd McFarlane',
    creatorContributions: [{ creatorName: 'David Michelinie', roleName: 'Writer' }],
    characterAppearances: [{ characterName: 'Venom', appearanceType: 'Main' }],
    format: 'Single Issue',
    sizeThickness: 1.0,
    event: null,
    coverImage: 'https://firebasestorage.googleapis.com/v0/b/test/o/asm300.webp?alt=media',
    coverImageFull: 'https://firebasestorage.googleapis.com/v0/b/test/o/asm300-full.webp?alt=media',
  };

  const incomingTampered = {
    id: 'master-asm-300',
    masterComicId: 'master-asm-300',
    // Attempted edits to canonical master metadata (must be ignored)
    title: 'Hacked Title',
    issueNumber: '999',
    seriesName: 'Wrong Series',
    publisher: 'Fake Comics',
    publicationYear: 2099,
    genre: 'Comedy',
    writer: 'Someone Else',
    artist: 'Nobody',
    format: 'Omnibus',
    sizeThickness: 10.0,
    creatorContributions: [{ creatorName: 'Bad Actor', roleName: 'Writer' }],
    characterAppearances: [],
    masterCoverImage: 'https://evil.example/cover.webp',
    // Valid personal ownership edits (must be preserved)
    currentBoxId: 4,
    readingStatus: 'Read',
    copiesOwned: 2,
    readCount: 3,
    userRating: 5,
    condition: 'Near Mint',
    purchasePrice: 200,
    estimatedValue: 550,
    notes: 'My graded copy',
    tags: ['Signed', 'Key Issue'],
    coverImageOverride: 'https://my-drive.example/highres.webp',
  };

  const result = applyMasterImmutability(incomingTampered, masterDoc);

  // Canonical master metadata enforced
  assert.equal(result.masterComicId, 'master-asm-300');
  assert.equal(result.title, 'The Amazing Spider-Man');
  assert.equal(result.issueNumber, '300');
  assert.equal(result.seriesName, 'The Amazing Spider-Man (1963 - 1998)');
  assert.equal(result.publisher, 'Marvel Comics');
  assert.equal(result.publicationYear, 1988);
  assert.equal(result.genre, 'Superhero');
  assert.equal(result.writer, 'David Michelinie');
  assert.equal(result.artist, 'Todd McFarlane');
  assert.equal(result.format, 'Single Issue');
  assert.equal(result.sizeThickness, 1.0);
  assert.deepEqual(result.creatorContributions, [{ creatorName: 'David Michelinie', roleName: 'Writer' }]);
  assert.deepEqual(result.characterAppearances, [{ characterName: 'Venom', appearanceType: 'Main' }]);

  // Master covers pinned; personal override preserved and effective cover resolved
  assert.equal(result.masterCoverImage, masterDoc.coverImage);
  assert.equal(result.masterCoverImageFull, masterDoc.coverImageFull);
  assert.equal(result.coverImageOverride, 'https://my-drive.example/highres.webp');
  assert.equal(result.coverImage, 'https://my-drive.example/highres.webp');
  assert.equal(result.coverImageFull, masterDoc.coverImageFull);

  // Ownership fields preserved
  assert.equal(result.currentBoxId, 4);
  assert.equal(result.readingStatus, 'Read');
  assert.equal(result.copiesOwned, 2);
  assert.equal(result.readCount, 3);
  assert.equal(result.userRating, 5);
  assert.equal(result.condition, 'Near Mint');
  assert.equal(result.purchasePrice, 200);
  assert.equal(result.estimatedValue, 550);
  assert.equal(result.notes, 'My graded copy');
  assert.deepEqual(result.tags, ['Signed', 'Key Issue']);
});

test('applyMasterImmutability falls back to masterCoverImage when no override is present', () => {
  const masterDoc = {
    id: 'master-xmen-1',
    title: 'X-Men',
    issueNumber: '1',
    publisher: 'Marvel Comics',
    coverImage: 'https://firebasestorage.googleapis.com/v0/b/test/o/xmen1.webp?alt=media',
  };

  const result = applyMasterImmutability(
    { id: 'master-xmen-1', title: 'Modified X-Men', currentBoxId: 2, readingStatus: 'Unread', copiesOwned: 1 },
    masterDoc
  );

  assert.equal(result.title, 'X-Men');
  assert.equal(result.masterCoverImage, masterDoc.coverImage);
  assert.equal(result.coverImageOverride, null);
  assert.equal(result.coverImage, masterDoc.coverImage);
  assert.equal(result.coverImageFull, null);
});

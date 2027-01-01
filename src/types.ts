export const COMIC_FORMATS = [
  'Single Issue',
  'Prestige',
  'One-Shot/Special',
  'Annual',
  'Giant-Size/Double-Sized',
  'Ashcan',
  'Trade Paperback',
  'Standard Hardcover',
  'Oversized Hardcover',
  'Omnibus',
  'Epic Collection',
  'Compendium',
  'Graphic Novel',
  'Digital',
  'Magazine',
  "Artist's Edition",
] as const;

export type ComicFormat = typeof COMIC_FORMATS[number] | 'Hardcover';

export const FORMAT_DEFAULT_THICKNESS: Record<ComicFormat, number> = {
  'Ashcan': 0.5,
  'Single Issue': 1.0,
  'One-Shot/Special': 1.0,
  'Prestige': 1.5,
  'Annual': 1.5,
  'Magazine': 1.5,
  'Giant-Size/Double-Sized': 2.0,
  'Trade Paperback': 3.5,
  'Graphic Novel': 3.5,
  'Standard Hardcover': 5.0,
  'Hardcover': 5.0, // Backward compatibility for legacy data
  'Epic Collection': 5.0,
  'Oversized Hardcover': 7.0,
  "Artist's Edition": 8.0,
  'Omnibus': 10.0,
  'Compendium': 12.0,
  'Digital': 0.0,
};

export type ReadingStatus = 'Unread' | 'Reading' | 'Read' | 'Wishlist';

export const COMIC_CONDITIONS = [
  'Gem Mint',
  'Mint',
  'Near Mint',
  'Very Fine',
  'Fine',
  'Very Good',
  'Good',
  'Fair',
  'Poor',
] as const;

export type ComicCondition = typeof COMIC_CONDITIONS[number];

export const CREATOR_ROLES = [
  'Artist',
  'Assistant Editor',
  'Associate Collection Editor',
  'Associate Editor',
  'Collection Assistant Editor',
  'Collection Editor',
  'Colorist',
  'Consulting Editor',
  'Cover Artist',
  'Cover Colorist',
  'Cover Inker',
  'Cover Letterer',
  'Cover Penciller',
  'Designer',
  'Editor',
  'Editor-in-Chief',
  'Executive Editor',
  'Group Editor',
  'Inker',
  'Letterer',
  'None',
  'Other',
  'Penciller',
  'Reconstruction',
  'Senior Editor',
  'Story',
  'Translator',
  'Variant Cover Artist',
  'Writer',
] as const;

export type CreatorRole = typeof CREATOR_ROLES[number] | string;

export interface CreatorContribution {
  id?: string;
  creatorName: string;
  roleName: CreatorRole;
  creatorType?: string;
  isMultiRole?: boolean;
  allRoles?: string[];
  bio?: string;
}

export interface CharacterAppearance {
  id?: string;
  characterName: string;
  appearanceType: string; // 'Main' | 'Supporting' | 'Cameo' | 'Cover Only' | string
}

export interface CreatorRecord {
  id?: number;
  firstName?: string;
  lastName?: string;
  fullName: string;
  issueCount?: number;
  roles?: { roleName: string; count: number }[];
  isMultiRole?: boolean;
  series?: string[];
}

export interface CreatorTypeRecord {
  id?: number;
  typeName: string;
}

export interface TitleContributorRecord {
  id?: number;
  seriesName?: string;
  fullTitle: string;
  creatorFullName: string;
  creatorType: string;
  comicId?: string;
}

export interface TitleCharacterAppearanceRecord {
  id?: number;
  seriesName?: string;
  fullTitle: string;
  characterName: string;
  appearanceType: string;
  comicId?: string;
}

export type SeriesStatus = 'Ongoing' | 'Completed';

export interface SeriesIssueTotal {
  id?: number | string;
  publisher: string;
  seriesName: string;
  volume?: string;
  issueCount: number;
  regularIssueCount?: number;
  annualIssueCount?: number;
  status?: SeriesStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface SeriesCollectionProgress {
  seriesName: string;
  publisher: string;
  volume?: string;
  totalIssues: number;
  ownedCount: number;
  readCount: number;
  unreadCount: number;
  wishlistCount: number;
  collectionPct: number;
  remainingIssues: number;
  isRunComplete: boolean;
  totalValue: number;
}

export interface ComicBook {
  id: string;
  masterComicId?: string;
  title: string;
  issueNumber: string;
  volume?: string;
  seriesName?: string; // name of comic series including Volume and years (e.g. "The Amazing Spider-Man (1963 - 1998)")
  seriesTotalIssues?: number; // Total published issues in this series (from series_issue_totals)
  fullTitle?: string; // name of title including issue number (e.g. "The Amazing Spider-Man #300")
  event?: string; // Cross-title crossover event (e.g., "Civil War", "Secret Wars")
  copiesOwned?: number; // Physical copies owned (default 1)
  publisher: string;
  publicationYear: number;
  publicationMonth?: string;
  publicationDate?: string;
  genre: string;
  writer: string;
  artist: string;
  coverArtist?: string;
  creatorContributions?: CreatorContribution[];
  characterAppearances?: CharacterAppearance[];
  coverImage: string;
  coverImageFull?: string; // Full wraparound, trifold, or front+back cover art
  coverImageOverride?: string | null; // Personal high-quality cloud or Drive override
  coverImageFullOverride?: string | null; // Personal high-quality full wraparound override
  masterCoverImage?: string | null; // Canonical compressed .webp from master catalog
  masterCoverImageFull?: string | null; // Canonical compressed full .webp from master catalog
  format: ComicFormat;
  sizeThickness: number; // Equivalent comic book size (1.0 = standard issue)
  currentBoxId: number;  // 1 to 15 (or custom box id)
  proposedBoxId?: number; // Optional rebalancing proposal
  readingStatus: ReadingStatus;
  readCount: number;
  lastReadDate?: string;
  userRating?: number; // 1-5
  condition: ComicCondition;
  purchasePrice?: number;
  estimatedValue?: number;
  previousEstimatedValue?: number;
  valueUpdatedAt?: string;
  valueSource?: string;
  lockEstimatedValue?: boolean;
  notes?: string;
  tags: string[];
  inCollection?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ValuationScope = 'all_stale' | 'missing_only' | 'owned_only' | 'wishlist_only';

export interface ComicValuationResult {
  comicId?: string;
  matchedTitle: string;
  source: 'PriceCharting' | 'eBay Browse API' | 'eBay Market' | 'Era Guide (Estimate)';
  sourceUrl?: string;
  baseNearMintValue: number;
  gradedValue?: number;
  isGradedApplied: boolean;
  conditionApplied: ComicCondition;
  conditionMultiplier: number;
  estimatedValue: number;
  confidence: 'high' | 'medium' | 'low';
  updatedAt: string;
}

export interface ValuationCoverageStats {
  totalOwned: number;
  totalWishlist: number;
  pricedOwned: number;
  missingOwned: number;
  staleOwned: number;
  lockedCount: number;
  pricedWishlist: number;
  missingWishlist: number;
  totalPortfolioValue: number;
}

export interface BatchValuationUpdateEntry {
  comicId: string;
  fullTitle: string;
  oldValue?: number;
  newValue: number;
  source: string;
  sourceUrl?: string;
  condition: string;
  isGraded: boolean;
  updatedAt: string;
}

export interface BatchValuationStatus {
  isRunning: boolean;
  isPaused: boolean;
  scope: ValuationScope;
  totalQueued: number;
  processedCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  currentComicTitle?: string;
  startedAt?: string;
  completedAt?: string;
  recentUpdates: BatchValuationUpdateEntry[];
  schedulerEnabled: boolean;
  staleThresholdDays: number;
  dailyBatchLimit: number;
  coverage?: ValuationCoverageStats;
}

export type StorageBoxType =
  | 'short_box'
  | 'long_box'
  | 'graded_box'
  | 'magazine_box'
  | 'bookshelf'
  | 'custom';

export interface StorageBoxPreset {
  type: StorageBoxType;
  label: string;
  shortLabel: string;
  defaultCapacity: number;
  description: string;
}

export const MIN_BOX_CAPACITY = 1;
export const MAX_BOX_CAPACITY = 2000;

export const STORAGE_BOX_PRESETS: StorageBoxPreset[] = [
  { type: 'short_box',    label: 'Short Box',          shortLabel: 'Short Box',    defaultCapacity: 150, description: 'Standard comic short box (~150 issues)' },
  { type: 'long_box',     label: 'Long Box',           shortLabel: 'Long Box',     defaultCapacity: 300, description: 'Full-length comic long box (~300 issues)' },
  { type: 'graded_box',   label: 'Graded / Slab Box',  shortLabel: 'Graded Box',   defaultCapacity: 35,  description: 'CGC/CBCS graded slab storage (~35 slabs)' },
  { type: 'magazine_box', label: 'Magazine Box',       shortLabel: 'Magazine Box', defaultCapacity: 100, description: 'Oversized magazine / treasury box (~100 issues)' },
  { type: 'bookshelf',    label: 'Bookshelf / Drawer', shortLabel: 'Shelf/Drawer', defaultCapacity: 250, description: 'Bookshelf bay, filing drawer, or cabinet (~250 units)' },
  { type: 'custom',       label: 'Custom Container',   shortLabel: 'Custom',       defaultCapacity: 150, description: 'Any custom storage size (1–2,000 units)' },
];

export interface StorageBox {
  id: number;
  name: string;
  location: string;
  maxCapacity: number; // Total capacity in equivalent issue units (1–2000, e.g. 150 short box, 300 long box)
  boxType?: StorageBoxType;
  colorTag: string;
  notes?: string;
  updatedAt?: string;
}

export interface ReadingLog {
  id: string;
  comicId: string;
  comicTitle: string;
  issueNumber: string;
  readDate: string;
  rating?: number;
  notes?: string;
}

export interface GoogleSheetColumnMapping {
  titleCol: string;
  issueCol: string;
  volumeCol?: string;
  eventCol?: string;
  copiesCol?: string;
  publisherCol: string;
  yearCol: string;
  genreCol: string;
  writerCol: string;
  artistCol: string;
  boxCol: string;
  thicknessCol: string;
  statusCol: string;
  valueCol: string;
}

export interface BoxCapacityAnalysis {
  boxId: number;
  boxName: string;
  maxCapacity: number;
  currentUsed: number;
  currentCount: number;
  currentPercent: number;
  proposedUsed: number;
  proposedCount: number;
  proposedPercent: number;
  isOverCapacity: boolean;
  isProposedOverCapacity: boolean;
}

export interface PublisherProfile {
  slug: string;
  name: string;
  aliases?: string[];
  logoUrl?: string | null;
  accentColor?: string;
  blurb?: string;
  foundedYear?: number | null;
  headquarters?: string | null;
  websiteUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface EventProfile {
  slug: string;
  name: string;
  aliases?: string[];
  blurb?: string;
  publisher?: string | null;
  startYear?: number | null;
  endYear?: number | null;
  accentColor?: string;
  issueOrder: string[]; // Canonical ordered list of comic IDs (masterComicId || id)
  updatedByUid?: string;
  updatedByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export * from './types/readingChallenge.types';

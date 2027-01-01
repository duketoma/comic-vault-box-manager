import React, { useState, useMemo, useEffect } from 'react';
import { 
  ComicBook, 
  StorageBox, 
  ComicFormat, 
  ComicCondition, 
  ReadingStatus, 
  SeriesIssueTotal,
  COMIC_FORMATS,
  FORMAT_DEFAULT_THICKNESS,
  COMIC_CONDITIONS
} from '../types';
import { lookupComicValuation } from '../services/postgresService';
import { loadMasterCatalogSnapshot, MasterCatalogSnapshot } from '../services/masterCatalogService';
import { submitProposal } from '../services/proposalClientService';
import { useAuth } from '../context/AuthContext';
import { extractDriveFileId, getComicCoverUrl, handleImageError } from '../utils/imageUtils';
import { sortBoxes, getBoxDisplayName } from '../utils/boxUtils';
import { MONTH_NAMES, formatIsoComicDate } from '../utils/dateUtils';
import { formatComicFullTitle } from '../utils/comicSortUtils';
import { readSanitizedNumericInput } from '../utils/numericInput';
import {
  buildMasterSeriesIndex,
  buildUserComicFromMaster,
  extractBaseSeriesTitle,
  findMasterComicMatches,
  findMasterSeriesMatches,
  getMasterIssuesForSeries,
  MasterSeriesSummary,
} from '../utils/masterCatalogMatch';
const CoverScannerCropper = React.lazy(() => import('./CoverScannerCropper').then(m => ({ default: m.CoverScannerCropper })));
import { CoverOcrResult } from '../utils/coverOcrService';
import { 
  X, 
  Crop,
  BookOpen, 
  PlusCircle, 
  Layers, 
  Copy,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  Cloud,
  Info,
  Bookmark,
  Check,
  Lock,
  Unlink,
  Database,
  Vote,
  Crown
} from 'lucide-react';

interface AddAndScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  boxes: StorageBox[];
  existingComics?: ComicBook[];
  seriesTotals?: SeriesIssueTotal[];
  onAddComic: (newComic: ComicBook) => void;
  onUpdateComic?: (updatedComic: ComicBook) => void;
  initialScanMode?: boolean;
  onOpenGenerateWishlist?: () => void;
}

export const AddAndScanModal: React.FC<AddAndScanModalProps> = ({
  isOpen,
  onClose,
  boxes,
  existingComics = [],
  seriesTotals = [],
  onAddComic,
  onUpdateComic,
  initialScanMode = false,
  onOpenGenerateWishlist,
}) => {
  const { isAdmin, vipTier, userProfile } = useAuth();
  const canProposeNewComic = !isAdmin && vipTier === 'archivist' && !userProfile.isBannedFromProposals;

  const [activeMode, setActiveMode] = useState<'scan' | 'manual'>(initialScanMode ? 'scan' : 'manual');
  const [hasAppliedCrop, setHasAppliedCrop] = useState<boolean>(false);
  const [masterSnapshot, setMasterSnapshot] = useState<MasterCatalogSnapshot | null>(null);
  const [linkedMasterComic, setLinkedMasterComic] = useState<ComicBook | null>(null);
  const [submitToCommunityVoting, setSubmitToCommunityVoting] = useState<boolean>(false);
  const [proposalReason, setProposalReason] = useState<string>('');
  const [proposalStatusMsg, setProposalStatusMsg] = useState<string | null>(null);

  // Sync mode & load Master Catalog snapshot when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveMode(initialScanMode ? 'scan' : 'manual');
      setHasAppliedCrop(false);
      setLinkedMasterComic(null);
      setSubmitToCommunityVoting(false);
      setProposalReason('');
      setProposalStatusMsg(null);
      let active = true;
      loadMasterCatalogSnapshot()
        .then((snap) => {
          if (active) setMasterSnapshot(snap);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
  }, [isOpen, initialScanMode]);

  // Form State
  const [seriesName, setSeriesName] = useState('');
  const [title, setTitle] = useState('');
  const [issueNumber, setIssueNumber] = useState('1');
  const [volume, setVolume] = useState('');
  const [event, setEvent] = useState('');
  const [copiesOwned, setCopiesOwned] = useState<string>('1');
  const [publisher, setPublisher] = useState('Marvel Comics');
  const [publicationYear, setPublicationYear] = useState<string>(String(new Date().getFullYear()));
  const [publicationMonth, setPublicationMonth] = useState<string>('');
  const [genre, setGenre] = useState('Superhero');
  const [writer, setWriter] = useState('');
  const [artist, setArtist] = useState('');
  const [coverArtist, setCoverArtist] = useState('');
  const [coverImage, setCoverImage] = useState('NoImage.webp');
  const [format, setFormat] = useState<ComicFormat>('Single Issue');
  const [sizeThickness, setSizeThickness] = useState<string>('1');
  const [currentBoxId, setCurrentBoxId] = useState<number>(1);
  const [readingStatus, setReadingStatus] = useState<ReadingStatus>('Unread');
  const [condition, setCondition] = useState<ComicCondition>('Near Mint');
  const [purchasePrice, setPurchasePrice] = useState<string>('');
  const [estimatedValue, setEstimatedValue] = useState<string>('');
  const [valueSource, setValueSource] = useState<string | undefined>(undefined);
  const [isLookingUpValue, setIsLookingUpValue] = useState<boolean>(false);
  const [notes, setNotes] = useState('');
  const [tagsInput, setTagsInput] = useState('');

  // Find duplicate match in existing comics collection
  const duplicateMatch = useMemo(() => {
    if (!existingComics || !existingComics.length) return null;
    if (!title.trim() || !issueNumber.trim()) return null;

    const normTitle = title.trim().toLowerCase();
    const normIssue = issueNumber.trim().toLowerCase().replace(/^#/, '');
    const normPub = publisher.trim().toLowerCase();

    // Check title + issue + publisher first
    const exact = existingComics.find((c) => {
      const cTitle = (c.title || '').trim().toLowerCase();
      const cIssue = (c.issueNumber || '').trim().toLowerCase().replace(/^#/, '');
      const cPub = (c.publisher || '').trim().toLowerCase();
      return cTitle === normTitle && cIssue === normIssue && (normPub ? cPub === normPub : true);
    });
    if (exact) return exact;

    // Secondary match on title + issue
    return existingComics.find((c) => {
      const cTitle = (c.title || '').trim().toLowerCase();
      const cIssue = (c.issueNumber || '').trim().toLowerCase().replace(/^#/, '');
      return cTitle === normTitle && cIssue === normIssue;
    }) || null;
  }, [title, issueNumber, publisher, existingComics]);

  const masterSeriesIndex = useMemo(() => {
    const combinedTotals = [...(masterSnapshot?.seriesTotals || []), ...(seriesTotals || [])];
    return buildMasterSeriesIndex(masterSnapshot?.comics || [], combinedTotals);
  }, [masterSnapshot, seriesTotals]);

  const masterSeriesMatch = useMemo(() => {
    if (linkedMasterComic) return { exactMatch: null, similarMatches: [] };
    return findMasterSeriesMatches(seriesName || title, masterSeriesIndex);
  }, [linkedMasterComic, seriesName, title, masterSeriesIndex]);

  const masterComicMatch = useMemo(() => {
    if (duplicateMatch || linkedMasterComic) return { exactMatch: null, candidateMatches: [] };
    return findMasterComicMatches(
      { seriesName, title, issueNumber, volume, publisher },
      masterSnapshot?.comics || []
    );
  }, [duplicateMatch, linkedMasterComic, seriesName, title, issueNumber, volume, publisher, masterSnapshot]);

  const seriesMasterIssues = useMemo(() => {
    if (!seriesName.trim()) return [];
    return getMasterIssuesForSeries(seriesName, masterSnapshot?.comics || []);
  }, [seriesName, masterSnapshot]);

  const isMasterFieldsLocked = !isAdmin && Boolean(linkedMasterComic);

  const availableSeriesOptions = useMemo(() => {
    const sSet = new Set<string>();
    if (masterSnapshot?.seriesTotals && Array.isArray(masterSnapshot.seriesTotals)) {
      masterSnapshot.seriesTotals.forEach((st) => {
        if (st.seriesName && st.seriesName.trim()) sSet.add(st.seriesName.trim());
      });
    }
    if (masterSnapshot?.comics && Array.isArray(masterSnapshot.comics)) {
      masterSnapshot.comics.forEach((c) => {
        if (c.seriesName && c.seriesName.trim()) sSet.add(c.seriesName.trim());
        else if (c.title && c.title.trim()) sSet.add(c.title.trim());
      });
    }
    if (seriesTotals && Array.isArray(seriesTotals)) {
      seriesTotals.forEach((st) => {
        if (st.seriesName && st.seriesName.trim()) sSet.add(st.seriesName.trim());
      });
    }
    if (existingComics && Array.isArray(existingComics)) {
      existingComics.forEach((c) => {
        if (c.seriesName && c.seriesName.trim()) sSet.add(c.seriesName.trim());
        else if (c.title && c.title.trim()) sSet.add(c.title.trim());
      });
    }
    return Array.from(sSet).sort((a, b) => a.localeCompare(b));
  }, [masterSnapshot, seriesTotals, existingComics]);

  const handleLinkMasterComic = (mc: ComicBook) => {
    setLinkedMasterComic(mc);
    setSeriesName(mc.seriesName || '');
    setTitle(mc.title || '');
    setIssueNumber(String(mc.issueNumber || '1'));
    setVolume(mc.volume || '');
    setPublisher(mc.publisher || 'Marvel Comics');
    setPublicationYear(String(mc.publicationYear || new Date().getFullYear()));
    setPublicationMonth(mc.publicationMonth || '');
    setGenre(mc.genre || '');
    setEvent(mc.event || '');
    setWriter(mc.writer || '');
    setArtist(mc.artist || '');
    setCoverArtist(mc.coverArtist || '');
    setFormat(mc.format || 'Single Issue');
    setSizeThickness(String(mc.sizeThickness ?? 1.0));
    setCoverImage(mc.coverImage || 'NoImage.webp');
    if (!estimatedValue && mc.estimatedValue != null && Number.isFinite(Number(mc.estimatedValue))) {
      setEstimatedValue(String(mc.estimatedValue));
      setValueSource(mc.valueSource);
    }
  };

  const handleApplyMasterSeries = (ms: MasterSeriesSummary) => {
    const oldSeries = seriesName;
    setSeriesName(ms.seriesName);
    if (!title.trim() || title.trim().toLowerCase() === oldSeries.trim().toLowerCase()) {
      setTitle(extractBaseSeriesTitle(ms.seriesName) || ms.seriesName);
    }
    if (ms.publisher && ms.publisher !== 'Unknown Publisher') {
      setPublisher(ms.publisher);
    }
    if (ms.volume) {
      setVolume(ms.volume);
    }
  };

  if (!isOpen) return null;

  // Apply cropped cover and optional local OCR results
  const handleApplyCroppedCover = (croppedDataUrl: string, ocr?: CoverOcrResult) => {
    setCoverImage(croppedDataUrl);
    setHasAppliedCrop(true);
    if (ocr) {
      if (ocr.title) setTitle(ocr.title);
      if (ocr.issueNumber) setIssueNumber(String(ocr.issueNumber));
      if (ocr.publisher) setPublisher(ocr.publisher);
      if (ocr.volume) setVolume(ocr.volume);
    }
  };

  const handleSelectOcrCandidate = (field: 'title' | 'issueNumber' | 'publisher', value: string) => {
    if (field === 'title') setTitle(value);
    else if (field === 'issueNumber') setIssueNumber(value);
    else if (field === 'publisher') setPublisher(value);
  };

  // Native Mobile Barcode / UPC Scan callback
  const handleBarcodeScanned = (barcode: string) => {
    setNotes((prev) => (prev ? `${prev}\nUPC: ${barcode}` : `UPC: ${barcode}`));
    setTagsInput((prev) => {
      const parts = prev ? prev.split(',').map((s) => s.trim()) : [];
      if (!parts.includes(`UPC:${barcode}`)) {
        parts.push(`UPC:${barcode}`);
      }
      return parts.join(', ');
    });
  };

  // Format Auto-adjust thickness suggestion
  const handleFormatChange = (newFmt: ComicFormat) => {
    setFormat(newFmt);
    const defaultThickness = FORMAT_DEFAULT_THICKNESS[newFmt];
    if (defaultThickness !== undefined) {
      setSizeThickness(String(defaultThickness));
    }
  };

  // Action: Update existing comic record with new scanned/provided details
  const handleUpdateExisting = () => {
    if (!duplicateMatch || !onUpdateComic) return;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const existingTags = duplicateMatch.tags || [];
    const mergedTags = Array.from(new Set([...existingTags, ...tags]));

    const newContribs = [];
    if (writer.trim()) newContribs.push({ creatorName: writer.trim(), roleName: 'Writer' });
    if (artist.trim()) newContribs.push({ creatorName: artist.trim(), roleName: 'Penciller' });
    if (coverArtist.trim()) newContribs.push({ creatorName: coverArtist.trim(), roleName: 'Cover Penciller' });

    const existingContribs = duplicateMatch.creatorContributions || [];
    const mergedContribs = [...existingContribs];
    newContribs.forEach((nc) => {
      if (!mergedContribs.some((ec) => ec.creatorName.toLowerCase() === nc.creatorName.toLowerCase() && ec.roleName.toLowerCase() === nc.roleName.toLowerCase())) {
        mergedContribs.push(nc);
      }
    });

    const isNewCover = coverImage && coverImage !== 'NoImage.webp';
    const nextReadingStatus = readingStatus || duplicateMatch.readingStatus;
    const isWishlistNext = nextReadingStatus === 'Wishlist';
    const nextCopiesOwned = isWishlistNext
      ? 0
      : (duplicateMatch.readingStatus === 'Wishlist' ? 0 : (duplicateMatch.copiesOwned ?? 1)) +
        (Number(copiesOwned) > 0 ? Number(copiesOwned) : 1);
    const nextBoxId = isWishlistNext
      ? -1
      : Number(currentBoxId) >= 0
        ? Number(currentBoxId)
        : Math.max(0, Number(duplicateMatch.currentBoxId) || 0);

    // If non-admin is updating a master-linked duplicate, preserve all canonical master metadata
    if (!isAdmin && duplicateMatch.masterComicId) {
      const updatedMasterLinked: ComicBook = {
        ...duplicateMatch,
        copiesOwned: nextCopiesOwned,
        currentBoxId: nextBoxId,
        condition: condition || duplicateMatch.condition,
        readingStatus: nextReadingStatus,
        estimatedValue: estimatedValue ? parseFloat(estimatedValue) : duplicateMatch.estimatedValue,
        purchasePrice: purchasePrice ? parseFloat(purchasePrice) : duplicateMatch.purchasePrice,
        coverImage: isNewCover ? coverImage : duplicateMatch.coverImage,
        coverImageOverride: isNewCover ? coverImage : duplicateMatch.coverImageOverride,
        notes: notes.trim()
          ? duplicateMatch.notes
            ? `${duplicateMatch.notes}\n[Updated]: ${notes.trim()}`
            : notes.trim()
          : duplicateMatch.notes,
        tags: mergedTags,
        updatedAt: new Date().toISOString(),
      };
      onUpdateComic(updatedMasterLinked);
      onClose();
      return;
    }

    const updated: ComicBook = {
      ...duplicateMatch,
      coverImage: isNewCover ? coverImage : duplicateMatch.coverImage,
      writer: writer.trim() || duplicateMatch.writer,
      artist: artist.trim() || duplicateMatch.artist,
      coverArtist: coverArtist.trim() || duplicateMatch.coverArtist,
      publisher: publisher.trim() || duplicateMatch.publisher,
      publicationYear: Number(publicationYear) || duplicateMatch.publicationYear,
      publicationMonth: publicationMonth.trim() || duplicateMatch.publicationMonth,
      publicationDate: formatIsoComicDate(
        Number(publicationYear) || duplicateMatch.publicationYear,
        publicationMonth.trim() || duplicateMatch.publicationMonth,
        duplicateMatch.publicationDate
      ),
      seriesName: seriesName.trim() || duplicateMatch.seriesName,
      volume: volume.trim() || duplicateMatch.volume,
      event: event.trim() || duplicateMatch.event,
      genre: genre.trim() || duplicateMatch.genre,
      copiesOwned: nextCopiesOwned,
      format: format || duplicateMatch.format,
      sizeThickness: Number(sizeThickness) || duplicateMatch.sizeThickness,
      currentBoxId: nextBoxId,
      condition: condition || duplicateMatch.condition,
      readingStatus: nextReadingStatus,
      estimatedValue: estimatedValue ? parseFloat(estimatedValue) : duplicateMatch.estimatedValue,
      purchasePrice: purchasePrice ? parseFloat(purchasePrice) : duplicateMatch.purchasePrice,
      notes: notes.trim()
        ? (duplicateMatch.notes ? `${duplicateMatch.notes}\n[Updated]: ${notes.trim()}` : notes.trim())
        : duplicateMatch.notes,
      tags: mergedTags,
      creatorContributions: mergedContribs,
      updatedAt: new Date().toISOString(),
    };

    onUpdateComic(updated);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetMaster = linkedMasterComic || (!isAdmin ? masterComicMatch.exactMatch : null);
    if (!targetMaster && !title.trim()) return;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const parsedEstimated =
      estimatedValue.trim() !== '' && !Number.isNaN(parseFloat(estimatedValue))
        ? parseFloat(estimatedValue)
        : undefined;
    const parsedPurchase =
      purchasePrice.trim() !== '' && !Number.isNaN(parseFloat(purchasePrice))
        ? parseFloat(purchasePrice)
        : undefined;

    if (targetMaster) {
      const userComic = buildUserComicFromMaster(targetMaster, {
        readingStatus,
        currentBoxId,
        copiesOwned: readingStatus === 'Wishlist' ? 0 : Math.max(1, Number(copiesOwned) || 1),
        condition,
        purchasePrice: parsedPurchase,
        estimatedValue: parsedEstimated,
        valueSource,
        notes,
        tags,
        coverImageOverride:
          coverImage &&
          coverImage !== 'NoImage.webp' &&
          coverImage !== (targetMaster.masterCoverImage || targetMaster.coverImage)
            ? coverImage
            : null,
      });
      onAddComic(userComic);
      onClose();
      return;
    }

    const creatorContribs = [];
    if (writer.trim()) creatorContribs.push({ creatorName: writer.trim(), roleName: 'Writer' });
    if (artist.trim()) creatorContribs.push({ creatorName: artist.trim(), roleName: 'Penciller' });
    if (coverArtist.trim()) creatorContribs.push({ creatorName: coverArtist.trim(), roleName: 'Cover Penciller' });

    const isWishlist = readingStatus === 'Wishlist';
    const finalCopies = isWishlist ? 0 : (Number(copiesOwned) > 0 ? Number(copiesOwned) : 1);
    const chosenProposedBoxId = isWishlist ? -1 : Math.max(0, Number(currentBoxId) || 0);
    // Owned new comics are stored in Box #0 (Staging) with proposedBoxId set until committed in the Boxing Assistant.
    const finalCurrentBoxId = isWishlist ? -1 : 0;

    const cleanTitle = title.trim();
    const cleanIssue = issueNumber.trim() || '1';
    const cleanSeries = seriesName.trim();
    const cleanFullTitle = formatComicFullTitle({ title: cleanTitle, issueNumber: cleanIssue, seriesName: cleanSeries });
    const cleanPubYear = Number(publicationYear) || new Date().getFullYear();
    const cleanPubDate = formatIsoComicDate(cleanPubYear, publicationMonth.trim() || undefined);

    const newComic: ComicBook = {
      id: `c-${Date.now()}`,
      title: cleanTitle,
      issueNumber: cleanIssue,
      fullTitle: cleanFullTitle,
      seriesName: cleanSeries || undefined,
      volume: volume.trim() || undefined,
      event: event.trim() || undefined,
      copiesOwned: finalCopies,
      publisher: publisher.trim() || 'Marvel Comics',
      publicationYear: cleanPubYear,
      publicationMonth: publicationMonth.trim() || undefined,
      publicationDate: cleanPubDate,
      genre: genre.trim() || 'Superhero',
      writer: writer.trim(),
      artist: artist.trim(),
      coverArtist: coverArtist.trim(),
      creatorContributions: creatorContribs,
      coverImage: coverImage || 'NoImage.webp',
      format,
      sizeThickness: Number(sizeThickness) || 1.0,
      currentBoxId: finalCurrentBoxId,
      proposedBoxId: chosenProposedBoxId,
      readingStatus,
      readCount: readingStatus === 'Read' ? 1 : 0,
      condition,
      purchasePrice: parsedPurchase,
      estimatedValue: parsedEstimated,
      valueUpdatedAt: parsedEstimated !== undefined ? new Date().toISOString() : undefined,
      valueSource: parsedEstimated !== undefined ? (valueSource || 'Manual') : undefined,
      notes: notes.trim(),
      tags,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    onAddComic(newComic);

    if (canProposeNewComic && submitToCommunityVoting) {
      void submitProposal({
        proposalType: 'new_comic',
        proposedChanges: {
          title: cleanTitle,
          issueNumber: cleanIssue,
          volume: volume.trim() || undefined,
          seriesName: cleanSeries || undefined,
          fullTitle: cleanFullTitle,
          publisher: publisher.trim() || 'Marvel Comics',
          publicationYear: cleanPubYear,
          publicationMonth: publicationMonth.trim() || undefined,
          publicationDate: cleanPubDate,
          genre: genre.trim() || 'Superhero',
          writer: writer.trim() || undefined,
          artist: artist.trim() || undefined,
          coverArtist: coverArtist.trim() || undefined,
          format,
          sizeThickness: Number(sizeThickness) || 1.0,
          event: event.trim() || undefined,
          creatorContributions: creatorContribs,
        },
        reason: proposalReason.trim() || undefined,
      }).catch((err) => {
        console.warn('New comic community proposal submission failed:', err);
      });
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-2xl 2xl:max-w-4xl rounded-2xl shadow-2xl overflow-hidden my-8 text-slate-900 dark:text-slate-100">
        
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">Add New Comic to Archive</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Perspective crop cover & local OCR or fill manual catalog fields</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveMode('scan')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeMode === 'scan'
                ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <Crop className="w-4 h-4 text-sky-400" />
            <span>Cover Scanner & Perspective Crop</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('manual')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeMode === 'manual'
                ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Manual Entry Form</span>
          </button>

          {onOpenGenerateWishlist && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGenerateWishlist();
              }}
              className="py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50"
              title="Automatically generate wishlist items for all missing issues in a series"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Auto-Generate</span> Wishlist
            </button>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {activeMode === 'scan' ? (
            
            /* PERSPECTIVE CROP & LOCAL OCR SCANNER TAB */
            <div className="space-y-4">
              <React.Suspense fallback={<div className="p-12 text-center text-slate-400">Loading scanner...</div>}>
                <CoverScannerCropper
                  enableOcr={true}
                  defaultPreset="standard"
                  initialImageUrl={coverImage !== 'NoImage.webp' ? coverImage : undefined}
                  comicTitle={title}
                  comicIssueNumber={issueNumber}
                  existingComics={existingComics}
                  seriesTotals={seriesTotals}
                  onApplyImage={handleApplyCroppedCover}
                  onSelectOcrCandidate={handleSelectOcrCandidate}
                  onBarcodeScanned={handleBarcodeScanned}
                />
              </React.Suspense>

              {/* Quick Editable Title & Issue Bar once Crop/OCR is applied */}
              {hasAppliedCrop && (
                <div className="p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      <span>Cropped Cover Applied — Verify Detected Title & Issue #</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveMode('manual')}
                      className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <span>Continue to Full Form</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Detected Comic Title
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. The Amazing Spider-Man"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Detected Issue #
                      </label>
                      <input
                        type="text"
                        value={issueNumber}
                        onChange={(e) => setIssueNumber(e.target.value)}
                        placeholder="1"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-bold"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Duplicate Banner in Scanner */}
              {duplicateMatch && (
                <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl text-left space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-amber-100 dark:bg-amber-900/50 rounded-xl text-amber-800 dark:text-amber-300 shrink-0 mt-0.5">
                      <Copy className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-amber-900 dark:text-amber-200 text-sm">Duplicate Found in Collection</h4>
                        <span className="px-2 py-0.5 bg-amber-200 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200 text-[10px] font-bold rounded-full border dark:border-amber-700">
                          Storage Box #{duplicateMatch.currentBoxId}
                        </span>
                      </div>
                      <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                        <strong>{duplicateMatch.title} #{duplicateMatch.issueNumber}</strong> ({duplicateMatch.publisher}) already exists in your archive.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1 border-t border-amber-200/60 dark:border-amber-800/60">
                    {onUpdateComic && (
                      <button
                        type="button"
                        onClick={handleUpdateExisting}
                        className="flex-1 min-w-[180px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Update Existing Comic (#{duplicateMatch.issueNumber})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveMode('manual')}
                      className="px-4 py-2 bg-amber-100 dark:bg-amber-900/60 hover:bg-amber-200 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-200 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Review Details First</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Master Catalog Match Banner in Scanner */}
              {!duplicateMatch && !linkedMasterComic && masterComicMatch.candidateMatches.length > 0 && (
                <div className="p-4 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 rounded-2xl text-left space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl text-indigo-700 dark:text-indigo-300 shrink-0 mt-0.5">
                      <Database className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-indigo-950 dark:text-indigo-100 text-sm">
                        Found in Master Catalog
                      </h4>
                      <p className="text-xs text-indigo-800 dark:text-indigo-300 mt-0.5">
                        Use the canonical Master Catalog entry and only enter your personal ownership details.
                      </p>
                      <div className="mt-2 space-y-2">
                        {masterComicMatch.candidateMatches.slice(0, 3).map((mc) => (
                          <div
                            key={mc.id}
                            className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/70"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={getComicCoverUrl(mc.coverImage)}
                                onError={handleImageError}
                                alt=""
                                className="w-8 h-12 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {mc.title} #{mc.issueNumber}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {mc.seriesName || mc.publisher} • {mc.publicationYear}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                handleLinkMasterComic(mc);
                                setActiveMode('manual');
                              }}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-[11px] shrink-0 cursor-pointer transition-colors"
                            >
                              Use Master Entry
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (

            /* MANUAL FORM TAB */
            <form onSubmit={handleSubmit} className="space-y-4 max-h-[60vh] overflow-y-auto pr-1 scrollbar-thin">
              
              {/* Duplicate Banner in Manual Form */}
              {duplicateMatch && (
                <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl text-left space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="font-bold text-amber-900 dark:text-amber-200 text-xs">Matching Comic Found in Storage Box #{duplicateMatch.currentBoxId}</h4>
                        <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                          <strong>{duplicateMatch.title} #{duplicateMatch.issueNumber}</strong> is currently in your collection (Copies Owned: {duplicateMatch.readingStatus === 'Wishlist' ? 0 : (duplicateMatch.copiesOwned ?? 1)}).
                        </p>
                      </div>
                    </div>
                    {onUpdateComic && (
                      <button
                        type="button"
                        onClick={handleUpdateExisting}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shrink-0 shadow-xs transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Update Existing</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Linked to Master Catalog Banner */}
              {linkedMasterComic && (
                <div
                  data-testid="master-comic-linked-banner"
                  className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={getComicCoverUrl(linkedMasterComic.coverImage)}
                      onError={handleImageError}
                      alt=""
                      className="w-9 h-14 object-cover rounded-md border border-emerald-200 dark:border-emerald-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Linked to Master Catalog — Ownership Details Only</span>
                      </div>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-300 truncate mt-0.5">
                        <strong>{linkedMasterComic.title} #{linkedMasterComic.issueNumber}</strong> ({linkedMasterComic.publisher}, {linkedMasterComic.publicationYear}). Canonical bibliographic fields are locked.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLinkedMasterComic(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-emerald-100 dark:hover:bg-slate-700 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                  >
                    <Unlink className="w-3 h-3" />
                    <span>Unlink / Different Issue</span>
                  </button>
                </div>
              )}

              {/* Found Exact/Candidate Master Comic Banner */}
              {!duplicateMatch && !linkedMasterComic && masterComicMatch.candidateMatches.length > 0 && (
                <div
                  data-testid="master-comic-match-banner"
                  className="p-4 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 rounded-2xl text-left space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <Database className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-indigo-950 dark:text-indigo-100 text-xs">
                        Found in Master Catalog
                      </h4>
                      <p className="text-[11px] text-indigo-800 dark:text-indigo-300 mt-0.5">
                        This comic already exists in the shared Master Catalog. Select it below to add it to your collection without duplicating or altering master data.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {masterComicMatch.candidateMatches.slice(0, 4).map((mc) => (
                      <div
                        key={mc.id}
                        className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={getComicCoverUrl(mc.coverImage)}
                            onError={handleImageError}
                            alt=""
                            className="w-8 h-12 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {mc.title} #{mc.issueNumber}
                              {mc.volume ? <span className="text-slate-500 font-normal"> ({mc.volume})</span> : null}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {mc.seriesName || mc.publisher} • {mc.publisher} • {mc.publicationYear}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleLinkMasterComic(mc)}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-[11px] shrink-0 cursor-pointer transition-colors"
                        >
                          Use Master Entry
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Existing Master Series Alert Banner */}
              {!duplicateMatch &&
                !linkedMasterComic &&
                masterComicMatch.candidateMatches.length === 0 &&
                (masterSeriesMatch.exactMatch || masterSeriesMatch.similarMatches.length > 0) && (
                  <div
                    data-testid="master-series-match-banner"
                    className="p-3.5 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 rounded-2xl space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <Database className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-sky-950 dark:text-sky-100 text-xs">
                          Existing Master Series Detected
                        </h4>
                        <p className="text-[11px] text-sky-800 dark:text-sky-300 mt-0.5">
                          Select the canonical series below to match existing Master Catalog entries and keep your collection organized.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        ...(masterSeriesMatch.exactMatch ? [masterSeriesMatch.exactMatch] : []),
                        ...masterSeriesMatch.similarMatches,
                      ]
                        .slice(0, 5)
                        .map((ms) => (
                          <button
                            key={ms.seriesName}
                            type="button"
                            onClick={() => handleApplyMasterSeries(ms)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-sky-100 dark:hover:bg-sky-900/50 border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 text-[11px] font-semibold cursor-pointer transition-colors"
                          >
                            <span>Use &ldquo;{ms.seriesName}&rdquo;</span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300 font-bold">
                              {ms.publisher} • {ms.totalIssueCount} {ms.totalIssueCount === 1 ? 'issue' : 'issues'}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-400 mb-1">Comic Series</label>
                  <input
                    type="text"
                    list="add-comic-series-datalist"
                    disabled={isMasterFieldsLocked}
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                    placeholder="e.g. The Amazing Spider-Man (1963 - 1998)"
                    className="w-full bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-800 rounded-lg px-3 py-2 text-xs text-indigo-950 dark:text-indigo-200 font-medium focus:outline-none focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  <datalist id="add-comic-series-datalist">
                    {availableSeriesOptions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Comic Title *</label>
                  <input
                    type="text"
                    required
                    disabled={isMasterFieldsLocked}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. The Amazing Spider-Man"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Issue # *</label>
                  <input
                    type="text"
                    required
                    list={seriesMasterIssues.length > 0 ? 'add-comic-master-issues-datalist' : undefined}
                    disabled={isMasterFieldsLocked}
                    value={issueNumber}
                    onChange={(e) => setIssueNumber(e.target.value)}
                    placeholder="300 or #1"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  {seriesMasterIssues.length > 0 && (
                    <datalist id="add-comic-master-issues-datalist">
                      {seriesMasterIssues.slice(0, 150).map((mc) => (
                        <option key={mc.id} value={String(mc.issueNumber)}>
                          {mc.title} #{mc.issueNumber} ({mc.publicationYear})
                        </option>
                      ))}
                    </datalist>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Volume</label>
                  <input
                    type="text"
                    disabled={isMasterFieldsLocked}
                    value={volume}
                    onChange={(e) => setVolume(e.target.value)}
                    placeholder="e.g. Vol. 1 or 2011"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-purple-700 dark:text-purple-400 mb-1">Crossover Event</label>
                  <input
                    type="text"
                    disabled={isMasterFieldsLocked}
                    value={event}
                    onChange={(e) => setEvent(e.target.value)}
                    placeholder="e.g. Secret Wars, Civil War"
                    className="w-full bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-800 rounded-lg px-3 py-2 text-xs text-purple-900 dark:text-purple-200 font-medium focus:outline-none focus:border-purple-600 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-amber-800 dark:text-amber-400 mb-1">
                    Copies Owned (Qty)
                    {readingStatus === 'Wishlist' && (
                      <span className="ml-1 text-[10px] font-normal text-rose-600 dark:text-rose-400">(0 for Wishlist)</span>
                    )}
                  </label>
                  <input
                    type="number"
                    min={readingStatus === 'Wishlist' ? 0 : 1}
                    value={copiesOwned}
                    onChange={(e) => setCopiesOwned(readSanitizedNumericInput(e))}
                    onBlur={() =>
                      setCopiesOwned((prev) =>
                        String(readingStatus === 'Wishlist' ? 0 : Math.max(1, Math.floor(Number(prev) || 1)))
                      )
                    }
                    className="w-full bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-800 rounded-lg px-3 py-2 text-xs text-amber-900 dark:text-amber-200 font-bold focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Publisher</label>
                  <input
                    type="text"
                    disabled={isMasterFieldsLocked}
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Pub Year</label>
                  <input
                    type="number"
                    disabled={isMasterFieldsLocked}
                    value={publicationYear}
                    onChange={(e) => setPublicationYear(readSanitizedNumericInput(e))}
                    onBlur={() => {
                      if (publicationYear.trim() === '') {
                        setPublicationYear(String(new Date().getFullYear()));
                      }
                    }}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Release Month</label>
                  <select
                    disabled={isMasterFieldsLocked}
                    value={publicationMonth}
                    onChange={(e) => setPublicationMonth(e.target.value)}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="">(None)</option>
                    {MONTH_NAMES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Genre</label>
                  <input
                    type="text"
                    disabled={isMasterFieldsLocked}
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    placeholder="Superhero"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Proposed Box Location</label>
                  <select
                    disabled={readingStatus === 'Wishlist'}
                    value={readingStatus === 'Wishlist' ? -1 : currentBoxId}
                    onChange={(e) => setCurrentBoxId(Number(e.target.value))}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60"
                  >
                    {readingStatus === 'Wishlist' && (
                      <option value={-1} disabled>Wishlist (Unassigned)</option>
                    )}
                    <option value={0}>Box #0: Unallocated / Staging Queue</option>
                    {sortBoxes(boxes).map((b) => (
                      <option key={b.id} value={b.id}>
                        Box #{b.id}: {getBoxDisplayName(b)}
                      </option>
                    ))}
                  </select>
                  {readingStatus !== 'Wishlist' && Number(currentBoxId) > 0 && (
                    <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-400 font-medium">
                      Stored in Box #0 (Staging) until committed via the Boxing Assistant.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Writer(s)</label>
                  <input
                    type="text"
                    disabled={isMasterFieldsLocked}
                    value={writer}
                    onChange={(e) => setWriter(e.target.value)}
                    placeholder="e.g. David Michelinie"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Artist(s)</label>
                  <input
                    type="text"
                    disabled={isMasterFieldsLocked}
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="e.g. Todd McFarlane"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Physical Size & Thickness Equivalent */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    Format & Equivalent Comic Book Size (Thickness Units)
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
                    {(Number(sizeThickness) || 0).toFixed(1)}x Single Issue
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Media Format
                    </label>
                    <select
                      disabled={isMasterFieldsLocked}
                      value={format}
                      onChange={(e) => handleFormatChange(e.target.value as ComicFormat)}
                      className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {COMIC_FORMATS.map((fmt) => (
                        <option key={fmt} value={fmt}>
                          {fmt} ({FORMAT_DEFAULT_THICKNESS[fmt] ?? 1.0}x)
                        </option>
                      ))}
                      {format === 'Hardcover' && (
                        <option value="Hardcover">Hardcover (Legacy 5.0x)</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Thickness Multiplier (Units)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="25"
                      disabled={isMasterFieldsLocked}
                      value={sizeThickness}
                      onChange={(e) => setSizeThickness(readSanitizedNumericInput(e))}
                      onBlur={() =>
                        setSizeThickness((prev) =>
                          String(Math.min(25, Math.max(0, Number(prev) || 1.0)))
                        )
                      }
                      className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-bold focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Reading Status</label>
                  <select
                    value={readingStatus}
                    onChange={(e) => {
                      const newStatus = e.target.value as ReadingStatus;
                      setReadingStatus(newStatus);
                      if (newStatus === 'Wishlist') {
                        setCopiesOwned('0');
                        setCurrentBoxId(-1);
                      } else if (readingStatus === 'Wishlist') {
                        if ((Number(copiesOwned) || 0) === 0) setCopiesOwned('1');
                        if (currentBoxId < 0) setCurrentBoxId(0);
                      }
                    }}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500"
                  >
                    <option value="Unread">Unread</option>
                    <option value="Reading">Currently Reading</option>
                    <option value="Read">Read</option>
                    <option value="Wishlist">Wishlist</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Condition</label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as ComicCondition)}
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500"
                  >
                    {COMIC_CONDITIONS.map((cnd) => (
                      <option key={cnd} value={cnd}>{cnd}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">Est. Value ($)</label>
                    <button
                      type="button"
                      disabled={isLookingUpValue || (!title.trim() && !seriesName.trim())}
                      onClick={async () => {
                        if (isLookingUpValue) return;
                        setIsLookingUpValue(true);
                        try {
                          const quote = await lookupComicValuation({
                            title: title.trim() || seriesName.trim(),
                            seriesName: seriesName.trim() || undefined,
                            issueNumber: issueNumber.trim() || '1',
                            volume: volume.trim() || undefined,
                            publicationYear: Number(publicationYear) || undefined,
                            publisher: publisher.trim() || undefined,
                            format,
                            condition,
                            purchasePrice: purchasePrice ? parseFloat(purchasePrice) : undefined,
                            tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
                            notes: notes.trim() || undefined,
                          });
                          setEstimatedValue(quote.estimatedValue.toFixed(2));
                          setValueSource(quote.source);
                        } catch (err) {
                          console.warn('Add modal valuation lookup failed:', err);
                        } finally {
                          setIsLookingUpValue(false);
                        }
                      }}
                      title="Auto-estimate market value from PriceCharting / eBay based on title, issue #, and condition"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/80 hover:bg-emerald-200 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className={`w-2.5 h-2.5 ${isLookingUpValue ? 'animate-spin' : ''}`} />
                      <span>{isLookingUpValue ? 'Estimating...' : 'Lookup'}</span>
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    value={estimatedValue}
                    onChange={(e) => {
                      setEstimatedValue(readSanitizedNumericInput(e));
                      setValueSource('Manual');
                    }}
                    placeholder="450.00"
                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">Cover Image URL or Google Drive Share Link</label>
                  <button
                    type="button"
                    onClick={() => setActiveMode('scan')}
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>Scan / Crop Cover Photo</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={coverImage}
                  onChange={(e) => setCoverImage(e.target.value)}
                  placeholder="e.g. https://drive.google.com/file/d/1r5avbI2b1d3Ehhl2KNO9vshVynZZNT9Z/view?usp=drive_link"
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500"
                />

                {/* Google Drive Link Guidance */}
                {extractDriveFileId(coverImage) ? (
                  <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 rounded-xl text-[11px] text-blue-900 dark:text-blue-200 space-y-1">
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        Google Drive Share Link Detected
                      </span>
                      <span className="text-[10px] font-mono bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                        ID: {extractDriveFileId(coverImage)}
                      </span>
                    </div>
                    <p className="text-[11px] text-blue-800 dark:text-blue-300 leading-snug">
                      <strong>Requirement:</strong> In Google Drive, ensure General Access is set to <strong>"Anyone with the link can view"</strong>.
                    </p>
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Info className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                    <span>Supports Google Drive share links, direct web image URLs, or base64 uploads.</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Tags (comma separated)</label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Key Issue, Venom, Todd McFarlane"
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-800 dark:focus:border-indigo-500"
                />
              </div>

              {/* Optional Community Voting Checkbox for New Comics */}
              {!isAdmin && !duplicateMatch && !linkedMasterComic && masterComicMatch.candidateMatches.length === 0 && (
                <div
                  data-testid="propose-new-comic-box"
                  className={`p-3.5 rounded-xl border space-y-2 ${
                    canProposeNewComic
                      ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80'
                  }`}
                >
                  <label
                    className={`flex items-start gap-2.5 text-xs ${
                      canProposeNewComic ? 'cursor-pointer' : 'cursor-not-allowed opacity-85'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!canProposeNewComic}
                      checked={canProposeNewComic && submitToCommunityVoting}
                      onChange={(e) => setSubmitToCommunityVoting(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 disabled:opacity-50"
                    />
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center flex-wrap gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                        <Vote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Also submit this new comic to Community Voting for the Master Catalog</span>
                        {!canProposeNewComic && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold border border-indigo-200 dark:border-indigo-800">
                            <Crown className="w-2.5 h-2.5" />
                            Archivist VIP (Tier 2)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                        {canProposeNewComic
                          ? 'Your Archivist VIP tier lets you propose new comics for community approval into the shared Master Catalog.'
                          : 'Upgrade to Archivist VIP (Tier 2) to propose new comics and metadata edits directly to the shared Master Catalog. For now, this comic will be saved privately to your personal collection.'}
                      </p>
                    </div>
                  </label>

                  {canProposeNewComic && submitToCommunityVoting && (
                    <input
                      type="text"
                      value={proposalReason}
                      onChange={(e) => setProposalReason(e.target.value)}
                      placeholder="Optional note for community voters (e.g. source, key issue details)..."
                      className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-lg px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  )}
                </div>
              )}

              {proposalStatusMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs">
                  {proposalStatusMsg}
                </div>
              )}

              <div className="pt-4 flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
                {duplicateMatch && onUpdateComic ? (
                  <div className="flex items-center gap-2 w-full justify-end">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Save as New Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleUpdateExisting}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Update Existing Comic (#{duplicateMatch.issueNumber})</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-end gap-3 w-full">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                    >
                      {readingStatus === 'Wishlist'
                        ? linkedMasterComic
                          ? 'Add Master Comic to Wishlist'
                          : 'Save Comic to Wishlist'
                        : Number(currentBoxId) > 0
                          ? linkedMasterComic
                            ? `Add to Staging (Proposed: Box #${Number(currentBoxId)})`
                            : `Save to Staging (Proposed: Box #${Number(currentBoxId)})`
                          : linkedMasterComic
                            ? 'Add Master Comic to Box #0'
                            : 'Save Comic to Box #0'}
                    </button>
                  </div>
                )}
              </div>

            </form>
          )}
        </div>

      </div>
    </div>
  );
};

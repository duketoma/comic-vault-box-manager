import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  ComicBook, 
  SeriesIssueTotal, 
  StorageBox, 
  CREATOR_ROLES, 
  CreatorContribution, 
  CharacterAppearance,
  ComicFormat,
  ComicCondition,
  COMIC_FORMATS,
  FORMAT_DEFAULT_THICKNESS,
  COMIC_CONDITIONS,
  ComicValuationResult
} from '../types';
import {
  lookupComicValuation,
  uploadComicCoverToStorage,
  revertComicCoverToMaster,
} from '../services/postgresService';
import { useAuth } from '../context/AuthContext';
import { getComicCoverUrl, formatDriveImageUrl, handleImageError, extractDriveFileId } from '../utils/imageUtils';
import { sortBoxes, getBoxDisplayName, isPulledComic, pullComicToStaging } from '../utils/boxUtils';
import { formatPublicationDate, formatIsoComicDate, MONTH_NAMES } from '../utils/dateUtils';
import { getComicSeriesInfo } from '../utils/seriesUtils';
import { formatComicFullTitle, isYearDesignatedAnnual } from '../utils/comicSortUtils';
import { readSanitizedNumericInput } from '../utils/numericInput';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { FullArtShowcaseModal } from './FullArtShowcaseModal';
const CoverScannerCropper = React.lazy(() => import('./CoverScannerCropper').then(m => ({ default: m.CoverScannerCropper })));
import { 
  X, 
  Star, 
  BookOpen, 
  Edit3, 
  Trash2, 
  Check, 
  DollarSign, 
  Tag, 
  Clock, 
  Calendar, 
  Image as ImageIcon, 
  UserCheck, 
  Plus, 
  Cloud, 
  ExternalLink, 
  Info, 
  ShieldAlert, 
  Target, 
  Crown,
  Search,
  Sparkles,
  Bookmark,
  Crop,
  Lock,
  Unlock,
  RefreshCw,
  RotateCcw,
  Vote,
  Upload,
  ChevronDown,
  TrendingUp,
  ArrowUpFromLine,
  TrendingDown,
  Boxes,
  ZoomIn
} from 'lucide-react';
import { getSlabNumericGradeLabel, isComicHolofoilEligible } from '../utils/uiThemeConfig';
import { submitProposal } from '../services/proposalClientService';

interface ComicDetailModalProps {
  comic: ComicBook | null;
  onClose: () => void;
  boxes: StorageBox[];
  onUpdateComic: (updated: ComicBook) => void;
  onDeleteComic: (comicId: string) => void;
  seriesTotals?: SeriesIssueTotal[];
  allComics?: ComicBook[];
  creatorTypes?: string[];
  onViewSeriesInCatalog?: (seriesName: string) => void;
  onOpenGenerateWishlist?: (seriesName?: string) => void;
}

function getInitialContributions(comic: ComicBook | null): CreatorContribution[] {
  if (!comic) return [];
  if (comic.creatorContributions && comic.creatorContributions.length > 0) {
    return comic.creatorContributions;
  }
  return [
    ...(comic.writer ? [{ creatorName: comic.writer, roleName: 'Writer' }] : []),
    ...(comic.artist ? [{ creatorName: comic.artist, roleName: 'Penciller' }] : []),
    ...(comic.coverArtist ? [{ creatorName: comic.coverArtist, roleName: 'Cover Penciller' }] : []),
  ];
}

function getCreatorRolePriority(role?: string): number {
  const normalized = (role || '').trim().toLowerCase();
  if (['writer', 'script', 'story', 'plot'].includes(normalized)) return 0;
  if (['penciller', 'penciler', 'artist', 'pencils', 'interior artist'].includes(normalized)) return 1;
  if (['inker', 'inks', 'finisher'].includes(normalized)) return 2;
  if (['colorist', 'colors', 'colourist'].includes(normalized)) return 3;
  if (['letterer', 'letters'].includes(normalized)) return 4;
  if (['cover artist', 'cover penciller', 'cover inker', 'cover colorist', 'variant cover artist'].includes(normalized)) return 5;
  if (['editor', 'associate editor', 'executive editor', 'consulting editor'].includes(normalized)) return 6;
  return 7;
}

export const ComicDetailModal: React.FC<ComicDetailModalProps> = ({
  comic,
  onClose,
  boxes,
  onUpdateComic,
  onDeleteComic,
  seriesTotals = [],
  allComics = [],
  creatorTypes = [],
  onViewSeriesInCatalog,
  onOpenGenerateWishlist,
}) => {
  const { isAdmin, isVip, vipTier, userProfile } = useAuth();
  const isMasterLocked = !isAdmin && Boolean(comic?.masterComicId);
  const canProposeMetadataEdit =
    !isAdmin && vipTier === 'archivist' && !userProfile.isBannedFromProposals;
  const [showSuggestCorrection, setShowSuggestCorrection] = useState(false);
  const [correctionField, setCorrectionField] = useState<string>('title');
  const [correctionValue, setCorrectionValue] = useState<string>('');
  const [correctionReason, setCorrectionReason] = useState<string>('');
  const [isSubmittingProposal, setIsSubmittingProposal] = useState(false);
  const [proposalFeedback, setProposalFeedback] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [activeDossierTab, setActiveDossierTab] = useState<'overview' | 'creators' | 'market' | 'art'>('overview');
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverActionMessage, setCoverActionMessage] = useState<string | null>(null);
  const [showCoverMenu, setShowCoverMenu] = useState(false);
  const coverMenuRef = useRef<HTMLDivElement>(null);
  const [cropperTargetField, setCropperTargetField] = useState<'front' | 'full' | null>(null);
  const [title, setTitle] = useState(comic?.title || '');
  const [issueNumber, setIssueNumber] = useState(comic?.issueNumber || '1');
  const [publisher, setPublisher] = useState(comic?.publisher || '');
  const [genre, setGenre] = useState(comic?.genre || '');
  const [readingStatus, setReadingStatus] = useState(comic?.readingStatus || 'Unread');
  const [readCount, setReadCount] = useState<string>(String(comic?.readCount ?? 0));
  const [lastReadDate, setLastReadDate] = useState<string>(comic?.lastReadDate || '');
  const [userRating, setUserRating] = useState(comic?.userRating || 0);
  const [boxId, setBoxId] = useState(
    comic?.readingStatus === 'Wishlist'
      ? -1
      : (comic?.currentBoxId ?? 0) >= 0
        ? (comic?.currentBoxId ?? 0)
        : 0
  );
  const [notes, setNotes] = useState(comic?.notes || '');
  const [thickness, setThickness] = useState(comic?.sizeThickness ?? 1.0);
  const [coverImage, setCoverImage] = useState(comic?.coverImage || '');
  const [coverImageFull, setCoverImageFull] = useState(comic?.coverImageFull || '');
  const [showFullArtModal, setShowFullArtModal] = useState(false);
  const [heroViewMode, setHeroViewMode] = useState<'front' | 'full'>('front');
  const [volume, setVolume] = useState(comic?.volume || '');
  const [seriesName, setSeriesName] = useState(comic?.seriesName || '');
  const [condition, setCondition] = useState<ComicCondition>(comic?.condition || 'Near Mint');
  const [format, setFormat] = useState<ComicFormat>(comic?.format || 'Single Issue');
  const [purchasePrice, setPurchasePrice] = useState<string>(
    comic?.purchasePrice !== undefined && comic?.purchasePrice !== null ? String(comic.purchasePrice) : ''
  );
  const [estimatedValue, setEstimatedValue] = useState<string>(
    comic?.estimatedValue !== undefined && comic?.estimatedValue !== null ? String(comic.estimatedValue) : ''
  );
  const [previousEstimatedValue, setPreviousEstimatedValue] = useState<number | undefined>(
    comic?.previousEstimatedValue != null && Number.isFinite(Number(comic.previousEstimatedValue))
      ? Number(comic.previousEstimatedValue)
      : undefined
  );
  const [valueUpdatedAt, setValueUpdatedAt] = useState<string | undefined>(comic?.valueUpdatedAt);
  const [valueSource, setValueSource] = useState<string | undefined>(comic?.valueSource);
  const [lockEstimatedValue, setLockEstimatedValue] = useState<boolean>(
    Boolean(comic?.lockEstimatedValue)
  );
  const [isLookingUpValue, setIsLookingUpValue] = useState<boolean>(false);
  const [lastValuationQuote, setLastValuationQuote] = useState<ComicValuationResult | null>(null);
  const [tags, setTags] = useState<string[]>(Array.isArray(comic?.tags) ? [...comic.tags] : []);
  const [newTagInput, setNewTagInput] = useState('');
  const [event, setEvent] = useState(comic?.event || '');
  const [publicationYear, setPublicationYear] = useState<string>(
    comic?.publicationYear ? String(comic.publicationYear) : ''
  );
  const [publicationMonth, setPublicationMonth] = useState<string>(comic?.publicationMonth || '');
  const initialCopies = comic?.readingStatus === 'Wishlist' ? 0 : Math.max(1, Number(comic?.copiesOwned) || 1);
  const [copiesOwned, setCopiesOwned] = useState<string>(String(initialCopies));

  // Creator Contributions State
  const [contributions, setContributions] = useState<CreatorContribution[]>(() => getInitialContributions(comic));
  const [newCreatorName, setNewCreatorName] = useState('');
  const [newRoleName, setNewRoleName] = useState<string>('Writer');
  const [customRoleName, setCustomRoleName] = useState<string>('');

  // Character Appearances State
  const [characters, setCharacters] = useState<CharacterAppearance[]>(comic?.characterAppearances || []);
  const [newCharName, setNewCharName] = useState('');
  const [newCharType, setNewCharType] = useState('Main');
  const [charSearch, setCharSearch] = useState('');
  const [expandAllCharacters, setExpandAllCharacters] = useState(false);
  const [expandAllCreators, setExpandAllCreators] = useState(false);

  const resetFormFields = () => {
    if (!comic) return;
    setActiveDossierTab('overview');
    setTitle(comic.title || '');
    setIssueNumber(comic.issueNumber || '1');
    setPublisher(comic.publisher || '');
    setGenre(comic.genre || '');
    setReadingStatus(comic.readingStatus || 'Unread');
    setReadCount(String(comic.readCount ?? 0));
    setLastReadDate(comic.lastReadDate || '');
    setUserRating(comic.userRating || 0);
    setBoxId(
      comic.readingStatus === 'Wishlist'
        ? -1
        : (comic.currentBoxId ?? 0) >= 0
          ? (comic.currentBoxId ?? 0)
          : 0
    );
    setNotes(comic.notes || '');
    setThickness(comic.sizeThickness ?? 1.0);
    setCoverImage(comic.coverImage || '');
    setCoverImageFull(comic.coverImageFull || '');
    setHeroViewMode('front');
    setVolume(comic.volume || '');
    setSeriesName(comic.seriesName || '');
    setCondition(comic.condition || 'Near Mint');
    setFormat(comic.format || 'Single Issue');
    setPurchasePrice(
      comic.purchasePrice !== undefined && comic.purchasePrice !== null ? String(comic.purchasePrice) : ''
    );
    setEstimatedValue(
      comic.estimatedValue !== undefined && comic.estimatedValue !== null ? String(comic.estimatedValue) : ''
    );
    setPreviousEstimatedValue(
      comic.previousEstimatedValue != null && Number.isFinite(Number(comic.previousEstimatedValue))
        ? Number(comic.previousEstimatedValue)
        : undefined
    );
    setValueUpdatedAt(comic.valueUpdatedAt);
    setValueSource(comic.valueSource);
    setLockEstimatedValue(Boolean(comic.lockEstimatedValue));
    setLastValuationQuote(null);
    setTags(Array.isArray(comic.tags) ? [...comic.tags] : []);
    setNewTagInput('');
    setEvent(comic.event || '');
    setPublicationYear(comic.publicationYear ? String(comic.publicationYear) : '');
    setPublicationMonth(comic.publicationMonth || '');
    const initialCopies = comic.readingStatus === 'Wishlist' ? 0 : Math.max(1, Number(comic.copiesOwned) || 1);
    setCopiesOwned(String(initialCopies));
    setContributions(getInitialContributions(comic));
    setNewCreatorName('');
    setNewRoleName('Writer');
    setCustomRoleName('');
    setCharacters(comic.characterAppearances || []);
    setNewCharName('');
    setNewCharType('Main');
    setCharSearch('');
    setShowCoverMenu(false);
    setCropperTargetField(null);
    setShowSuggestCorrection(false);
    setCorrectionField('title');
    setCorrectionValue('');
    setCorrectionReason('');
    setProposalFeedback(null);
  };

  const handleCancelEdits = () => {
    resetFormFields();
    setIsEditing(false);
  };

  const handleModalClose = () => {
    if (isEditing) {
      resetFormFields();
      setIsEditing(false);
    }
    onClose();
  };

  const mainBackdropClose = useBackdropClose(handleModalClose);
  const cropperBackdropClose = useBackdropClose(() => setCropperTargetField(null));

  // Sync state when selected comic changes
  useEffect(() => {
    if (!comic) return;
    resetFormFields();
    setIsEditing(false);
  }, [comic]);

  const availableRoles = useMemo(() => {
    const roleMap = new Map<string, string>();

    // 1. Add all baseline roles from CREATOR_ROLES
    CREATOR_ROLES.forEach((r) => {
      if (r && r.trim()) {
        roleMap.set(r.trim().toLowerCase(), r.trim());
      }
    });

    // 2. Add all roles from creatorTypes (loaded from database)
    if (creatorTypes && Array.isArray(creatorTypes)) {
      creatorTypes.forEach((ct) => {
        if (ct && ct.trim()) {
          const trimmed = ct.trim();
          if (!roleMap.has(trimmed.toLowerCase())) {
            roleMap.set(trimmed.toLowerCase(), trimmed);
          }
        }
      });
    }

    // 3. Add all roles from allComics
    if (allComics && Array.isArray(allComics)) {
      allComics.forEach((c) => {
        c.creatorContributions?.forEach((cc) => {
          const r = (cc.roleName || cc.creatorType || '').trim();
          if (r && !roleMap.has(r.toLowerCase())) {
            roleMap.set(r.toLowerCase(), r);
          }
        });
      });
    }

    // 4. Add all roles from current comic contributions
    if (contributions && Array.isArray(contributions)) {
      contributions.forEach((cc) => {
        const r = (cc.roleName || cc.creatorType || '').trim();
        if (r && !roleMap.has(r.toLowerCase())) {
          roleMap.set(r.toLowerCase(), r);
        }
      });
    }

    // Sort alphabetically
    return Array.from(roleMap.values()).sort((a, b) => a.localeCompare(b));
  }, [creatorTypes, allComics, contributions]);

  // Close modal or active sub-menus on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showFullArtModal) {
          return;
        }
        if (cropperTargetField !== null) {
          setCropperTargetField(null);
          return;
        }
        if (showCoverMenu) {
          setShowCoverMenu(false);
          return;
        }
        handleModalClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleModalClose, cropperTargetField, showCoverMenu, showFullArtModal]);

  // Close Manage Cover popover on outside click
  useEffect(() => {
    if (!showCoverMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (coverMenuRef.current && !coverMenuRef.current.contains(e.target as Node)) {
        setShowCoverMenu(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showCoverMenu]);

  const sortedContributions = useMemo(() => {
    return [...contributions].sort(
      (a, b) =>
        getCreatorRolePriority(a.roleName || a.creatorType) -
        getCreatorRolePriority(b.roleName || b.creatorType)
    );
  }, [contributions]);

  const filteredCharacters = useMemo(() => {
    if (!charSearch.trim()) return characters;
    const q = charSearch.toLowerCase().trim();
    return characters.filter(
      (c) =>
        c.characterName.toLowerCase().includes(q) ||
        (c.appearanceType || '').toLowerCase().includes(q)
    );
  }, [characters, charSearch]);

  const seriesInfo = useMemo(
    () => getComicSeriesInfo(comic, allComics, seriesTotals),
    [comic, seriesTotals, allComics]
  );

  const availableSeriesOptions = useMemo(() => {
    const sSet = new Set<string>();
    if (seriesTotals && Array.isArray(seriesTotals)) {
      seriesTotals.forEach((st) => {
        if (st.seriesName && st.seriesName.trim()) sSet.add(st.seriesName.trim());
      });
    }
    if (allComics && Array.isArray(allComics)) {
      allComics.forEach((c) => {
        if (c.seriesName && c.seriesName.trim()) sSet.add(c.seriesName.trim());
        else if (c.title && c.title.trim()) sSet.add(c.title.trim());
      });
    }
    return Array.from(sSet).sort((a, b) => a.localeCompare(b));
  }, [seriesTotals, allComics]);

  const availablePublishers = useMemo(() => {
    const pSet = new Set<string>();
    if (seriesTotals && Array.isArray(seriesTotals)) {
      seriesTotals.forEach((st) => {
        if (st.publisher && st.publisher.trim()) pSet.add(st.publisher.trim());
      });
    }
    if (allComics && Array.isArray(allComics)) {
      allComics.forEach((c) => {
        if (c.publisher && c.publisher.trim()) pSet.add(c.publisher.trim());
      });
    }
    return Array.from(pSet).sort((a, b) => a.localeCompare(b));
  }, [seriesTotals, allComics]);

  const availableGenres = useMemo(() => {
    const gSet = new Set<string>();
    if (allComics && Array.isArray(allComics)) {
      allComics.forEach((c) => {
        if (c.genre && c.genre.trim()) gSet.add(c.genre.trim());
      });
    }
    return Array.from(gSet).sort((a, b) => a.localeCompare(b));
  }, [allComics]);

  const allExistingTags = useMemo(() => {
    const tagSet = new Set<string>();
    if (allComics && Array.isArray(allComics)) {
      allComics.forEach((c) => {
        if (Array.isArray(c.tags)) {
          c.tags.forEach((t) => {
            if (t && t.trim()) tagSet.add(t.trim());
          });
        }
      });
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }, [allComics]);

  const suggestedTags = useMemo(() => {
    const currentTagSet = new Set(tags.map((t) => t.toLowerCase()));
    return allExistingTags.filter((t) => !currentTagSet.has(t.toLowerCase()));
  }, [allExistingTags, tags]);

  if (!comic) return null;

  const handleAddContribution = () => {
    if (!newCreatorName.trim()) return;
    const finalRole = (newRoleName === '__custom__' ? customRoleName.trim() : newRoleName.trim()) || 'Writer';

    const updated = [
      ...contributions,
      {
        id: `contrib-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        creatorName: newCreatorName.trim(),
        roleName: finalRole,
      },
    ];
    setContributions(updated);
    setNewCreatorName('');
    if (newRoleName === '__custom__') {
      setCustomRoleName('');
      setNewRoleName(finalRole);
    }
  };

  const handleRemoveContribution = (target: CreatorContribution | number) => {
    if (typeof target === 'number') {
      setContributions(contributions.filter((_, i) => i !== target));
    } else {
      setContributions(contributions.filter((c) => c !== target));
    }
  };

  const handleAddCharacter = () => {
    if (!newCharName.trim()) return;
    const updated = [
      ...characters,
      {
        id: `char-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        characterName: newCharName.trim(),
        appearanceType: newCharType,
      },
    ];
    setCharacters(updated);
    setNewCharName('');
  };

  const handleRemoveCharacter = (target: CharacterAppearance | number) => {
    if (typeof target === 'number') {
      setCharacters(characters.filter((_, i) => i !== target));
    } else {
      setCharacters(characters.filter((c) => c !== target));
    }
  };

  const handleFormatChange = (newFmt: ComicFormat) => {
    setFormat(newFmt);
    const defaultThickness = FORMAT_DEFAULT_THICKNESS[newFmt];
    if (defaultThickness !== undefined) {
      setThickness(defaultThickness);
    }
  };

  const CONDITION_CURVE: Record<ComicCondition, number> = {
    'Gem Mint': 1.35,
    'Mint': 1.15,
    'Near Mint': 1.0,
    'Very Fine': 0.75,
    'Fine': 0.5,
    'Very Good': 0.3,
    'Good': 0.18,
    'Fair': 0.1,
    'Poor': 0.05,
  };

  const handleConditionChange = (newCnd: ComicCondition) => {
    setCondition(newCnd);
    if (lastValuationQuote && !lockEstimatedValue && !lastValuationQuote.isGradedApplied) {
      const mult = CONDITION_CURVE[newCnd] ?? 1.0;
      const adjusted = Math.max(0.5, Number((lastValuationQuote.baseNearMintValue * mult).toFixed(2)));
      setEstimatedValue(adjusted.toFixed(2));
      setLastValuationQuote({
        ...lastValuationQuote,
        conditionApplied: newCnd,
        conditionMultiplier: mult,
        estimatedValue: adjusted,
      });
    }
  };

  const handleLookupMarketValue = async (applyDirectlyInViewMode = false) => {
    if (isLookingUpValue) return;
    setIsLookingUpValue(true);
    try {
      const parsedPurchase =
        purchasePrice.trim() !== '' && !isNaN(Number(purchasePrice))
          ? Number(parseFloat(purchasePrice).toFixed(2))
          : comic.purchasePrice;
      const parsedCurrentVal =
        estimatedValue.trim() !== '' && !isNaN(Number(estimatedValue))
          ? Number(parseFloat(estimatedValue).toFixed(2))
          : comic.estimatedValue;

      const quote = await lookupComicValuation({
        id: comic.id,
        title: (isEditing ? title : comic.title) || comic.title,
        seriesName: (isEditing ? seriesName : comic.seriesName) || comic.seriesName,
        issueNumber: (isEditing ? issueNumber : comic.issueNumber) || '1',
        volume: (isEditing ? volume : comic.volume) || comic.volume,
        publicationYear: (isEditing ? Number(publicationYear) : comic.publicationYear) || comic.publicationYear,
        publisher: comic.publisher,
        format: isEditing ? format : comic.format,
        condition: isEditing ? condition : comic.condition,
        purchasePrice: parsedPurchase,
        estimatedValue: parsedCurrentVal,
        tags: isEditing ? tags : comic.tags,
        notes: isEditing ? notes : comic.notes,
      });

      setLastValuationQuote(quote);
      const prevVal = parsedCurrentVal !== undefined ? parsedCurrentVal : previousEstimatedValue;
      setPreviousEstimatedValue(prevVal);
      setEstimatedValue(quote.estimatedValue.toFixed(2));
      setValueUpdatedAt(quote.updatedAt);
      setValueSource(quote.source);

      if (applyDirectlyInViewMode && !isEditing) {
        onUpdateComic({
          ...comic,
          previousEstimatedValue: comic.estimatedValue ?? comic.previousEstimatedValue,
          estimatedValue: quote.estimatedValue,
          valueUpdatedAt: quote.updatedAt,
          valueSource: quote.source,
        });
      }
    } catch (err) {
      console.warn('Market value lookup failed:', err);
    } finally {
      setIsLookingUpValue(false);
    }
  };

  const handleToggleLockValue = () => {
    const nextLocked = !lockEstimatedValue;
    setLockEstimatedValue(nextLocked);
    if (!isEditing) {
      onUpdateComic({
        ...comic,
        lockEstimatedValue: nextLocked,
      });
    }
  };

  const handleRevertPreviousValue = () => {
    if (previousEstimatedValue === undefined || previousEstimatedValue === null) return;
    setEstimatedValue(previousEstimatedValue.toFixed(2));
    setValueSource('Manual (Reverted)');
    if (!isEditing) {
      onUpdateComic({
        ...comic,
        estimatedValue: previousEstimatedValue,
        valueSource: 'Manual (Reverted)',
        valueUpdatedAt: new Date().toISOString(),
      });
    }
  };

  const handleAddTag = (rawTag?: string) => {
    const candidate = (rawTag !== undefined ? rawTag : newTagInput).trim().replace(/^#/, '');
    if (!candidate) return;
    const splitTags = candidate.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
    const nextTags = [...tags];
    splitTags.forEach((t) => {
      if (!nextTags.some((existing) => existing.toLowerCase() === t.toLowerCase())) {
        nextTags.push(t);
      }
    });
    setTags(nextTags);
    setNewTagInput('');
  };

  const handleRemoveTag = (index: number) => {
    setTags(tags.filter((_, i) => i !== index));
  };

  const handleSaveQuickEdits = () => {
    // Derive primary writer, artist, and coverArtist for backwards compatibility
    const writerContrib = contributions.find((c) => c.roleName.toLowerCase() === 'writer');
    const artistContrib = contributions.find((c) => ['penciller', 'artist'].includes(c.roleName.toLowerCase()));
    const coverArtistContrib = contributions.find((c) =>
      ['cover artist', 'cover penciller', 'variant cover artist'].includes(c.roleName.toLowerCase())
    );

    const cleanTitle = title.trim() || comic.title;
    const cleanIssue = issueNumber.trim() || comic.issueNumber;
    const cleanSeries = seriesName.trim();
    const cleanFullTitle = formatComicFullTitle({
      title: cleanTitle,
      issueNumber: cleanIssue,
      seriesName: cleanSeries,
      fullTitle: comic.fullTitle,
    });

    const parsedPurchasePrice = purchasePrice.trim() !== '' && !isNaN(Number(purchasePrice))
      ? Number(parseFloat(purchasePrice).toFixed(2))
      : undefined;
    const parsedEstimatedValue = estimatedValue.trim() !== '' && !isNaN(Number(estimatedValue))
      ? Number(parseFloat(estimatedValue).toFixed(2))
      : undefined;

    const rawBoxId = Number(boxId);
    const finalBoxId = readingStatus === 'Wishlist' ? -1 : (rawBoxId < 0 ? 0 : rawBoxId);
    const boxChanged = finalBoxId !== (comic.currentBoxId ?? 0);
    const finalProposedBoxId = boxChanged ? finalBoxId : (comic.proposedBoxId ?? finalBoxId);

    const trimmedCover = coverImage.trim() || 'NoImage.webp';
    const trimmedFull = coverImageFull.trim() || undefined;

    const nextCoverOverride =
      trimmedCover === 'NoImage.webp' || trimmedCover === comic.masterCoverImage
        ? null
        : trimmedCover !== comic.coverImage
          ? trimmedCover
          : (comic.coverImageOverride ?? undefined);

    const nextFullOverride =
      !trimmedFull || trimmedFull === comic.masterCoverImageFull
        ? null
        : trimmedFull !== comic.coverImageFull
          ? trimmedFull
          : (comic.coverImageFullOverride ?? undefined);

    onUpdateComic({
      ...comic,
      ...(isMasterLocked
        ? {
            // Preserve canonical Master Catalog metadata verbatim for non-admin users
            title: comic.title,
            issueNumber: comic.issueNumber,
            fullTitle: comic.fullTitle,
            seriesName: comic.seriesName,
            publisher: comic.publisher,
            genre: comic.genre,
            format: comic.format,
            sizeThickness: comic.sizeThickness,
            volume: comic.volume,
            event: comic.event,
            publicationYear: comic.publicationYear,
            publicationMonth: comic.publicationMonth,
            publicationDate: comic.publicationDate,
            writer: comic.writer,
            artist: comic.artist,
            coverArtist: comic.coverArtist,
            creatorContributions: comic.creatorContributions,
            characterAppearances: comic.characterAppearances,
          }
        : {
            title: cleanTitle,
            issueNumber: cleanIssue,
            fullTitle: cleanFullTitle,
            seriesName: seriesName.trim() || undefined,
            publisher: publisher.trim() || comic.publisher,
            genre: genre.trim(),
            format,
            sizeThickness: Number(thickness),
            volume: volume.trim() || undefined,
            event: event.trim() || undefined,
            publicationYear: Number(publicationYear) || comic.publicationYear,
            publicationMonth: publicationMonth.trim() || undefined,
            publicationDate: formatIsoComicDate(
              Number(publicationYear) || comic.publicationYear,
              publicationMonth.trim() || undefined,
              comic.publicationDate
            ),
            writer: writerContrib ? writerContrib.creatorName : comic.writer,
            artist: artistContrib ? artistContrib.creatorName : comic.artist,
            coverArtist: coverArtistContrib ? coverArtistContrib.creatorName : comic.coverArtist,
            creatorContributions: contributions,
            characterAppearances: characters,
          }),
      readingStatus,
      readCount: Math.max(0, Number(readCount) || 0),
      userRating: userRating || undefined,
      currentBoxId: finalBoxId,
      proposedBoxId: finalProposedBoxId,
      condition,
      purchasePrice: parsedPurchasePrice,
      estimatedValue: parsedEstimatedValue,
      previousEstimatedValue:
        parsedEstimatedValue !== comic.estimatedValue
          ? (comic.estimatedValue ?? previousEstimatedValue)
          : previousEstimatedValue,
      valueUpdatedAt:
        parsedEstimatedValue !== comic.estimatedValue
          ? (valueUpdatedAt || new Date().toISOString())
          : valueUpdatedAt,
      valueSource:
        parsedEstimatedValue !== comic.estimatedValue
          ? (valueSource || 'Manual')
          : valueSource,
      lockEstimatedValue,
      tags,
      notes: notes.trim() || undefined,
      coverImage: trimmedCover,
      coverImageFull: trimmedFull,
      coverImageOverride: nextCoverOverride,
      coverImageFullOverride: nextFullOverride,
      copiesOwned: readingStatus === 'Wishlist' ? 0 : Math.max(1, Number(copiesOwned) || 1),
      lastReadDate:
        lastReadDate.trim() ||
        (readingStatus === 'Read' ? new Date().toISOString().split('T')[0] : comic.lastReadDate),
    });
    setIsEditing(false);
  };

  // --- Two-Tier Cover Source Resolution & Cloud Actions ---
  const isViewingFull = heroViewMode === 'full' && Boolean(coverImageFull || comic.coverImageFull);
  const activeEffectiveUrl = isViewingFull
    ? (coverImageFull || comic.coverImageFull || '')
    : (coverImage || comic.coverImage || '');
  const activeOverrideUrl = isViewingFull ? comic.coverImageFullOverride : comic.coverImageOverride;
  const activeMasterUrl = isViewingFull ? comic.masterCoverImageFull : comic.masterCoverImage;

  const hasFullCover = Boolean(coverImageFull || comic.coverImageFull);

  const isPlaceholderCover =
    !activeEffectiveUrl ||
    activeEffectiveUrl.toLowerCase() === 'noimage.webp' ||
    activeEffectiveUrl.toLowerCase() === 'noimage.png' ||
    activeEffectiveUrl.toLowerCase().includes('noimage') ||
    activeEffectiveUrl.includes('1h-E8ndmQeDajXJaZKqRW9JU9PjXZH0jX');

  const canOpenShowcase = !isPlaceholderCover || hasFullCover;

  const isUsingPersonalOverride =
    !isPlaceholderCover &&
    Boolean(
      activeOverrideUrl ||
        ((activeEffectiveUrl.includes('drive.google.com') ||
          activeEffectiveUrl.includes('googleusercontent.com') ||
          activeEffectiveUrl.startsWith('data:image')) &&
          activeEffectiveUrl !== activeMasterUrl)
    );

  const isUsingMasterWebp =
    !isPlaceholderCover &&
    !isUsingPersonalOverride &&
    Boolean(activeMasterUrl || activeEffectiveUrl.includes('firebasestorage.googleapis.com'));

  const handleRevertToMasterCover = async (targetSlot: 'front' | 'full') => {
    const fallbackMaster = targetSlot === 'full' ? comic.masterCoverImageFull : comic.masterCoverImage;
    try {
      setIsUploadingCover(true);
      await revertComicCoverToMaster({ comicId: comic.id, targetType: targetSlot }).catch(() => {});
      if (targetSlot === 'full') {
        const nextFull = fallbackMaster || '';
        setCoverImageFull(nextFull);
        onUpdateComic({
          ...comic,
          coverImageFull: nextFull || undefined,
          coverImageFullOverride: null,
        });
      } else {
        const nextFront = fallbackMaster || 'NoImage.webp';
        setCoverImage(nextFront);
        onUpdateComic({
          ...comic,
          coverImage: nextFront,
          coverImageOverride: null,
        });
      }
      setCoverActionMessage('✓ Reverted to Master Catalog compressed WebP cover.');
      setTimeout(() => setCoverActionMessage(null), 4500);
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleUploadFileToCloud = (targetSlot: 'front' | 'full', mode: 'master' | 'override' | 'proposal' = 'override') => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/webp,image/png,image/jpeg';
    input.onchange = async (e: any) => {
      const file = e.target?.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const base64Data = String(reader.result || '');
        if (!base64Data) return;
        setIsUploadingCover(true);
        setCoverActionMessage(null);
        try {
          if (mode === 'proposal') {
            const reason = window.prompt(
              'Optional note for community voters (e.g. Higher resolution scan, clean colors):'
            ) || undefined;
            await submitProposal({
              proposalType: 'cover_image',
              masterComicId: comic.id,
              coverTarget: targetSlot,
              imageBufferBase64: base64Data,
              reason,
            });
            setCoverActionMessage('✓ Submitted cover proposal! Live in Community Voting.');
          } else if (mode === 'master') {
            const res = await uploadComicCoverToStorage({
              comicId: comic.id,
              imageBufferBase64: base64Data,
              targetType: targetSlot,
              isMasterCatalog: true,
              preservePersonalOverride: true,
            });
            if (targetSlot === 'full') {
              const effectiveFull = comic.coverImageFullOverride || res.url;
              setCoverImageFull(effectiveFull);
              onUpdateComic({
                ...comic,
                masterCoverImageFull: res.url,
                coverImageFull: effectiveFull,
              });
            } else {
              const effectiveFront = comic.coverImageOverride || res.url;
              setCoverImage(effectiveFront);
              onUpdateComic({
                ...comic,
                masterCoverImage: res.url,
                coverImage: effectiveFront,
              });
            }
            setCoverActionMessage(
              `✓ Published compressed ${targetSlot === 'full' ? 'Full / Back ' : 'Front '}WebP (${(res.sizeBytes / 1024).toFixed(1)} KB) to Master Catalog!`
            );
          } else {
            const res = await uploadComicCoverToStorage({
              comicId: comic.id,
              imageBufferBase64: base64Data,
              targetType: targetSlot,
              isMasterCatalog: false,
              preservePersonalOverride: true,
            });
            if (targetSlot === 'full') {
              setCoverImageFull(res.url);
              onUpdateComic({
                ...comic,
                coverImageFull: res.url,
                coverImageFullOverride: res.url,
              });
            } else {
              setCoverImage(res.url);
              onUpdateComic({
                ...comic,
                coverImage: res.url,
                coverImageOverride: res.url,
              });
            }
            setCoverActionMessage(
              `✓ Uploaded Personal ${targetSlot === 'full' ? 'Full / Back ' : 'Front '}Override (${(res.sizeBytes / 1024).toFixed(1)} KB) to Cloud Storage!`
            );
          }
          setTimeout(() => setCoverActionMessage(null), 5000);
        } catch (err: any) {
          setCoverActionMessage(`Upload failed: ${err?.message || 'Unable to upload cover'}`);
        } finally {
          setIsUploadingCover(false);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  return (
    <div
      {...mainBackdropClose}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-2xl lg:max-w-3xl 2xl:max-w-4xl 4xl:max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden my-auto">

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto min-h-0 scrollbar-thin">
          {/* Top Image & Cinematic Ambient-Backdrop Hero */}
          {(() => {
            const heroCoverSrc =
              heroViewMode === 'full' && (coverImageFull || comic.coverImageFull)
                ? formatDriveImageUrl(coverImageFull || comic.coverImageFull!)
                : getComicCoverUrl(coverImage || comic.coverImage);
            const heroEstVal =
              estimatedValue.trim() !== '' && !Number.isNaN(Number(estimatedValue))
                ? Number(estimatedValue)
                : comic.estimatedValue != null && !Number.isNaN(Number(comic.estimatedValue))
                  ? Number(comic.estimatedValue)
                  : null;
            const heroPrevVal =
              previousEstimatedValue != null && !Number.isNaN(Number(previousEstimatedValue))
                ? Number(previousEstimatedValue)
                : null;
            const heroDeltaPct =
              heroEstVal !== null && heroPrevVal !== null && heroPrevVal > 0
                ? ((heroEstVal - heroPrevVal) / heroPrevVal) * 100
                : null;
            const heroSlabGrade = getSlabNumericGradeLabel(condition, tags, notes);
            const heroHolofoil = isComicHolofoilEligible(
              {
                estimatedValue: heroEstVal ?? undefined,
                condition,
                issueNumber,
                coverImageFull: coverImageFull || comic.coverImageFull,
                tags,
                notes,
              },
              'keys'
            );

            return (
          <div
            data-testid="comic-dossier-hero"
            className={`relative ${showCoverMenu ? 'z-30' : ''} bg-slate-50 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 flex flex-col sm:flex-row gap-5 sm:gap-6 items-center sm:items-start`}
          >
            {/* Ambient Cover-Matched Blurred Backdrop */}
            {!isPlaceholderCover && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                <img
                  src={heroCoverSrc}
                  alt=""
                  onError={handleImageError}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover blur-3xl scale-125 opacity-25 dark:opacity-35 saturate-150"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-white/65 via-white/80 to-white dark:from-slate-900/55 dark:via-slate-900/80 dark:to-slate-900" />
              </div>
            )}

            <button
              type="button"
              onClick={handleModalClose}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white p-1.5 rounded-lg bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-700 backdrop-blur-xs border border-slate-200/70 dark:border-slate-700/70 transition-colors cursor-pointer"
              title="Close (Esc)"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className={`relative ${showCoverMenu ? 'z-30' : 'z-10'} flex flex-col items-center shrink-0 space-y-2 ${isViewingFull ? 'w-60 sm:w-72' : 'w-36 sm:w-40'}`}>
              <div
                className="relative group comic-tilt-wrapper rounded-xl overflow-hidden shadow-xl border border-slate-200/90 dark:border-white/15"
                onPointerMove={(e) => {
                  const el = e.currentTarget;
                  const rect = el.getBoundingClientRect();
                  const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  el.setAttribute('data-tilting', 'true');
                  el.style.setProperty('--rx', `${((0.5 - py) * 12).toFixed(2)}deg`);
                  el.style.setProperty('--ry', `${((px - 0.5) * 12).toFixed(2)}deg`);
                  el.style.setProperty('--glare-x', `${Math.round(px * 100)}%`);
                  el.style.setProperty('--glare-y', `${Math.round(py * 100)}%`);
                }}
                onPointerLeave={(e) => {
                  const el = e.currentTarget;
                  el.removeAttribute('data-tilting');
                  el.style.removeProperty('--rx');
                  el.style.removeProperty('--ry');
                }}
              >
                {heroSlabGrade && !isViewingFull && (
                  <div className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-slate-950 px-2 py-0.5 text-[10px] font-black flex items-center justify-between tracking-tight">
                    <span>{heroSlabGrade.grade} {heroSlabGrade.code}</span>
                    <span className="uppercase opacity-80 truncate max-w-[80px]">{condition}</span>
                  </div>
                )}
                <img
                  src={heroCoverSrc}
                  alt={comic.title}
                  onError={handleImageError}
                  referrerPolicy="no-referrer"
                  className={`${
                    heroViewMode === 'full' && hasFullCover
                      ? 'w-60 h-40 sm:w-72 sm:h-48 object-contain bg-black/40'
                      : 'w-36 h-54 sm:w-40 sm:h-60 object-cover'
                  } transition-all ${canOpenShowcase ? 'cursor-pointer' : ''} block`}
                  onClick={() => {
                    if (canOpenShowcase) setShowFullArtModal(true);
                  }}
                  title={
                    canOpenShowcase
                      ? hasFullCover
                        ? 'Click to open full-art showcase'
                        : 'Click to inspect cover up close'
                      : undefined
                  }
                />
                <div className="comic-mylar-glare" />
                {heroHolofoil && <div className="comic-holofoil-overlay" />}

                {canOpenShowcase && (
                  <button
                    type="button"
                    data-testid="open-cover-showcase-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowFullArtModal(true);
                    }}
                    className={`absolute bottom-2 right-2 z-10 text-white text-[10px] font-extrabold px-2 py-1 rounded-lg shadow-lg flex items-center gap-1 transition-all cursor-pointer ${
                      hasFullCover
                        ? 'bg-purple-600 hover:bg-purple-700'
                        : 'bg-slate-900/80 hover:bg-indigo-600 backdrop-blur-xs'
                    }`}
                    title={hasFullCover ? 'Open Full Art Showcase' : 'Inspect front cover up close'}
                  >
                    {hasFullCover ? (
                      <>
                        <Sparkles className="w-3 h-3" />
                        <span>Showcase</span>
                      </>
                    ) : (
                      <>
                        <ZoomIn className="w-3 h-3" />
                        <span>Zoom</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Toggle Front vs Full Art if Full Art is available */}
              {(coverImageFull || comic.coverImageFull) && (
                <div className="w-full grid grid-cols-2 gap-1 bg-slate-200/80 dark:bg-slate-700/80 p-0.5 rounded-lg text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setHeroViewMode('front')}
                    className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                      heroViewMode === 'front'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Front Cover
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroViewMode('full')}
                    className={`px-2 py-0.5 rounded-md transition-all cursor-pointer flex items-center justify-center gap-0.5 ${
                      heroViewMode === 'full'
                        ? 'bg-purple-600 text-white shadow-xs font-black'
                        : 'text-purple-700 dark:text-purple-300 hover:text-purple-900'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>Full Art</span>
                  </button>
                </div>
              )}

              {/* Two-Tier Cover Source Badge */}
              <div
                data-testid="cover-source-badge"
                className={`w-full px-2 py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1.5 border text-center leading-tight ${
                  isUsingPersonalOverride
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : isUsingMasterWebp
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
                title={
                  isUsingPersonalOverride
                    ? 'Displaying your personal high-resolution cover override (Google Drive / Custom URL)'
                    : isUsingMasterWebp
                      ? 'Displaying the shared Master Catalog compressed WebP cover from Firebase Cloud Storage'
                      : 'Default placeholder or local cover'
                }
              >
                <Cloud className="w-3 h-3 shrink-0" />
                <span>
                  {isUsingPersonalOverride
                    ? 'High-Quality Personal Override'
                    : isUsingMasterWebp
                      ? 'Master Catalog Cover (WebP)'
                      : 'Placeholder / Local Cover'}
                </span>
              </div>

              {/* Manage Cover Actions Popover */}
              <div ref={coverMenuRef} className="relative w-full">
                <button
                  type="button"
                  data-testid="manage-cover-btn"
                  disabled={isUploadingCover}
                  onClick={() => setShowCoverMenu((prev) => !prev)}
                  aria-expanded={showCoverMenu}
                  aria-haspopup="menu"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center justify-between gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-50"
                  title="Scan, crop, upload, or revert cover image"
                >
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <ImageIcon className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    <span>{isUploadingCover ? 'Uploading...' : 'Manage Cover'}</span>
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${showCoverMenu ? 'rotate-180' : ''}`} />
                </button>

                {showCoverMenu && (
                  <div
                    role="menu"
                    data-testid="manage-cover-menu"
                    className="absolute left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0 mt-1.5 min-w-full w-56 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 space-y-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowCoverMenu(false);
                        setCropperTargetField('front');
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                      title="Add, replace, or perspective-crop this comic's front cover image"
                    >
                      <Crop className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                      <span>Scan / Crop Cover</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowCoverMenu(false);
                        setCropperTargetField('full');
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/60 transition-colors cursor-pointer whitespace-nowrap"
                      title="Add, replace, or perspective-crop this comic's full wraparound / back cover image"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-purple-500 dark:text-purple-400 shrink-0" />
                      <span>Scan / Crop Full / Back</span>
                    </button>

                    {(isAdmin || isVip) && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isUploadingCover}
                          onClick={() => {
                            setShowCoverMenu(false);
                            handleUploadFileToCloud('front', 'override');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Upload a personal front cover override to your private cloud storage slot"
                        >
                          <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Upload Front Override</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isUploadingCover}
                          onClick={() => {
                            setShowCoverMenu(false);
                            handleUploadFileToCloud('full', 'override');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Upload a personal full wraparound / back cover override to your private cloud storage slot"
                        >
                          <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Upload Full / Back Override</span>
                        </button>
                      </>
                    )}

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="publish-master-front-btn"
                          disabled={isUploadingCover}
                          onClick={() => {
                            setShowCoverMenu(false);
                            handleUploadFileToCloud('front', 'master');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Compress & publish a front cover image to Firebase Storage Master Catalog while keeping your personal override"
                        >
                          <Cloud className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span>Publish Master Front WebP</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="publish-master-full-btn"
                          disabled={isUploadingCover}
                          onClick={() => {
                            setShowCoverMenu(false);
                            handleUploadFileToCloud('full', 'master');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Compress & publish a full wraparound / back cover image to Firebase Storage Master Catalog while keeping your personal override"
                        >
                          <Cloud className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span>Publish Master Full / Back WebP</span>
                        </button>
                      </>
                    )}

                    {!isAdmin && isVip && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isUploadingCover}
                          onClick={() => {
                            setShowCoverMenu(false);
                            handleUploadFileToCloud('front', 'proposal');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Propose a high-res front cover upgrade to the shared Master Catalog (Community Voting)"
                        >
                          <Vote className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                          <span>Propose Master Front</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isUploadingCover}
                          onClick={() => {
                            setShowCoverMenu(false);
                            handleUploadFileToCloud('full', 'proposal');
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Propose a full wraparound / back cover upgrade to the shared Master Catalog (Community Voting)"
                        >
                          <Vote className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                          <span>Propose Master Full / Back</span>
                        </button>
                      </>
                    )}

                    {isUsingPersonalOverride && Boolean(activeMasterUrl) && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="revert-to-master-cover-btn"
                        disabled={isUploadingCover}
                        onClick={() => {
                          setShowCoverMenu(false);
                          void handleRevertToMasterCover(isViewingFull ? 'full' : 'front');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap border-t border-slate-100 dark:border-slate-800 mt-1 pt-2"
                        title="Clear your personal override and revert to the shared Master Catalog compressed WebP cover"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>Revert to Master</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {coverActionMessage && (
                <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 text-center w-full leading-tight">
                  {coverActionMessage}
                </p>
              )}
            </div>

            <div className="relative z-10 flex-1 space-y-2.5 text-center sm:text-left min-w-0 w-full">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:pr-8">
                <span className="px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-800/90 backdrop-blur-xs text-slate-800 dark:text-slate-200 border border-slate-300/80 dark:border-slate-700 text-[11px] font-bold shadow-2xs">
                  {(isEditing ? publisher : comic.publisher) || 'Unknown Publisher'} • {formatPublicationDate(Number(publicationYear) || comic.publicationYear, publicationMonth)}
                </span>
                {(isEditing ? genre : comic.genre) && (
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-100/90 dark:bg-sky-950/70 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800 text-[11px] font-bold shadow-2xs">
                    {isEditing ? genre : comic.genre}
                  </span>
                )}
                {(isEditing ? event : comic.event) && (
                  <span className="bg-purple-100/90 dark:bg-purple-950/75 text-purple-900 dark:text-purple-200 border border-purple-300 dark:border-purple-700 text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 shadow-2xs">
                    ⚡ Event: {isEditing ? event : comic.event}
                  </span>
                )}
              </div>

              <h2 className="text-2xl font-black text-slate-900 dark:text-white leading-tight sm:pr-8 drop-shadow-2xs">
                {isEditing ? (title || 'Untitled Comic') : (comic.title || comic.fullTitle || comic.seriesName || 'Untitled Comic')}{' '}
                {!isYearDesignatedAnnual(comic) && (
                  <span className="text-indigo-600 dark:text-indigo-300">#{isEditing ? issueNumber : comic.issueNumber}</span>
                )}
              </h2>

              {(isEditing ? seriesName : comic.seriesName) && (
                <p className="text-xs text-indigo-700 dark:text-indigo-300 font-bold">
                  {isEditing ? seriesName : comic.seriesName}
                </p>
              )}

              {(isEditing ? volume : comic.volume) && !(isEditing ? seriesName : comic.seriesName) && (
                <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                  {isEditing ? volume : comic.volume}
                </p>
              )}

              {/* Collector Stat Pill Strip */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                {heroEstVal !== null && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-300 text-xs font-black shadow-2xs">
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>{heroEstVal.toFixed(2)}</span>
                    {heroDeltaPct !== null && Math.abs(heroDeltaPct) >= 0.5 && (
                      <span className={`inline-flex items-center text-[10px] font-bold ml-0.5 ${heroDeltaPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {heroDeltaPct >= 0 ? <TrendingUp className="w-3 h-3 mr-0.5" /> : <TrendingDown className="w-3 h-3 mr-0.5" />}
                        {heroDeltaPct >= 0 ? '+' : ''}{heroDeltaPct.toFixed(0)}%
                      </span>
                    )}
                  </span>
                )}

                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold shadow-2xs ${
                    readingStatus !== 'Wishlist' && boxId === 0 && Number(comic.proposedBoxId) > 0
                      ? 'bg-amber-50/95 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300'
                      : 'bg-white/85 dark:bg-slate-800/85 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Boxes className={`w-3.5 h-3.5 ${readingStatus !== 'Wishlist' && boxId === 0 && Number(comic.proposedBoxId) > 0 ? 'text-amber-500' : 'text-sky-500'}`} />
                  <span>
                    {readingStatus === 'Wishlist' || boxId < 0
                      ? 'Wishlist'
                      : boxId === 0 && Number(comic.proposedBoxId) > 0
                      ? `Pulled · Staging (Proposed Box #${comic.proposedBoxId})`
                      : boxId === 0
                      ? 'Box #0 (Staging)'
                      : `Box #${boxId}`}
                  </span>
                </span>

                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold shadow-2xs ${
                    readingStatus === 'Read'
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                      : readingStatus === 'Reading'
                      ? 'bg-amber-50/90 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      : readingStatus === 'Wishlist'
                      ? 'bg-rose-50/90 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                      : 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{readingStatus}</span>
                  {(isEditing ? (Number(readCount) || 0) : (comic.readCount ?? 0)) > 0 && (
                    <span className="opacity-75 text-[10px] font-semibold">
                      ({isEditing ? (Number(readCount) || 0) : comic.readCount}×)
                    </span>
                  )}
                </span>

                {(isEditing ? lastReadDate : comic.lastReadDate) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/85 dark:bg-slate-800/85 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold shadow-2xs">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>Read {isEditing ? lastReadDate : comic.lastReadDate}</span>
                  </span>
                )}

                {userRating > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50/90 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-black shadow-2xs">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    <span>{userRating}/5</span>
                  </span>
                )}
              </div>

              {/* Series Run Collection Progress Widget */}
              {seriesInfo && seriesInfo.totalPublished > 0 && (
                <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1.5 text-left">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Series Run Progress</span>
                    </span>
                    <span className="font-extrabold text-slate-900 dark:text-slate-100">
                      {seriesInfo.ownedInSeries} / {seriesInfo.totalPublished} issues ({seriesInfo.pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        seriesInfo.isComplete
                          ? 'bg-gradient-to-r from-amber-400 to-amber-600'
                          : seriesInfo.pct >= 75
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                          : 'bg-indigo-600'
                      }`}
                      style={{ width: `${seriesInfo.pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {seriesInfo.isComplete ? (
                        <span className="text-amber-700 dark:text-amber-400 font-bold flex items-center gap-1">
                          <Crown className="w-3 h-3 text-amber-500" />
                          <span>Full series run collected!</span>
                        </span>
                      ) : (
                        <span>
                          <strong>{seriesInfo.remaining}</strong> {seriesInfo.remaining === 1 ? 'issue' : 'issues'} needed to complete run
                        </span>
                      )}
                    </span>
                    {seriesInfo.wishlistInSeries > 0 && (
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        ({seriesInfo.wishlistInSeries} in wishlist)
                      </span>
                    )}
                  </div>

                  {(onViewSeriesInCatalog || (onOpenGenerateWishlist && !seriesInfo.isComplete && seriesInfo.remaining > 0)) && (
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex flex-wrap items-center gap-3">
                      {onViewSeriesInCatalog && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onViewSeriesInCatalog(seriesInfo.seriesName);
                          }}
                          className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>View all {seriesInfo.ownedInSeries} issues in Series Run</span>
                        </button>
                      )}

                      {onOpenGenerateWishlist && !seriesInfo.isComplete && seriesInfo.remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenGenerateWishlist(seriesInfo.seriesName);
                          }}
                          className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 cursor-pointer transition-colors"
                          title="Generate missing issues as wishlist comics"
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                          <span>Add Missing to Wishlist</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
            );
          })()}

        {/* Segmented Dossier Navigation Tabs (View Mode) */}
        {!isEditing && (
          <div
            role="tablist"
            aria-label="Comic dossier sections"
            data-testid="comic-dossier-tabs"
            className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center gap-1 overflow-x-auto scrollbar-none"
          >
            {([
              { id: 'overview', label: 'Overview' },
              {
                id: 'creators',
                label: 'Creators & Cast',
                count: contributions.length + characters.length,
              },
              { id: 'market', label: 'Market & Grading' },
              { id: 'art', label: 'Cover Art' },
            ] as const).map((tab) => {
              const isActive = activeDossierTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`dossier-tab-${tab.id}`}
                  onClick={() => setActiveDossierTab(tab.id)}
                  className={`relative px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {'count' in tab && tab.count > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                        isActive
                          ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 inset-x-1.5 h-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Modal Main Content */}
        <div className="p-6 space-y-5">
          
          {/* Quick Edit Controls (Overview tab or Edit Mode) */}
          {(isEditing || activeDossierTab === 'overview') && (
          <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Status & Location Management
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              
              {/* Box Location */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    {readingStatus !== 'Wishlist' && isPulledComic(comic)
                      ? 'Current Location (Pulled)'
                      : 'Stored Box Location'}
                  </label>
                  {readingStatus !== 'Wishlist' && !isEditing && (comic.currentBoxId ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const pulled = pullComicToStaging(comic);
                        setBoxId(0);
                        onUpdateComic(pulled);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700 text-[10px] font-bold transition-colors cursor-pointer"
                      title={`Pull comic out of Box #${comic.currentBoxId} into Box #0 staging`}
                    >
                      <ArrowUpFromLine className="w-3 h-3" />
                      <span>Pull</span>
                    </button>
                  )}
                  {readingStatus !== 'Wishlist' && !isEditing && isPulledComic(comic) && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetBox = Number(comic.proposedBoxId);
                        setBoxId(targetBox);
                        onUpdateComic({
                          ...comic,
                          currentBoxId: targetBox,
                          proposedBoxId: targetBox,
                          updatedAt: new Date().toISOString(),
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-700 text-[10px] font-bold transition-colors cursor-pointer"
                      title={`Return comic directly to Box #${comic.proposedBoxId}`}
                    >
                      <Check className="w-3 h-3" />
                      <span>Return to Box #{comic.proposedBoxId}</span>
                    </button>
                  )}
                </div>
                <select
                  disabled={!isEditing}
                  value={readingStatus === 'Wishlist' ? -1 : boxId}
                  onChange={(e) => {
                    const nextBox = Number(e.target.value);
                    setBoxId(nextBox);
                    if (nextBox >= 0 && readingStatus === 'Wishlist') {
                      setReadingStatus('Unread');
                      if ((Number(copiesOwned) || 0) <= 0) {
                        setCopiesOwned('1');
                      }
                    }
                  }}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-80"
                >
                  {(readingStatus === 'Wishlist' || boxId < 0) && (
                    <option value={-1} disabled>
                      Wishlist (Unassigned — Select Box #0 or #1+ to Own)
                    </option>
                  )}
                  <option value={0}>Box #0: Unallocated / Staging Queue</option>
                  {sortBoxes(boxes).map((b) => (
                    <option key={b.id} value={b.id}>
                      Box #{b.id}: {getBoxDisplayName(b)}
                    </option>
                  ))}
                </select>
                {readingStatus !== 'Wishlist' && boxId === 0 && Number(comic.proposedBoxId) > 0 && (
                  <div className="mt-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                    <span>Proposed Storage Location:</span>
                    <span className="font-black">Box #{comic.proposedBoxId}</span>
                  </div>
                )}
              </div>

              {/* Reading Status */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Reading Status</label>
                <select
                  disabled={!isEditing}
                  value={readingStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value as 'Unread' | 'Reading' | 'Read' | 'Wishlist';
                    setReadingStatus(nextStatus);
                    if (nextStatus === 'Wishlist') {
                      setCopiesOwned('0');
                      setBoxId(-1);
                    } else {
                      if (readingStatus === 'Wishlist' || (Number(copiesOwned) || 0) <= 0 || boxId < 0) {
                        if ((Number(copiesOwned) || 0) <= 0) {
                          setCopiesOwned('1');
                        }
                        if (boxId < 0) {
                          setBoxId(0);
                        }
                      }
                      if (nextStatus === 'Read') {
                        if ((Number(readCount) || 0) === 0) {
                          setReadCount('1');
                        }
                        if (!lastReadDate) {
                          setLastReadDate(new Date().toISOString().split('T')[0]);
                        }
                      }
                    }
                  }}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-80"
                >
                  <option value="Unread">Unread</option>
                  <option value="Reading">Currently Reading</option>
                  <option value="Read">Read</option>
                  <option value="Wishlist">Wishlist</option>
                </select>
              </div>

              {/* Rating */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">My Rating</label>
                <div className="flex items-center gap-1 pt-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      disabled={!isEditing}
                      onClick={() => setUserRating(star)}
                      className="text-amber-500 disabled:cursor-default cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= userRating ? 'fill-amber-400 text-amber-500' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

            </div>

            {/* Extended Edit Controls: Title, Issue #, Volume, Event, Year, Month, Copies Owned */}
            {/* Extended Edit Controls: Series, Title, Issue #, Volume, Event, Publisher, Genre, Year, Month, Reading History */}
            {isEditing && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                {isMasterLocked && (
                  <div
                    data-testid="master-locked-banner"
                    className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 min-w-0">
                        <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                            Master Catalog Entry — Editing Personal Ownership Only
                          </div>
                          <p className="text-[11px] text-indigo-800 dark:text-indigo-300 mt-0.5 leading-snug">
                            Bibliographic details (title, series, issue #, publisher, format, creators, characters) are locked to the shared Master Catalog. You can freely edit your box, reading status, copies owned, condition, price, notes, and tags.
                          </p>
                        </div>
                      </div>

                      {canProposeMetadataEdit ? (
                        <button
                          type="button"
                          onClick={() => {
                            setShowSuggestCorrection((prev) => !prev);
                            setProposalFeedback(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                        >
                          <Vote className="w-3.5 h-3.5" />
                          <span>Suggest Master Correction</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold border border-indigo-200 dark:border-indigo-700 shrink-0">
                          <Crown className="w-3 h-3" />
                          Archivist VIP (Tier 2) to propose edits
                        </span>
                      )}
                    </div>

                    {showSuggestCorrection && canProposeMetadataEdit && (
                      <div className="pt-2 border-t border-indigo-200/70 dark:border-indigo-800/60 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={correctionField}
                            onChange={(e) => setCorrectionField(e.target.value)}
                            className="bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                          >
                            <option value="title">Title</option>
                            <option value="seriesName">Series Name</option>
                            <option value="issueNumber">Issue #</option>
                            <option value="volume">Volume</option>
                            <option value="publisher">Publisher</option>
                            <option value="publicationYear">Pub Year</option>
                            <option value="publicationMonth">Release Month</option>
                            <option value="genre">Genre</option>
                            <option value="event">Crossover Event</option>
                            <option value="format">Format</option>
                            <option value="writer">Writer</option>
                            <option value="artist">Artist</option>
                          </select>
                          <input
                            type="text"
                            value={correctionValue}
                            onChange={(e) => setCorrectionValue(e.target.value)}
                            placeholder="Proposed corrected value..."
                            className="sm:col-span-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={correctionReason}
                            onChange={(e) => setCorrectionReason(e.target.value)}
                            placeholder="Reason / source for this correction (optional)..."
                            className="flex-1 min-w-[180px] bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                          />
                          <button
                            type="button"
                            disabled={isSubmittingProposal || !correctionValue.trim()}
                            onClick={async () => {
                              setIsSubmittingProposal(true);
                              setProposalFeedback(null);
                              try {
                                const proposedVal =
                                  correctionField === 'publicationYear'
                                    ? Number(correctionValue) || correctionValue
                                    : correctionValue.trim();
                                await submitProposal({
                                  proposalType: 'metadata_edit',
                                  masterComicId: comic.masterComicId || comic.id,
                                  proposedChanges: { [correctionField]: proposedVal },
                                  reason: correctionReason.trim() || undefined,
                                });
                                setProposalFeedback('✓ Submitted correction proposal to Community Voting.');
                                setCorrectionValue('');
                                setCorrectionReason('');
                              } catch (err: any) {
                                setProposalFeedback(`Error: ${err?.message || 'Could not submit proposal.'}`);
                              } finally {
                                setIsSubmittingProposal(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isSubmittingProposal ? 'Submitting...' : 'Submit Proposal'}
                          </button>
                        </div>
                      </div>
                    )}

                    {proposalFeedback && (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {proposalFeedback}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Read Count</label>
                    <input
                      data-testid="edit-read-count-input"
                      type="number"
                      min={0}
                      value={readCount}
                      onChange={(e) => setReadCount(readSanitizedNumericInput(e))}
                      onBlur={() => setReadCount((prev) => String(Math.max(0, Math.floor(Number(prev) || 0))))}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Last Read Date</label>
                    <input
                      data-testid="edit-last-read-date-input"
                      type="date"
                      value={lastReadDate}
                      onChange={(e) => setLastReadDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Publisher</label>
                    <input
                      data-testid="edit-publisher-input"
                      type="text"
                      list="comic-publisher-datalist"
                      disabled={isMasterLocked}
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      placeholder="e.g. Marvel Comics"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <datalist id="comic-publisher-datalist">
                      {availablePublishers.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Genre</label>
                    <input
                      data-testid="edit-genre-input"
                      type="text"
                      list="comic-genre-datalist"
                      disabled={isMasterLocked}
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      placeholder="e.g. Superhero, Sci-Fi, Horror"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <datalist id="comic-genre-datalist">
                      {availableGenres.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-700 dark:text-indigo-400 mb-1">Comic Series</label>
                    <input
                      type="text"
                      list="comic-series-datalist"
                      disabled={isMasterLocked}
                      value={seriesName}
                      onChange={(e) => setSeriesName(e.target.value)}
                      placeholder="e.g. The Amazing Spider-Man (1963 - 1998)"
                      className="w-full bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-800 rounded-lg px-2.5 py-1.5 text-xs text-indigo-950 dark:text-indigo-200 font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <datalist id="comic-series-datalist">
                      {availableSeriesOptions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Comic Title</label>
                    <input
                      type="text"
                      disabled={isMasterLocked}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. X-Factor"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Issue #</label>
                    <input
                      type="text"
                      disabled={isMasterLocked}
                      value={issueNumber}
                      onChange={(e) => setIssueNumber(e.target.value)}
                      placeholder="e.g. 1, -1, 300, 1A"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Volume</label>
                    <input
                      type="text"
                      disabled={isMasterLocked}
                      value={volume}
                      onChange={(e) => setVolume(e.target.value)}
                      placeholder="e.g. Vol. 1 or 2011"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-purple-700 dark:text-purple-400 mb-1">Crossover Event</label>
                    <input
                      type="text"
                      disabled={isMasterLocked}
                      value={event}
                      onChange={(e) => setEvent(e.target.value)}
                      placeholder="e.g. Secret Wars, Civil War"
                      className="w-full bg-white dark:bg-slate-900 border border-purple-300 dark:border-purple-800 rounded-lg px-2.5 py-1.5 text-xs text-purple-900 dark:text-purple-300 font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Pub Year</label>
                    <input
                      type="number"
                      disabled={isMasterLocked}
                      value={publicationYear}
                      onChange={(e) => setPublicationYear(readSanitizedNumericInput(e))}
                      onBlur={() => {
                        if (publicationYear.trim() === '') {
                          setPublicationYear(comic.publicationYear ? String(comic.publicationYear) : '');
                        }
                      }}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Release Month</label>
                    <select
                      disabled={isMasterLocked}
                      value={publicationMonth}
                      onChange={(e) => setPublicationMonth(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="">(None)</option>
                      {MONTH_NAMES.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Cover Image URL Edit Field */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300" />
                      Cover Image URL or Google Drive Share Link
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setCropperTargetField('front')}
                        className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>Scan / Crop Front Cover</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => handleUploadFileToCloud('front', 'master')}
                          className="text-[11px] text-indigo-700 dark:text-indigo-300 hover:underline font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Compress & publish a front cover image to Firebase Storage Master Catalog"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>Publish Master WebP</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCoverImage('NoImage.webp')}
                        className="text-[10px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 underline font-semibold cursor-pointer"
                      >
                        Reset to NoImage.webp
                      </button>
                    </div>
                  </label>
                  <input
                    type="text"
                    value={coverImage}
                    onChange={(e) => setCoverImage(e.target.value)}
                    placeholder="e.g. https://drive.google.com/file/d/1r5avbI2b1d3Ehhl2KNO9vshVynZZNT9Z/view?usp=drive_link"
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-slate-800 dark:focus:ring-indigo-500"
                  />

                  {/* Google Drive Link Guidance */}
                  {extractDriveFileId(coverImage) ? (
                    <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 rounded-xl text-[11px] text-blue-900 dark:text-blue-200 space-y-1">
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span className="flex items-center gap-1.5">
                          <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          Google Drive Link Detected
                        </span>
                        <span className="text-[10px] font-mono bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                          ID: {extractDriveFileId(coverImage)}
                        </span>
                      </div>
                      <p className="text-[11px] text-blue-800 dark:text-blue-300 leading-snug">
                        <strong>Check Drive Permissions:</strong> Ensure this file (or its parent folder) in Google Drive is set to <strong>"Anyone with the link can view"</strong> (General Access). If set to "Restricted", Google blocks image access.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Info className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                      <span>Supports Google Drive share links, direct image URLs, or base64 uploads.</span>
                    </p>
                  )}
                </div>

                {/* Full Wraparound Art URL Edit Field */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="block text-[11px] font-bold text-purple-700 dark:text-purple-400 mb-1 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                      Full Wraparound Art URL (Front + Back Cover Spread)
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setCropperTargetField('full')}
                        className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>Scan / Crop Full Spread</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => handleUploadFileToCloud('full', 'master')}
                          className="text-[11px] text-indigo-700 dark:text-indigo-300 hover:underline font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Compress & publish a full wraparound / back cover image to Firebase Storage Master Catalog"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>Publish Master Full WebP</span>
                        </button>
                      )}
                      {coverImageFull && (
                        <button
                          type="button"
                          onClick={() => setCoverImageFull('')}
                          className="text-[10px] text-slate-500 dark:text-slate-400 hover:text-rose-600 underline font-semibold cursor-pointer"
                        >
                          Clear Full Art
                        </button>
                      )}
                    </div>
                  </label>
                  <input
                    type="text"
                    value={coverImageFull}
                    onChange={(e) => setCoverImageFull(e.target.value)}
                    placeholder="e.g. Google Drive link to wraparound or panoramic cover art"
                    className="w-full bg-white dark:bg-slate-900 border border-purple-300 dark:border-purple-800/60 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-purple-600"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Info className="w-3 h-3 text-purple-500 shrink-0" />
                    <span>Wraparound/full-bleed back+front cover art. Shown in Full Art showcase and 3D visualizer.</span>
                  </p>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Creators & Characters Card (Creators tab or Edit Mode) */}
          {(isEditing || activeDossierTab === 'creators') && (
          <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            {/* Creators & Contributions Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Comic Creators & Role Contributions ({contributions.length})</span>
                </h4>
                {contributions.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setExpandAllCreators(!expandAllCreators)}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
                  >
                    {expandAllCreators ? 'Show Less' : `Show All (${contributions.length})`}
                  </button>
                )}
              </div>

              {/* Contributions Badges List (Writers and Pencillers sorted first) */}
              <div className={`flex flex-wrap gap-1.5 pt-1 ${!expandAllCreators && contributions.length > 8 ? 'max-h-36 overflow-y-auto pr-1' : ''}`}>
                {sortedContributions.length === 0 ? (
                  <span className="text-xs text-slate-400 dark:text-slate-500 italic">No creators listed yet.</span>
                ) : (
                  sortedContributions.map((item, idx) => (
                    <div
                      key={item.id || `${item.creatorName}-${item.roleName}-${idx}`}
                      className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs px-2.5 py-1 rounded-lg font-medium"
                    >
                      <span className="font-bold text-slate-900 dark:text-slate-100">{item.creatorName}</span>
                      <span className="text-[10px] bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-bold px-1.5 py-0.2 rounded uppercase tracking-wider">
                        {item.roleName}
                      </span>
                      {isEditing && !isMasterLocked && (
                        <button
                          type="button"
                          onClick={() => handleRemoveContribution(item)}
                          className="text-slate-400 hover:text-rose-600 ml-1 font-bold cursor-pointer"
                          title="Remove creator contribution"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Add New Creator Contribution in Edit Mode */}
              {isEditing && !isMasterLocked && (
                <div className="flex flex-wrap items-center gap-2 pt-2 bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 p-2.5 rounded-xl">
                  <input
                    type="text"
                    placeholder="Creator Name (e.g., Jim Lee)"
                    value={newCreatorName}
                    onChange={(e) => setNewCreatorName(e.target.value)}
                    className="flex-1 min-w-[140px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                  />
                  <select
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 font-medium max-w-[210px]"
                  >
                    {availableRoles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                    <option value="__custom__">+ Custom Role Type...</option>
                  </select>
                  {newRoleName === '__custom__' && (
                    <input
                      type="text"
                      placeholder="Type custom role (e.g., Flatter)"
                      value={customRoleName}
                      onChange={(e) => setCustomRoleName(e.target.value)}
                      className="min-w-[140px] bg-white dark:bg-slate-900 border border-indigo-400 dark:border-indigo-600 rounded-lg px-2.5 py-1.5 text-xs text-indigo-900 dark:text-indigo-200 font-medium"
                    />
                  )}
                  <button
                    type="button"
                    onClick={handleAddContribution}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Role</span>
                  </button>
                </div>
              )}
            </div>

            {/* Character Appearances Section */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <span className="text-sm">🦸</span>
                  <span>Character Appearances ({characters.length})</span>
                </h4>
                {characters.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setExpandAllCharacters(!expandAllCharacters)}
                    className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                  >
                    {expandAllCharacters ? 'Show Less' : `Show All (${characters.length})`}
                  </button>
                )}
              </div>

              {/* Character Filter / Search Bar (if more than 6 characters) */}
              {characters.length > 6 && (
                <div className="relative pt-0.5">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder={`Filter ${characters.length} characters...`}
                    value={charSearch}
                    onChange={(e) => setCharSearch(e.target.value)}
                    className="w-full pl-8 pr-7 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  {charSearch && (
                    <button
                      type="button"
                      onClick={() => setCharSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}

              {/* Character Badges List */}
              <div className={`flex flex-wrap gap-1.5 pt-1 ${!expandAllCharacters && characters.length > 8 ? 'max-h-48 overflow-y-auto pr-1' : ''}`}>
                {characters.length === 0 ? (
                  <span className="text-xs text-slate-400 dark:text-slate-500 italic">No character appearances tracked for this issue yet.</span>
                ) : filteredCharacters.length === 0 ? (
                  <span className="text-xs text-slate-400 dark:text-slate-500 italic">No characters matching "{charSearch}".</span>
                ) : (
                  filteredCharacters.map((char, idx) => (
                    <div
                      key={char.id || `${char.characterName}-${idx}`}
                      className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs px-2.5 py-1 rounded-lg font-medium"
                    >
                      <span className="font-bold text-slate-900 dark:text-slate-100">{char.characterName}</span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded uppercase tracking-wider ${
                        char.appearanceType?.toLowerCase().includes('main')
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : char.appearanceType?.toLowerCase().includes('cameo')
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                      }`}>
                        {char.appearanceType || 'Supporting'}
                      </span>
                      {isEditing && !isMasterLocked && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCharacter(char)}
                          className="text-slate-400 hover:text-rose-600 ml-1 font-bold cursor-pointer"
                          title="Remove character"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Add New Character in Edit Mode */}
              {isEditing && !isMasterLocked && (
                <div className="flex flex-wrap items-center gap-2 pt-2 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 p-2.5 rounded-xl">
                  <input
                    type="text"
                    placeholder="Character Name (e.g., Venom, Mary Jane)"
                    value={newCharName}
                    onChange={(e) => setNewCharName(e.target.value)}
                    className="flex-1 min-w-[140px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                  />
                  <select
                    value={newCharType}
                    onChange={(e) => setNewCharType(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 font-medium"
                  >
                    <option value="Main">Main Character</option>
                    <option value="Supporting">Supporting</option>
                    <option value="Cameo">Cameo</option>
                    <option value="Cover Only">Cover Only</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddCharacter}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Character</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          )}

          {/* Issue Summary / Notes (Overview tab or Edit Mode) */}
          {isEditing ? (
            <div>
              <label
                htmlFor="comic-detail-notes-textarea"
                className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1"
              >
                Issue Notes & Summary
              </label>
              <textarea
                id="comic-detail-notes-textarea"
                data-testid="edit-notes-textarea"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add synopsis, key appearance notes, grading remarks, or purchase details..."
                className="w-full text-xs text-slate-700 dark:text-slate-200 leading-relaxed bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-3 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          ) : (
            activeDossierTab === 'overview' && comic.notes && (
              <div>
                <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Issue Notes & Summary</h4>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-3 rounded-xl">
                  {comic.notes}
                </p>
              </div>
            )
          )}

          {/* Dedicated Market & Grading ROI Banner (Market tab in View Mode) */}
          {!isEditing && activeDossierTab === 'market' && (() => {
            const pPrice = comic.purchasePrice != null && !Number.isNaN(Number(comic.purchasePrice)) ? Number(comic.purchasePrice) : null;
            const eVal = comic.estimatedValue != null && !Number.isNaN(Number(comic.estimatedValue)) ? Number(comic.estimatedValue) : null;
            const gain = pPrice !== null && eVal !== null ? eVal - pPrice : null;
            const roiPct = pPrice !== null && pPrice > 0 && gain !== null ? (gain / pPrice) * 100 : null;
            const gradeBadge = getSlabNumericGradeLabel(comic.condition, comic.tags, comic.notes);
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Market Estimate</div>
                  <div className="text-xl font-black text-emerald-800 dark:text-emerald-300 mt-1">
                    {eVal !== null ? `$${eVal.toFixed(2)}` : 'Unvalued'}
                  </div>
                  <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                    {valueSource ? `Source: ${valueSource}` : 'Click Refresh below to fetch comps'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Condition & Grade</div>
                  <div className="text-xl font-black text-amber-800 dark:text-amber-300 mt-1">
                    {gradeBadge ? `${gradeBadge.grade} ${gradeBadge.code}` : (comic.condition || 'Near Mint')}
                  </div>
                  <div className="text-[10px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">
                    {comic.condition || 'Near Mint'} • {comic.format || 'Single Issue'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/70">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">Collector ROI</div>
                  <div className="text-xl font-black text-indigo-800 dark:text-indigo-300 mt-1">
                    {gain !== null ? `${gain >= 0 ? '+' : '-'}$${Math.abs(gain).toFixed(2)}` : 'N/A'}
                  </div>
                  <div className="text-[10px] text-indigo-700/80 dark:text-indigo-400/80 mt-0.5">
                    {roiPct !== null ? `${roiPct >= 0 ? '+' : ''}${roiPct.toFixed(0)}% vs. $${pPrice!.toFixed(2)} paid` : 'Add purchase price to track ROI'}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Metadata Grid (Overview tab, Market tab, or Edit Mode) */}
          {(isEditing || activeDossierTab === 'overview' || activeDossierTab === 'market') && (
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
            {isEditing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-[0.95fr_1.05fr_0.7fr_0.9fr_2.05fr] gap-2.5 items-start">
                <div>
                  <label className="text-slate-600 dark:text-slate-400 block text-[10px] font-bold leading-tight mb-1 whitespace-nowrap">
                    Condition
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => handleConditionChange(e.target.value as ComicCondition)}
                    className="w-full h-[30px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                  >
                    {COMIC_CONDITIONS.map((cnd) => (
                      <option key={cnd} value={cnd}>
                        {cnd}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-400 block text-[10px] font-bold leading-tight mb-1 whitespace-nowrap">
                    Format
                  </label>
                  <select
                    disabled={isMasterLocked}
                    value={format}
                    onChange={(e) => handleFormatChange(e.target.value as ComicFormat)}
                    className="w-full h-[30px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {COMIC_FORMATS.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                    {format === 'Hardcover' && (
                      <option value="Hardcover">Hardcover</option>
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="comic-detail-copies-owned"
                    className="text-slate-600 dark:text-slate-400 block text-[10px] font-bold leading-tight mb-1 whitespace-nowrap"
                  >
                    Copies Owned
                  </label>
                  <input
                    id="comic-detail-copies-owned"
                    type="number"
                    min={0}
                    value={copiesOwned}
                    onChange={(e) => setCopiesOwned(readSanitizedNumericInput(e))}
                    onBlur={() =>
                      setCopiesOwned((prev) =>
                        String(readingStatus === 'Wishlist' ? 0 : Math.max(1, Math.floor(Number(prev) || 1)))
                      )
                    }
                    className="w-full h-[30px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 font-bold"
                  />
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-400 block text-[10px] font-bold leading-tight mb-1 whitespace-nowrap">
                    Purchase Price
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-2 flex items-center text-slate-400 text-xs pointer-events-none font-bold">
                      $
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(readSanitizedNumericInput(e))}
                      className="w-full h-[30px] pl-5 pr-2 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-100 font-bold"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 md:col-span-1">
                  <label className="text-slate-600 dark:text-slate-400 block text-[10px] font-bold leading-tight mb-1 whitespace-nowrap">
                    Est. Value
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <span className="absolute inset-y-0 left-0 pl-2 flex items-center text-emerald-600 dark:text-emerald-400 text-xs pointer-events-none font-bold">
                        $
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={estimatedValue}
                        onChange={(e) => {
                          setEstimatedValue(readSanitizedNumericInput(e));
                          setValueSource('Manual');
                        }}
                        className="w-full h-[30px] pl-5 pr-2 py-1 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800/80 rounded-lg text-xs text-emerald-700 dark:text-emerald-400 font-bold"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLookupMarketValue(false)}
                      disabled={isLookingUpValue}
                      title="Lookup condition-adjusted market value (PriceCharting / eBay)"
                      aria-label="Lookup Value"
                      className="h-[30px] px-2 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 hover:bg-emerald-200 dark:hover:bg-emerald-900 border border-emerald-300/60 dark:border-emerald-800/80 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 shrink-0 ${isLookingUpValue ? 'animate-spin' : ''}`} />
                      <span>Lookup</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleLockValue}
                      title={
                        lockEstimatedValue
                          ? 'Value Locked (Protected from periodic batch updates)'
                          : 'Lock Value to protect from periodic batch updates'
                      }
                      aria-label={lockEstimatedValue ? 'Unlock Value' : 'Lock Value'}
                      className={`h-[30px] w-[30px] rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        lockEstimatedValue
                          ? 'bg-amber-100 dark:bg-amber-950/70 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                      }`}
                    >
                      {lockEstimatedValue ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-[0.95fr_1.05fr_0.7fr_0.9fr_2.05fr] gap-2.5 text-xs items-start">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] leading-tight mb-1 whitespace-nowrap">Condition</span>
                  <div className="min-h-[22px] flex items-center">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{comic.condition || 'Near Mint'}</span>
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] leading-tight mb-1 whitespace-nowrap">Format</span>
                  <div className="min-h-[22px] flex items-center">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{comic.format || 'Single Issue'}</span>
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] leading-tight mb-1 whitespace-nowrap">Copies Owned</span>
                  <div className="min-h-[22px] flex items-center">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {comic.readingStatus === 'Wishlist' ? '0 (Wishlist)' : (comic.copiesOwned ?? 1)}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] leading-tight mb-1 whitespace-nowrap">Purchase Price</span>
                  <div className="min-h-[22px] flex items-center">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {comic.purchasePrice != null && !Number.isNaN(Number(comic.purchasePrice))
                        ? `$${Number(comic.purchasePrice).toFixed(2)}`
                        : 'N/A'}
                    </span>
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] leading-tight mb-1 whitespace-nowrap">Est. Value</span>
                  <div className="min-h-[22px] flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {comic.estimatedValue != null && !Number.isNaN(Number(comic.estimatedValue))
                        ? `$${Number(comic.estimatedValue).toFixed(2)}`
                        : 'N/A'}
                    </span>
                    {comic.previousEstimatedValue != null &&
                      comic.estimatedValue != null &&
                      !Number.isNaN(Number(comic.previousEstimatedValue)) &&
                      !Number.isNaN(Number(comic.estimatedValue)) &&
                      Math.abs(Number(comic.estimatedValue) - Number(comic.previousEstimatedValue)) >= 0.01 && (
                        <span
                          className={`text-[10px] font-bold px-1 py-0.2 rounded ${
                            Number(comic.estimatedValue) > Number(comic.previousEstimatedValue)
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          }`}
                          title={`Previous value: $${Number(comic.previousEstimatedValue).toFixed(2)}`}
                        >
                          {Number(comic.estimatedValue) > Number(comic.previousEstimatedValue) ? '▲ +' : '▼ -'}$
                          {Math.abs(Number(comic.estimatedValue) - Number(comic.previousEstimatedValue)).toFixed(2)}
                        </span>
                      )}
                    <button
                      type="button"
                      onClick={() => handleLookupMarketValue(true)}
                      disabled={isLookingUpValue || lockEstimatedValue}
                      title={
                        lockEstimatedValue
                          ? 'Value is locked. Unlock to refresh market value.'
                          : 'Refresh Market Value now'
                      }
                      aria-label="Lookup Value"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 hover:bg-emerald-200 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className={`w-2.5 h-2.5 ${isLookingUpValue ? 'animate-spin' : ''}`} />
                      <span>{isLookingUpValue ? '...' : 'Refresh'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleLockValue}
                      title={
                        lockEstimatedValue
                          ? 'Value Locked (Protected from periodic batch updates)'
                          : 'Lock Value to protect from periodic batch updates'
                      }
                      aria-label={lockEstimatedValue ? 'Unlock Value' : 'Lock Value'}
                      className={`p-0.5 rounded border transition-colors cursor-pointer ${
                        lockEstimatedValue
                          ? 'bg-amber-100 dark:bg-amber-950/70 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      {lockEstimatedValue ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Valuation Provenance & Condition Breakdown Footer */}
            {(valueSource || lastValuationQuote || (previousEstimatedValue != null && !isNaN(previousEstimatedValue)) || lockEstimatedValue) && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  {lockEstimatedValue && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[10px]">
                      <Lock className="w-2.5 h-2.5" />
                      Value Locked
                    </span>
                  )}
                  {(lastValuationQuote?.source || valueSource) && (
                    <span className="inline-flex items-center gap-1">
                      <span>Source:</span>
                      {lastValuationQuote?.sourceUrl ? (
                        <a
                          href={lastValuationQuote.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>{lastValuationQuote.source}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ) : (
                        <strong className="text-slate-700 dark:text-slate-300">{valueSource}</strong>
                      )}
                    </span>
                  )}
                  {lastValuationQuote && (
                    <span className="text-[10px] bg-slate-200/70 dark:bg-slate-700/70 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300">
                      {lastValuationQuote.isGradedApplied
                        ? `Graded Tier Applied (${lastValuationQuote.conditionApplied})`
                        : `Raw NM Base $${lastValuationQuote.baseNearMintValue.toFixed(2)} × ${Math.round(
                            lastValuationQuote.conditionMultiplier * 100
                          )}% (${lastValuationQuote.conditionApplied})`}
                    </span>
                  )}
                  {valueUpdatedAt && (
                    <span className="text-[10px]">
                      Updated {new Date(valueUpdatedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {previousEstimatedValue != null &&
                  !isNaN(previousEstimatedValue) &&
                  Number(estimatedValue || comic.estimatedValue || 0) !== previousEstimatedValue && (
                    <button
                      type="button"
                      onClick={handleRevertPreviousValue}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                      title={`Revert to previous value ($${previousEstimatedValue.toFixed(2)})`}
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Revert to ${previousEstimatedValue.toFixed(2)}</span>
                    </button>
                  )}
              </div>
            )}
          </div>
          )}

          {/* Cover Art Studio Tab (View Mode) */}
          {!isEditing && activeDossierTab === 'art' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Front Cover</span>
                    <div className="flex items-center gap-2.5">
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => handleUploadFileToCloud('front', 'master')}
                          className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Compress & publish a front cover image to Firebase Storage Master Catalog"
                        >
                          <Cloud className="w-3 h-3" />
                          <span>Publish Master</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCropperTargetField('front')}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Crop className="w-3 h-3" />
                        <span>Scan / Crop</span>
                      </button>
                    </div>
                  </div>
                  <div className="aspect-[2/3] max-h-72 mx-auto rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900/20 shadow-md">
                    <img
                      src={getComicCoverUrl(coverImage || comic.coverImage)}
                      alt={comic.title}
                      onError={handleImageError}
                      referrerPolicy="no-referrer"
                      onClick={() => {
                        if (!isPlaceholderCover) setShowFullArtModal(true);
                      }}
                      className={`w-full h-full object-contain ${!isPlaceholderCover ? 'cursor-pointer' : ''}`}
                    />
                  </div>
                  {!isPlaceholderCover && (
                    <button
                      type="button"
                      onClick={() => setShowFullArtModal(true)}
                      className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-indigo-600 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Inspect Front Cover Up Close</span>
                    </button>
                  )}
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Full Wraparound Art</span>
                    </span>
                    <div className="flex items-center gap-2.5">
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => handleUploadFileToCloud('full', 'master')}
                          className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Compress & publish a full wraparound / back cover image to Firebase Storage Master Catalog"
                        >
                          <Cloud className="w-3 h-3" />
                          <span>Publish Master</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCropperTargetField('full')}
                        className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Crop className="w-3 h-3" />
                        <span>Scan / Crop</span>
                      </button>
                    </div>
                  </div>
                  {(coverImageFull || comic.coverImageFull) ? (
                    <div className="space-y-2">
                      <div className="aspect-[4/3] max-h-60 mx-auto rounded-xl overflow-hidden border border-purple-200 dark:border-purple-800 bg-black/50 shadow-md">
                        <img
                          src={formatDriveImageUrl(coverImageFull || comic.coverImageFull!)}
                          alt={`${comic.title} full art`}
                          onError={handleImageError}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain cursor-pointer"
                          onClick={() => setShowFullArtModal(true)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowFullArtModal(true)}
                        className="w-full py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Open Full-Screen Art Showcase</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-[160px] flex flex-col items-center justify-center text-center p-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-400 gap-2">
                      <ImageIcon className="w-6 h-6 opacity-50" />
                      <span>No wraparound spread saved yet.</span>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => handleUploadFileToCloud('full', 'master')}
                          className="mt-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Compress & publish a full wraparound / back cover image to Firebase Storage Master Catalog"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>Publish Master Full / Back WebP</span>
                        </button>
                      )}
                      {!isAdmin && isVip && (
                        <button
                          type="button"
                          disabled={isUploadingCover}
                          onClick={() => handleUploadFileToCloud('full', 'proposal')}
                          className="mt-1 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Propose a full wraparound / back cover upgrade to the shared Master Catalog (Community Voting)"
                        >
                          <Vote className="w-3.5 h-3.5" />
                          <span>Propose Master Full / Back</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tags Section (Overview tab or Edit Mode) */}
          {(isEditing || activeDossierTab === 'overview') && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-indigo-500" />
                <span>Tags {isEditing && `(${tags.length})`}</span>
              </span>
            </div>

            {isEditing ? (
              <div className="space-y-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-3 rounded-xl">
                <div className="flex items-center gap-2 flex-wrap">
                  {tags.map((t, idx) => (
                    <span
                      key={t + idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 text-xs border border-indigo-200 dark:border-indigo-800 font-semibold"
                    >
                      <span>#{t}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(idx)}
                        className="text-indigo-400 hover:text-red-500 dark:hover:text-red-400 cursor-pointer"
                        title={`Remove #${t}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}

                  <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Type tag and press Enter..."
                      className="w-full px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddTag()}
                      disabled={!newTagInput.trim()}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {suggestedTags.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-[10px] text-slate-400">Suggestions:</span>
                    {suggestedTags.slice(0, 8).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleAddTag(st)}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 cursor-pointer text-[11px]"
                      >
                        +{st}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              (comic.tags || []).length > 0 ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(comic.tags || []).map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] border border-slate-200 dark:border-slate-700 font-medium"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 dark:text-slate-500 italic">No tags assigned.</p>
              )
            )}
          </div>
          )}

        </div>
        {/* End of Modal Main Content */}

        </div>
        {/* End of Scrollable Content Body */}

        {/* Sticky Bottom Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs shrink-0 flex items-center justify-between z-10">
          <button
            type="button"
            onClick={() => {
              if (confirm(`Remove "${comic.title} #${comic.issueNumber}" from archive?`)) {
                onDeleteComic(comic.id);
                onClose();
              }
            }}
            className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 flex items-center gap-1.5 font-semibold cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Comic</span>
          </button>

          <div className="flex items-center gap-2">
            {isEditing ? (
              <>
                <button
                  type="button"
                  onClick={handleCancelEdits}
                  className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveQuickEdits}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              </>
            ) : (
              <>
                {comic.readingStatus === 'Wishlist' ? (
                  <button
                    type="button"
                    data-testid="detail-quick-mark-owned-btn"
                    onClick={() => {
                      const nextBoxId = comic.currentBoxId < 0 ? 0 : comic.currentBoxId;
                      onUpdateComic({
                        ...comic,
                        readingStatus: 'Unread',
                        copiesOwned: comic.copiesOwned && comic.copiesOwned > 0 ? comic.copiesOwned : 1,
                        currentBoxId: nextBoxId,
                        proposedBoxId: nextBoxId,
                      });
                    }}
                    className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                    title="Move this wishlisted issue into your owned collection"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark Owned</span>
                  </button>
                ) : comic.readingStatus !== 'Read' ? (
                  <button
                    type="button"
                    data-testid="detail-quick-mark-read-btn"
                    onClick={() => {
                      onUpdateComic({
                        ...comic,
                        readingStatus: 'Read',
                        lastReadDate: new Date().toISOString().split('T')[0],
                      });
                    }}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                    title="Mark this comic as Read"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Mark Read</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Values</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleModalClose}
              className="px-4 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold rounded-lg text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

      </div>

      {/* Perspective Cover Scanner & Cropper Modal Overlay for Existing Comic */}
      {cropperTargetField !== null && (
        <div
          {...cropperBackdropClose}
          className="fixed inset-0 z-60 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-2xl 2xl:max-w-4xl rounded-2xl shadow-2xl overflow-hidden my-auto text-slate-900 dark:text-slate-100">
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
                  <Crop className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    Scan / Perspective-Crop Cover Image
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {comic.title} #{comic.issueNumber}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Target Slot Switcher: Front Cover vs Full Wraparound Spread */}
                <div className="flex items-center gap-1 bg-slate-200/80 dark:bg-slate-900 p-0.5 rounded-lg text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setCropperTargetField('front')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      cropperTargetField === 'front'
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Front Cover
                  </button>
                  <button
                    type="button"
                    onClick={() => setCropperTargetField('full')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                      cropperTargetField === 'full'
                        ? 'bg-purple-600 text-white'
                        : 'text-purple-700 dark:text-purple-300 hover:text-purple-900'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Full Spread</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setCropperTargetField(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 max-h-[80vh] overflow-y-auto scrollbar-thin">
              <React.Suspense fallback={<div className="p-12 text-center text-slate-400">Loading scanner...</div>}>
                <CoverScannerCropper
                  key={cropperTargetField}
                  enableOcr={false}
                  defaultPreset={cropperTargetField === 'full' ? 'wraparound' : 'standard'}
                  initialImageUrl={
                    cropperTargetField === 'full'
                      ? coverImageFull || comic.coverImageFull
                      : coverImage || comic.coverImage
                  }
                  comicTitle={title || comic.title}
                  comicIssueNumber={issueNumber || comic.issueNumber}
                  existingComics={allComics}
                  seriesTotals={seriesTotals}
                  applyButtonLabel={
                    cropperTargetField === 'full'
                      ? 'Save Cropped Full Spread'
                      : 'Save Cropped Front Cover'
                  }
                  onCancel={() => setCropperTargetField(null)}
                  onSelectOcrCandidate={(field, val) => {
                    if (field === 'title') setTitle(val);
                    else if (field === 'issueNumber') setIssueNumber(val);
                  }}
                  onApplyImage={(croppedDataUrl) => {
                    if (cropperTargetField === 'full') {
                      setCoverImageFull(croppedDataUrl);
                      setHeroViewMode('full');
                      onUpdateComic({
                        ...comic,
                        coverImageFull: croppedDataUrl,
                        coverImageFullOverride: croppedDataUrl,
                      });
                    } else {
                      setCoverImage(croppedDataUrl);
                      setHeroViewMode('front');
                      onUpdateComic({
                        ...comic,
                        coverImage: croppedDataUrl,
                        coverImageOverride: croppedDataUrl,
                      });
                    }
                    setCropperTargetField(null);
                  }}
                />
              </React.Suspense>
            </div>
          </div>
        </div>
      )}

      {/* Full Art Showcase Modal */}
      {showFullArtModal && (
        <FullArtShowcaseModal
          isOpen={showFullArtModal}
          onClose={() => setShowFullArtModal(false)}
          comic={{
            ...comic,
            coverImage: coverImage || comic.coverImage,
            coverImageFull: coverImageFull || comic.coverImageFull || undefined,
          }}
          allComics={allComics}
          initialViewMode={hasFullCover ? 'full' : 'front'}
        />
      )}
    </div>
  );
};

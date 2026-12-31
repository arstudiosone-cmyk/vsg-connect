import { useState, type FormEvent } from 'react';
import { Save, X } from 'lucide-react';
import type {
  AdvertisementItem,
  ApprovalStatus,
  BusinessListing,
  CategoryItem,
  CommunityEvent,
  GallerySubmission,
  IslandPlace,
  ModerationStatus,
  NewsArticle,
  PlaceCategory,
  ReviewSubmission,
} from '../types/vsg';
import { GOIDHOO_COORDS } from '../data/goidhooAuthentic';
import { Button, FieldInput, FieldSelect, FieldTextarea, GlassCard } from './ui/GlassPrimitives';

export function BusinessEditorModal({
  business,
  categories,
  canApprove,
  canManageFeatured,
  onClose,
  onSave,
}: {
  business: BusinessListing;
  categories: CategoryItem[];
  canApprove: boolean;
  canManageFeatured: boolean;
  onClose: () => void;
  onSave: (updates: Partial<Omit<BusinessListing, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
}) {
  const [nameEn, setNameEn] = useState(business.nameEn);
  const [nameDv, setNameDv] = useState(business.nameDv ?? '');
  const [categorySlug, setCategorySlug] = useState(business.categorySlug);
  const [taglineEn, setTaglineEn] = useState(business.taglineEn ?? '');
  const [taglineDv, setTaglineDv] = useState(business.taglineDv ?? '');
  const [descriptionEn, setDescriptionEn] = useState(business.descriptionEn);
  const [descriptionDv, setDescriptionDv] = useState(business.descriptionDv ?? '');
  const [phone, setPhone] = useState(business.phone ?? '');
  const [whatsapp, setWhatsapp] = useState(business.whatsapp ?? '');
  const [email, setEmail] = useState(business.email ?? '');
  const [addressEn, setAddressEn] = useState(business.addressEn ?? '');
  const [openingHours, setOpeningHours] = useState(business.openingHours ?? '');
  const [latitude, setLatitude] = useState(String(business.latitude || GOIDHOO_COORDS.lat));
  const [longitude, setLongitude] = useState(String(business.longitude || GOIDHOO_COORDS.lng));
  const [coverImageUrl, setCoverImageUrl] = useState(business.coverImageUrl ?? '');
  const [logoUrl, setLogoUrl] = useState(business.logoUrl ?? '');
  const [productsCsv, setProductsCsv] = useState((business.productsServices ?? []).join(', '));
  const [accommodationDetails, setAccommodationDetails] = useState(business.accommodationDetails ?? '');
  const [status, setStatus] = useState<ApprovalStatus>(business.status);
  const [isFeatured, setIsFeatured] = useState(business.isFeatured);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        nameEn,
        nameDv,
        categorySlug,
        taglineEn,
        taglineDv,
        descriptionEn,
        descriptionDv,
        phone,
        whatsapp,
        email,
        addressEn,
        openingHours,
        latitude: Number(latitude) || GOIDHOO_COORDS.lat,
        longitude: Number(longitude) || GOIDHOO_COORDS.lng,
        coverImageUrl,
        logoUrl,
        productsServices: productsCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        accommodationDetails,
        status: canApprove ? status : business.status,
        isFeatured: canManageFeatured ? isFeatured : business.isFeatured,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-3xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit Business: {business.nameEn}</h3>
          <Button size="sm" variant="ghost" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Business Name (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={nameDv} onChange={(e) => setNameDv(e.target.value)} placeholder="ނަން (ދިވެހި)" />
          <FieldSelect value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{c.nameEn}</option>
            ))}
          </FieldSelect>
          <FieldInput value={openingHours} onChange={(e) => setOpeningHours(e.target.value)} placeholder="Opening Hours (e.g. 08:00 - 22:00)" />
          <FieldInput value={taglineEn} onChange={(e) => setTaglineEn(e.target.value)} placeholder="Tagline (EN)" />
          <FieldInput dir="rtl" lang="dv" value={taglineDv} onChange={(e) => setTaglineDv(e.target.value)} placeholder="ޓެގްލައިން (ދިވެހި)" />
          <FieldTextarea rows={3} value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} placeholder="Description (EN)" required className="sm:col-span-2" />
          <FieldTextarea dir="rtl" lang="dv" rows={2} value={descriptionDv} onChange={(e) => setDescriptionDv(e.target.value)} placeholder="ތަފްޞީލް (ދިވެހި)" className="sm:col-span-2" />
          <FieldInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" />
          <FieldInput value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="WhatsApp" />
          <FieldInput value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Contact Email" />
          <FieldInput value={addressEn} onChange={(e) => setAddressEn(e.target.value)} placeholder="Address / Magu" />
          <FieldInput value={latitude} onChange={(e) => setLatitude(e.target.value)} placeholder="Latitude" />
          <FieldInput value={longitude} onChange={(e) => setLongitude(e.target.value)} placeholder="Longitude" />
          <FieldInput value={coverImageUrl} onChange={(e) => setCoverImageUrl(e.target.value)} placeholder="Cover Image URL" />
          <FieldInput value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="Logo URL" />
          <FieldInput value={productsCsv} onChange={(e) => setProductsCsv(e.target.value)} placeholder="Products / Services (comma-separated)" className="sm:col-span-2" />
          <FieldTextarea rows={2} value={accommodationDetails} onChange={(e) => setAccommodationDetails(e.target.value)} placeholder="Guesthouse / Accommodation Details (optional)" className="sm:col-span-2" />

          {canApprove && (
            <FieldSelect value={status} onChange={(e) => setStatus(e.target.value as ApprovalStatus)}>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="suspended">Suspended</option>
              <option value="rejected">Rejected</option>
            </FieldSelect>
          )}
          {canManageFeatured && (
            <label className="inline-flex items-center gap-2 text-sm px-2 cursor-pointer">
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
              Featured Business Listing
            </label>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Business Changes'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function NewsEditorModal({
  item,
  canPublish,
  onClose,
  onSave,
}: {
  item: NewsArticle;
  canPublish: boolean;
  onClose: () => void;
  onSave: (next: Omit<NewsArticle, 'id' | 'createdAt' | 'updatedAt'> & { id: string }) => Promise<void>;
}) {
  const [titleEn, setTitleEn] = useState(item.titleEn);
  const [titleDv, setTitleDv] = useState(item.titleDv ?? '');
  const [summaryEn, setSummaryEn] = useState(item.summaryEn ?? '');
  const [summaryDv, setSummaryDv] = useState(item.summaryDv ?? '');
  const [bodyEn, setBodyEn] = useState(item.bodyEn);
  const [bodyDv, setBodyDv] = useState(item.bodyDv ?? '');
  const [kind, setKind] = useState<'news' | 'announcement'>(item.kind);
  const [priority, setPriority] = useState<'normal' | 'important'>(item.priority);
  const [imageUrl, setImageUrl] = useState(item.imageUrl ?? '');
  const [imageCredit, setImageCredit] = useState(item.imageCredit ?? '');
  const [isPublished, setIsPublished] = useState(item.isPublished);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: item.id,
        titleEn,
        titleDv,
        summaryEn,
        summaryDv,
        bodyEn,
        bodyDv,
        kind,
        priority,
        imageUrl,
        imageCredit,
        isPublished: canPublish ? isPublished : item.isPublished,
        authorUid: item.authorUid,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-3xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit News / Announcement</h3>
          <Button size="sm" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput value={titleEn} onChange={(e) => setTitleEn(e.target.value)} placeholder="Title (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={titleDv} onChange={(e) => setTitleDv(e.target.value)} placeholder="ސުރުޚީ (ދިވެހި)" />
          <FieldSelect value={kind} onChange={(e) => setKind(e.target.value as 'news' | 'announcement')}>
            <option value="news">News</option>
            <option value="announcement">Announcement</option>
          </FieldSelect>
          <FieldSelect value={priority} onChange={(e) => setPriority(e.target.value as 'normal' | 'important')}>
            <option value="normal">Normal Priority</option>
            <option value="important">Important Alert Banner</option>
          </FieldSelect>
          <FieldInput value={summaryEn} onChange={(e) => setSummaryEn(e.target.value)} placeholder="Summary (EN)" />
          <FieldInput dir="rtl" lang="dv" value={summaryDv} onChange={(e) => setSummaryDv(e.target.value)} placeholder="ޚުލާޞާ (ދިވެހި)" />
          <FieldInput value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Image URL (optional)" />
          <FieldInput value={imageCredit} onChange={(e) => setImageCredit(e.target.value)} placeholder="Photo Credit (optional)" />
          <FieldTextarea rows={4} value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} placeholder="Body (EN)" required className="sm:col-span-2" />
          <FieldTextarea dir="rtl" lang="dv" rows={3} value={bodyDv} onChange={(e) => setBodyDv(e.target.value)} placeholder="ތަފްޞީލް (ދިވެހި)" className="sm:col-span-2" />
          {canPublish && (
            <label className="inline-flex items-center gap-2 text-sm sm:col-span-2 cursor-pointer">
              <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
              Published on Public Website
            </label>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Article'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function EventEditorModal({
  item,
  canPublish,
  onClose,
  onSave,
}: {
  item: CommunityEvent;
  canPublish: boolean;
  onClose: () => void;
  onSave: (next: CommunityEvent) => Promise<void>;
}) {
  const [titleEn, setTitleEn] = useState(item.titleEn);
  const [titleDv, setTitleDv] = useState(item.titleDv ?? '');
  const [locationEn, setLocationEn] = useState(item.locationEn);
  const [locationDv, setLocationDv] = useState(item.locationDv ?? '');
  const [eventDate, setEventDate] = useState(item.eventDate);
  const [startTime, setStartTime] = useState(item.startTime ?? '');
  const [category, setCategory] = useState(item.category ?? 'Community');
  const [descriptionEn, setDescriptionEn] = useState(item.descriptionEn ?? '');
  const [descriptionDv, setDescriptionDv] = useState(item.descriptionDv ?? '');
  const [isPublished, setIsPublished] = useState(item.isPublished);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: item.id,
        titleEn,
        titleDv,
        locationEn,
        locationDv,
        eventDate,
        startTime,
        category,
        descriptionEn,
        descriptionDv,
        isPublished: canPublish ? isPublished : item.isPublished,
        authorUid: item.authorUid,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-2xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit Community Event</h3>
          <Button size="sm" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput value={titleEn} onChange={(e) => setTitleEn(e.target.value)} placeholder="Event Title (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={titleDv} onChange={(e) => setTitleDv(e.target.value)} placeholder="ހަރަކާތުގެ ނަން (ދިވެހި)" />
          <FieldInput value={locationEn} onChange={(e) => setLocationEn(e.target.value)} placeholder="Location (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={locationDv} onChange={(e) => setLocationDv(e.target.value)} placeholder="ތަން (ދިވެހި)" />
          <FieldInput type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} required />
          <FieldInput value={startTime} onChange={(e) => setStartTime(e.target.value)} placeholder="Start Time" />
          <FieldInput value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="sm:col-span-2" />
          <FieldTextarea rows={3} value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} placeholder="Details (EN)" className="sm:col-span-2" />
          <FieldTextarea dir="rtl" lang="dv" rows={2} value={descriptionDv} onChange={(e) => setDescriptionDv(e.target.value)} placeholder="ތަފްޞީލް (ދިވެހި)" className="sm:col-span-2" />
          {canPublish && (
            <label className="inline-flex items-center gap-2 text-sm sm:col-span-2 cursor-pointer">
              <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
              Published on Public Website
            </label>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Event'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function GalleryEditorModal({
  item,
  canApprove,
  onClose,
  onSave,
}: {
  item: GallerySubmission;
  canApprove: boolean;
  onClose: () => void;
  onSave: (next: {
    id: string;
    authorUid: string;
    authorName: string;
    titleEn: string;
    titleDv?: string;
    captionEn?: string;
    captionDv?: string;
    category: 'scenery' | 'culture' | 'food' | 'activities';
    mediaType: 'photo' | 'video';
    mediaUrl: string;
    status: ModerationStatus;
  }) => Promise<void>;
}) {
  const [titleEn, setTitleEn] = useState(item.titleEn);
  const [titleDv, setTitleDv] = useState(item.titleDv ?? '');
  const [captionEn, setCaptionEn] = useState(item.captionEn ?? '');
  const [category, setCategory] = useState(item.category);
  const [mediaType, setMediaType] = useState(item.mediaType);
  const [mediaUrl, setMediaUrl] = useState(item.mediaUrl);
  const [status, setStatus] = useState<ModerationStatus>(item.status);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: item.id,
        authorUid: item.authorUid,
        authorName: item.authorName,
        titleEn,
        titleDv,
        captionEn,
        category,
        mediaType,
        mediaUrl,
        status: canApprove ? status : item.status,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit Gallery Submission</h3>
          <Button size="sm" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput value={titleEn} onChange={(e) => setTitleEn(e.target.value)} placeholder="Title (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={titleDv} onChange={(e) => setTitleDv(e.target.value)} placeholder="ސުރުޚީ (ދިވެހި)" />
          <FieldSelect value={category} onChange={(e) => setCategory(e.target.value as GallerySubmission['category'])}>
            <option value="scenery">Scenery</option>
            <option value="culture">Culture</option>
            <option value="food">Food & Produce</option>
            <option value="activities">Activities</option>
          </FieldSelect>
          <FieldSelect value={mediaType} onChange={(e) => setMediaType(e.target.value as 'photo' | 'video')}>
            <option value="photo">Photo</option>
            <option value="video">Video</option>
          </FieldSelect>
          <FieldInput value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="Media URL" required className="sm:col-span-2" />
          <FieldTextarea rows={2} value={captionEn} onChange={(e) => setCaptionEn(e.target.value)} placeholder="Caption / Credit" className="sm:col-span-2" />
          {canApprove && (
            <FieldSelect value={status} onChange={(e) => setStatus(e.target.value as ModerationStatus)} className="sm:col-span-2">
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </FieldSelect>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Gallery Item'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ReviewEditorModal({
  item,
  canApprove,
  onClose,
  onSave,
}: {
  item: ReviewSubmission;
  canApprove: boolean;
  onClose: () => void;
  onSave: (next: Omit<ReviewSubmission, 'createdAt'>) => Promise<void>;
}) {
  const [targetName, setTargetName] = useState(item.targetName);
  const [rating, setRating] = useState(String(item.rating));
  const [comment, setComment] = useState(item.comment);
  const [status, setStatus] = useState<ModerationStatus>(item.status);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: item.id,
        targetType: item.targetType,
        targetId: item.targetId,
        targetName,
        authorUid: item.authorUid,
        authorName: item.authorName,
        rating: Math.min(5, Math.max(1, Number(rating) || 5)),
        comment,
        status: canApprove ? status : item.status,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit Community Review</h3>
          <Button size="sm" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <FieldInput value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="Target Name" required />
          <FieldSelect value={rating} onChange={(e) => setRating(e.target.value)}>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>{n} / 5 Stars</option>
            ))}
          </FieldSelect>
          <FieldTextarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Review comment..." required />
          {canApprove && (
            <FieldSelect value={status} onChange={(e) => setStatus(e.target.value as ModerationStatus)}>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </FieldSelect>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Review'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PlaceEditorModal({
  place,
  onClose,
  onSave,
}: {
  place: IslandPlace;
  onClose: () => void;
  onSave: (next: IslandPlace) => Promise<void>;
}) {
  const [nameEn, setNameEn] = useState(place.nameEn);
  const [nameDv, setNameDv] = useState(place.nameDv ?? '');
  const [category, setCategory] = useState<PlaceCategory>(place.category);
  const [summaryEn, setSummaryEn] = useState(place.summaryEn);
  const [summaryDv, setSummaryDv] = useState(place.summaryDv ?? '');
  const [historyEn, setHistoryEn] = useState(place.historyEn ?? '');
  const [latitude, setLatitude] = useState(String(place.latitude));
  const [longitude, setLongitude] = useState(String(place.longitude));
  const [imageUrl, setImageUrl] = useState(place.imageUrl ?? '');
  const [imageCredit, setImageCredit] = useState(place.imageCredit ?? '');
  const [isFeatured, setIsFeatured] = useState(place.isFeatured);
  const [sortOrder, setSortOrder] = useState(String(place.sortOrder));
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: place.id,
        nameEn,
        nameDv,
        category,
        summaryEn,
        summaryDv,
        historyEn,
        latitude: Number(latitude) || GOIDHOO_COORDS.lat,
        longitude: Number(longitude) || GOIDHOO_COORDS.lng,
        imageUrl,
        imageCredit,
        isFeatured,
        sortOrder: Number(sortOrder) || 1,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-2xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit Island Landmark: {place.nameEn}</h3>
          <Button size="sm" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Name (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={nameDv} onChange={(e) => setNameDv(e.target.value)} placeholder="ނަން (ދިވެހި)" />
          <FieldSelect value={category} onChange={(e) => setCategory(e.target.value as PlaceCategory)}>
            <option value="nature">Nature / Beach / Reef</option>
            <option value="agriculture">Agriculture</option>
            <option value="civic">Civic</option>
            <option value="harbour">Harbour</option>
            <option value="heritage">Heritage</option>
            <option value="education">Education</option>
            <option value="health">Health</option>
          </FieldSelect>
          <FieldInput type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} placeholder="Sort Order" />
          <FieldInput value={latitude} onChange={(e) => setLatitude(e.target.value)} placeholder="Latitude" />
          <FieldInput value={longitude} onChange={(e) => setLongitude(e.target.value)} placeholder="Longitude" />
          <FieldInput value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Image URL" />
          <FieldInput value={imageCredit} onChange={(e) => setImageCredit(e.target.value)} placeholder="Photo Credit" />
          <FieldTextarea rows={2} value={summaryEn} onChange={(e) => setSummaryEn(e.target.value)} placeholder="Summary (EN)" required className="sm:col-span-2" />
          <FieldTextarea dir="rtl" lang="dv" rows={2} value={summaryDv} onChange={(e) => setSummaryDv(e.target.value)} placeholder="ޚުލާޞާ (ދިވެހި)" className="sm:col-span-2" />
          <FieldTextarea rows={3} value={historyEn} onChange={(e) => setHistoryEn(e.target.value)} placeholder="History & Context (EN)" className="sm:col-span-2" />
          <label className="inline-flex items-center gap-2 text-sm sm:col-span-2 cursor-pointer">
            <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
            Featured Landmark
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Landmark'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdEditorModal({
  ad,
  canPublish,
  onClose,
  onSave,
}: {
  ad: AdvertisementItem;
  canPublish: boolean;
  onClose: () => void;
  onSave: (next: AdvertisementItem) => Promise<void>;
}) {
  const [titleEn, setTitleEn] = useState(ad.titleEn);
  const [titleDv, setTitleDv] = useState(ad.titleDv ?? '');
  const [sponsorName, setSponsorName] = useState(ad.sponsorName);
  const [placement, setPlacement] = useState(ad.placement);
  const [imageUrl, setImageUrl] = useState(ad.imageUrl ?? '');
  const [targetUrl, setTargetUrl] = useState(ad.targetUrl ?? '');
  const [isActive, setIsActive] = useState(ad.isActive);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        id: ad.id,
        titleEn,
        titleDv,
        sponsorName,
        placement,
        imageUrl,
        targetUrl,
        isActive: canPublish ? isActive : ad.isActive,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
      <div className="glass-panel-strong liquid-specular w-full max-w-xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/10 pb-3">
          <h3 className="text-lg font-semibold">Edit Advertisement</h3>
          <Button size="sm" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput value={titleEn} onChange={(e) => setTitleEn(e.target.value)} placeholder="Ad Headline (EN)" required />
          <FieldInput dir="rtl" lang="dv" value={titleDv} onChange={(e) => setTitleDv(e.target.value)} placeholder="ސުރުޚީ (ދިވެހި)" />
          <FieldInput value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} placeholder="Sponsor Name" required />
          <FieldSelect value={placement} onChange={(e) => setPlacement(e.target.value as AdvertisementItem['placement'])}>
            <option value="home_banner">Homepage Banner</option>
            <option value="marketplace_top">Marketplace Top</option>
            <option value="sidebar">Sidebar</option>
          </FieldSelect>
          <FieldInput value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Image URL" />
          <FieldInput value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="Destination URL" />
          {canPublish && (
            <label className="inline-flex items-center gap-2 text-sm sm:col-span-2 cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Active Advertisement
            </label>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Advertisement'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

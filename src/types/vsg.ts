export type Language = 'en' | 'dv';
export type ThemeMode = 'dark' | 'light';
export type MainSection = 'home' | 'marketplace' | 'gallery' | 'about' | 'profile';
export type PortalView = 'public' | 'business' | 'staff' | 'superadmin';

export type UserRole = 'resident' | 'business_owner' | 'moderator' | 'superadmin';
export type AccountStatus = 'active' | 'suspended';
export type ApprovalStatus = 'pending' | 'approved' | 'suspended' | 'rejected';
export type ModerationStatus = 'pending' | 'approved' | 'rejected';
export type EnquiryStatus = 'new' | 'replied' | 'archived';

export type PermissionLevel =
  | 'view'
  | 'create'
  | 'edit'
  | 'publish'
  | 'approve'
  | 'delete'
  | 'manage';

export type PermissionModule =
  | 'cms'
  | 'news'
  | 'events'
  | 'gallery'
  | 'reviews'
  | 'businesses'
  | 'enquiries'
  | 'places'
  | 'categories'
  | 'ads'
  | 'partners'
  | 'users'
  | 'staff'
  | 'audit';

export type PermissionMatrix = Partial<Record<PermissionModule, PermissionLevel[]>>;

export type BuiltInStaffRoleKey =
  | 'administrator'
  | 'editor'
  | 'news_editor'
  | 'gallery_moderator'
  | 'content_moderator'
  | 'business_manager'
  | 'support_staff';

export interface StaffRoleDefinition {
  id: string;
  key: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: PermissionMatrix;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMembership {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  primaryRoleKey: string;
  primaryRoleName: string;
  roleIds: string[];
  roleNames: string[];
  permissions: PermissionMatrix;
  status: AccountStatus;
  appointedByUid: string;
  appointedByEmail: string;
  appointedAt?: unknown;
  lastActiveAt?: unknown;
  updatedAt?: unknown;
  notes?: string;
}

export type AuditActionType =
  | 'staff_appointed'
  | 'staff_role_changed'
  | 'staff_permissions_changed'
  | 'staff_suspended'
  | 'staff_reactivated'
  | 'staff_removed'
  | 'custom_role_created'
  | 'custom_role_updated'
  | 'custom_role_deleted'
  | 'content_updated';

export interface AuditLogEntry {
  id: string;
  action: AuditActionType;
  actorUid: string;
  actorEmail: string;
  targetUid?: string;
  targetEmail?: string;
  targetName?: string;
  summary: string;
  details?: string;
  createdAt?: unknown;
}

export interface StaffActivityLog {
  id: string;
  staffUid: string;
  staffEmail: string;
  staffName: string;
  module: PermissionModule;
  action: PermissionLevel | 'login' | 'switch_dashboard';
  targetId?: string;
  summary: string;
  createdAt?: unknown;
}

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  phone?: string;
  bio?: string;
  preferredLanguage: Language;
  role: UserRole;
  status: AccountStatus;
  lastActiveAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedBusiness {
  id: string;
  businessId: string;
  businessName: string;
  categorySlug: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CategoryItem {
  id: string;
  slug: string;
  nameEn: string;
  nameDv: string;
  descriptionEn?: string;
  descriptionDv?: string;
  iconName?: string;
  sortOrder: number;
  isActive: boolean;
}

export interface BusinessListing {
  id: string;
  ownerUid: string;
  nameEn: string;
  nameDv?: string;
  categorySlug: string;
  taglineEn?: string;
  taglineDv?: string;
  descriptionEn: string;
  descriptionDv?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  addressEn?: string;
  addressDv?: string;
  latitude: number;
  longitude: number;
  openingHours?: string;
  coverImageUrl?: string;
  logoUrl?: string;
  galleryUrls?: string[];
  productsServices?: string[];
  accommodationDetails?: string;
  status: ApprovalStatus;
  isFeatured: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EnquiryItem {
  id: string;
  businessId: string;
  businessName: string;
  businessOwnerUid: string;
  senderUid: string;
  senderName: string;
  senderContact: string;
  subject: string;
  message: string;
  checkInDate?: string;
  guests?: number;
  status: EnquiryStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PlaceCategory =
  | 'civic'
  | 'nature'
  | 'heritage'
  | 'harbour'
  | 'education'
  | 'health'
  | 'agriculture';

export interface IslandPlace {
  id: string;
  nameEn: string;
  nameDv?: string;
  category: PlaceCategory;
  summaryEn: string;
  summaryDv?: string;
  historyEn?: string;
  historyDv?: string;
  latitude: number;
  longitude: number;
  imageUrl?: string;
  imageCredit?: string;
  isFeatured: boolean;
  sortOrder: number;
}

export interface NewsArticle {
  id: string;
  titleEn: string;
  titleDv?: string;
  summaryEn?: string;
  summaryDv?: string;
  bodyEn: string;
  bodyDv?: string;
  kind: 'news' | 'announcement';
  priority: 'normal' | 'important';
  imageUrl?: string;
  imageCredit?: string;
  isPublished: boolean;
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityEvent {
  id: string;
  titleEn: string;
  titleDv?: string;
  descriptionEn?: string;
  descriptionDv?: string;
  locationEn: string;
  locationDv?: string;
  eventDate: string;
  startTime?: string;
  category?: string;
  isPublished: boolean;
  authorUid: string;
}

export interface GallerySubmission {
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
  createdAt?: unknown;
}

export interface ReviewSubmission {
  id: string;
  targetType: 'business' | 'place';
  targetId: string;
  targetName: string;
  authorUid: string;
  authorName: string;
  rating: number;
  comment: string;
  status: ModerationStatus;
  createdAt?: unknown;
}

export interface AdvertisementItem {
  id: string;
  titleEn: string;
  titleDv?: string;
  sponsorName: string;
  placement: 'home_banner' | 'marketplace_top' | 'sidebar';
  imageUrl?: string;
  targetUrl?: string;
  isActive: boolean;
}

export type PartnerCategory = 'sponsors' | 'partners';
export type PartnerCategoryFilter = 'all' | PartnerCategory;
export type MarqueeDirection = 'rtl' | 'ltr';
export type CarouselSizePreset = 'compact' | 'standard' | 'large' | 'showcase' | 'custom';

export interface PartnerCarouselSizing {
  logoHeightPx: number;
  logoMaxWidthPx: number;
  itemGapPx: number;
  stripPaddingPx: number;
}

export interface SitePartner {
  id: string;
  name: string;
  logo_url: string;
  website_url?: string;
  category: PartnerCategory;
  relationship_label?: string;
  display_order: number;
  is_active: boolean;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface PartnersSectionConfig {
  showSection: boolean;
  titleEn: string;
  titleDv: string;
  categoryFilter: PartnerCategoryFilter;
  speedSeconds: number;
  direction: MarqueeDirection;
  pauseOnHover: boolean;
  logoHeightPx?: number;
  logoMaxWidthPx?: number;
  itemGapPx?: number;
  stripPaddingPx?: number;
  hasUnpublishedDraft?: boolean;
  draftItems?: SitePartner[];
  draftSettings?: {
    showSection: boolean;
    titleEn: string;
    titleDv: string;
    categoryFilter: PartnerCategoryFilter;
    speedSeconds: number;
    direction: MarqueeDirection;
    pauseOnHover: boolean;
    logoHeightPx?: number;
    logoMaxWidthPx?: number;
    itemGapPx?: number;
    stripPaddingPx?: number;
  };
}

export interface AboutFocusItem {
  id: string;
  titleEn: string;
  titleDv?: string;
  descriptionEn: string;
  descriptionDv?: string;
  iconName?: string;
}

export interface AboutTimelineMilestone {
  id: string;
  titleEn: string;
  titleDv?: string;
  dateLabel?: string;
  descriptionEn: string;
  descriptionDv?: string;
  imageUrl?: string;
  imageCredit?: string;
}

export interface AboutContentConfig {
  introEn: string;
  introDv: string;
  historyEn: string;
  historyDv: string;
  tourismEn: string;
  tourismDv: string;
  contactEmail: string;
  councilNoteEn: string;
  councilNoteDv: string;
  aboutHeroTitleEn?: string;
  aboutHeroTitleDv?: string;
  aboutHeroImageUrl?: string;
  aboutHeroImageCredit?: string;
  introSectionTitleEn?: string;
  introSectionTitleDv?: string;
  introParagraphsEn?: string[];
  storySectionTitleEn?: string;
  storySectionTitleDv?: string;
  storyParagraphsEn?: string[];
  storyDv?: string;
  storyImageUrl?: string;
  storyImageCredit?: string;
  missionVisionTitleEn?: string;
  missionVisionTitleDv?: string;
  missionTitleEn?: string;
  missionTitleDv?: string;
  missionEn?: string;
  missionDv?: string;
  visionTitleEn?: string;
  visionTitleDv?: string;
  visionEn?: string;
  visionDv?: string;
  focusTitleEn?: string;
  focusTitleDv?: string;
  focusSubtitleEn?: string;
  focusSubtitleDv?: string;
  focusItems?: AboutFocusItem[];
  timelineTitleEn?: string;
  timelineTitleDv?: string;
  timelineSubtitleEn?: string;
  timelineSubtitleDv?: string;
  timelineMilestones?: AboutTimelineMilestone[];
  teamTitleEn?: string;
  teamTitleDv?: string;
  teamSubtitleEn?: string;
  teamSubtitleDv?: string;
  voluntaryTitleEn?: string;
  voluntaryTitleDv?: string;
  voluntaryParagraphsEn?: string[];
  voluntaryDv?: string;
  joinTeamTitleEn?: string;
  joinTeamTitleDv?: string;
  joinTeamSubtitleEn?: string;
  joinTeamSubtitleDv?: string;
  joinTeamParagraphsEn?: string[];
  joinTeamDv?: string;
  allowTeamApplications?: boolean;
}

export interface TeamMemberSocialLinks {
  facebook?: string;
  instagram?: string;
  twitter?: string;
  tiktok?: string;
  linkedin?: string;
  website?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  position: string;
  bio: string;
  responsibilities: string[];
  photoUrl?: string;
  socialLinks?: TeamMemberSocialLinks;
  displayOrder: number;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TeamApplicationStatus =
  | 'new'
  | 'under_review'
  | 'shortlisted'
  | 'accepted'
  | 'rejected';

export interface TeamApplication {
  id: string;
  fullName: string;
  contactNumber: string;
  email?: string;
  livingInGoidhoo: boolean;
  areasOfInterest: string[];
  reasonToJoin: string;
  skillsExperience: string;
  availability?: string;
  portfolioUrl?: string;
  acceptedVoluntaryTerms: boolean;
  confirmedAccuracy: boolean;
  status: TeamApplicationStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PageId = 'home' | 'about' | 'gallery' | 'marketplace';

export type PageSectionType =
  | 'home_important_notice'
  | 'home_hero'
  | 'home_partners'
  | 'home_ad_banner'
  | 'home_news_events'
  | 'home_island_profile'
  | 'home_attractions'
  | 'about_intro'
  | 'about_story'
  | 'about_mission_vision'
  | 'about_focus_areas'
  | 'about_timeline'
  | 'about_team'
  | 'about_voluntary'
  | 'about_join_team'
  | 'about_island_guide'
  | 'gallery_curated'
  | 'gallery_community'
  | 'gallery_reviews'
  | 'marketplace_header'
  | 'marketplace_ad'
  | 'marketplace_directory'
  | 'custom_editorial';

export interface PageSectionConfig {
  id: string;
  type: PageSectionType;
  isCore: boolean;
  titleEn: string;
  titleDv?: string;
  subtitleEn?: string;
  subtitleDv?: string;
  bodyEn?: string;
  bodyDv?: string;
  imageUrl?: string;
  imageCredit?: string;
  ctaLabelEn?: string;
  ctaLabelDv?: string;
  ctaTarget?: string;
  order: number;
  visible: boolean;
  blockOrder?: string[];
}

export interface PageConfigurationDoc {
  id?: string;
  pageId: PageId;
  sections: PageSectionConfig[];
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SiteConfigPayload {
  home: {
    heroTitleEn: string;
    heroTitleDv: string;
    heroSubtitleEn: string;
    heroSubtitleDv: string;
    heroPrimaryCtaEn?: string;
    heroPrimaryCtaDv?: string;
    heroSecondaryCtaEn?: string;
    heroSecondaryCtaDv?: string;
    heroImageUrl: string;
    heroImageCredit?: string;
    featuredNoticeEn: string;
    featuredNoticeDv: string;
    showNewsSection: boolean;
    showFeaturedBusinesses: boolean;
    showPlacesSection: boolean;
    showEventsSection: boolean;
    showAds: boolean;
  };
  partners: PartnersSectionConfig;
  about: AboutContentConfig;
  navigation: {
    brandName: string;
    taglineEn: string;
    taglineDv: string;
    homeLabelEn: string;
    homeLabelDv: string;
    marketplaceLabelEn: string;
    marketplaceLabelDv: string;
    galleryLabelEn: string;
    galleryLabelDv: string;
    aboutLabelEn: string;
    aboutLabelDv: string;
    profileLabelEn: string;
    profileLabelDv: string;
  };
  appearance: {
    defaultTheme: ThemeMode;
    accentColor: 'teal' | 'sky' | 'emerald' | 'amber';
    fontStyle?: 'jakarta' | 'inter' | 'system';
    heroLayout: 'split' | 'editorial';
    glassDensity: 'balanced' | 'minimal';
  };
  settings: {
    allowBusinessRegistrations: boolean;
    allowGallerySubmissions: boolean;
    allowReviews: boolean;
    defaultLanguage: Language;
    legalPolicies?: unknown;
  };
}

export type NotificationCategory =
  | 'news'
  | 'marketplace'
  | 'bookings'
  | 'events'
  | 'system';

export type NotificationAudienceType =
  | 'all_subscribed'
  | 'role_group'
  | 'specific_users';

export type NotificationDeliveryStatus =
  | 'draft'
  | 'scheduled'
  | 'awaiting_sender'
  | 'sending'
  | 'accepted_by_fcm'
  | 'partial_failure'
  | 'failed'
  | 'cancelled';

export interface UserNotificationPreferences {
  id: string;
  uid: string;
  pushEnabled: boolean;
  categories: Record<NotificationCategory, boolean>;
  permissionState: 'default' | 'granted' | 'denied' | 'unsupported';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PushDeviceToken {
  id: string;
  uid: string;
  token: string;
  platform: 'web' | 'android_pwa' | 'ios_pwa' | 'desktop_pwa';
  userAgentSummary?: string;
  isActive: boolean;
  lastError?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PushNotificationStats {
  estimatedEligible: number;
  targetTokens: number;
  acceptedByFcm: number;
  failedCount: number;
  deliveredCount?: number;
  openedCount?: number;
}

export interface PushNotificationRecord {
  id: string;
  title: string;
  body: string;
  imageUrl?: string;
  category: NotificationCategory;
  destination: string;
  audienceType: NotificationAudienceType;
  targetRoles?: UserRole[];
  targetUserUids?: string[];
  status: NotificationDeliveryStatus;
  idempotencyKey: string;
  scheduledFor?: string;
  sentAt?: unknown;
  createdByUid: string;
  createdByEmail: string;
  stats: PushNotificationStats;
  errorSummary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}


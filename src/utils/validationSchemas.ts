import { z } from 'zod';

const SAFE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const SAFE_PHONE_RE = /^[0-9+\-\s()]{0,32}$/;
const FIRESTORE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isSafeHttpOrRelativeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500 || /[<>"]|\s/.test(trimmed)) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createOptionalSafeUrlSchema(label: string) {
  return z
    .string()
    .trim()
    .max(500, `${label} must be 500 characters or fewer.`)
    .refine(isSafeHttpOrRelativeUrl, {
      message: `${label} must use https://, http://, or a safe relative path without spaces.`,
    })
    .optional()
    .or(z.literal(''));
}

const optionalSafeUrlSchema = createOptionalSafeUrlSchema('URL');

const optionalEmailSchema = z
  .string()
  .trim()
  .max(180, 'Email must be 180 characters or fewer.')
  .refine((v) => !v || SAFE_EMAIL_RE.test(v), {
    message: 'Please enter a valid email address.',
  })
  .optional()
  .or(z.literal(''));

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(32, 'Phone number must be 32 characters or fewer.')
  .refine((v) => !v || SAFE_PHONE_RE.test(v), {
    message: 'Phone number may only contain digits, spaces, +, -, and parentheses.',
  })
  .optional()
  .or(z.literal(''));

export const businessSubmissionSchema = z.object({
  nameEn: z.string().trim().min(2, 'Business name must be at least 2 characters.').max(140, 'Business name must be 140 characters or fewer.'),
  nameDv: z.string().trim().max(180, 'Dhivehi business name must be 180 characters or fewer.').optional(),
  categorySlug: z.string().trim().min(1, 'Please select a marketplace category.').max(64, 'Category slug is too long.'),
  taglineEn: z.string().trim().max(180, 'Tagline must be 180 characters or fewer.').optional(),
  taglineDv: z.string().trim().max(220, 'Dhivehi tagline must be 220 characters or fewer.').optional(),
  descriptionEn: z.string().trim().min(10, 'Business description must be at least 10 characters.').max(2000, 'Business description must be 2000 characters or fewer.'),
  descriptionDv: z.string().trim().max(2400, 'Dhivehi description must be 2400 characters or fewer.').optional(),
  phone: optionalPhoneSchema,
  whatsapp: optionalPhoneSchema,
  email: optionalEmailSchema,
  addressEn: z.string().trim().max(200, 'Island address must be 200 characters or fewer.').optional(),
  openingHours: z.string().trim().max(120, 'Opening hours must be 120 characters or fewer.').optional(),
  accommodationDetails: z.string().trim().max(1000, 'Accommodation details must be 1000 characters or fewer.').optional(),
  latitude: z
    .unknown()
    .refine(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= -90 && v <= 90,
      { message: 'Latitude must be a valid coordinate between -90 and 90.' },
    ),
  longitude: z
    .unknown()
    .refine(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= -180 && v <= 180,
      { message: 'Longitude must be a valid coordinate between -180 and 180.' },
    ),
  coverImageUrl: createOptionalSafeUrlSchema('Cover image URL'),
  logoUrl: createOptionalSafeUrlSchema('Logo URL'),
  galleryUrls: z
    .array(
      z.string().trim().max(500).refine(isSafeHttpOrRelativeUrl, {
        message: 'Every gallery image URL must use https://, http://, or a safe relative path (max 500 characters, no spaces).',
      }),
    )
    .max(8, 'You can add up to 8 additional gallery image URLs.')
    .optional(),
  productsServices: z
    .array(z.string().trim().min(1).max(160))
    .max(20, 'You can add up to 20 products or services.')
    .optional(),
});

export const enquirySubmissionSchema = z.object({
  businessId: z.string().regex(FIRESTORE_ID_RE, 'Invalid business identifier.'),
  senderName: z.string().trim().min(1, 'Name is required.').max(120, 'Name must be 120 characters or fewer.'),
  senderContact: z.string().trim().min(3, 'Contact detail is required.').max(140, 'Contact detail must be 140 characters or fewer.'),
  subject: z.string().trim().min(2, 'Subject must be at least 2 characters.').max(160, 'Subject must be 160 characters or fewer.'),
  message: z.string().trim().min(5, 'Message must be at least 5 characters.').max(1500, 'Message must be 1500 characters or fewer.'),
  checkInDate: z.string().trim().max(40).optional(),
  guests: z.number().int().positive('Number of guests must be positive.').max(100, 'Maximum 100 guests per enquiry.').optional(),
});

export const bookingRequestSchema = z.object({
  serviceType: z.enum(['island_buggy', 'motorbike', 'stay', 'service']),
  businessId: z.string().regex(FIRESTORE_ID_RE, 'Invalid listing identifier.'),
  passengers: z.number().int().positive('Passengers must be a positive number.').max(100),
  estimatedPriceMvr: z.number().positive('Price must be positive.').max(1_000_000).optional(),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(7).max(32).regex(SAFE_PHONE_RE, 'Invalid phone number.'),
  notes: z.string().trim().max(1000).optional(),
});

export const reviewSubmissionSchema = z.object({
  targetType: z.enum(['business', 'place']),
  targetId: z.string().regex(FIRESTORE_ID_RE, 'Invalid target identifier.'),
  rating: z.number().int().min(1, 'Rating must be between 1 and 5.').max(5, 'Rating must be between 1 and 5.'),
  comment: z.string().trim().min(5, 'Review comment must be at least 5 characters.').max(1000, 'Review comment must be 1000 characters or fewer.'),
});

export const newsSubmissionSchema = z.object({
  titleEn: z.string().trim().min(3).max(180),
  titleDv: z.string().trim().max(220).optional(),
  summaryEn: z.string().trim().max(400).optional(),
  summaryDv: z.string().trim().max(500).optional(),
  bodyEn: z.string().trim().min(10).max(4000),
  bodyDv: z.string().trim().max(4800).optional(),
  kind: z.enum(['news', 'announcement']),
  priority: z.enum(['normal', 'important']),
  imageUrl: optionalSafeUrlSchema,
  isPublished: z.boolean(),
});

export const gallerySubmissionSchema = z.object({
  titleEn: z.string().trim().min(2).max(140),
  titleDv: z.string().trim().max(180).optional(),
  captionEn: z.string().trim().max(500).optional(),
  captionDv: z.string().trim().max(600).optional(),
  category: z.enum(['scenery', 'culture', 'food', 'activities']),
  mediaType: z.enum(['photo', 'video']),
  mediaUrl: z.string().trim().min(1).max(600).refine(isSafeHttpOrRelativeUrl, {
    message: 'Media URL must use https://, http://, or a safe relative path.',
  }),
});

export const notificationSendApiSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(90, 'Title must be 90 characters or fewer.'),
  body: z.string().trim().min(5, 'Body must be at least 5 characters.').max(260, 'Body must be 260 characters or fewer.'),
  idempotencyKey: z.string().trim().min(8).max(120).regex(/^[a-zA-Z0-9_-]+$/),
  category: z.enum(['news', 'marketplace', 'bookings', 'events', 'system']).optional(),
  destination: z.string().trim().max(260).optional(),
});

export const mfaCodeApiSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ''))
    .refine((v) => /^\d{6}$/.test(v), {
      message: 'Enter the 6-digit code from Google Authenticator.',
    }),
});

export const mfaRecoveryCodeApiSchema = z.object({
  recoveryCode: z
    .string()
    .trim()
    .min(8, 'Enter a valid recovery code.')
    .max(32, 'Recovery code is too long.')
    .regex(/^[A-Za-z0-9\-\s]+$/, 'Recovery code contains invalid characters.'),
});

export const passkeyRegisterOptionsSchema = z.object({
  label: z.string().trim().max(64).optional(),
});

export const passkeyRegisterVerifySchema = z.object({
  challengeId: z.string().trim().min(8).max(128),
  label: z.string().trim().max(64).optional(),
  response: z.record(z.string(), z.unknown()),
});

export const passkeyAuthOptionsSchema = z.object({
  email: z
    .string()
    .trim()
    .max(180)
    .refine((v) => !v || SAFE_EMAIL_RE.test(v), {
      message: 'Please enter a valid email address.',
    })
    .optional()
    .or(z.literal('')),
});

export const passkeyAuthVerifySchema = z.object({
  challengeId: z.string().trim().min(8).max(128),
  response: z.record(z.string(), z.unknown()),
});

export const passkeyCredentialIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(512)
  .regex(/^[A-Za-z0-9\-_]+$/, 'Invalid passkey identifier.');

export function validateWithZod<T>(
  schema: z.ZodType<T>,
  input: unknown,
): { valid: true; data: T; errors: [] } | { valid: false; errors: string[] } {
  const result = schema.safeParse(input);
  if (result.success) {
    return { valid: true, data: result.data, errors: [] };
  }
  const uniqueMessages = Array.from(new Set(result.error.issues.map((issue) => issue.message)));
  return { valid: false, errors: uniqueMessages };
}

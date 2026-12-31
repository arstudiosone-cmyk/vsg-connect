import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPortalRouteConfig,
  matchesAdminPath,
  matchesStaffPath,
  normalizePortalPath,
} from '../src/utils/adminRoute.ts';
import { resolvePortalFromLocation } from '../src/utils/vsgLogic.ts';
import {
  bookingRequestSchema,
  notificationSendApiSchema,
  reviewSubmissionSchema,
  turnstileVerifyApiSchema,
  validateWithZod,
} from '../src/utils/validationSchemas.ts';
import { sanitizePlainText, sanitizeRichTextHtml } from '../src/utils/sanitizeHtml.ts';

test('custom rotated admin path retires predictable /admin and /superadmin slugs', () => {
  const cfg = getPortalRouteConfig({
    adminBasePath: 'vsg-ctrl-9x8k2',
    staffBasePath: 'vsg-staff-4p7m1',
  });
  assert.equal(cfg.adminPath, '/vsg-ctrl-9x8k2');
  assert.equal(cfg.staffPath, '/vsg-staff-4p7m1');
  assert.equal(cfg.isCustomAdminPath, true);
  assert.equal(matchesAdminPath('/vsg-ctrl-9x8k2', cfg), true);
  assert.equal(matchesAdminPath('/admin', cfg), false);
  assert.equal(matchesAdminPath('/superadmin', cfg), false);
  assert.equal(matchesStaffPath('/staff', cfg), false);
  assert.equal(resolvePortalFromLocation('/admin', '', '', cfg), 'public');
  assert.equal(resolvePortalFromLocation('/vsg-ctrl-9x8k2', '', '', cfg), 'superadmin');
  assert.equal(resolvePortalFromLocation('/vsg-staff-4p7m1', '', '', cfg), 'staff');
});

test('normalizePortalPath rejects unsafe or reserved slugs and falls back cleanly', () => {
  assert.equal(normalizePortalPath('/', '/admin'), '/admin');
  assert.equal(normalizePortalPath('/business', '/admin'), '/admin');
  assert.equal(normalizePortalPath('/bad slug with spaces', '/admin'), '/admin');
  assert.equal(normalizePortalPath('/valid-ctrl-99/', '/admin'), '/valid-ctrl-99');
});

test('Zod schemas enforce positive numbers, valid enums, and length limits', () => {
  const badBooking = validateWithZod(bookingRequestSchema, {
    serviceType: 'island_buggy',
    businessId: 'biz_1',
    passengers: 0,
    estimatedPriceMvr: -50,
    customerName: 'Ali',
    customerPhone: '+960 7771234',
  });
  assert.equal(badBooking.valid, false);

  const goodBooking = validateWithZod(bookingRequestSchema, {
    serviceType: 'island_buggy',
    businessId: 'biz_1',
    passengers: 3,
    estimatedPriceMvr: 150,
    customerName: 'Ali',
    customerPhone: '+960 7771234',
  });
  assert.equal(goodBooking.valid, true);

  const badReview = validateWithZod(reviewSubmissionSchema, {
    targetType: 'invalid_type',
    targetId: 'biz_1',
    rating: 6,
    comment: 'no',
  });
  assert.equal(badReview.valid, false);

  assert.equal(
    validateWithZod(notificationSendApiSchema, {
      title: 'Island Update',
      body: 'Ferry departs at 08:30 AM from the harbour.',
      idempotencyKey: 'vsg_admin_123456',
    }).valid,
    true,
  );
  assert.equal(validateWithZod(turnstileVerifyApiSchema, { token: 'short' }).valid, false);
});

test('HTML sanitizers strip script tags and unsafe markup', () => {
  const dirty = '<script>alert(1)</script><img src=x onerror=alert(2)><b>Hello Goidhoo</b>';
  const plain = sanitizePlainText(dirty);
  assert.equal(plain.includes('<script'), false);
  assert.equal(plain.includes('onerror'), false);
  assert.equal(plain.includes('Hello Goidhoo'), true);

  const rich = sanitizeRichTextHtml(dirty);
  assert.equal(rich.includes('<script'), false);
  assert.equal(rich.includes('onerror'), false);
});

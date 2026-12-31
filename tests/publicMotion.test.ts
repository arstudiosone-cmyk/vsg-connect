import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_CROSSFADE_DURATION_S,
  computePublicStaggerDelay,
  isPublicMotionAllowedPortal,
  resolveApertureScale,
  resolveDriftProfile,
  resolveHeaderWordmarkScale,
} from '../src/utils/publicMotion';

test('isPublicMotionAllowedPortal permits only public portal and blocks all protected portals', () => {
  assert.equal(isPublicMotionAllowedPortal('public'), true);
  assert.equal(isPublicMotionAllowedPortal('business'), false);
  assert.equal(isPublicMotionAllowedPortal('superadmin'), false);
  assert.equal(isPublicMotionAllowedPortal('staff'), false);
});

test('cross-fade duration matches reference 100ms opacity transition', () => {
  assert.equal(PUBLIC_CROSSFADE_DURATION_S, 0.1);
});

test('resolveDriftProfile alternates across 3 distinct reference scrub tracks on desktop', () => {
  const t0 = resolveDriftProfile(0, 1440, false);
  const t1 = resolveDriftProfile(1, 1440, false);
  const t2 = resolveDriftProfile(2, 1440, false);
  const t3 = resolveDriftProfile(3, 1440, false);

  assert.equal(t0.enabled, true);
  assert.equal(t0.track, 0);
  assert.equal(t1.track, 1);
  assert.equal(t2.track, 2);
  assert.equal(t3.track, 0);

  // Track 1 (scrub: 2) has larger drift and softer stiffness than track 0 (scrub: 1)
  assert.ok(Math.abs(t1.rangeY[0]) > Math.abs(t2.rangeY[0]));
  assert.ok(Math.abs(t2.rangeY[0]) > Math.abs(t0.rangeY[0]));
  assert.ok(t1.stiffness < t2.stiffness);
  assert.ok(t2.stiffness < t0.stiffness);
});

test('resolveDriftProfile disables drift on mobile (< 768px) and with reduced motion', () => {
  const mobile = resolveDriftProfile(1, 390, false);
  assert.equal(mobile.enabled, false);
  assert.deepEqual(mobile.rangeY, [0, 0]);

  const tablet = resolveDriftProfile(1, 768, false);
  assert.equal(tablet.enabled, true);
  assert.ok(Math.abs(tablet.rangeY[0]) < Math.abs(resolveDriftProfile(1, 1440, false).rangeY[0]));

  const reduced = resolveDriftProfile(1, 1920, true);
  assert.equal(reduced.enabled, false);
  assert.deepEqual(reduced.rangeY, [0, 0]);
});

test('computePublicStaggerDelay clamps large indices and handles invalid inputs safely', () => {
  assert.equal(computePublicStaggerDelay(0), 0);
  assert.equal(computePublicStaggerDelay(-3), 0);
  assert.equal(computePublicStaggerDelay(1), 0.055);
  assert.equal(computePublicStaggerDelay(20), 0.22);
  assert.equal(computePublicStaggerDelay(Number.NaN), 0);
});

test('resolveApertureScale interpolates gently and honors reduced motion', () => {
  assert.equal(resolveApertureScale(0, true, 1.07, 1.0), 1.07);
  assert.equal(resolveApertureScale(0.5, true, 1.07, 1.0), 1.035);
  assert.equal(resolveApertureScale(1, true, 1.07, 1.0), 1.0);
  assert.equal(resolveApertureScale(2, true, 1.07, 1.0), 1.0);
  assert.equal(resolveApertureScale(-1, true, 1.07, 1.0), 1.07);
  assert.equal(resolveApertureScale(0.5, false, 1.07, 1.0), 1);
});

test('resolveHeaderWordmarkScale settles softly from 1 to 0.965 and respects reduced motion', () => {
  assert.equal(resolveHeaderWordmarkScale(0, false), 1);
  assert.equal(resolveHeaderWordmarkScale(140, false), 0.9825);
  assert.equal(resolveHeaderWordmarkScale(280, false), 0.965);
  assert.equal(resolveHeaderWordmarkScale(900, false), 0.965);
  assert.equal(resolveHeaderWordmarkScale(280, true), 1);
});

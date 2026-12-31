import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectInstallPlatform,
  detectIsIosDevice,
  detectIsIosSafari,
  isInstallDismissedRecently,
  isStandaloneMode,
} from '../src/utils/pwa';

test('isStandaloneMode detects display-mode, navigator.standalone, and Android TWA referrer', () => {
  assert.equal(isStandaloneMode({ displayModeStandalone: true }), true);
  assert.equal(isStandaloneMode({ navigatorStandalone: true }), true);
  assert.equal(isStandaloneMode({ referrer: 'android-app://dev.pages.vsgconnect' }), true);
  assert.equal(
    isStandaloneMode({ displayModeStandalone: false, navigatorStandalone: false, referrer: 'https://vsg-connect.pages.dev/' }),
    false,
  );
});

test('iOS Safari detection distinguishes Safari from Chrome/Firefox/in-app iOS browsers', () => {
  const iphoneSafari = {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  };
  const ipadOsSafari = {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
  };
  const iphoneChrome = {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  };

  assert.equal(detectIsIosDevice(iphoneSafari), true);
  assert.equal(detectIsIosSafari(iphoneSafari), true);
  assert.equal(detectIsIosDevice(ipadOsSafari), true);
  assert.equal(detectIsIosSafari(ipadOsSafari), true);
  assert.equal(detectIsIosDevice(iphoneChrome), true);
  assert.equal(detectIsIosSafari(iphoneChrome), false);
});

test('detectInstallPlatform returns installed when standalone and ios_safari or android_or_desktop otherwise', () => {
  const iosNav = {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile Safari/604.1',
  };
  assert.equal(
    detectInstallPlatform({ standalone: true, nav: iosNav, hasBeforeInstallPrompt: true }),
    'installed',
  );
  assert.equal(
    detectInstallPlatform({ standalone: false, nav: iosNav, hasBeforeInstallPrompt: false }),
    'ios_safari',
  );
  assert.equal(
    detectInstallPlatform({
      standalone: false,
      nav: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/124.0 Mobile Safari/537.36' },
      hasBeforeInstallPrompt: true,
    }),
    'android_or_desktop',
  );
  assert.equal(
    detectInstallPlatform({
      standalone: false,
      nav: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/125.0' },
      hasBeforeInstallPrompt: false,
    }),
    'unsupported',
  );
});

test('isInstallDismissedRecently respects 7-day cooldown window', () => {
  const now = Date.parse('2026-06-10T00:00:00Z');
  const twoDaysAgo = String(now - 1000 * 60 * 60 * 24 * 2);
  const eightDaysAgo = String(now - 1000 * 60 * 60 * 24 * 8);
  assert.equal(isInstallDismissedRecently(twoDaysAgo, now), true);
  assert.equal(isInstallDismissedRecently(eightDaysAgo, now), false);
  assert.equal(isInstallDismissedRecently(null, now), false);
  assert.equal(isInstallDismissedRecently('invalid', now), false);
});

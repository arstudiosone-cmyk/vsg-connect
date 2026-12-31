import { useCallback, useEffect, useState } from 'react';
import {
  clearInstallDismissed,
  detectInstallPlatform,
  isCurrentWindowStandalone,
  persistInstallDismissed,
  readInstallDismissed,
  type InstallPlatform,
  type NavigatorWithStandalone,
} from '../utils/pwa';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface UsePWAInstallState {
  platform: InstallPlatform;
  isStandalone: boolean;
  canPromptInstall: boolean;
  dismissed: boolean;
  installing: boolean;
  iosGuideOpen: boolean;
  setIosGuideOpen: (open: boolean) => void;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissBanner: () => void;
  resetDismissed: () => void;
}

export function usePWAInstall(): UsePWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isCurrentWindowStandalone());
  const [dismissed, setDismissed] = useState<boolean>(() => readInstallDismissed());
  const [installing, setInstalling] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      clearInstallDismissed();
    };

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const onDisplayModeChange = () => {
      setIsStandalone(isCurrentWindowStandalone());
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    mq?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mq?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const nav: NavigatorWithStandalone =
    typeof window !== 'undefined' ? (window.navigator as NavigatorWithStandalone) : {};

  const platform = detectInstallPlatform({
    standalone: isStandalone,
    nav,
    hasBeforeInstallPrompt: Boolean(deferredPrompt),
  });

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setIsStandalone(true);
        clearInstallDismissed();
      }
      return choice.outcome;
    } catch {
      setDeferredPrompt(null);
      return 'unavailable';
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt]);

  const dismissBanner = useCallback(() => {
    setDismissed(true);
    persistInstallDismissed();
  }, []);

  const resetDismissed = useCallback(() => {
    setDismissed(false);
    clearInstallDismissed();
  }, []);

  return {
    platform,
    isStandalone,
    canPromptInstall: Boolean(deferredPrompt),
    dismissed,
    installing,
    iosGuideOpen,
    setIosGuideOpen,
    promptInstall,
    dismissBanner,
    resetDismissed,
  };
}

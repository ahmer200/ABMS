import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { SUPER_ADMIN_EMAIL } from '../types/abms';

interface RemoteVersionPayload {
  version: string;
  buildNumber: number;
  builtAt?: string;
}

interface SwUpdateEventDetail {
  apply?: ((reloadPage?: boolean) => Promise<void>) | null;
}

declare const __APP_VERSION__: string;
declare const __APP_BUILD_NUMBER__: number;

const META_DOC_PATH = 'meta/app_version';
const RELOAD_GUARD_KEY = 'abms_auto_updated_build';

export function useAutoUpdate() {
  const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1';
  const currentBuild = typeof __APP_BUILD_NUMBER__ !== 'undefined' ? __APP_BUILD_NUMBER__ : 1;

  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);
  const [remoteVersion, setRemoteVersion] = useState<string>(currentVersion);
  const [remoteBuild, setRemoteBuild] = useState<number>(currentBuild);
  const [checking, setChecking] = useState(false);
  const [fbUid, setFbUid] = useState<string | null>(auth.currentUser?.uid || null);
  const [fbEmail, setFbEmail] = useState<string | null>(auth.currentUser?.email || null);
  const [fbVerified, setFbVerified] = useState<boolean>(Boolean(auth.currentUser?.emailVerified));

  const swApplyRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  const applyUpdate = useCallback(async () => {
    try {
      sessionStorage.setItem(RELOAD_GUARD_KEY, `${remoteVersion}:${remoteBuild}`);
    } catch {
      // ignore
    }
    try {
      if (swApplyRef.current) {
        await swApplyRef.current(true);
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map((r) => {
            const url = r.active?.scriptURL || r.waiting?.scriptURL || r.installing?.scriptURL || '';
            if (url.includes('dev-sw')) return r.unregister();
            return import.meta.env.PROD ? r.update() : Promise.resolve();
          })
        );
      }
    } catch {
      // ignore
    }
    window.location.reload();
  }, [remoteBuild, remoteVersion]);

  const handleDetectedUpdate = useCallback(
    (nextVersion: string, nextBuild: number) => {
      if (!nextVersion) return;
      const isNewer = nextBuild > currentBuild || (nextBuild === currentBuild && nextVersion !== currentVersion);
      if (!isNewer) return;

      // Avoid infinite reload loops across the same build
      try {
        const guard = sessionStorage.getItem(RELOAD_GUARD_KEY);
        if (guard === `${nextVersion}:${nextBuild}`) return;
      } catch {
        // ignore
      }

      setRemoteVersion(nextVersion);
      setRemoteBuild(nextBuild);
      setUpdateDismissed(false);
      setUpdateAvailable(true);
      setAutoCountdown((prev) => (prev === null ? 5 : prev));
    },
    [currentBuild, currentVersion]
  );

  const checkForUpdate = useCallback(async () => {
    if (!navigator.onLine) return false;
    setChecking(true);
    try {
      const res = await fetch(`/version.json?ts=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return false;
      const data = (await res.json()) as RemoteVersionPayload;
      if (
        data &&
        typeof data.version === 'string' &&
        (Number(data.buildNumber) > currentBuild || data.version !== currentVersion)
      ) {
        handleDetectedUpdate(data.version, Number(data.buildNumber) || currentBuild);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setChecking(false);
    }
  }, [currentBuild, currentVersion, handleDetectedUpdate]);

  // Listen to Firebase Auth readiness
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUid(user?.uid || null);
      setFbEmail(user?.email || null);
      setFbVerified(Boolean(user?.emailVerified));
    });
    return unsub;
  }, []);

  // Listen for Service Worker waiting/update events & controller change
  useEffect(() => {
    const onSwUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<SwUpdateEventDetail>;
      if (customEv.detail?.apply) {
        swApplyRef.current = customEv.detail.apply;
      }
      try {
        const guard = sessionStorage.getItem(RELOAD_GUARD_KEY);
        if (guard === `sw:${currentBuild}`) return;
      } catch {
        // ignore
      }
      setUpdateDismissed(false);
      setUpdateAvailable(true);
      setAutoCountdown((prev) => (prev === null ? 5 : prev));
    };

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const guard = sessionStorage.getItem(RELOAD_GUARD_KEY);
        if (guard === `sw:${currentBuild}`) return;
        sessionStorage.setItem(RELOAD_GUARD_KEY, `sw:${currentBuild}`);
      } catch {
        // ignore
      }
      window.location.reload();
    };

    window.addEventListener('abms:sw-update-available', onSwUpdate);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    }
    return () => {
      window.removeEventListener('abms:sw-update-available', onSwUpdate);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
    };
  }, [currentBuild]);

  // Smooth auto-apply countdown when update is detected (cancelable by clicking Later)
  useEffect(() => {
    if (!updateAvailable || updateDismissed || autoCountdown === null) return;
    if (autoCountdown <= 0) {
      void applyUpdate();
      return;
    }
    const timer = setTimeout(() => {
      setAutoCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [updateAvailable, updateDismissed, autoCountdown, applyUpdate]);

  // Live Firestore meta/app_version listener for all signed-in users + Super Admin publish when build advances
  useEffect(() => {
    if (!fbUid) return;

    const metaRef = doc(db, 'meta', 'app_version');
    const isAdmin = fbVerified && (fbEmail || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;

    if (isAdmin && navigator.onLine) {
      getDoc(metaRef)
        .then((snap) => {
          const remoteBuildNum = snap.exists() ? Number(snap.data()?.buildNumber || 0) : 0;
          if (!snap.exists() || remoteBuildNum < currentBuild) {
            return setDoc(
              metaRef,
              {
                latestVersion: currentVersion,
                buildNumber: currentBuild,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          }
          return undefined;
        })
        .catch(() => {
          // Ignore non-fatal publish failure offline
        });
    }

    const unsub = onSnapshot(
      metaRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as { latestVersion?: string; buildNumber?: number };
        if (data.latestVersion && Number(data.buildNumber) > currentBuild) {
          handleDetectedUpdate(data.latestVersion, Number(data.buildNumber));
        }
      },
      (error) => {
        if (error.message.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(error, OperationType.GET, META_DOC_PATH);
          } catch {
            // Keep app functional if rules reject
          }
        }
      }
    );

    return unsub;
  }, [fbUid, fbEmail, fbVerified, currentBuild, currentVersion, handleDetectedUpdate]);

  // Fast background polling + focus/online triggers for all users (logged in or on Auth screen)
  useEffect(() => {
    const timer = setTimeout(() => {
      void checkForUpdate();
    }, 2000);
    const interval = setInterval(() => {
      void checkForUpdate();
    }, 60 * 1000);
    const onFocus = () => void checkForUpdate();
    const onOnline = () => void checkForUpdate();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkForUpdate]);

  return {
    currentVersion,
    currentBuild,
    remoteVersion,
    updateAvailable: updateAvailable && !updateDismissed,
    autoCountdown,
    checking,
    checkForUpdate,
    applyUpdate,
    dismissUpdate: () => {
      setUpdateDismissed(true);
      setAutoCountdown(null);
    },
  };
}

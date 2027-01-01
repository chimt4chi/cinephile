import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import SignInView from '../views/SignInView';
import { handleBackPress, useBackHandler } from '../services/backStack';
import { checkForAppUpdate, updateSilently } from '../services/otaService';

const UpdateModal = lazy(() => import('./UpdateModal'));

/**
 * The sign-in page. Updates are offered here too: if signing in ever breaks in an installed
 * app, its fix must still be able to reach it.
 */
export default function SignedOut() {
  const [update, setUpdate] = useState(null);
  const close = useCallback(() => setUpdate(null), []);
  useBackHandler(Boolean(update), close);

  useEffect(() => {
    let active = true;
    checkForAppUpdate({ launch: true }).then(async (info) => {
      if (!info?.hasUpdate || await updateSilently(info)) return;
      if (active && !info.isDismissed) setUpdate(info);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  // Android's Back button does nothing unless the app answers it
  useEffect(() => {
    const added = CapApp.addListener('backButton', () => { if (!handleBackPress()) CapApp.exitApp(); });
    added.catch(() => {}); // not running inside the native app
    return () => { added.then(handle => handle.remove()).catch(() => {}); };
  }, []);

  return (
    <>
      <SignInView />
      <Suspense fallback={null}>{update && <UpdateModal update={update} onClose={close} />}</Suspense>
    </>
  );
}

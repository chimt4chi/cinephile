import React, { useEffect } from 'react';
import App from './App';
import Intro from './components/Intro';
import SignedOut from './components/SignedOut';
import { startActivity } from './services/activity';
import { useUser } from './services/account';

/** The app for people who are signed in, and the sign-in page for everybody else. */
export default function Root() {
  const signedIn = Boolean(useUser());
  useEffect(() => (signedIn ? startActivity() : undefined), [signedIn]);
  return (
    <>
      {signedIn ? <App /> : <SignedOut />}
      <Intro />
    </>
  );
}

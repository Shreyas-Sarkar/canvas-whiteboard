import React from 'react';
import { ArrowUpRight, PenLine } from 'lucide-react';
import Brand from '../../shared/Brand';
import './auth.css';

export default function AuthForm({
  signup, ready, submit, busy, error, notice, signInLink, signUpLink, resetLink, invited, verificationEmail, sendVerificationCode,
}) {
  const heading = signup ? (invited ? 'Create an account' : 'Create your board') : 'Welcome back';
  const description = invited
    ? (signup ? 'Use the email address the board was shared with.' : 'Sign in to open the shared board.')
    : (signup ? 'Start with a blank, private canvas.' : 'Sign in to your whiteboards.');

  return (
    <main>
      <header><Brand /><span className="spacer" /><a href="/sample">Explore sample <ArrowUpRight size={15} /></a></header>
      <form className="authForm" onSubmit={submit}>
        <PenLine className="stamp" />
        {verificationEmail ? (
          <>
            <h1>Verify your email</h1>
            <p>{verificationEmail}</p>
            <button type="button" disabled={busy} onClick={sendVerificationCode}>Send verification code</button>
            <label>
              Verification code
              <input name="otp" inputMode="numeric" autoComplete="one-time-code" required />
            </label>
          </>
        ) : (
          <>
            <h1>{heading}</h1>
            <p>{description}</p>
            <label>Email<input name="email" type="email" autoComplete="username" required /></label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={signup ? 'new-password' : 'current-password'}
                minLength={signup ? 8 : 1}
                required
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <button disabled={!ready || busy} className="primary">
          {busy ? 'Please wait…' : verificationEmail ? 'Verify email' : signup ? 'Create account' : 'Sign in'}
        </button>
        {resetLink && !verificationEmail && <a href={resetLink}>Forgot your password?</a>}
        <a href={signup || verificationEmail ? signInLink : signUpLink}>
          {verificationEmail ? 'Return to sign in' : signup ? 'Already have an account? Sign in' : 'Create an account'}
        </a>
      </form>
    </main>
  );
}

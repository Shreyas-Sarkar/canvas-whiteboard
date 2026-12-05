import React, { useState } from 'react';
import { ArrowUpRight, PenLine } from 'lucide-react';
import Brand from '../../shared/Brand';
import './auth.css';

export default function ResetPassword({ auth, ready, loadError, signInLink }) {
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: failure } = await action();
      if (failure) throw Error(failure.message || 'Something went wrong. Try again.');
      return true;
    } catch (failure) {
      setError(failure.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    if (!await run(() => auth.emailOtp.requestPasswordReset({ email }))) return;
    setStep('code');
    setNotice('If this address has an account, a reset code is on its way.');
  }

  async function submit(event) {
    event.preventDefault();
    if (step === 'email') return sendCode();
    const data = new FormData(event.currentTarget);
    const saved = await run(() => auth.emailOtp.resetPassword({
      email, otp: data.get('otp').trim(), password: data.get('password'),
    }));
    if (saved) setStep('done');
  }

  return (
    <main>
      <header><Brand /><span className="spacer" /><a href="/sample">Explore sample <ArrowUpRight size={15} /></a></header>
      <form className="authForm" onSubmit={submit}>
        <PenLine className="stamp" />
        {step === 'email' && (
          <>
            <h1>Reset your password</h1>
            <p>Enter your email and we’ll send you a reset code.</p>
            <label>
              Email
              <input name="email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value.trim())} />
            </label>
          </>
        )}
        {step === 'code' && (
          <>
            <h1>Choose a new password</h1>
            <p>{email}</p>
            <label>Reset code<input key="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" autoFocus required /></label>
            <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          </>
        )}
        {step === 'done' && (
          <>
            <h1>Password updated</h1>
            <p role="status">Sign in with your new password.</p>
            <a className="primary" href={signInLink}>Go to sign in</a>
          </>
        )}
        {(error || loadError) && <p role="alert">{error || loadError}</p>}
        {notice && <p role="status">{notice}</p>}
        {step !== 'done' && (
          <>
            <button disabled={!ready || busy} className="primary">
              {busy ? 'Please wait…' : step === 'email' ? 'Send reset code' : 'Update password'}
            </button>
            {step === 'code' && <button type="button" className="resend" disabled={busy} onClick={sendCode}>Send a new code</button>}
            <a href={signInLink}>Return to sign in</a>
          </>
        )}
      </form>
    </main>
  );
}

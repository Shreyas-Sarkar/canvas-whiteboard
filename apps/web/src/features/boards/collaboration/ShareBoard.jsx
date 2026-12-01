import React, { useId, useRef, useState } from 'react';
import { Link2, LockKeyhole, Share2, Trash2, UserPlus, X } from 'lucide-react';
import './share-board.css';

function RoleSelect({ label, value, onChange, disabled }) {
  return (
    <select aria-label={label} value={value} onChange={onChange} disabled={disabled}>
      <option value="editor">Editor</option>
      <option value="viewer">Viewer</option>
    </select>
  );
}

export function ShareBoard({ role, request }) {
  const dialog = useRef(null);
  const operation = useRef(null);
  const headingId = useId();
  const helpId = useId();
  const dialogId = useId();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState(null);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [manualLink, setManualLink] = useState('');
  const owner = role === 'owner';

  async function run(action, fallback) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message || fallback);
    } finally {
      operation.current = null;
      setBusy(false);
    }
  }

  function loadMembers() {
    return run(async () => {
      setMembers(null);
      const data = await request('GET', '');
      setMembers(data.members);
    }, 'Could not load who has access.');
  }

  function showDialog() {
    setMessage('');
    setManualLink('');
    dialog.current.showModal();
    setOpen(true);
    if (owner) void loadMembers();
  }

  async function saveMember(address, memberRole) {
    const saved = await request('POST', '', { email: address, role: memberRole });
    setMembers(current => current.some(member => member.email === saved.email)
      ? current.map(member => member.email === saved.email ? saved : member)
      : [...current, saved]);
    return saved;
  }

  function invite(event) {
    event.preventDefault();
    void run(async () => {
      const saved = await saveMember(email.trim(), inviteRole);
      setEmail('');
      setMessage(`Access granted to ${saved.email}.`);
    }, 'Could not grant access. Try again.');
  }

  function changeRole(address, memberRole) {
    void run(async () => {
      await saveMember(address, memberRole);
      setMessage(`Role updated for ${address}.`);
    }, 'Could not update the role. Try again.');
  }

  function removeMember(address) {
    void run(async () => {
      await request('DELETE', '/' + encodeURIComponent(address));
      setMembers(current => current.filter(member => member.email !== address));
      setMessage(`Access removed for ${address}.`);
    }, 'Could not remove access. Try again.');
  }

  async function copyLink() {
    const link = window.location.href;
    try {
      await navigator.clipboard.writeText(link);
      setManualLink('');
      setMessage('Link copied.');
    } catch {
      setManualLink(link);
      setMessage('Select and copy the board link below.');
    }
  }

  return (
    <>
      <button
        type="button"
        className="primary board-share-trigger"
        aria-label="Share"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={showDialog}
      >
        <Share2 size={16} aria-hidden="true" /> <span>Share</span>
      </button>
      <dialog
        ref={dialog}
        className="board-share-dialog"
        id={dialogId}
        aria-labelledby={headingId}
        onClose={() => setOpen(false)}
      >
        <div className="board-share-heading">
          <h2 id={headingId}>Share board</h2>
          <button type="button" className="board-share-close" aria-label="Close sharing" onClick={() => dialog.current.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {owner && (
          <>
            <form className="board-share-form" onSubmit={invite}>
              <label>
                Invite by email
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  required
                  disabled={busy || !members}
                  aria-describedby={helpId}
                />
              </label>
              <RoleSelect label="Invite role" value={inviteRole} onChange={event => setInviteRole(event.target.value)} disabled={busy || !members} />
              <button className="primary" type="submit" disabled={busy || !members}>
                <UserPlus size={15} aria-hidden="true" /> Invite
              </button>
              <p id={helpId}>Send the board link to the people you invite. They’ll need to sign in with that verified email address.</p>
            </form>
            <section className="board-share-access" aria-label="People with access" aria-busy={busy}>
              <h3>People with access</h3>
              {!members && busy && <p role="status">Loading access…</p>}
              {!members && !busy && error && <button type="button" onClick={() => void loadMembers()}>Try again</button>}
              {members && (
                <ul>
                  {members.map(member => (
                    <li key={member.email}>
                      <span className="board-share-email">{member.email}</span>
                      {member.role === 'owner' ? (
                        <span className="board-share-owner">Owner</span>
                      ) : (
                        <>
                          <RoleSelect
                            label={`Role for ${member.email}`}
                            value={member.role}
                            onChange={event => changeRole(member.email, event.target.value)}
                            disabled={busy}
                          />
                          <button
                            type="button"
                            className="board-share-remove"
                            aria-label={`Remove ${member.email}`}
                            title={`Remove ${member.email}`}
                            onClick={() => removeMember(member.email)}
                            disabled={busy}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        {error && <p className="board-share-error" role="alert">{error}</p>}
        <div className="board-share-footer">
          <span><LockKeyhole size={15} aria-hidden="true" /> Invited people only</span>
          <button type="button" onClick={() => void copyLink()}><Link2 size={16} aria-hidden="true" /> Copy link</button>
        </div>
        <div className="board-share-feedback" role="status">{message}</div>
        {manualLink && <input className="board-share-link" aria-label="Board link" readOnly value={manualLink} onFocus={event => event.target.select()} />}
      </dialog>
    </>
  );
}

import { useEffect, useMemo, useState } from 'react';
import type { ConversationData } from '../types';
import { useSocial } from '../lib/social';
import { Modal, PageHead, SectionHead } from '../components/ui';
import { IconArrowRight, IconCheck, IconPlus, IconShield, IconTrash, IconUsers } from '../components/Icons';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

function Avatar({ name, avatar, size = 42 }: { name: string; avatar?: string; size?: number }) {
  if (avatar) return <img className="avatar avatar-img" src={avatar} alt="" width={size} height={size} />;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name) || '?'}
    </span>
  );
}

export default function Crew({
  id,
  navigate,
  back,
}: {
  id: string;
  navigate: (path: string) => void;
  back: () => void;
}) {
  const social = useSocial();
  const [data, setData] = useState<ConversationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<'member' | 'coach'>('member');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const next = await social.loadConversation(id);
      if (!next) {
        setError('This crew is not available.');
        setData(null);
      } else {
        setData(next);
        setError('');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The crew could not be loaded.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const activeMembers = useMemo(
    () => (data?.members ?? []).filter((member) => member.status === 'active'),
    [data?.members],
  );
  const isOwner = data?.conversation.myRole === 'owner';
  const isActive = data?.conversation.myStatus === 'active';
  const memberIds = new Set([...(data?.members ?? []), ...(data?.invites ?? [])].map((member) => member.id));
  const candidates = social.friends.filter((friend) => !memberIds.has(friend.id));

  const act = async (result: Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    const value = await result;
    setBusy(false);
    setMessage({ tone: value.ok ? 'ok' : 'error', text: value.message });
    if (value.ok) await load();
    return value.ok;
  };

  const invite = async () => {
    if (!selectedIds.length) return;
    setBusy(true);
    let failed = '';
    for (const userId of selectedIds) {
      const result = await social.inviteCrewMember(id, userId, inviteRole);
      if (!result.ok) failed = result.message;
    }
    setBusy(false);
    setInviteOpen(false);
    setSelectedIds([]);
    setMessage({
      tone: failed ? 'error' : 'ok',
      text: failed || `${selectedIds.length} invite${selectedIds.length === 1 ? '' : 's'} sent.`,
    });
    await load();
  };

  const leave = async () => {
    if (!window.confirm(isOwner ? 'Leave and hand the crew to another member?' : 'Leave this crew?')) return;
    const ok = await act(social.leaveCrew(id));
    if (ok) navigate('circle');
  };

  if (loading) {
    return (
      <div className="screen">
        <PageHead eyebrow="Crew" title="Loading crew…" onBack={back} />
        <section className="card circle-loading">
          <span className="camera-spinner" aria-hidden />
        </section>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="screen">
        <PageHead eyebrow="Crew" title="Crew unavailable" onBack={back} />
        <section className="card circle-error">
          <p className="small">{error || 'You are not a member of this crew.'}</p>
          <button type="button" className="btn btn-ghost btn-sm mt-12" onClick={() => navigate('circle')}>
            Back to Circle
          </button>
        </section>
      </div>
    );
  }

  const crew = data.conversation.crew;

  return (
    <div className="screen">
      <PageHead
        eyebrow="Crew"
        title={data.conversation.title}
        sub={[crew?.description, crew?.gym].filter(Boolean).join(' · ') || 'A private group inside your Circle.'}
        onBack={back}
      />

      {data.conversation.myStatus === 'invited' ? (
        <section className="card crew-invite-card">
          <span className="eyebrow accent-text">{data.conversation.myRole === 'coach' ? 'Coach invite' : 'Crew invite'}</span>
          <p className="display">Join {data.conversation.title}?</p>
          <p className="small muted">
            You will see the crew chat and the people in it. Nothing is public, and you can leave at any time.
          </p>
          <div className="circle-add-actions">
            <button type="button" className="btn btn-primary" onClick={() => void act(social.acceptCrewInvite(id))}>
              <IconCheck size={15} /> Join crew
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void act(social.declineCrewInvite(id))}>
              Decline
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="card crew-hero">
            <div className="crew-hero-top">
              <div>
                <span className="eyebrow">Crew</span>
                <p className="display crew-title">{data.conversation.title}</p>
                <p className="tiny muted">
                  {activeMembers.length} member{activeMembers.length === 1 ? '' : 's'} · {data.conversation.myRole}
                </p>
              </div>
              <span className="empty-icon">
                <IconUsers size={23} />
              </span>
            </div>
            <div className="circle-actions">
              <button type="button" className="btn btn-primary" onClick={() => navigate(`chat/${id}`)}>
                Open crew chat <IconArrowRight size={15} />
              </button>
              {isOwner && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setInviteOpen(true);
                    setMessage(null);
                  }}
                >
                  <IconPlus size={15} /> Invite
                </button>
              )}
            </div>
          </section>

          {message && (
            <p className={message.tone === 'ok' ? 'notice' : 'form-error'} role="status">
              {message.text}
            </p>
          )}

          <section className="card">
            <SectionHead title={`Members · ${activeMembers.length}`} />
            <div className="crew-member-list">
              {activeMembers.map((member) => (
                <div className="crew-member" key={member.id}>
                  <Avatar name={member.name} avatar={member.avatar} />
                  <span className="list-main">
                    <span className="mini-title">{member.name}</span>
                    <span className="tiny muted block">
                      {member.role === 'owner' ? 'Owner' : member.role === 'coach' ? 'Coach' : 'Member'}
                    </span>
                  </span>
                  {member.id !== social.session?.user.id && isOwner && (
                    <span className="crew-member-actions">
                      <button
                        type="button"
                        className="text-link"
                        disabled={busy}
                        onClick={() =>
                          void act(social.setCrewRole(id, member.id, member.role === 'coach' ? 'member' : 'coach'))
                        }
                      >
                        <IconShield size={13} /> {member.role === 'coach' ? 'Member' : 'Coach'}
                      </button>
                      <button
                        type="button"
                        className="text-link danger-text"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Remove ${member.name} from the crew?`)) {
                            void act(social.removeCrewMember(id, member.id));
                          }
                        }}
                      >
                        <IconTrash size={13} /> Remove
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
            {isOwner && data.invites.length > 0 && (
              <>
                <p className="eyebrow crew-subhead">Waiting to join</p>
                <div className="crew-member-list">
                  {data.invites.map((member) => (
                    <div className="crew-member is-pending" key={member.id}>
                      <Avatar name={member.name} avatar={member.avatar} />
                      <span className="list-main">
                        <span className="mini-title">{member.name}</span>
                        <span className="tiny muted block">
                          Waiting to join · {member.role === 'coach' ? 'coach' : 'member'}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="text-link danger-text"
                        disabled={busy}
                        onClick={() => void act(social.removeCrewMember(id, member.id))}
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="card">
            <SectionHead title="Crew boundaries" />
            <ul className="circle-points">
              <li>
                <IconCheck size={15} /> Only crew members see this chat.
              </li>
              <li>
                <IconCheck size={15} /> A crew holds up to 8 people.
              </li>
              <li>
                <IconCheck size={15} /> Leave at any time; the owner can hand over the crew.
              </li>
            </ul>
            <button type="button" className="btn btn-danger mt-12" disabled={busy || !isActive} onClick={() => void leave()}>
              {isOwner ? 'Leave and hand over crew' : 'Leave crew'}
            </button>
          </section>
        </>
      )}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite friends"
        footer={
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setInviteOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !selectedIds.length}
              onClick={() => void invite()}
            >
              Send invite
            </button>
          </div>
        }
      >
        <p className="small muted">Only accepted friends can join. They have to accept before they see the chat.</p>
        <div className="seg crew-role-seg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={inviteRole === 'member'}
            className={`seg-item${inviteRole === 'member' ? ' is-on' : ''}`}
            onClick={() => setInviteRole('member')}
          >
            Member
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inviteRole === 'coach'}
            className={`seg-item${inviteRole === 'coach' ? ' is-on' : ''}`}
            onClick={() => setInviteRole('coach')}
          >
            Coach
          </button>
        </div>
        {candidates.length === 0 ? (
          <p className="small muted mt-12">Everyone in your Circle is already here or invited.</p>
        ) : (
          <div className="crew-candidates">
            {candidates.map((friend) => {
              const checked = selectedIds.includes(friend.id);
              return (
                <label className={`crew-candidate${checked ? ' is-on' : ''}`} key={friend.id}>
                  <Avatar name={friend.name} avatar={friend.avatar} size={36} />
                  <span className="list-main">
                    <span className="mini-title">{friend.name}</span>
                    <span className="tiny muted block">{friend.gym || friend.levelName}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedIds((current) =>
                        current.includes(friend.id)
                          ? current.filter((value) => value !== friend.id)
                          : [...current, friend.id],
                      )
                    }
                  />
                </label>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}

import { t } from '../../lib/i18n.ts';
import type { CircleProfile, ConversationSummary, CrewInvite } from '../../types.ts';
import { SectionHead } from '../../components/ui.tsx';
import { IconArrowRight, IconPlus, IconUsers } from '../../components/Icons.tsx';
import Avatar from './Avatar.tsx';
import { conversationPreview } from './chatPreview.ts';

export default function CrewsTab({
  crews,
  invites,
  loading,
  chatError,
  friends,
  onCreate,
  onOpen,
  onAccept,
  onDecline,
}: {
  crews: ConversationSummary[];
  invites: CrewInvite[];
  loading: boolean;
  chatError: string;
  friends: CircleProfile[];
  onCreate: () => void;
  onOpen: (id: string) => void;
  onAccept: (id: string) => Promise<void>;
  onDecline: (id: string) => Promise<void>;
}) {
  return (
    <>
      {invites.length > 0 && (
        <section className="card">
          <SectionHead title={`Crew invites · ${invites.length}`} />
          <div className="crew-invite-list">
            {invites.map((invite) => (
              <div className="crew-invite-row" key={invite.conversationId}>
                <span className="empty-icon">
                  <IconUsers size={20} />
                </span>
                <span className="list-main">
                  <span className="mini-title">{invite.crewName}</span>
                  <span className="tiny muted block">
                    {invite.invitedBy} · {invite.role === 'coach' ? 'coach invite' : 'member invite'}
                  </span>
                </span>
                <span className="crew-invite-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void onAccept(invite.conversationId)}
                  >
                    Join
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => void onDecline(invite.conversationId)}
                  >
                    Decline
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <SectionHead title={t('Small crews')} action={t('New crew')} onAction={onCreate} />
        <p className="small muted">
          {t("A crew is 2–8 accepted friends with one group chat. Invite your gym people, plan together, keep it private.")}
        </p>
        {chatError && <p className="form-error mt-12">{chatError}</p>}
        {loading ? (
          <div className="circle-loading">
            <span className="camera-spinner" aria-hidden />
          </div>
        ) : crews.length === 0 ? (
          <div className="circle-empty compact">
            <span className="empty-icon">
              <IconUsers size={22} />
            </span>
            <p className="display">{t('No crews yet.')}</p>
            <p className="small muted">{t('Start one with the people you actually train with.')}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm mt-12"
              onClick={onCreate}
              disabled={friends.length === 0}
            >
              <IconPlus size={14} /> {t('Create crew')}
            </button>
          </div>
        ) : (
          <div className="crew-card-list">
            {crews.map((crew) => (
              <button type="button" className="crew-card" key={crew.id} onClick={() => onOpen(crew.id)}>
                <span className="crew-card-icon">
                  <IconUsers size={21} />
                </span>
                <span className="list-main">
                  <span className="mini-title">{crew.title}</span>
                  <span className="tiny muted block">
                    {t('{count} members', { count: crew.members.filter((member) => member.status === 'active').length })}
                    {crew.crew?.gym ? ` · ${crew.crew.gym}` : ''}
                  </span>
                  <span className="tiny muted block conversation-preview">{conversationPreview(crew)}</span>
                </span>
                {crew.unread > 0 ? (
                  <span className="notify-dot">{crew.unread > 9 ? '9+' : crew.unread}</span>
                ) : (
                  <IconArrowRight size={16} />
                )}
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

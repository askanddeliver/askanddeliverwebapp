import type { ReactNode } from 'react';
import { FolderOpen, MessageSquare, X } from 'lucide-react';
import UnreadCountBadge from './UnreadCountBadge';
import type { ProjectTray } from './projectHubNav';

interface ProjectQuickTrayProps {
  tray: ProjectTray;
  unreadCount?: number;
  onToggle: (which: 'messages' | 'files') => void;
  onClose: () => void;
  children: ReactNode;
}

function trayButtonClass(active: boolean): string {
  return active
    ? 'border-primary-600 bg-primary-600 text-white'
    : 'border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text)] hover:border-primary-400 hover:bg-primary-50 hover:text-primary-800';
}

export function ProjectQuickTray({
  tray,
  unreadCount,
  onToggle,
  onClose,
  children,
}: ProjectQuickTrayProps) {
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 px-2 py-2">
        <button
          type="button"
          aria-expanded={tray === 'messages'}
          onClick={() => onToggle('messages')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold shadow-sm transition-colors ${trayButtonClass(tray === 'messages')}`}
        >
          <MessageSquare className="h-3.5 w-3.5" strokeWidth={2} />
          Chat
          <UnreadCountBadge count={unreadCount} tone={tray === 'messages' ? 'inverse' : 'admin'} />
        </button>
        <button
          type="button"
          aria-expanded={tray === 'files'}
          onClick={() => onToggle('files')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold shadow-sm transition-colors ${trayButtonClass(tray === 'files')}`}
        >
          <FolderOpen className="h-3.5 w-3.5" strokeWidth={2} />
          Files
        </button>
      </div>

      {tray && (
        <div
          className="absolute left-0 right-0 top-full z-30 mt-2 max-h-[min(28rem,52vh)] overflow-y-auto rounded-xl border bg-[var(--admin-surface)] shadow-lg"
          style={{ borderColor: 'var(--admin-border)' }}
        >
          <div
            className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b px-3.5 py-2"
            style={{
              borderColor: 'var(--admin-border)',
              backgroundColor: 'var(--admin-surface-2)',
            }}
          >
            <p className="text-[13px] font-semibold text-[var(--admin-text)]">
              {tray === 'messages' ? 'Chat' : 'Files'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[var(--admin-text-3)] hover:bg-[var(--admin-surface)] hover:text-[var(--admin-text)]"
              aria-label={tray === 'messages' ? 'Close chat' : 'Close files'}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-3">{children}</div>
        </div>
      )}
    </>
  );
}

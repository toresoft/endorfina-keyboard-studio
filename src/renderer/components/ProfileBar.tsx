import React, { useState } from 'react';
import {
  Copy,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSnapshot, KeyboardProfile } from '../../shared/types';
import { useT } from '../i18n/I18nProvider';

interface ProfileBarProps {
  snapshot: AppSnapshot;
  activeProfile: KeyboardProfile;
  busy: boolean;
  onSelectProfile: (id: string) => void;
  onCreateProfile: (name: string) => void;
  onDuplicateProfile: (id: string) => void;
  onRenameProfile: (id: string, name: string) => void;
  onDeleteProfile: (id: string) => void;
  onResetProfile: () => void;
  onExportProfile: () => void;
  onImportProfile: () => void;
  onSyncDevice: () => void;
}

export const ProfileBar: React.FC<ProfileBarProps> = ({
  snapshot,
  activeProfile,
  busy,
  onSelectProfile,
  onCreateProfile,
  onDuplicateProfile,
  onRenameProfile,
  onDeleteProfile,
  onResetProfile,
  onExportProfile,
  onImportProfile,
  onSyncDevice,
}) => {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const t = useT();

  const startRename = () => {
    setDraftName(activeProfile.name);
    setRenaming(true);
  };

  const commitRename = () => {
    if (draftName.trim()) {
      onRenameProfile(activeProfile.id, draftName.trim());
    }
    setRenaming(false);
  };

  const handleNewProfile = () => {
    const nextNum = snapshot.store.profiles.length + 1;
    onCreateProfile(t('profile.newName', { n: nextNum }));
  };

  return (
    <header className="topbar">
      <div className="topbar-group">
        <span style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 12 }}>
          {t('profile.label')}
        </span>

        {renaming ? (
          <div className="topbar-group">
            <input
              className="input"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setRenaming(false);
              }}
              autoFocus
              style={{ width: 210 }}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={commitRename}>
              {t('common.save')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setRenaming(false)}
            >
              {t('common.cancel')}
            </button>
          </div>
        ) : (
          <>
            <select
              className="select"
              value={activeProfile.id}
              onChange={(e) => onSelectProfile(e.target.value)}
              style={{ minWidth: 210 }}
            >
              {snapshot.store.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-icon"
              title={t('profile.new')}
              onClick={handleNewProfile}
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              title={t('profile.duplicate')}
              onClick={() => onDuplicateProfile(activeProfile.id)}
            >
              <Copy size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              title={t('profile.rename')}
              onClick={startRename}
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              title={t('profile.import')}
              onClick={onImportProfile}
            >
              <Upload size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              title={t('profile.export')}
              onClick={onExportProfile}
            >
              <Download size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              title={t('profile.reset')}
              onClick={onResetProfile}
            >
              <RotateCcw size={14} />
            </button>
            {snapshot.store.profiles.length > 1 && (
              <button
                type="button"
                className="btn btn-icon btn-danger"
                title={t('profile.delete')}
                onClick={() => onDeleteProfile(activeProfile.id)}
              >
                <Trash2 size={14} />
              </button>
            )}
          </>
        )}
      </div>

      <div className="topbar-group">
        {snapshot.connection.mode === 'hardware' ? (
          <span className="badge success">
            {t('profile.realUsb', { path: snapshot.connection.devicePath ?? '' })}
          </span>
        ) : (
          <span className="badge accent">{t('profile.virtualDemo')}</span>
        )}
        <button
          type="button"
          className="btn btn-primary"
          onClick={onSyncDevice}
          disabled={busy}
        >
          <RefreshCw size={14} />
          {t('profile.apply')}
        </button>
      </div>
    </header>
  );
};

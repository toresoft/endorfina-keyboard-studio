import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  Keyboard,
  PlayCircle,
  Sliders,
  Sparkles,
} from 'lucide-react';
import type {
  AppPreferences,
  AppSnapshot,
  DualFunctionSettings,
  KeyCodeTuple,
  LightSettings,
  MacroDefinition,
  MacroStopMode,
  RgbColor,
  SystemSettings,
} from '../shared/types';
import {
  createTranslator,
  localizeErrorMessage,
  resolveLocale,
  toIntlTag,
} from '../shared/i18n';
import { AppPreferencesCard } from './components/AppPreferencesCard';
import { HardwarePanel } from './components/HardwarePanel';
import { I18nProvider } from './i18n/I18nProvider';
import { KeyboardCanvas } from './components/KeyboardCanvas';
import { KeymapPanel } from './components/KeymapPanel';
import { LightingPanel } from './components/LightingPanel';
import { MacroPanel } from './components/MacroPanel';
import { ProfileBar } from './components/ProfileBar';
import { SettingsPanel } from './components/SettingsPanel';

type NavTab = 'lighting' | 'keymap' | 'macros' | 'settings' | 'hardware';

export default function App(): React.ReactElement {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('lighting');
  const [selectedKeyIndex, setSelectedKeyIndex] = useState<number | null>(null);
  const [paintMode, setPaintMode] = useState<'brush' | 'eraser'>('brush');
  const [paintColor, setPaintColor] = useState<RgbColor>({ r: 255, g: 107, b: 26 });
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const locale = snapshot
    ? resolveLocale(snapshot.store.preferences.language, snapshot.systemLanguages)
    : resolveLocale('system', navigator.languages);
  const t = useMemo(() => createTranslator(locale), [locale]);
  const intlTag = toIntlTag(locale);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    let mounted = true;
    void window.endorfinaApi.getSnapshot().then((snap) => {
      if (mounted) setSnapshot(snap);
    });
    const unsubscribe = window.endorfinaApi.onSnapshot((snap) => {
      if (mounted) setSnapshot(snap);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const runAction = useCallback(
    async <T,>(fn: () => Promise<T>, successMessage?: string): Promise<T | null> => {
      setBusy(true);
      try {
        const res = await fn();
        if (successMessage) showToast(successMessage);
        return res;
      } catch (err) {
        showToast(localizeErrorMessage(err instanceof Error ? err.message : String(err), t));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [showToast, t]
  );

  const handleSelectKey = useCallback(
    (keyIndex: number) => {
      setSelectedKeyIndex(keyIndex);
      if (activeTab !== 'keymap') {
        setActiveTab('keymap');
      }
    },
    [activeTab]
  );

  const handleUpdateLight = useCallback(
    (partial: Partial<LightSettings>) => {
      void runAction(() => window.endorfinaApi.updateLight(partial));
    },
    [runAction]
  );

  const handlePaintKeys = useCallback(
    (updates: Record<number, RgbColor | null>) => {
      if (!snapshot) return;
      const profile =
        snapshot.store.profiles.find((p) => p.id === snapshot.store.activeProfileId) ??
        snapshot.store.profiles[0];
      void runAction(() =>
        window.endorfinaApi.updateCustomColors(profile.light.customGroup, updates)
      );
    },
    [snapshot, runAction]
  );

  const handleLoadUdevRule = useCallback(() => window.endorfinaApi.getUdevRule(), []);

  if (!snapshot) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-root)',
          color: 'var(--text-secondary)',
        }}
      >
        {t('app.loading')}
      </div>
    );
  }

  const activeProfile =
    snapshot.store.profiles.find((p) => p.id === snapshot.store.activeProfileId) ??
    snapshot.store.profiles[0];

  const { connection } = snapshot;

  return (
    <I18nProvider locale={locale}>
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">e</div>
          <div className="brand-text">
            <h1>endorfina</h1>
            <span>Keyboard Studio</span>
          </div>
        </div>

        <nav className="nav-list">
          <button
            type="button"
            className={`nav-btn ${activeTab === 'lighting' ? 'active' : ''}`}
            onClick={() => setActiveTab('lighting')}
          >
            <Sparkles size={16} /> {t('nav.lighting')}
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'keymap' ? 'active' : ''}`}
            onClick={() => setActiveTab('keymap')}
          >
            <Keyboard size={16} /> {t('nav.keymap')}
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'macros' ? 'active' : ''}`}
            onClick={() => setActiveTab('macros')}
          >
            <PlayCircle size={16} /> {t('nav.macros')}
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Sliders size={16} /> {t('nav.settings')}
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'hardware' ? 'active' : ''}`}
            onClick={() => setActiveTab('hardware')}
          >
            <Cpu size={16} /> {t('nav.hardware')}
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="conn-pill">
            <span
              className={`dot ${
                connection.mode === 'hardware'
                  ? 'hw'
                  : connection.mode === 'demo'
                    ? 'demo'
                    : 'off'
              }`}
            />
            <span>
              {connection.mode === 'hardware'
                ? t('connection.usbConnected')
                : connection.mode === 'demo'
                  ? t('connection.demoMode')
                  : t('connection.disconnected')}
            </span>
          </div>
          <div className="sidebar-meta">
            <strong>{connection.model.displayName}</strong>
            <div>
              VID 3299 : PID {connection.model.pid.toString(16).padStart(4, '0').toUpperCase()}
            </div>
            {connection.lastSyncAt && (
              <div>
                {t('connection.lastSync', {
                  time: new Date(connection.lastSyncAt).toLocaleTimeString(intlTag),
                })}
              </div>
            )}
          </div>
        </div>
      </aside>

      <main className="main-area">
        <ProfileBar
          snapshot={snapshot}
          activeProfile={activeProfile}
          busy={busy}
          onSelectProfile={(id) => void runAction(() => window.endorfinaApi.selectProfile(id))}
          onCreateProfile={(name) =>
            void runAction(() => window.endorfinaApi.createProfile(name), t('toast.profileCreated'))
          }
          onDuplicateProfile={(id) =>
            void runAction(() => window.endorfinaApi.duplicateProfile(id), t('toast.profileDuplicated'))
          }
          onRenameProfile={(id, name) =>
            void runAction(() => window.endorfinaApi.renameProfile(id, name))
          }
          onDeleteProfile={(id) =>
            void runAction(() => window.endorfinaApi.deleteProfile(id), t('toast.profileDeleted'))
          }
          onResetProfile={() =>
            void runAction(() => window.endorfinaApi.resetProfile(), t('toast.profileReset'))
          }
          onExportProfile={() =>
            void runAction(async () => {
              const r = await window.endorfinaApi.exportProfileFile();
              if (r.saved) showToast(t('toast.profileExported', { path: r.path ?? '' }));
            })
          }
          onImportProfile={() =>
            void runAction(async () => {
              const res = await window.endorfinaApi.importProfileFile();
              if (res) showToast(t('toast.profileImported'));
            })
          }
          onSyncDevice={() =>
            void runAction(() => window.endorfinaApi.syncDevice(), t('toast.profileSynced'))
          }
        />

        {connection.permissionHintNeeded && connection.mode !== 'hardware' && (
          <div className="alert-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} />
              <span>{t('connection.udevHint', { model: connection.model.displayName })}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setActiveTab('hardware')}
            >
              {t('connection.configureUdev')}
            </button>
          </div>
        )}

        {connection.lastError && (
          <div className="alert-banner error">
            <span>
              {t('connection.hidError', {
                message: localizeErrorMessage(connection.lastError, t),
              })}
            </span>
          </div>
        )}

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}

        <div className="workspace">
          {activeTab !== 'macros' && activeTab !== 'hardware' && (
            <KeyboardCanvas
              model={connection.model}
              profile={activeProfile}
              macros={snapshot.store.macros}
              activeTab={activeTab}
              selectedKeyIndex={selectedKeyIndex}
              onSelectKey={handleSelectKey}
              paintMode={paintMode}
              paintColor={paintColor}
              onPaintKeys={handlePaintKeys}
            />
          )}

          {activeTab === 'lighting' && (
            <LightingPanel
              model={connection.model}
              profile={activeProfile}
              paintMode={paintMode}
              paintColor={paintColor}
              onChangePaintMode={setPaintMode}
              onChangePaintColor={setPaintColor}
              onUpdateLight={handleUpdateLight}
              onUpdateCustomColors={(g, updates) =>
                void runAction(() => window.endorfinaApi.updateCustomColors(g, updates))
              }
              onFillCustomGroup={(g, color) =>
                void runAction(() => window.endorfinaApi.fillCustomGroup(g, color))
              }
            />
          )}

          {activeTab === 'keymap' && (
            <KeymapPanel
              model={connection.model}
              profile={activeProfile}
              macros={snapshot.store.macros}
              selectedKeyIndex={selectedKeyIndex}
              onSelectKey={setSelectedKeyIndex}
              onAssignKey={(kIdx: number, tuple: KeyCodeTuple | null, macroBinding?: { macroId: string; stopMode: MacroStopMode; repeatCount: number } | null) =>
                void runAction(() => window.endorfinaApi.assignKey(kIdx, tuple, macroBinding))
              }
              onResetAllKeys={() =>
                void runAction(() => window.endorfinaApi.resetAllKeys(), t('toast.keysReset'))
              }
            />
          )}

          {activeTab === 'macros' && (
            <MacroPanel
              macros={snapshot.store.macros}
              macroMaxBytes={connection.firmwareInfo?.macroMaxBytes ?? 4096}
              onSaveMacro={(macro: MacroDefinition) =>
                void runAction(() => window.endorfinaApi.saveMacro(macro), t('toast.macroSaved'))
              }
              onDeleteMacro={(id: string) =>
                void runAction(() => window.endorfinaApi.deleteMacro(id), t('toast.macroDeleted'))
              }
              onImportMacro={() =>
                void runAction(async () => {
                  const res = await window.endorfinaApi.importMacroFile();
                  if (res) showToast(t('toast.macroImported'));
                })
              }
              onExportMacro={(id, legacy) =>
                void runAction(async () => {
                  const r = await window.endorfinaApi.exportMacroFile(id, legacy);
                  if (r.saved) showToast(t('toast.macroExported', { path: r.path ?? '' }));
                })
              }
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              model={connection.model}
              profile={activeProfile}
              onUpdateSystem={(partial: Partial<SystemSettings>) =>
                void runAction(() => window.endorfinaApi.updateSystem(partial))
              }
              onUpdateDualFunction={(partial: Partial<DualFunctionSettings>) =>
                void runAction(() => window.endorfinaApi.updateDualFunction(partial))
              }
            />
          )}

          {activeTab === 'settings' && (
            <AppPreferencesCard
              preferences={snapshot.store.preferences}
              onUpdatePreferences={(partial: Partial<AppPreferences>) =>
                void runAction(() => window.endorfinaApi.setPreferences(partial))
              }
            />
          )}

          {activeTab === 'hardware' && (
            <HardwarePanel
              snapshot={snapshot}
              onScanDevices={() => void runAction(() => window.endorfinaApi.scanDevices())}
              onConnectHardware={(devPath) =>
                void runAction(
                  () => window.endorfinaApi.connectHardware(devPath),
                  t('toast.connectedUsb')
                )
              }
              onConnectDemo={(pid) =>
                void runAction(
                  () => window.endorfinaApi.connectDemo(pid),
                  t('toast.demoModelUpdated')
                )
              }
              onReadDevice={() =>
                void runAction(
                  () => window.endorfinaApi.readDevice(),
                  t('toast.configRead')
                )
              }
              onClearLog={() => void window.endorfinaApi.clearLog()}
              onCopyText={(t) => void window.endorfinaApi.copyText(t)}
              onLoadUdevRule={handleLoadUdevRule}
            />
          )}
        </div>
      </main>
    </div>
    </I18nProvider>
  );
}

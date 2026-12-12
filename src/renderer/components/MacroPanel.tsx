import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Download,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { DOM_CODE_TO_HID, HID_USAGE_NAMES } from '../../shared/models';
import type { MacroDefinition, MacroEvent, MacroEventKind } from '../../shared/types';
import { useT } from '../i18n/I18nProvider';

interface MacroPanelProps {
  macros: MacroDefinition[];
  macroMaxBytes: number;
  onSaveMacro: (macro: MacroDefinition) => void;
  onDeleteMacro: (id: string) => void;
  onImportMacro: () => void;
  onExportMacro: (id: string, legacyFormat: boolean) => void;
}

const MODIFIER_CODE_TO_BIT: Record<string, { bit: number; label: string }> = {
  ControlLeft: { bit: 0x01, label: 'LCtrl' },
  ShiftLeft: { bit: 0x02, label: 'LShift' },
  AltLeft: { bit: 0x04, label: 'LAlt' },
  MetaLeft: { bit: 0x08, label: 'LWin' },
  ControlRight: { bit: 0x10, label: 'RCtrl' },
  ShiftRight: { bit: 0x20, label: 'RShift' },
  AltRight: { bit: 0x40, label: 'RAlt' },
  MetaRight: { bit: 0x80, label: 'RWin' },
};

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function estimateMacroBytes(eventsCount: number): number {
  return 4 + eventsCount * 4;
}

export const MacroPanel: React.FC<MacroPanelProps> = ({
  macros,
  macroMaxBytes,
  onSaveMacro,
  onDeleteMacro,
  onImportMacro,
  onExportMacro,
}) => {
  const [selectedId, setSelectedId] = useState<string>(macros[0]?.id ?? '');
  const t = useT();
  const [draft, setDraft] = useState<MacroDefinition | null>(null);
  const [recording, setRecording] = useState(false);
  const [useFixedDelay, setUseFixedDelay] = useState(false);
  const [fixedDelayMs, setFixedDelayMs] = useState(25);
  const lastEventTsRef = useRef<number>(0);

  const [manualKind, setManualKind] = useState<MacroEventKind>('key');
  const [manualAction, setManualAction] = useState<'down' | 'up'>('down');
  const [manualButton, setManualButton] = useState<number>(0x04);
  const [manualDelay, setManualDelay] = useState<number>(20);

  useEffect(() => {
    const found = macros.find((m) => m.id === selectedId) ?? macros[0] ?? null;
    if (found) {
      setSelectedId(found.id);
      setDraft(JSON.parse(JSON.stringify(found)));
    } else {
      setDraft(null);
    }
  }, [macros, selectedId]);

  useEffect(() => {
    if (!recording || !draft) return;

    const pushEv = (kind: MacroEventKind, action: 'down' | 'up', button: number, label: string) => {
      const now = performance.now();
      const elapsed = lastEventTsRef.current > 0 ? Math.round(now - lastEventTsRef.current) : 15;
      lastEventTsRef.current = now;
      const delayMs = useFixedDelay ? fixedDelayMs : Math.max(1, Math.min(65535, elapsed));
      const ev: MacroEvent = {
        id: makeId(),
        kind,
        action,
        button,
        delayMs,
        label,
      };
      setDraft((prev) => (prev ? { ...prev, events: [...prev.events, ev] } : prev));
    };

    const handleKey = (action: 'down' | 'up') => (e: KeyboardEvent) => {
      if (e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      const mapped = DOM_CODE_TO_HID[e.code];
      if (!mapped) return;
      pushEv(mapped.kind, action, mapped.code, mapped.label);
    };

    const onDown = handleKey('down');
    const onUp = handleKey('up');
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
    };
  }, [recording, useFixedDelay, fixedDelayMs, draft !== null]);

  const totalUsedBytes = useMemo(() => {
    const allMacros = macros.map((m) => (draft && m.id === draft.id ? draft : m));
    return (
      16 +
      allMacros.length * 2 +
      allMacros.reduce((acc, m) => acc + estimateMacroBytes(m.events.length), 0)
    );
  }, [macros, draft]);

  const usagePct = Math.min(100, Math.round((totalUsedBytes / Math.max(1, macroMaxBytes)) * 100));

  const createNewMacro = () => {
    const fresh: MacroDefinition = {
      id: makeId(),
      name: t('macro.newName', { n: macros.length + 1 }),
      events: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onSaveMacro(fresh);
    setSelectedId(fresh.id);
    setDraft(fresh);
  };

  const addManualEvent = () => {
    if (!draft) return;
    const label =
      manualKind === 'key'
        ? HID_USAGE_NAMES[manualButton] ?? `0x${manualButton.toString(16)}`
        : manualKind === 'modifier'
          ? `Mod 0x${manualButton.toString(16)}`
          : manualKind === 'mouse-button'
            ? `Mouse btn 0x${manualButton.toString(16)}`
            : `${manualKind} ${manualButton}`;
    const ev: MacroEvent = {
      id: makeId(),
      kind: manualKind,
      action: manualAction,
      button: manualButton & 0xff,
      delayMs: Math.max(0, Math.min(65535, manualDelay)),
      label,
    };
    setDraft({ ...draft, events: [...draft.events, ev] });
  };

  const updateEventDelay = (evId: string, delayMs: number) => {
    if (!draft) return;
    setDraft({
      ...draft,
      events: draft.events.map((ev) =>
        ev.id === evId ? { ...ev, delayMs: Math.max(0, Math.min(65535, delayMs)) } : ev
      ),
    });
  };

  const removeEvent = (evId: string) => {
    if (!draft) return;
    setDraft({ ...draft, events: draft.events.filter((ev) => ev.id !== evId) });
  };

  return (
    <div className="panel-grid">
      <section className="card col-4">
        <div className="card-title">
          <span>{t('macro.libraryTitle', { count: macros.length })}</span>
          <div className="topbar-group">
            <button type="button" className="btn btn-sm btn-primary" onClick={createNewMacro}>
              <Plus size={13} /> {t('macro.new')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title={t('macro.importTitle')}
              onClick={onImportMacro}
            >
              <Upload size={13} />
            </button>
          </div>
        </div>

        <div className="field-row">
          <div className="field-label">
            <span>{t('macro.flashMemory')}</span>
            <span className="mono">
              {totalUsedBytes} / {macroMaxBytes} B ({usagePct}%)
            </span>
          </div>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${usagePct}%` }} />
          </div>
        </div>

        <div className="list-scroll" style={{ maxHeight: 360 }}>
          {macros.map((m) => (
            <div
              key={m.id}
              className={`list-item ${selectedId === m.id ? 'active' : ''}`}
              style={{ cursor: 'pointer' }}
              onClick={() => {
                setRecording(false);
                setSelectedId(m.id);
              }}
            >
              <div>
                <strong>{m.name}</strong>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {t('macro.listMeta', { count: m.events.length, bytes: estimateMacroBytes(m.events.length) })}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-icon btn-sm btn-danger"
                title={t('macro.delete')}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteMacro(m.id);
                }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="card col-8">
        {!draft ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            {t('macro.emptyHint')}
          </p>
        ) : (
          <>
            <div className="card-title">
              <input
                className="input"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                style={{ width: 260, fontWeight: 600 }}
              />
              <div className="topbar-group">
                <button
                  type="button"
                  className={`btn btn-sm ${recording ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() => {
                    lastEventTsRef.current = 0;
                    setRecording((r) => !r);
                  }}
                >
                  {recording ? <Square size={13} /> : <Circle size={13} />}
                  {recording ? t('macro.stopRecording') : t('macro.record')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onExportMacro(draft.id, true)}
                  title={t('macro.exportMacTitle')}
                >
                  <Download size={13} /> .mac
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setRecording(false);
                    onSaveMacro(draft);
                  }}
                >
                  <Save size={13} /> {t('macro.saveSync')}
                </button>
              </div>
            </div>

            {recording && (
              <div className="capture-box listening" style={{ cursor: 'default' }}>
                {t('macro.recordingHint')}
              </div>
            )}

            <div className="topbar-group">
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={useFixedDelay}
                  onChange={(e) => setUseFixedDelay(e.target.checked)}
                />
                {t('macro.fixedDelay')}
              </label>
              <input
                type="number"
                className="input"
                min={1}
                max={65535}
                value={fixedDelayMs}
                disabled={!useFixedDelay}
                onChange={(e) => setFixedDelayMs(Number(e.target.value) || 15)}
                style={{ width: 85 }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDraft({ ...draft, events: [] })}
              >
                {t('macro.clearSequence')}
              </button>
            </div>

            <div
              className="topbar-group"
              style={{
                padding: 8,
                background: 'var(--bg-elevated)',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border)',
              }}
            >
              <select
                className="select"
                value={manualKind}
                onChange={(e) => setManualKind(e.target.value as MacroEventKind)}
              >
                <option value="key">{t('macro.kindKey')}</option>
                <option value="modifier">{t('macro.kindModifier')}</option>
                <option value="mouse-button">{t('macro.kindMouseButton')}</option>
                <option value="mouse-x">Mouse ΔX (0x04)</option>
                <option value="mouse-y">Mouse ΔY (0x05)</option>
              </select>
              <select
                className="select"
                value={manualAction}
                onChange={(e) => setManualAction(e.target.value as 'down' | 'up')}
              >
                <option value="down">{t('macro.actionDown')}</option>
                <option value="up">{t('macro.actionUp')}</option>
              </select>
              <input
                type="number"
                className="input"
                value={manualButton}
                onChange={(e) => setManualButton(Number(e.target.value) || 0)}
                style={{ width: 80 }}
                title={t('macro.codeTitle')}
              />
              <input
                type="number"
                className="input"
                value={manualDelay}
                onChange={(e) => setManualDelay(Number(e.target.value) || 0)}
                style={{ width: 80 }}
                title={t('macro.delayTitle')}
              />
              <button type="button" className="btn btn-sm" onClick={addManualEvent}>
                <Plus size={13} /> {t('macro.addEvent')}
              </button>
            </div>

            <div style={{ maxHeight: 260, overflowY: 'auto' }}>
              <table className="log-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t('macro.colType')}</th>
                    <th>{t('macro.colAction')}</th>
                    <th>{t('macro.colCode')}</th>
                    <th>{t('macro.colDelay')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {draft.events.map((ev, i) => (
                    <tr key={ev.id}>
                      <td className="mono">{i + 1}</td>
                      <td>{ev.kind}</td>
                      <td>
                        <span className={`badge ${ev.action === 'down' ? 'accent' : 'info'}`}>
                          {ev.action === 'down' ? t('macro.badgeDown') : t('macro.badgeUp')}
                        </span>
                      </td>
                      <td className="mono">
                        {ev.label ?? `0x${ev.button.toString(16).padStart(2, '0')}`} (0x
                        {ev.button.toString(16).padStart(2, '0')})
                      </td>
                      <td>
                        <input
                          type="number"
                          className="input"
                          min={0}
                          max={65535}
                          value={ev.delayMs}
                          onChange={(e) => updateEventDelay(ev.id, Number(e.target.value) || 0)}
                          style={{ width: 78, padding: '3px 6px' }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-icon btn-sm"
                          onClick={() => removeEvent(ev.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {draft.events.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 16 }}>
                        {t('macro.noEvents')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

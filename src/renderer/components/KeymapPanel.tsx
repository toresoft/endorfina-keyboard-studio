import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, RotateCcw, Trash2 } from 'lucide-react';
import {
  describeAssignment,
  DOM_CODE_TO_HID,
  getLayoutForModel,
  HID_USAGE_NAMES,
  PRESET_ASSIGNMENTS,
  VOLUME_WHEEL_KEYS,
} from '../../shared/models';
import type {
  KeyboardModelSpec,
  KeyboardProfile,
  KeyCodeTuple,
  MacroDefinition,
  MacroStopMode,
} from '../../shared/types';
import { useT } from '../i18n/I18nProvider';

interface KeymapPanelProps {
  model: KeyboardModelSpec;
  profile: KeyboardProfile;
  macros: MacroDefinition[];
  selectedKeyIndex: number | null;
  onSelectKey: (keyIndex: number) => void;
  onAssignKey: (
    keyIndex: number,
    tuple: KeyCodeTuple | null,
    macroBinding?: { macroId: string; stopMode: MacroStopMode; repeatCount: number } | null
  ) => void;
  onResetAllKeys: () => void;
}

type CategoryTab = 'keyboard' | 'office' | 'mouse' | 'media' | 'macro' | 'special';

const MODIFIER_BITS = [
  { bit: 0x01, label: 'LCtrl' },
  { bit: 0x02, label: 'LShift' },
  { bit: 0x04, label: 'LAlt' },
  { bit: 0x08, label: 'LWin' },
  { bit: 0x10, label: 'RCtrl' },
  { bit: 0x20, label: 'RShift' },
  { bit: 0x40, label: 'RAlt' },
  { bit: 0x80, label: 'RWin' },
];

const SORTED_HID_USAGES = Object.entries(HID_USAGE_NAMES)
  .map(([code, name]) => ({ code: Number(code), name }))
  .sort((a, b) => a.code - b.code);

export const KeymapPanel: React.FC<KeymapPanelProps> = ({
  model,
  profile,
  macros,
  selectedKeyIndex,
  onSelectKey,
  onAssignKey,
  onResetAllKeys,
}) => {
  const layout = useMemo(() => getLayoutForModel(model), [model]);
  const t = useT();
  const [catTab, setCatTab] = useState<CategoryTab>('keyboard');
  const [modMask, setModMask] = useState(0);
  const [hidUsage, setHidUsage] = useState(0x04); // 'A'
  const [listeningKey, setListeningKey] = useState(false);

  const [selectedMacroId, setSelectedMacroId] = useState<string>(macros[0]?.id ?? '');
  const [macroStopMode, setMacroStopMode] = useState<MacroStopMode>('release-stop');
  const [macroRepeatCount, setMacroRepeatCount] = useState<number>(1);

  useEffect(() => {
    if (!selectedMacroId && macros.length > 0) {
      setSelectedMacroId(macros[0].id);
    }
  }, [macros, selectedMacroId]);

  useEffect(() => {
    if (!listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mapped = DOM_CODE_TO_HID[e.code];
      if (!mapped) return;
      e.preventDefault();
      e.stopPropagation();
      let mask = 0;
      if (e.ctrlKey) mask |= 0x01;
      if (e.shiftKey) mask |= 0x02;
      if (e.altKey) mask |= 0x04;
      if (e.metaKey) mask |= 0x08;
      if (mapped.kind === 'modifier') {
        setModMask((prev) => prev ^ mapped.code);
      } else {
        setHidUsage(mapped.code);
        setModMask(mask);
      }
      setListeningKey(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningKey]);

  const keyLabelMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const k of layout.keys) map.set(k.keyIndex, k.label);
    for (const wk of VOLUME_WHEEL_KEYS) {
      map.set(
        wk.keyIndex,
        wk.role === 'left'
          ? t('keymap.wheelLeftKey')
          : wk.role === 'push'
            ? t('keymap.wheelPushKey')
            : t('keymap.wheelRightKey')
      );
    }
    return map;
  }, [layout.keys, t]);

  const selectedLabel =
    selectedKeyIndex !== null
      ? keyLabelMap.get(selectedKeyIndex) ?? t('keymap.keyNumber', { n: selectedKeyIndex })
      : null;

  const currentOverride =
    selectedKeyIndex !== null ? profile.keyOverrides[selectedKeyIndex] : undefined;
  const currentMacro =
    selectedKeyIndex !== null ? profile.macroBindings[selectedKeyIndex] : undefined;

  const macroMap = useMemo(() => {
    const map = new Map<string, MacroDefinition>();
    for (const m of macros) map.set(m.id, m);
    return map;
  }, [macros]);

  const allCustomizedKeys = useMemo(() => {
    const ids = new Set<number>([
      ...Object.keys(profile.keyOverrides).map(Number),
      ...Object.keys(profile.macroBindings).map(Number),
    ]);
    return Array.from(ids).sort((a, b) => a - b);
  }, [profile.keyOverrides, profile.macroBindings]);

  const toggleModBit = (bit: number) => {
    setModMask((prev) => prev ^ bit);
  };

  return (
    <div className="panel-grid">
      <section className="card col-7">
        <div className="card-title">
          <span>
            <Keyboard size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('keymap.title')}
          </span>
          {selectedKeyIndex !== null ? (
            <span className="badge accent">
              {t('keymap.selected', { label: selectedLabel ?? '', index: selectedKeyIndex })}
            </span>
          ) : (
            <span className="badge">{t('keymap.selectPrompt')}</span>
          )}
        </div>

        {selectedKeyIndex === null ? (
          <div className="capture-box" style={{ cursor: 'default' }}>
            {t('keymap.emptyHint')}
          </div>
        ) : (
          <>
            <div className="toggle-row">
              <div>
                <h4>{t('keymap.currentFunction', { label: selectedLabel ?? '' })}</h4>
                <p>
                  {currentMacro
                    ? t('keymap.macroNamed', { name: macroMap.get(currentMacro.macroId)?.name ?? currentMacro.macroId })
                    : currentOverride
                      ? `${describeAssignment(currentOverride, t)} [${currentOverride
                          .map((b) => '0x' + b.toString(16).padStart(2, '0'))
                          .join(', ')}]`
                      : t('keymap.firmwareDefault')}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!currentOverride && !currentMacro}
                onClick={() => onAssignKey(selectedKeyIndex, null, null)}
              >
                <RotateCcw size={13} /> {t('keymap.resetKey')}
              </button>
            </div>

            <div className="pill-tabs">
              {(
                [
                  ['keyboard', t('keymap.tabKeyboard')],
                  ['office', t('keymap.tabOffice')],
                  ['mouse', t('keymap.tabMouse')],
                  ['media', t('keymap.tabMedia')],
                  ['macro', t('keymap.tabMacro')],
                  ['special', t('keymap.tabDisable')],
                ] as Array<[CategoryTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`pill-tab ${catTab === id ? 'active' : ''}`}
                  onClick={() => setCatTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {catTab === 'keyboard' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  className={`capture-box ${listeningKey ? 'listening' : ''}`}
                  onClick={() => setListeningKey((v) => !v)}
                >
                  {listeningKey
                    ? t('keymap.captureListening')
                    : t('keymap.captureIdle')}
                </div>

                <div className="field-row">
                  <span className="field-label">{t('keymap.hidKey')}</span>
                  <select
                    className="select"
                    value={hidUsage}
                    onChange={(e) => setHidUsage(Number(e.target.value))}
                  >
                    {SORTED_HID_USAGES.map((u) => (
                      <option key={u.code} value={u.code}>
                        {u.name} (0x{u.code.toString(16).padStart(2, '0').toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-row">
                  <span className="field-label">
                    {t('keymap.modifiers', {
                      mask: modMask.toString(16).padStart(2, '0').toUpperCase(),
                    })}
                  </span>
                  <div className="mod-grid">
                    {MODIFIER_BITS.map((m) => (
                      <button
                        key={m.bit}
                        type="button"
                        className={`mod-chip ${(modMask & m.bit) !== 0 ? 'active' : ''}`}
                        onClick={() => toggleModBit(m.bit)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="topbar-group">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onAssignKey(selectedKeyIndex, [0x20, modMask, hidUsage], null)}
                  >
                    {t('keymap.assign', { what: describeAssignment([0x20, modMask, hidUsage], t) })}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setModMask(0)}
                  >
                    {t('keymap.clearModifiers')}
                  </button>
                </div>
              </div>
            )}

            {catTab === 'office' && (
              <div className="preset-grid">
                {PRESET_ASSIGNMENTS.filter((p) => p.category === 'office').map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="preset-btn"
                    onClick={() => onAssignKey(selectedKeyIndex, p.tuple, null)}
                  >
                    {t(p.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {catTab === 'mouse' && (
              <div className="preset-grid">
                {PRESET_ASSIGNMENTS.filter(
                  (p) => p.category === 'mouse' || p.category === 'dpi'
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="preset-btn"
                    onClick={() => onAssignKey(selectedKeyIndex, p.tuple, null)}
                  >
                    {t(p.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {catTab === 'media' && (
              <div className="preset-grid">
                {PRESET_ASSIGNMENTS.filter(
                  (p) => p.category === 'media' || p.category === 'system'
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="preset-btn"
                    onClick={() => onAssignKey(selectedKeyIndex, p.tuple, null)}
                  >
                    {t(p.labelKey)}
                  </button>
                ))}
              </div>
            )}

            {catTab === 'macro' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {macros.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                    {t('keymap.noMacros')}
                  </p>
                ) : (
                  <>
                    <div className="field-row">
                      <span className="field-label">{t('keymap.macroToRun')}</span>
                      <select
                        className="select"
                        value={selectedMacroId}
                        onChange={(e) => setSelectedMacroId(e.target.value)}
                      >
                        {macros.map((m) => (
                          <option key={m.id} value={m.id}>
                            {t('keymap.macroOption', { name: m.name, count: m.events.length })}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field-row">
                      <span className="field-label">{t('keymap.playbackMode')}</span>
                      <select
                        className="select"
                        value={macroStopMode}
                        onChange={(e) => setMacroStopMode(e.target.value as MacroStopMode)}
                      >
                        <option value="regular">{t('keymap.stopRegular')}</option>
                        <option value="release-stop">{t('keymap.stopReleaseStop')}</option>
                        <option value="toggle">{t('keymap.stopToggle')}</option>
                        <option value="release-immediate">{t('keymap.stopReleaseImmediate')}</option>
                        <option value="fixed-count">{t('keymap.stopFixedCount')}</option>
                      </select>
                    </div>

                    {macroStopMode === 'fixed-count' && (
                      <div className="field-row">
                        <div className="field-label">
                          <span>{t('keymap.repeatCount')}</span>
                          <strong className="mono">{macroRepeatCount}×</strong>
                        </div>
                        <input
                          type="number"
                          className="input"
                          min={1}
                          max={255}
                          value={macroRepeatCount}
                          onChange={(e) =>
                            setMacroRepeatCount(Math.max(1, Math.min(255, Number(e.target.value) || 1)))
                          }
                        />
                      </div>
                    )}

                    <div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          onAssignKey(selectedKeyIndex, null, {
                            macroId: selectedMacroId,
                            stopMode: macroStopMode,
                            repeatCount: macroRepeatCount,
                          })
                        }
                      >
                        {t('keymap.assignMacro', { label: selectedLabel ?? '' })}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {catTab === 'special' && (
              <div className="topbar-group">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => onAssignKey(selectedKeyIndex, [0x20, 0x00, 0x00], null)}
                >
                  {t('keymap.disableKey')}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onAssignKey(selectedKeyIndex, null, null)}
                >
                  {t('keymap.restoreOriginal')}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="card col-5">
        <div className="card-title">
          <span>{t('keymap.remappedTitle', { count: allCustomizedKeys.length })}</span>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={allCustomizedKeys.length === 0}
            onClick={onResetAllKeys}
          >
            <Trash2 size={13} /> {t('keymap.resetAll')}
          </button>
        </div>

        {allCustomizedKeys.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            {t('keymap.allDefault')}
          </p>
        ) : (
          <div className="list-scroll">
            {allCustomizedKeys.map((kIdx) => {
              const ov = profile.keyOverrides[kIdx];
              const mb = profile.macroBindings[kIdx];
              const kName = keyLabelMap.get(kIdx) ?? `key_${kIdx}`;
              const desc = mb
                ? t('keymap.macroNamed', { name: macroMap.get(mb.macroId)?.name ?? mb.macroId })
                : ov
                  ? describeAssignment(ov, t)
                  : '';
              return (
                <div
                  key={kIdx}
                  className={`list-item ${selectedKeyIndex === kIdx ? 'active' : ''}`}
                >
                  <div
                    style={{ cursor: 'pointer', flex: 1 }}
                    onClick={() => onSelectKey(kIdx)}
                  >
                    <strong>{kName}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                      (key_{kIdx})
                    </span>
                    <div style={{ color: 'var(--info-text)', fontSize: 12 }}>{desc}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    title={t('keymap.resetKey')}
                    onClick={() => onAssignKey(kIdx, null, null)}
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

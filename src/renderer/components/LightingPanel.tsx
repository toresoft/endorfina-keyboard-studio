import React from 'react';
import { Brush, Eraser, Lightbulb, LightbulbOff, MousePointerClick, PaintBucket, Sparkles, Trash2 } from 'lucide-react';
import {
  DIRECTION_OPTIONS,
  getMaxBrightness,
  LIGHT_MODES,
  lightModeDescriptionKey,
  lightModeNameKey,
  OFFICIAL_COLOR_PRESETS,
  SURMOUNT_VARIANT_COLORS,
} from '../../shared/models';
import type { MessageKey } from '../../shared/i18n';
import type { KeyboardModelSpec, KeyboardProfile, LightSettings, RgbColor } from '../../shared/types';
import { hexToRgb, rgbToHex } from '../utils/rgbEngine';
import { useT } from '../i18n/I18nProvider';

interface LightingPanelProps {
  model: KeyboardModelSpec;
  profile: KeyboardProfile;
  paintMode: 'brush' | 'eraser';
  paintColor: RgbColor;
  onChangePaintMode: (mode: 'brush' | 'eraser') => void;
  onChangePaintColor: (color: RgbColor) => void;
  onUpdateLight: (partial: Partial<LightSettings>) => void;
  onUpdateCustomColors: (groupIndex: number, updates: Record<number, RgbColor | null>) => void;
  onFillCustomGroup: (groupIndex: number, color: RgbColor | null) => void;
}

const GAMING_PRESETS: Array<{ labelKey: MessageKey; keys: number[]; color: RgbColor }> = [
  {
    labelKey: 'lighting.presetFps',
    keys: [44, 64, 65, 66, 96, 113, 114, 115, 0, 108],
    color: { r: 255, g: 107, b: 26 },
  },
  {
    labelKey: 'lighting.presetMoba',
    keys: [43, 44, 45, 46, 66, 67, 22, 23, 24, 25, 26, 27],
    color: { r: 0, g: 204, b: 255 },
  },
  {
    labelKey: 'lighting.presetTyping',
    keys: [
      43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 64, 65, 66, 67, 68, 69, 70, 71, 72, 85, 86,
      87, 88, 89, 90, 91, 108,
    ],
    color: { r: 255, g: 255, b: 255 },
  },
];

export const LightingPanel: React.FC<LightingPanelProps> = ({
  model,
  profile,
  paintMode,
  paintColor,
  onChangePaintMode,
  onChangePaintColor,
  onUpdateLight,
  onUpdateCustomColors,
  onFillCustomGroup,
}) => {
  const { light } = profile;
  const t = useT();
  const activeModeSpec = LIGHT_MODES.find((m) => m.id === light.mode) ?? LIGHT_MODES[0];
  const maxBrightness = getMaxBrightness(model);
  // Difesa per store salvati con un modello a livelli diversi: il servizio riporta comunque il valore nei limiti
  const brightness = Math.min(light.brightness, maxBrightness);
  const isLedOff = brightness === 0;

  return (
    <div className="panel-grid">
      <section className="card col-8">
        <div className="card-title">
          <span>
            <Sparkles size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('lighting.effectsTitle', { count: LIGHT_MODES.length })}
          </span>
          <span className="badge accent">
            {t('lighting.modeBadge', { id: light.mode, name: t(lightModeNameKey(activeModeSpec.id)) })}
          </span>
        </div>

        <div className="mode-grid">
          {LIGHT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`mode-tile ${light.mode === m.id ? 'active' : ''}`}
              title={t(lightModeDescriptionKey(m.id))}
              onClick={() => onUpdateLight({ mode: m.id })}
            >
              <strong>{t(lightModeNameKey(m.id))}</strong>
              {/* nome ufficiale del firmware, utile solo quando differisce da quello tradotto */}
              {t(lightModeNameKey(m.id)) !== m.name && <span>{m.name}</span>}
            </button>
          ))}
        </div>

        <div className="field-row" style={{ marginTop: 12 }}>
          <p className="mode-description">
            <strong>{t(lightModeNameKey(activeModeSpec.id))}</strong> —{' '}
            {t(lightModeDescriptionKey(activeModeSpec.id))}
          </p>
        </div>
      </section>

      <section className="card col-4">
        <h3 className="card-title">{t('lighting.paramsTitle')}</h3>

        <div className="field-row">
          <div className="field-label">
            <span>{t('lighting.brightness')}</span>
            <strong className="mono">
              {isLedOff ? t('lighting.off') : `${brightness} / ${maxBrightness}`}
            </strong>
          </div>
          <div className="range-with-action">
            <input
              type="range"
              className="range"
              min={0}
              max={maxBrightness}
              step={1}
              value={brightness}
              onChange={(e) => onUpdateLight({ brightness: Number(e.target.value) })}
              aria-label={t('lighting.brightness')}
            />
            {isLedOff ? (
              <button
                type="button"
                className="btn btn-sm"
                title={t('lighting.turnOnTitle', { max: maxBrightness })}
                onClick={() => onUpdateLight({ brightness: maxBrightness })}
              >
                <Lightbulb size={13} /> {t('lighting.turnOn')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                title={t('lighting.turnOffTitle')}
                onClick={() => onUpdateLight({ brightness: 0 })}
              >
                <LightbulbOff size={13} /> {t('lighting.turnOff')}
              </button>
            )}
          </div>
        </div>

        {activeModeSpec.supportsSpeed && (
          <div className="field-row">
            <div className="field-label">
              <span>{t('lighting.speed')}</span>
              <strong className="mono">{light.speed} / 4</strong>
            </div>
            <input
              type="range"
              className="range"
              min={0}
              max={4}
              step={1}
              value={light.speed}
              onChange={(e) => onUpdateLight({ speed: Number(e.target.value) })}
              aria-label={t('lighting.speed')}
            />
          </div>
        )}

        {activeModeSpec.supportsDirection && (
          <div className="field-row">
            <div className="field-label">
              <span>{t('lighting.direction')}</span>
            </div>
            <select
              className="select"
              value={light.direction}
              onChange={(e) => onUpdateLight({ direction: Number(e.target.value) })}
              aria-label={t('lighting.direction')}
            >
              {DIRECTION_OPTIONS[activeModeSpec.directionKind ?? 'horizontal'].map((d) => (
                <option key={d.id} value={d.id}>
                  {t(d.labelKey)}
                </option>
              ))}
            </select>
          </div>
        )}

        {activeModeSpec.isReactive && (
          <div className="toggle-row">
            <div>
              <h4>
                <MousePointerClick size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                {t('lighting.reactiveTitle')}
              </h4>
              <p>{t('lighting.reactiveHint')}</p>
            </div>
          </div>
        )}

        {light.mode === 17 && (
          <div className="field-row">
            <div className="field-label">
              <span>{t('lighting.surmountVariant')}</span>
              <strong className="mono">{t('lighting.group', { n: light.zzccMode + 1 })}</strong>
            </div>
            <div className="pill-tabs">
              {[0, 1, 2, 3].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`pill-tab ${light.zzccMode === v ? 'active' : ''}`}
                  onClick={() => onUpdateLight({ zzccMode: v })}
                  title={rgbToHex(SURMOUNT_VARIANT_COLORS[v]).toUpperCase()}
                >
                  {t('lighting.variant', { n: v + 1 })}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeModeSpec.supportsMultiColor && (
          <div className="toggle-row">
            <div>
              <h4>{t('lighting.multiColor')}</h4>
              <p>{t('lighting.multiColorHint')}</p>
            </div>
            <button
              type="button"
              className={`switch ${light.multiColor ? 'on' : ''}`}
              onClick={() => onUpdateLight({ multiColor: !light.multiColor })}
              aria-label={t('lighting.multiColorToggle')}
            />
          </div>
        )}

        {activeModeSpec.supportsColor && !activeModeSpec.isCustomPerKey && (
          <div className="field-row">
            <div className="field-label">
              <span>{t('lighting.primaryColor')}</span>
              <span className="mono">
                {activeModeSpec.supportsMultiColor && light.multiColor
                  ? t('lighting.rgbActive')
                  : rgbToHex(light.color).toUpperCase()}
              </span>
            </div>
            <div className="swatch-row">
              <input
                type="color"
                value={rgbToHex(light.color)}
                onChange={(e) =>
                  onUpdateLight({ color: hexToRgb(e.target.value), multiColor: false })
                }
                style={{ width: 34, height: 28, border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
              {OFFICIAL_COLOR_PRESETS.map((preset, idx) => {
                const hex = rgbToHex(preset);
                const isSame =
                  (!activeModeSpec.supportsMultiColor || !light.multiColor) &&
                  preset.r === light.color.r &&
                  preset.g === light.color.g &&
                  preset.b === light.color.b;
                return (
                  <button
                    key={`${hex}-${idx}`}
                    type="button"
                    className={`swatch ${isSame ? 'active' : ''}`}
                    style={{ background: hex }}
                    title={hex.toUpperCase()}
                    onClick={() =>
                      onUpdateLight({
                        color: { r: preset.r, g: preset.g, b: preset.b },
                        multiColor: false,
                      })
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {light.mode === 20 && (
          <div
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div className="field-label">
              <strong>{t('lighting.perKeyEditor')}</strong>
              <span className="badge info">{t('lighting.group', { n: light.customGroup + 1 })}</span>
            </div>

            <div className="pill-tabs">
              {[0, 1, 2, 3, 4].map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`pill-tab ${light.customGroup === g ? 'active' : ''}`}
                  onClick={() => onUpdateLight({ customGroup: g })}
                >
                  {t('lighting.group', { n: g + 1 })}
                </button>
              ))}
            </div>

            <div className="topbar-group">
              <button
                type="button"
                className={`btn btn-sm ${paintMode === 'brush' ? 'btn-primary' : ''}`}
                onClick={() => onChangePaintMode('brush')}
              >
                <Brush size={13} /> {t('lighting.brush')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${paintMode === 'eraser' ? 'btn-primary' : ''}`}
                onClick={() => onChangePaintMode('eraser')}
              >
                <Eraser size={13} /> {t('lighting.eraser')}
              </button>
              <input
                type="color"
                value={rgbToHex(paintColor)}
                onChange={(e) => {
                  onChangePaintMode('brush');
                  onChangePaintColor(hexToRgb(e.target.value));
                }}
                style={{ width: 32, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
            </div>

            <div className="swatch-row">
              {OFFICIAL_COLOR_PRESETS.map((preset, idx) => {
                const hex = rgbToHex(preset);
                return (
                  <button
                    key={`${hex}-${idx}`}
                    type="button"
                    className="swatch"
                    style={{ background: hex }}
                    title={hex.toUpperCase()}
                    onClick={() => {
                      onChangePaintMode('brush');
                      onChangePaintColor({ r: preset.r, g: preset.g, b: preset.b });
                    }}
                  />
                );
              })}
            </div>

            <div className="topbar-group">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onFillCustomGroup(light.customGroup, paintColor)}
              >
                <PaintBucket size={13} /> {t('lighting.fillAll')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => onFillCustomGroup(light.customGroup, null)}
              >
                <Trash2 size={13} /> {t('lighting.clearAll')}
              </button>
            </div>

            <div className="field-row">
              <span className="field-label">{t('lighting.quickPresets')}</span>
              <div className="topbar-group">
                {GAMING_PRESETS.map((gp) => (
                  <button
                    key={gp.labelKey}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const batch: Record<number, RgbColor> = {};
                      for (const k of gp.keys) batch[k] = gp.color;
                      onUpdateCustomColors(light.customGroup, batch);
                    }}
                  >
                    {t(gp.labelKey)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

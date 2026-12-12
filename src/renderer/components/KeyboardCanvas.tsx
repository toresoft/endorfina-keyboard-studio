import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MousePointerClick, Volume2, VolumeX, RotateCcw, RotateCw } from 'lucide-react';
import {
  describeAssignment,
  getLayoutForModel,
  LIGHT_MODE_BY_ID,
  VOLUME_WHEEL_KEYS,
} from '../../shared/models';
import {
  getAnimationFamily,
  getBrightnessTable,
  type AnimationFamily,
} from '../../shared/animationTables';
import { LightAnimator, type AnimatorParams } from '../../shared/lightAnimator';
import type {
  KeyboardModelSpec,
  KeyboardProfile,
  LightSettings,
  MacroDefinition,
  RgbColor,
} from '../../shared/types';
import { renderKeyColors, rgbToHex } from '../utils/rgbEngine';
import { useT } from '../i18n/I18nProvider';

interface KeyboardCanvasProps {
  model: KeyboardModelSpec;
  profile: KeyboardProfile;
  macros: MacroDefinition[];
  activeTab: 'lighting' | 'keymap' | 'macros' | 'settings' | 'hardware';
  selectedKeyIndex: number | null;
  onSelectKey: (keyIndex: number) => void;
  paintMode: 'brush' | 'eraser';
  paintColor: RgbColor;
  onPaintKeys: (updates: Record<number, RgbColor | null>) => void;
}

function sameKeyColors(a: Record<number, RgbColor>, b: Record<number, RgbColor>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) {
    const x = a[Number(k)];
    const y = b[Number(k)];
    if (!y || x.r !== y.r || x.g !== y.g || x.b !== y.b) return false;
  }
  return true;
}

function toAnimatorParams(light: LightSettings): AnimatorParams {
  return {
    mode: light.mode,
    brightness: light.brightness,
    speed: light.speed,
    direction: light.direction,
    multiColor: light.multiColor,
    color: light.color,
    zzccMode: light.zzccMode,
  };
}

export const KeyboardCanvas: React.FC<KeyboardCanvasProps> = ({
  model,
  profile,
  macros,
  activeTab,
  selectedKeyIndex,
  onSelectKey,
  paintMode,
  paintColor,
  onPaintKeys,
}) => {
  const layout = useMemo(() => getLayoutForModel(model), [model]);
  const t = useT();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [keyColors, setKeyColors] = useState<Record<number, RgbColor>>({});
  const [isPainting, setIsPainting] = useState(false);
  const pendingPaintRef = useRef<Record<number, RgbColor | null>>({});
  const pressedKeysRef = useRef(new Set<number>());
  const shownColorsRef = useRef<Record<number, RgbColor>>({});

  const customColors = profile.customRgbGroups[profile.light.customGroup] ?? {};
  const isCustomPaintActive = activeTab === 'lighting' && profile.light.mode === 20;
  const isReactivePreview = activeTab === 'lighting' && Boolean(LIGHT_MODE_BY_ID[profile.light.mode]?.isReactive);

  // Il simulatore vive quanto la famiglia di layout; i parametri vengono applicati a ogni fotogramma
  const animator = useMemo(
    () =>
      new LightAnimator(
        getAnimationFamily(model),
        toAnimatorParams(profile.light),
        getBrightnessTable(model)
      ),
    [model]
  );
  const latestRef = useRef({ light: profile.light, customColors });
  latestRef.current = { light: profile.light, customColors };

  // Responsive scaling della tastiera rispetto al viewport
  useEffect(() => {
    const updateScale = () => {
      if (!containerRef.current) return;
      const wheelAllowance = model.hasVolumeWheel ? 142 : 12;
      const availW = Math.max(420, containerRef.current.clientWidth - wheelAllowance);
      const maxH = 300;
      const sW = availW / layout.width;
      const sH = maxH / layout.height;
      setScale(Math.min(1.18, Math.max(0.55, Math.min(sW, sH))));
    };
    updateScale();
    const obs = new ResizeObserver(updateScale);
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, [layout.width, layout.height, model.hasVolumeWheel]);

  // Loop di anteprima (~30fps): il simulatore avanza con il ritmo del thread originale
  useEffect(() => {
    let raf = 0;
    let lastTick = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastTick < 33) return;
      lastTick = now;
      const { light, customColors: colors } = latestRef.current;
      animator.setCustomColors(colors);
      animator.setParams(toAnimatorParams(light));
      animator.advance(now);
      // Le modalità statiche restituiscono sempre gli stessi colori: niente render inutile
      const next = renderKeyColors(layout.keys, animator.led);
      if (!sameKeyColors(shownColorsRef.current, next)) {
        shownColorsRef.current = next;
        setKeyColors(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animator, layout.keys]);

  // Rilascio drag painting e dei tasti "premuti" per l'anteprima reattiva
  useEffect(() => {
    const handleUp = () => {
      setIsPainting(false);
      for (const keyIndex of pressedKeysRef.current) animator.keyUp(keyIndex);
      pressedKeysRef.current.clear();
      const batch = pendingPaintRef.current;
      pendingPaintRef.current = {};
      if (Object.keys(batch).length > 0) {
        onPaintKeys(batch);
      }
    };
    window.addEventListener('mouseup', handleUp);
    return () => window.removeEventListener('mouseup', handleUp);
  }, [animator, onPaintKeys]);

  const macroMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of macros) map.set(m.id, m.name);
    return map;
  }, [macros]);

  const applyPaintToKey = (keyIndex: number) => {
    pendingPaintRef.current[keyIndex] = paintMode === 'eraser' ? null : { ...paintColor };
  };

  const simulateKeyPress = (keyIndex: number) => {
    animator.keyDown(keyIndex);
    pressedKeysRef.current.add(keyIndex);
  };

  const handleKeyMouseDown = (keyIndex: number) => {
    if (isReactivePreview) {
      simulateKeyPress(keyIndex);
      return;
    }
    if (isCustomPaintActive) {
      setIsPainting(true);
      pendingPaintRef.current = {};
      applyPaintToKey(keyIndex);
      return;
    }
    onSelectKey(keyIndex);
  };

  const handleKeyMouseEnter = (keyIndex: number) => {
    if (isCustomPaintActive && isPainting) {
      applyPaintToKey(keyIndex);
    }
  };

  const renderWheelButton = (keyIndex: number, label: string, icon: React.ReactNode) => {
    const override = profile.keyOverrides[keyIndex];
    const macroB = profile.macroBindings[keyIndex];
    const isSelected = selectedKeyIndex === keyIndex;
    const isRemapped = Boolean(override || macroB);
    const titleText = macroB
      ? t('keymap.macroNamed', { name: macroMap.get(macroB.macroId) ?? macroB.macroId })
      : override
        ? describeAssignment(override, t)
        : label;
    return (
      <button
        key={keyIndex}
        type="button"
        className={`wheel-btn ${isSelected ? 'selected' : ''} ${isRemapped ? 'remapped' : ''}`}
        onClick={() => {
          if (isReactivePreview) {
            simulateKeyPress(keyIndex);
            animator.keyUp(keyIndex);
            pressedKeysRef.current.delete(keyIndex);
            return;
          }
          onSelectKey(keyIndex);
        }}
        title={`${label} (key_${keyIndex}) — ${titleText}`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="kb-stage-card">
      <div className="kb-stage-header">
        <div className="kb-stage-title">
          <h2>{model.displayName}</h2>
          <span className="badge">{model.family}</span>
          <span className="badge">
            {t('canvas.regionKeys', { region: model.region, count: layout.keys.length })}
          </span>
          {model.hasVolumeWheel && <span className="badge info">{t('canvas.volumeWheel')}</span>}
          {model.hasDualFunction && <span className="badge purple">Dual Function 60%</span>}
        </div>
        <div className="topbar-group">
          {isReactivePreview ? (
            <span className="badge accent">
              <MousePointerClick size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              {t('canvas.clickToTry')}
            </span>
          ) : isCustomPaintActive ? (
            <span className="badge accent">
              {paintMode === 'eraser' ? t('canvas.dragToErase') : t('canvas.dragToPaint')}
            </span>
          ) : (
            <span className="badge">
              {t('canvas.customizedKeys', {
                count: Object.keys(profile.keyOverrides).length + Object.keys(profile.macroBindings).length,
              })}
            </span>
          )}
        </div>
      </div>

      <div className="kb-viewport" ref={containerRef}>
        <div
          className="kb-chassis"
          style={{
            width: Math.round(layout.width * scale),
            height: Math.round(layout.height * scale),
          }}
        >
          {layout.keys.map((k) => {
            const led = keyColors[k.keyIndex] ?? { r: 0, g: 0, b: 0 };
            const hasLight = led.r + led.g + led.b > 6;
            const hex = rgbToHex(led);
            const override = profile.keyOverrides[k.keyIndex];
            const macroB = profile.macroBindings[k.keyIndex];
            const isSelected = selectedKeyIndex === k.keyIndex;

            const keyName = `${k.label} (key_${k.keyIndex})`;
            const tooltip = macroB
              ? `${keyName} → ${t('keymap.macroNamed', { name: macroMap.get(macroB.macroId) ?? macroB.macroId })}`
              : override
                ? `${keyName} → ${describeAssignment(override, t)}`
                : keyName;

            const keyClasses = [
              'kb-key',
              isSelected ? 'selected' : '',
              macroB ? 'has-macro' : override ? 'remapped' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div
                key={k.keyIndex}
                className={keyClasses}
                title={tooltip}
                onMouseDown={() => handleKeyMouseDown(k.keyIndex)}
                onMouseEnter={() => handleKeyMouseEnter(k.keyIndex)}
                style={{
                  left: k.x * scale,
                  top: k.y * scale,
                  width: Math.max(14, k.w * scale),
                  height: Math.max(14, k.h * scale),
                  borderColor: hasLight ? `rgba(${led.r}, ${led.g}, ${led.b}, 0.72)` : undefined,
                  boxShadow: hasLight
                    ? `0 0 10px rgba(${led.r}, ${led.g}, ${led.b}, 0.42), inset 0 0 8px rgba(${led.r}, ${led.g}, ${led.b}, 0.28)`
                    : undefined,
                  fontSize: Math.max(8, Math.round(10 * scale)),
                }}
              >
                {hasLight && (
                  <div className="kb-key-led" style={{ backgroundColor: hex }} />
                )}
                <span className="kb-key-label">{k.label}</span>
              </div>
            );
          })}
        </div>

        {model.hasVolumeWheel && (
          <div className="wheel-box">
            <div className="wheel-title">
              <Volume2 size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              {t('canvas.wheel')}
            </div>
            {VOLUME_WHEEL_KEYS.map((wk) =>
              renderWheelButton(
                wk.keyIndex,
                wk.role === 'left'
                  ? t('canvas.wheelLeft')
                  : wk.role === 'push'
                    ? t('canvas.wheelPush')
                    : t('canvas.wheelRight'),
                wk.role === 'left' ? (
                  <RotateCcw size={12} />
                ) : wk.role === 'push' ? (
                  <VolumeX size={12} />
                ) : (
                  <RotateCw size={12} />
                )
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};

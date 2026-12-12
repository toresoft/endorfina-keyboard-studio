import React from 'react';
import { Gauge, Layers, Shield } from 'lucide-react';
import { POLLING_RATES } from '../../shared/models';
import type {
  DualFunctionSettings,
  KeyboardModelSpec,
  KeyboardProfile,
  PollingRateValue,
  SystemSettings,
} from '../../shared/types';
import { useT } from '../i18n/I18nProvider';

interface SettingsPanelProps {
  model: KeyboardModelSpec;
  profile: KeyboardProfile;
  onUpdateSystem: (partial: Partial<SystemSettings>) => void;
  onUpdateDualFunction: (partial: Partial<DualFunctionSettings>) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  model,
  profile,
  onUpdateSystem,
  onUpdateDualFunction,
}) => {
  const { system, dualFunction } = profile;
  const t = useT();

  return (
    <div className="panel-grid">
      <section className="card col-6">
        <h3 className="card-title">
          <span>
            <Gauge size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('settings.usbTitle')}
          </span>
        </h3>

        <div className="field-row">
          <span className="field-label">{t('settings.pollingRate')}</span>
          <div className="pill-tabs">
            {POLLING_RATES.map((r) => (
              <button
                key={r.value}
                type="button"
                className={`pill-tab ${system.pollingRate === r.value ? 'active' : ''}`}
                onClick={() => onUpdateSystem({ pollingRate: r.value as PollingRateValue })}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-row">
          <div>
            <h4>N-Key Rollover (NKRO)</h4>
            <p>{t('settings.nkroHint')}</p>
          </div>
          <button
            type="button"
            className={`switch ${system.nKeyRollover ? 'on' : ''}`}
            onClick={() => onUpdateSystem({ nKeyRollover: !system.nKeyRollover })}
          />
        </div>
      </section>

      <section className="card col-6">
        <h3 className="card-title">
          <span>
            <Shield size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('settings.gamingTitle')}
          </span>
        </h3>

        <div className="toggle-row">
          <div>
            <h4>{t('settings.winLock')}</h4>
            <p>{t('settings.winLockHint')}</p>
          </div>
          <button
            type="button"
            className={`switch ${system.winLock ? 'on' : ''}`}
            onClick={() => onUpdateSystem({ winLock: !system.winLock })}
          />
        </div>

        <div className="toggle-row">
          <div>
            <h4>{t('settings.wasdSwap')}</h4>
            <p>{t('settings.wasdSwapHint')}</p>
          </div>
          <button
            type="button"
            className={`switch ${system.wasdSwap ? 'on' : ''}`}
            onClick={() => onUpdateSystem({ wasdSwap: !system.wasdSwap })}
          />
        </div>
      </section>

      <section className="card col-12">
        <div className="card-title">
          <span>
            <Layers size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('settings.dualTitle')}
          </span>
          {!model.hasDualFunction && (
            <span className="badge">
              {t('settings.dualBadge')}
            </span>
          )}
        </div>

        <div className="panel-grid">
          <div className="col-6">
            <div className="toggle-row">
              <div>
                <h4>{t('settings.key1ToF1')}</h4>
                <p>{t('settings.key1ToF1Hint')}</p>
              </div>
              <button
                type="button"
                className={`switch ${dualFunction.key1ToF1 ? 'on' : ''}`}
                onClick={() => onUpdateDualFunction({ key1ToF1: !dualFunction.key1ToF1 })}
              />
            </div>
          </div>

          <div className="col-6">
            <div className="toggle-row">
              <div>
                <h4>{t('settings.keyYToPrint')}</h4>
                <p>{t('settings.keyYToPrintHint')}</p>
              </div>
              <button
                type="button"
                className={`switch ${dualFunction.keyYToPrint ? 'on' : ''}`}
                onClick={() => onUpdateDualFunction({ keyYToPrint: !dualFunction.keyYToPrint })}
              />
            </div>
          </div>

          <div className="col-6">
            <div className="toggle-row">
              <div>
                <h4>{t('settings.keyWToLeft')}</h4>
                <p>{t('settings.keyWToLeftHint')}</p>
              </div>
              <button
                type="button"
                className={`switch ${dualFunction.keyWToLeft ? 'on' : ''}`}
                onClick={() => onUpdateDualFunction({ keyWToLeft: !dualFunction.keyWToLeft })}
              />
            </div>
          </div>

          <div className="col-6">
            <div className="toggle-row">
              <div>
                <h4>{t('settings.altRToLeft')}</h4>
                <p>{t('settings.altRToLeftHint')}</p>
              </div>
              <button
                type="button"
                className={`switch ${dualFunction.altRToLeft ? 'on' : ''}`}
                onClick={() => onUpdateDualFunction({ altRToLeft: !dualFunction.altRToLeft })}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

import React from 'react';
import { Languages } from 'lucide-react';
import { toIntlTag, type LanguagePreference } from '../../shared/i18n';
import type { AppPreferences, ThemePreference } from '../../shared/types';
import { useT } from '../i18n/I18nProvider';

interface AppPreferencesCardProps {
  preferences: AppPreferences;
  onUpdatePreferences: (partial: Partial<AppPreferences>) => void;
}

/** Ogni lingua è scritta nella propria lingua, così resta riconoscibile qualunque sia quella attiva. */
const LANGUAGE_NAMES: Record<Exclude<LanguagePreference, 'system'>, string> = {
  it: 'Italiano',
  en: 'English',
  zh: '简体中文',
};

export const AppPreferencesCard: React.FC<AppPreferencesCardProps> = ({
  preferences,
  onUpdatePreferences,
}) => {
  const t = useT();
  const languages: Array<{ value: LanguagePreference; label: string }> = [
    { value: 'system', label: t('preferences.system') },
    { value: 'it', label: LANGUAGE_NAMES.it },
    { value: 'en', label: LANGUAGE_NAMES.en },
    { value: 'zh', label: LANGUAGE_NAMES.zh },
  ];
  const themes: Array<{ value: ThemePreference; label: string }> = [
    { value: 'system', label: t('preferences.system') },
    { value: 'light', label: t('preferences.themeLight') },
    { value: 'dark', label: t('preferences.themeDark') },
  ];

  return (
    <section className="card col-12">
      <h3 className="card-title">
        <span>
          <Languages size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
          {t('preferences.title')}
        </span>
      </h3>
      <div className="panel-grid">
        <div className="field-row col-6">
          <span className="field-label">{t('preferences.language')}</span>
          <div className="pill-tabs">
            {languages.map((l) => (
              <button
                key={l.value}
                type="button"
                lang={l.value === 'system' ? undefined : toIntlTag(l.value)}
                className={`pill-tab ${preferences.language === l.value ? 'active' : ''}`}
                onClick={() => onUpdatePreferences({ language: l.value })}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row col-6">
          <span className="field-label">{t('preferences.theme')}</span>
          <div className="pill-tabs">
            {themes.map((th) => (
              <button
                key={th.value}
                type="button"
                className={`pill-tab ${preferences.theme === th.value ? 'active' : ''}`}
                onClick={() => onUpdatePreferences({ theme: th.value })}
              >
                {th.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

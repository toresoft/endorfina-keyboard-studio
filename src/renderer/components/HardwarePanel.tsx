import React, { useEffect, useState } from 'react';
import { Copy, Cpu, Download, RefreshCw, Terminal, Trash2, Usb } from 'lucide-react';
import { ENDORFY_MODELS } from '../../shared/models';
import type { AppSnapshot } from '../../shared/types';
import { useLocale, useT } from '../i18n/I18nProvider';

interface HardwarePanelProps {
  snapshot: AppSnapshot;
  onScanDevices: () => void;
  onConnectHardware: (devicePath?: string) => void;
  onConnectDemo: (pid: number) => void;
  onReadDevice: () => void;
  onClearLog: () => void;
  onCopyText: (text: string) => void;
  onLoadUdevRule: () => Promise<string>;
}

export const HardwarePanel: React.FC<HardwarePanelProps> = ({
  snapshot,
  onScanDevices,
  onConnectHardware,
  onConnectDemo,
  onReadDevice,
  onClearLog,
  onCopyText,
  onLoadUdevRule,
}) => {
  const { connection, protocolLog } = snapshot;
  const t = useT();
  const { intlTag } = useLocale();
  const [udevRule, setUdevRule] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void onLoadUdevRule().then(setUdevRule);
  }, [onLoadUdevRule]);

  const udevInstallCmd = [
    'sudo tee /etc/udev/rules.d/70-endorfina-keyboards.rules <<\'EOF\'',
    udevRule,
    'EOF',
    'sudo udevadm control --reload-rules && sudo udevadm trigger --subsystem-match=hidraw --subsystem-match=usb',
  ].join('\n');

  const handleCopyUdev = () => {
    onCopyText(udevInstallCmd);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="panel-grid">
      <section className="card col-7">
        <div className="card-title">
          <span>
            <Usb size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('hardware.devicesTitle')}
          </span>
          <div className="topbar-group">
            <button type="button" className="btn btn-sm" onClick={onScanDevices}>
              <RefreshCw size={13} /> {t('hardware.rescan')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!connection.connected}
              onClick={onReadDevice}
            >
              <Download size={13} /> {t('hardware.readEeprom')}
            </button>
          </div>
        </div>

        {connection.detectedDevices.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            {t('hardware.noDevices')}
          </p>
        ) : (
          <div className="list-scroll">
            {connection.detectedDevices.map((d) => (
              <div key={d.path} className="list-item">
                <div>
                  <div>
                    <strong className="mono">{d.path}</strong> · {d.productName}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    VID:PID{' '}
                    <span className="mono">
                      {d.vid.toString(16).padStart(4, '0').toUpperCase()}:
                      {d.pid.toString(16).padStart(4, '0').toUpperCase()}
                    </span>{' '}
                    · UsagePage:{' '}
                    <span className="mono">
                      {d.usagePage !== null ? `0x${d.usagePage.toString(16).toUpperCase()}` : t('hardware.na')}
                    </span>{' '}
                    · Usage:{' '}
                    <span className="mono">
                      {d.usage !== null ? `0x${d.usage.toString(16).toUpperCase()}` : t('hardware.na')}
                    </span>{' '}
                    · ReportID:{' '}
                    <span className="mono">
                      {d.reportId !== null ? `0x${d.reportId.toString(16).padStart(2, '0')}` : t('hardware.na')}
                    </span>
                  </div>
                </div>
                <div className="topbar-group">
                  {d.isVendorInterface ? (
                    <span className="badge info">{t('hardware.controlChannel')}</span>
                  ) : (
                    <span className="badge">{t('hardware.hidKeyboard')}</span>
                  )}
                  {d.accessible ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={!d.isVendorInterface}
                      onClick={() => onConnectHardware(d.path)}
                    >
                      {t('hardware.connect')}
                    </button>
                  ) : (
                    <span className="badge warning">
                      {t('hardware.permissionDenied')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {connection.firmwareInfo && (
          <div className="toggle-row">
            <div>
              <h4>{t('hardware.firmwareInfo')}</h4>
              <p className="mono">
                {t('hardware.firmwareLine', {
                  keys: connection.firmwareInfo.keyCount,
                  bytes: connection.firmwareInfo.macroMaxBytes,
                  slot: connection.activeHardwareSlot,
                })}
              </p>
            </div>
            <span className="badge success">{connection.mode === 'hardware' ? t('hardware.live') : t('hardware.simulated')}</span>
          </div>
        )}
      </section>

      <section className="card col-5">
        <h3 className="card-title">
          <span>
            <Cpu size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('hardware.demoTitle')}
          </span>
        </h3>

        <div className="field-row">
          <span className="field-label">
            {t('hardware.demoModel', { count: ENDORFY_MODELS.length })}
          </span>
          <select
            className="select"
            value={connection.model.pid}
            onChange={(e) => onConnectDemo(Number(e.target.value))}
          >
            {ENDORFY_MODELS.map((m) => (
              <option key={m.pid} value={m.pid}>
                {m.displayName} — PID 0x{m.pid.toString(16).padStart(4, '0').toUpperCase()} ({m.family})
              </option>
            ))}
          </select>
        </div>

        <div className="field-row">
          <div className="field-label">
            <span>{t('hardware.udevTitle')}</span>
            <button type="button" className="btn btn-sm" onClick={handleCopyUdev}>
              <Copy size={12} /> {copied ? t('hardware.copied') : t('hardware.copyCommand')}
            </button>
          </div>
          <div className="code-block">{udevInstallCmd}</div>
        </div>
      </section>

      <section className="card col-12">
        <div className="card-title">
          <span>
            <Terminal size={15} style={{ verticalAlign: '-2px', marginRight: 6, color: 'var(--accent)' }} />
            {t('hardware.inspectorTitle')}
          </span>
          <button type="button" className="btn btn-sm" onClick={onClearLog}>
            <Trash2 size={13} /> {t('hardware.clearLog')}
          </button>
        </div>

        <div style={{ maxHeight: 280, overflowY: 'auto' }}>
          <table className="log-table">
            <thead>
              <tr>
                <th>{t('hardware.colTime')}</th>
                <th>Dir</th>
                <th>Opcode</th>
                <th>{t('hardware.colDetail')}</th>
                <th>{t('hardware.colHex')}</th>
              </tr>
            </thead>
            <tbody>
              {[...protocolLog].reverse().map((entry) => (
                <tr key={entry.id}>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                    {new Date(entry.timestamp).toLocaleTimeString(intlTag)}
                  </td>
                  <td
                    className={
                      entry.direction === 'TX'
                        ? 'dir-tx'
                        : entry.direction === 'RX'
                          ? 'dir-rx'
                          : entry.direction === 'ERR'
                            ? 'dir-err'
                            : 'dir-info'
                    }
                  >
                    {entry.direction}
                  </td>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                    {entry.opcodeName}
                  </td>
                  <td>{entry.summary}</td>
                  <td className="mono" style={{ color: 'var(--text-muted)' }}>
                    {entry.hex.slice(0, 59)}
                    {entry.hex.length > 59 ? ' …' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

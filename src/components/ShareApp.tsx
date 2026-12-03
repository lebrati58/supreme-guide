import { useEffect, useState } from 'react';
import { Modal } from './Bits';
import { t } from '../i18n';

/** The game's own address (home page), whatever screen we are on. */
export const appUrl = () => `${location.origin}${location.pathname}`;

/**
 * “Show the game to someone”: a big QR code made on the phone (works in airplane mode), a Share
 * button with a short message in the player's language, and how to install it on the home screen.
 */
export function ShareApp({ className = 'btn' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!open || qr) return;
    import('qrcode').then((Q) => Q.toDataURL(appUrl(), { margin: 1, width: 260 })).then(setQr).catch(() => {});
  }, [open, qr]);
  const share = async () => {
    const url = appUrl();
    try {
      if (navigator.share) await navigator.share({ title: 'Supreme Guide', text: t('shareApp.text'), url });
      else { await navigator.clipboard.writeText(`${t('shareApp.text')} ${url}`); setCopied(true); }
    } catch { /* cancelled */ }
  };
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>📲 {t('shareApp.btn')}</button>
      {open && (
        <Modal label={t('shareApp.btn')} onClose={() => setOpen(false)}>
          <div className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
            <h2 style={{ margin: 0 }}>📲 {t('shareApp.btn')}</h2>
            <p style={{ margin: 0 }}>{t('shareApp.scan')}</p>
            {qr ? <img src={qr} width={240} height={240} alt={t('shareApp.qrAlt')} className="live-qr" /> : <div style={{ width: 240, height: 240 }} aria-hidden="true" />}
            <p className="small" style={{ margin: 0, color: 'var(--ink-2)', overflowWrap: 'anywhere' }} dir="ltr">{appUrl()}</p>
            <button className="btn block green" onClick={share}>{t('shareApp.share')}</button>
            {copied && <p className="small" role="status" style={{ margin: 0 }}>{t('shareApp.copied')}</p>}
            <p className="small" style={{ margin: '12px 0 0', color: 'var(--ink-2)' }}>{t('shareApp.install')}</p>
            <button className="btn ghost block" style={{ color: 'var(--ink)' }} onClick={() => setOpen(false)}>{t('common.close')}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

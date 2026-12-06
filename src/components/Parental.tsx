import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { Modal } from './Bits';
import { Mascot } from './Mascot';
import { go } from '../router';
import { fmtNum, t } from '../i18n';
import { todayKey } from '../game/rng';
import { activitySummary, trackActivity } from '../game/progression';
import { hashPin, loadParental, overLimit, saveParental, validPin, type Parental } from '../game/parental';

// A tiny shared store so the pause screen and the parents' corner see the same settings.
let cache: Parental | null = null;
const listeners = new Set<(p: Parental) => void>();
async function getParental() { cache ??= await loadParental(); return cache; }
async function setParental(p: Parental) { cache = p; await saveParental(p); listeners.forEach((f) => f(p)); }
function useParental(): Parental | null {
  const [p, setP] = useState<Parental | null>(cache);
  useEffect(() => { void getParental().then(setP); listeners.add(setP); return () => { listeners.delete(setP); }; }, []);
  return p;
}

const TICK = 30_000;
/** Counts play time (app visible) for the active profile, every 30 s. */
export function PlayTimeTracker() {
  const { update } = useApp();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') update((p) => trackActivity(p, todayKey(), { ms: TICK }));
    }, TICK);
    return () => clearInterval(id);
  }, [update]);
  return null;
}

/** For kid profiles over today's limit: a friendly pause, with Road bingo (eyes on the landscape) still allowed. */
export function PauseScreen({ path }: { path: string }) {
  const { profile } = useApp();
  const par = useParental();
  const [asking, setAsking] = useState(false);
  const day = todayKey();
  const todayMs = profile.activity?.[day]?.ms ?? 0;
  if (!par || !overLimit(par, profile.kidMode, todayMs, day) || path.startsWith('bingo')) return null;
  return (
    <div className="pause-screen" role="alertdialog" aria-label={t('parents.pauseTitle')}>
      <div className="card stack" style={{ maxWidth: 480, textAlign: 'center' }}>
        <Mascot mood="idle" text={t('parents.pauseMascot', { name: profile.name })} />
        <h1 style={{ margin: 0 }}>🌄 {t('parents.pauseTitle')}</h1>
        <button className="btn big green" onClick={() => go('/bingo')}>🎯 {t('parents.pauseBingo')}</button>
        {asking ? <PinPad label={t('parents.pinAsk')} onPin={async (pin) => {
          if ((await hashPin(pin)) !== par.pinHash) return false;
          await setParental({ ...par, extraMs: { [day]: (par.extraMs?.[day] ?? 0) + 15 * 60_000 } });
          setAsking(false); return true;
        }} /> : <button className="btn ghost" onClick={() => setAsking(true)}>🔓 {t('parents.more15')}</button>}
      </div>
    </div>
  );
}

function PinPad({ label, onPin }: { label: string; onPin: (pin: string) => Promise<boolean> }) {
  const [pin, setPin] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (!validPin(pin)) { setBad(true); return; } const ok = await onPin(pin); setBad(!ok); if (!ok) setPin(''); }}>
      <label className="small" htmlFor="pin">{label}</label>
      <input id="pin" className="input" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} style={{ textAlign: 'center', letterSpacing: '.5em', fontSize: 24 }} />
      {bad && <p className="small" role="alert" style={{ margin: 0, color: 'var(--red-d)' }}>{t('parents.pinWrong')}</p>}
      <button className="btn blue" type="submit" disabled={pin.length !== 4}>{t('parents.pinOk')}</button>
    </form>
  );
}

/** Profile → Parents' corner: each player's week, and the daily limit for kid profiles, behind a PIN. */
export function ParentsCorner() {
  const { profiles } = useApp();
  const par = useParental();
  const [open, setOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const close = () => { setOpen(false); setUnlocked(false); };
  const day = todayKey();
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>👨‍👩‍👧 {t('parents.title')}</button>
      {open && par && (
        <Modal label={t('parents.title')} onClose={close}>
          <div className="stack">
            <h2 style={{ margin: 0 }}>👨‍👩‍👧 {t('parents.title')}</h2>
            {!par.pinHash ? (
              <>
                <p className="small" style={{ margin: 0, color: 'var(--ink-2)' }}>{t('parents.pinCreateHelp')}</p>
                <PinPad label={t('parents.pinCreate')} onPin={async (pin) => { await setParental({ ...par, pinHash: await hashPin(pin) }); setUnlocked(true); return true; }} />
              </>
            ) : !unlocked ? (
              <PinPad label={t('parents.pinAsk')} onPin={async (pin) => { const ok = (await hashPin(pin)) === par.pinHash; if (ok) setUnlocked(true); return ok; }} />
            ) : (
              <>
                <h3 style={{ margin: 0 }}>{t('parents.week')}</h3>
                {profiles.map((p) => {
                  const s = activitySummary(p, day);
                  return (
                    <div key={p.id} className="parents-row">
                      <b>{p.avatar} {p.name}{p.kidMode ? ' 🧒' : ''}</b>
                      <span className="small">{t('parents.stats', { min: fmtNum(Math.round(s.ms / 60_000)), n: fmtNum(s.answered), pct: s.answered ? Math.round((100 * s.correct) / s.answered) : 0, c: s.countries.length })}</span>
                    </div>
                  );
                })}
                <p className="small" style={{ margin: 0, color: 'var(--ink-2)' }}>{t('parents.statsHelp')}</p>
                <h3 style={{ margin: 0 }}>⏱️ {t('parents.limit')}</h3>
                <div className="chips" role="radiogroup" aria-label={t('parents.limit')}>
                  {[0, 15, 30, 45, 60, 90].map((m) => (
                    <button key={m} className={`chip ${(par.limitMin ?? 0) === m ? 'on' : ''}`} aria-pressed={(par.limitMin ?? 0) === m}
                      onClick={() => void setParental({ ...par, limitMin: m || undefined })}>{m ? t('parents.minutes', { n: m }) : t('parents.noLimit')}</button>
                  ))}
                </div>
                <p className="small" style={{ margin: 0, color: 'var(--ink-2)' }}>{t('parents.limitHelp')}</p>
                <button className="link-btn" style={{ color: 'var(--ink-2)' }} onClick={() => void setParental({ ...par, pinHash: undefined }).then(close)}>{t('parents.pinRemove')}</button>
              </>
            )}
            <button className="btn ghost block" style={{ color: 'var(--ink)' }} onClick={close}>{t('common.close')}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

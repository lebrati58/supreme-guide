import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { Mascot } from './Mascot';
import { Modal } from './Bits';
import { store } from '../storage/db';
import { go } from '../router';
import { t } from '../i18n';
import { AVATARS } from '../game/progression';

/**
 * First launch, in 3 big-button questions (name & avatar, age, travelling soon?), skippable.
 * Shown once, only to a brand-new player (nothing played yet, a single default profile).
 */
export function Onboarding() {
  const { profile, profiles, update } = useApp();
  const [show, setShow] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(profile.avatar);

  useEffect(() => {
    let alive = true;
    const fresh = profiles.length === 1 && profile.stats.answered === 0 && Object.keys(profile.stamps).length === 0;
    void store.get<boolean>('onboarded').then((done) => {
      if (!alive) return;
      if (done) return;
      if (fresh) setShow(true);
      else void store.set('onboarded', true); // existing players never see it
    });
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (to?: string) => { void store.set('onboarded', true); setShow(false); if (to) go(to); };
  if (!show) return null;

  return (
    <Modal label={t('onb.title')} onClose={() => finish()}>
      <div className="stack onboarding">
        {step === 0 && (
          <>
            <Mascot mood="welcome" text={t('onb.q1')} />
            <input className="input" value={name} maxLength={24} autoFocus onChange={(e) => setName(e.target.value)} placeholder={t('onb.namePh')} aria-label={t('onb.namePh')} />
            <div className="chips">{AVATARS.map((a) => <button key={a} className={`chip ${avatar === a ? 'on' : ''}`} aria-pressed={avatar === a} onClick={() => setAvatar(a)} aria-label={t('profile.avatarAria', { avatar: a })}>{a}</button>)}</div>
            <button className="btn big green" onClick={() => { update((p) => { if (name.trim()) p.name = name.trim(); p.avatar = avatar; }); setStep(1); }}>{t('onb.next')}</button>
          </>
        )}
        {step === 1 && (
          <>
            <Mascot mood="idle" text={t('onb.q2')} />
            <button className="btn big" onClick={() => { update((p) => { p.kidMode = true; }); setStep(2); }}>🧸 {t('onb.kid')}</button>
            <button className="btn big blue" onClick={() => { update((p) => { p.kidMode = false; }); setStep(2); }}>🎒 {t('onb.big')}</button>
          </>
        )}
        {step === 2 && (
          <>
            <Mascot mood="takeoff" text={t('onb.q3')} />
            <button className="btn big green" onClick={() => finish('/trips')}>✈️ {t('onb.travel')}</button>
            <button className="btn big blue" onClick={() => finish(profile.kidMode ? '/kids' : '/quiz/quick')}>🎲 {t('onb.play')}</button>
          </>
        )}
        <button className="link-btn" style={{ color: 'var(--ink-2)' }} onClick={() => finish()}>{t('onb.later')}</button>
        <p className="small" style={{ margin: 0, textAlign: 'center', color: 'var(--ink-2)' }} aria-hidden="true">{'●'.repeat(step + 1)}{'○'.repeat(2 - step)}</p>
      </div>
    </Modal>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state';
import { store } from '../storage/db';
import { Mascot } from '../components/Mascot';
import { SvgWorldMap } from '../components/SvgWorldMap';
import { MODE_META, modeLabel } from '../transport/trips';
import { countryName } from '../i18n/content';
import { fmtNum, t } from '../i18n';
import { href } from '../router';
import { recapIsEmpty, recapYear, yearRecap, type YearRecap } from '../game/recap';
import type { Trip } from '../types';

const B = import.meta.env.BASE_URL;

/** “My year in travels”: a few cards to swipe through, then an image to share. Works offline. */
export default function Recap({ year: asked }: { year?: number }) {
  const { profile, byIso3, world110 } = useApp();
  const year = asked ?? recapYear() ?? new Date().getFullYear();
  const [trips, setTrips] = useState<Trip[] | null>(null);
  useEffect(() => { void store.getTrips().then(setTrips); }, []);
  const r = useMemo(() => (trips ? yearRecap(profile, trips, year) : null), [profile, trips, year]);
  const [i, setI] = useState(0);
  if (!r) return <div className="page" />;

  const name = profile.name;
  if (recapIsEmpty(r)) {
    return (
      <div className="page stack recap">
        <h1>🎆 {t('recap.title', { year: String(year) })}</h1>
        <Mascot mood="idle" text={t('recap.empty', { name, year: String(year) })} />
        <a className="btn big green" href={href('/trips')}>🧳 {t('recap.emptyBtn')}</a>
      </div>
    );
  }

  const visited = new Set(r.newCountries);
  const pct = r.answered ? Math.round((100 * (r.correct ?? 0)) / r.answered) : r.answered === null && r.totalAnswered ? Math.round((100 * r.totalCorrect) / r.totalAnswered) : 0;
  const slides = [
    <div key="intro" className="stack">
      <Mascot mood="welcome" text={t('recap.intro', { name, year: String(year) })} />
      <div className="recap-big" aria-hidden="true">{profile.avatar}</div>
    </div>,
    <div key="trips" className="stack">
      <h2>🧳 {t('recap.tripsTitle')}</h2>
      {r.trips ? (
        <>
          <div className="stat-row two">
            <div className="stat"><b className="recap-num">{fmtNum(r.trips)}</b><span className="small">{t('recap.trips')}</span></div>
            <div className="stat"><b className="recap-num">≈ {fmtNum(r.km)}</b><span className="small">{t('recap.km')}</span></div>
          </div>
          {r.topMode && <p className="recap-line">{MODE_META[r.topMode].emoji} {t('recap.topMode', { mode: modeLabel(r.topMode) })}</p>}
          {r.longest && <p className="recap-line">{MODE_META[r.longest.mode].emoji} {t('recap.longest', { title: r.longest.title, km: fmtNum(r.longest.km) })}</p>}
          <p className="small dim" style={{ margin: 0 }}>{t('recap.tripsNote')}</p>
        </>
      ) : <p>{t('recap.noTrips')}</p>}
    </div>,
    <div key="countries" className="stack">
      <h2>🛂 {t('recap.countries')}</h2>
      <div className="recap-num" style={{ textAlign: 'center' }}>{fmtNum(r.newCountries.length)}</div>
      {world110 && <SvgWorldMap world={world110} label={t('recap.countries')} classOf={(_n, iso) => (iso && visited.has(iso) ? 'visited' : undefined)} />}
      {r.newCountries.length ? (
        <p className="recap-flags">{r.newCountries.slice(0, 24).map((iso) => { const c = byIso3.get(iso); return <span key={iso} title={c ? countryName(c) : iso}>{c?.flag || '🏳️'}</span>; })}{r.newCountries.length > 24 ? ' …' : ''}</p>
      ) : <p>{t('recap.noCountries')}</p>}
    </div>,
    <div key="quiz" className="stack">
      <h2>🎯 {t('recap.quizTitle')}</h2>
      <div className="stat-row two">
        <div className="stat"><b className="recap-num">{fmtNum(r.answered ?? r.totalAnswered)}</b><span className="small">{t('recap.questions')}</span></div>
        <div className="stat"><b className="recap-num"><bdi dir="ltr">{pct} %</bdi></b><span className="small">{t('recap.accuracy')}</span></div>
      </div>
      {r.answered === null && <p className="small dim" style={{ margin: 0 }}>{t('recap.allTime')}</p>}
      <div className="stat-row">
        <div className="stat"><b>🏅 {fmtNum(r.badges)}</b><span className="small">{t('recap.badges')}</span></div>
        <div className="stat"><b>🔥 {fmtNum(r.bestDaily)}</b><span className="small">{t('recap.bestDaily')}</span></div>
        <div className="stat"><b>🧸 {fmtNum(r.stickers)}</b><span className="small">{t('recap.stickers')}</span></div>
      </div>
    </div>,
    <div key="outro" className="stack">
      <Mascot mood="perfect" text={t('recap.outro', { name, next: String(year + 1) })} />
      <ShareYear r={r} name={`${profile.avatar} ${name}`} />
      <button className="btn ghost block" onClick={() => setI(0)}>🔁 {t('recap.again')}</button>
    </div>,
  ];
  const last = slides.length - 1;
  return (
    <div className="page stack recap">
      <h1>🎆 {t('recap.title', { year: String(year) })}</h1>
      <div className="recap-dots" aria-hidden="true">{slides.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}</div>
      <section className="card recap-card" key={i} aria-live="polite">{slides[i]}</section>
      <div className="row" style={{ gap: 10 }}>
        <button className="btn" style={{ flex: 1 }} disabled={i === 0} onClick={() => setI(i - 1)}>{t('common.back')}</button>
        {i < last && <button className="btn green" style={{ flex: 2 }} onClick={() => setI(i + 1)}>{t('common.next')}</button>}
      </div>
    </div>
  );
}

/** Draws the year on a 1080×1350 image (no network) and shares it, or saves it when sharing files isn't possible. */
function ShareYear({ r, name }: { r: YearRecap; name: string }) {
  const [msg, setMsg] = useState('');
  const make = async () => {
    const W = 1080, H = 1350;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (!g) return;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#0b1f4d'); grad.addColorStop(1, '#173a8a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const img = await new Promise<HTMLImageElement | null>((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = `${B}brand/mascot-round-256.png`; });
    if (img) g.drawImage(img, W / 2 - 110, 70, 220, 220);
    g.textAlign = 'center'; g.fillStyle = '#ffd166';
    g.font = `800 64px ${font}`; g.fillText(t('recap.title', { year: String(r.year) }), W / 2, 380, W - 80);
    g.fillStyle = '#ffffff'; g.font = `700 52px ${font}`; g.fillText(name, W / 2, 460, W - 80);
    const rows: [string, string][] = [
      ['🧳', `${fmtNum(r.trips)} · ${t('recap.trips')}`],
      ['🛣️', `≈ ${fmtNum(r.km)} ${t('recap.km')}`],
      ['🛂', `${fmtNum(r.newCountries.length)} · ${t('recap.countries')}`],
      ['🎯', `${fmtNum(r.answered ?? r.totalAnswered)} · ${t('recap.questions')}`],
      ['🏅', `${fmtNum(r.badges)} · ${t('recap.badges')}`],
    ];
    g.font = `600 46px ${font}`;
    rows.forEach(([e, s], k) => { g.fillText(`${e}  ${s}`, W / 2, 600 + k * 120, W - 80); });
    g.fillStyle = '#ffd166'; g.font = `800 44px ${font}`; g.fillText('SUPREME GUIDE', W / 2, H - 110);
    g.fillStyle = '#cfe0ff'; g.font = `500 32px ${font}`; g.fillText('Every Journey Is a Game!', W / 2, H - 60);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    if (!blob) return;
    const file = new File([blob], `supreme-guide-${r.year}.png`, { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: t('recap.title', { year: String(r.year) }) }); return; }
    } catch { return; /* cancelled */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg(t('recap.saved'));
  };
  return (
    <>
      <button className="btn big green block" onClick={() => void make()}>📸 {t('recap.share')}</button>
      {msg && <p className="small" role="status" style={{ margin: 0, textAlign: 'center' }}>{msg}</p>}
    </>
  );
}

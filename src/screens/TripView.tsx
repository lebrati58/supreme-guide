import Duel from './Duel';
import { ShareApp } from '../components/ShareApp';
import { Bingo } from '../components/Bingo';
import { routeCells } from '../game/bingo';
import { buildMemoryQuiz } from '../game/memory';
import { KidsQuiz } from '../components/KidsQuiz';
import { buildKidQuiz, type KidQuestion } from '../game/kids';
import { useLandmarkPhotos } from '../data/photos';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Airport, LngLat, Question, Trip, WikiCard } from '../types';
import { useApp } from '../state';
import { store, requestPersistence } from '../storage/db';
import { geometryNote, MODE_META, stopFractions } from '../transport/trips';
import { flightStatus } from '../transport/flight';
import { formatDuration, formatLocal } from '../transport/time';
import { loadAirports, loadCities, loadGeoFeatures, loadTravelInfo } from '../data/loaders';
import type { GeoFeatures } from '../game/nature';
import type { City } from '../types';
import { buildRouteCtx } from '../game/route';
import { buildGuide } from '../game/guide';
import { GuidePanel } from '../components/GuidePanel';
import { aiConfigured, fetchAiQuestions } from '../transport/aiGuide';
import { PhrasesCard } from '../components/Phrases';
import { InterestPicker } from '../components/Interests';
import type { Domain } from '../content/knowledge';
import { legendFor } from '../content/legendary';
import { haversineKm, locateOnPath, pointAlong } from '../geo/geo';
import { buildSession } from '../game/engine';
import { mulberry32, hashString } from '../game/rng';
import { buildWikiPack, nearestCard, wikiNearby, wikiSummary } from '../transport/wiki';
import { LANDMARKS } from '../content/landmarks';
import { Quiz, type QuizResult } from '../components/Quiz';
import { Mascot } from '../components/Mascot';
import { Confetti, Modal } from '../components/Bits';
import { go, href } from '../router';
import type { MapMarker } from '../map/WorldMap';
import type { Mood } from '../game/mascot';
import { fmtDate, fmtNum, locale, t, type Key } from '../i18n';
import { countryName, journeyStop, journeyTitle, lmFact, lmName, stopNote } from '../i18n/content';
import { play } from '../game/sfx';

const WorldMap = lazy(() => import('../map/WorldMap'));

interface Geo { pos: LngLat; accuracy: number; speed: number | null; at: number }

function useGeo(enabled: boolean) {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => { setError(null); setGeo({ pos: [p.coords.longitude, p.coords.latitude], accuracy: p.coords.accuracy, speed: p.coords.speed, at: p.timestamp }); },
      (e) => setError(e.code === 1 ? t('trip.gpsDenied') : t('trip.gpsNoSignal')),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);
  return { geo, error };
}

function useNow(ms = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export default function TripView({ id }: { id: string }) {
  const app = useApp();
  const { byIso3, getWorld50, online, profile, stamp, update, toast, game } = app;
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  const [world, setWorld] = useState<Awaited<ReturnType<typeof getWorld50>> | null>(null);
  const [tz, setTz] = useState<{ from?: string; to?: string }>({});
  const [gpsOn, setGpsOn] = useState(false);
  const [askInterests, setAskInterests] = useState(false);
  const [quiz, setQuiz] = useState<Question[] | null>(null);
  const [duel, setDuel] = useState(false);
  const [memQuiz, setMemQuiz] = useState<Question[] | null>(null);
  const [memDuel, setMemDuel] = useState(false);
  const [bingo, setBingo] = useState(false);
  const [memDone, setMemDone] = useState<QuizResult | null>(null);
  const [kidQuiz, setKidQuiz] = useState<KidQuestion[] | null>(null);
  const photos = useLandmarkPhotos();
  const [done, setDone] = useState<QuizResult | null>(null);
  const [mood, setMood] = useState<Mood>('takeoff');
  const [packing, setPacking] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(0);
  const [parkedAt, setParkedAt] = useState(0);
  const [card, setCard] = useState<WikiCard | null>(null);
  const [detailed, setDetailed] = useState(false);
  const now = useNow(trip?.mode === 'flight' ? 15000 : 30000);
  const { geo, error: geoErr } = useGeo(gpsOn);
  const discovered = useRef(new Set<string>());
  const autoPacked = useRef(false);

  useEffect(() => { store.getTrip(id).then((t) => setTrip(t ?? null)); getWorld50().then(setWorld).catch(() => {}); }, [id, getWorld50]);
  const [cities, setCities] = useState<City[]>([]);
  useEffect(() => { loadCities().then(setCities).catch(() => {}); }, []);
  const [geoData, setGeoData] = useState<GeoFeatures | undefined>(undefined);
  useEffect(() => { loadGeoFeatures().then(setGeoData).catch(() => {}); }, []);
  const [extras, setExtras] = useState<{ airports?: Airport[]; drive?: Record<string, 'l' | 'r'> }>({});
  useEffect(() => {
    Promise.all([loadAirports().catch(() => undefined), loadTravelInfo().catch(() => undefined)]).then(([airports, info]) => setExtras({ airports, drive: info?.drive }));
  }, []);
  const [view, setView] = useState<'quiz' | 'guide'>(() => { try { return localStorage.getItem('sg.tripView') === 'guide' ? 'guide' : 'quiz'; } catch { return 'quiz'; } });
  const chooseView = (v: 'quiz' | 'guide') => { setView(v); try { localStorage.setItem('sg.tripView', v); } catch { /* private mode */ } };
  useEffect(() => {
    if (trip?.flight) loadAirports().then((a) => setTz({ from: a.find((x) => x.iata === trip.flight!.from)?.tz, to: a.find((x) => x.iata === trip.flight!.to)?.tz }));
  }, [trip?.flight]);

  const save = useCallback((fn: (t: Trip) => void) => {
    setTrip((cur) => {
      if (!cur) return cur;
      const next = structuredClone(cur);
      fn(next);
      void store.putTrip(next);
      return next;
    });
  }, []);

  const explore = !!trip && trip.distanceKm < 0.2; // walking “explore around” mode
  const fractions = useMemo(() => (trip ? stopFractions(trip) : []), [trip]);
  const ccMap = useMemo(() => new Map([...byIso3.values()].map((c) => [c.iso3, c.iso2])), [byIso3]);
  const route = useMemo(() => (trip && cities.length ? buildRouteCtx(trip, cities, ccMap, geoData, extras) : null), [trip?.id, trip?.geometry, trip?.wiki, cities, ccMap, geoData, extras]); // eslint-disable-line react-hooks/exhaustive-deps
  const lang = locale();
  const guide = useMemo(() => (route && trip ? buildGuide(route, game, trip.wiki ?? [], MODE_META[trip.mode].emoji) : []), [route, game, trip?.wiki, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------ progress (GPS > schedule > manual)
  const progress = useMemo(() => {
    if (!trip) return { fraction: 0, source: 'manual' as const, position: [0, 0] as LngLat };
    if (geo && !explore) {
      const loc = locateOnPath(trip.geometry, geo.pos);
      const tol = trip.mode === 'walk' ? 1 : trip.mode === 'flight' ? 300 : 40;
      if (loc.offKm < tol) return { fraction: loc.fraction, source: 'gps' as const, position: geo.pos };
    }
    if (trip.flight) {
      const st = flightStatus(trip.flight, trip.geometry, now);
      return { fraction: st.fraction, source: 'schedule' as const, position: st.position, status: st };
    }
    if (trip.depUtc && trip.arrUtc) {
      const f = Math.min(1, Math.max(0, (now - trip.depUtc) / (trip.arrUtc - trip.depUtc)));
      return { fraction: f, source: 'schedule' as const, position: pointAlong(trip.geometry, f) };
    }
    const f = trip.progress ?? 0;
    return { fraction: f, source: 'manual' as const, position: explore && geo ? geo.pos : pointAlong(trip.geometry, f) };
  }, [trip, geo, now, explore]);

  useEffect(() => {
    if (trip && Math.abs((trip.progress ?? 0) - progress.fraction) > 0.01 && progress.source !== 'manual') save((t) => { t.progress = progress.fraction; });
  }, [progress.fraction, progress.source]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentIdx = useMemo(() => {
    if (!trip?.countries.length) return -1;
    let k = 0;
    trip.countries.forEach((c, i) => { if (c.at <= progress.fraction + 1e-6) k = i; });
    return k;
  }, [trip, progress.fraction]);
  const current = trip && currentIdx >= 0 ? byIso3.get(trip.countries[currentIdx].iso3) : undefined;

  // ------------------------------------------------ driver safety lock
  const moving = !!geo && (geo.speed ?? 0) > 5; // > 18 km/h
  const driver = trip?.role === 'driver';
  const parked = Date.now() - parkedAt < 10 * 60000;
  // Driver: locked while moving; without a GPS fix, only a recent “I’m parked” confirmation unlocks.
  const locked = driver && (moving || (!geo && !parked));

  // ------------------------------------------------ POIs
  const pois = useMemo(() => {
    if (!trip) return [];
    const near = (lng: number, lat: number) => {
      const r = explore ? 5 : trip.mode === 'flight' ? 80 : 25;
      return explore ? haversineKm(trip.geometry[0], [lng, lat]) < r : locateOnPath(trip.geometry, [lng, lat]).offKm < r;
    };
    return LANDMARKS.filter((l) => near(l.lng, l.lat));
  }, [trip, explore]);

  // walking: proximity discovery
  useEffect(() => {
    if (!trip || trip.mode !== 'walk' || !geo) return;
    const candidates = [...pois.map((l) => ({ key: l.id, title: l.wiki, lat: l.lat, lng: l.lng })), ...(trip.wiki ?? []).filter((w) => w.lat !== undefined).map((w) => ({ key: w.title, title: w.title, lat: w.lat!, lng: w.lng! }))];
    for (const c of candidates) {
      if (discovered.current.has(c.key)) continue;
      if (haversineKm(geo.pos, [c.lng, c.lat]) < 0.15) {
        discovered.current.add(c.key);
        const cached = trip.wiki?.find((w) => w.title === c.title || w.title === decodeURIComponent(c.title).replace(/_/g, ' '));
        if (cached) setCard(cached); else void wikiSummary(c.title).then((s) => s && setCard(s));
        toast({ icon: '📍', title: t('trip.discovered'), body: t('trip.discoveredBody') });
        break;
      }
    }
  }, [geo, pois, trip, toast]);

  // walking explore: fetch nearby wiki POIs once when online
  useEffect(() => {
    if (!trip || !explore || !online || (trip.wiki && trip.wiki.length)) return;
    void (async () => {
      const near = await wikiNearby(trip.geometry[0], 3000, 15);
      const cards = (await Promise.all(near.slice(0, 12).map((n) => wikiSummary(n.title, n.lang)))).filter((x): x is WikiCard => !!x)
        .map((c) => { const n = near.find((x) => x.title === c.title); return { ...c, lat: c.lat ?? n?.lat, lng: c.lng ?? n?.lng }; });
      if (cards.length) save((t) => { t.wiki = cards; t.packLang = locale(); });
    })();
  }, [trip?.id, explore, online]); // eslint-disable-line react-hooks/exhaustive-deps

  if (trip === undefined) return <div className="page"><p>{t('trip.loading')}</p></div>;
  if (trip === null) return <div className="page"><h1>{t('trip.notFound')}</h1><a className="btn" href={href('/trips')}>{t('trip.back')}</a></div>;

  const meta = MODE_META[trip.mode];
  const title = trip.curatedId ? journeyTitle({ id: trip.curatedId, title: trip.title }) : trip.title;
  const legend = legendFor(trip.curatedId);
  const stopLabel = (s: Trip['stops'][number], i: number) => (trip.curatedId ? journeyStop(trip.curatedId, i, s) : s.name);
  const st = 'status' in progress ? progress.status : undefined;
  const nearCard = trip.wiki ? nearestCard(trip.wiki, progress.position) : null;

  const markers: MapMarker[] = [
    ...(explore ? [] : trip.stops.map((s, i) => ({ s, i })).filter(({ s }) => !s.note).map(({ s, i }, k, arr) => ({ id: `s${i}`, lngLat: [s.lng, s.lat] as LngLat, kind: (k === arr.length - 1 || k === 0 ? 'end' : 'stop') as MapMarker['kind'], label: stopLabel(s, i) }))),
    ...pois.map((l) => ({ id: l.id, lngLat: [l.lng, l.lat] as LngLat, kind: 'poi' as const, emoji: l.emoji, label: `${lmName(l)} — ${lmFact(l)}` })),
    ...(trip.wiki ?? []).filter((w) => w.lat !== undefined && explore).map((w) => ({ id: w.title, lngLat: [w.lng!, w.lat!] as LngLat, kind: 'poi' as const, emoji: '📖', label: w.title, onClick: () => setCard(w) })),
    ...(!explore && progress.fraction > 0 && progress.fraction < 1 && progress.source !== 'gps' ? [{ id: 'veh', lngLat: progress.position, kind: 'vehicle' as const, emoji: meta.emoji, estimated: true, label: t('trip.estPos') }] : []),
    ...(geo ? [{ id: 'gps', lngLat: geo.pos, kind: 'gps' as const, label: t('trip.gpsPos', { m: Math.round(geo.accuracy) }) }] : []),
  ];

  const startQuiz = (domainsArg?: Domain[]) => {
    const domains = domainsArg ?? profile.settings.interests;
    const focus = trip.countries.slice(Math.max(0, currentIdx), currentIdx + 3).map((c) => c.iso3);
    // Little travellers: picture questions read aloud, about the trip's countries first.
    if (profile.kidMode) {
      setDone(null);
      setKidQuiz(buildKidQuiz(game, photos ?? {}, { count: 5, rnd: mulberry32(hashString(trip.id + 'kids' + Date.now())), focus: trip.countries.map((c) => c.iso3) }));
      setTimeout(() => document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      return;
    }
    // Questions come from the route itself (its places, landmarks and countries) — never from elsewhere.
    const qs = buildSession(game, {
      count: 6, rnd: mulberry32(hashString(trip.id + (trip.answeredIds?.length ?? 0) + Date.now())), focus: focus.length ? focus : undefined,
      route: route ? { ...route, progress: progress.fraction } : undefined,
      exclude: new Set(trip.answeredIds), surpriseRate: 0.12, focusRate: 1, maxDifficulty: profile.kidMode ? 2 : undefined, domains,
    });
    // The route is running dry: ask once which domains the player enjoys for the extra questions.
    if (!domains && qs.some((q) => q.general)) { setAskInterests(true); return; }
    setDone(null); setQuiz(qs);
    setTimeout(() => document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  /** Duel on one phone: the same route questions for every player (one-tap questions only). */
  const duelQuestions = (n: number) => {
    const focus = trip.countries.slice(Math.max(0, currentIdx), currentIdx + 3).map((c) => c.iso3);
    return buildSession(game, {
      count: n + 6, rnd: mulberry32(hashString(trip.id + 'duel' + Date.now())), focus: focus.length ? focus : undefined,
      route: route ? { ...route, progress: progress.fraction } : undefined, surpriseRate: 0, focusRate: 1,
      domains: profile.settings.interests,
    }).filter((q) => q.options && q.answer !== undefined).slice(0, n);
  };

  /** Memory quiz: only what the guide told on this route, in the order of the journey. */
  // Computed only once the trip is complete (cheap: it reads the route data already built for the guide).
  const memoryQuestions = trip.completedAt && route ? buildMemoryQuiz(route, game, mulberry32(hashString(trip.id + 'memory'))) : [];
  const finishMemory = (r: QuizResult) => {
    setMemQuiz(null); setMemDone(r);
    if (r.correct === r.total) update((p) => { p.records = { ...p.records, memoryPerfect: (p.records?.memoryPerfect ?? 0) + 1 }; });
    setMood(r.correct === r.total ? 'perfect' : 'idle');
  };
  const scrollStage = () => setTimeout(() => document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);

  const finishQuiz = (r: QuizResult) => {
    setQuiz(null); setDone(r);
    save((t) => { t.answeredIds = [...(t.answeredIds ?? []), ...r.answers.map((a) => a.id)]; });
    const reached = trip.countries.filter((_c, i) => i <= Math.max(0, currentIdx)).map((c) => c.iso3);
    const added = stamp(reached, trip.mode);
    added.forEach((iso) => toast({ icon: byIso3.get(iso)?.flag || '🛂', title: t('trip.stamp', { country: (() => { const c = byIso3.get(iso); return c ? countryName(c) : iso; })() }), body: t('trip.stampBody') }));
    setMood(r.correct === r.total ? 'perfect' : 'idle');
  };

  const complete = () => {
    save((t) => { t.completedAt = Date.now(); t.progress = 1; });
    stamp(trip.countries.map((c) => c.iso3), trip.mode);
    update((p) => { p.stats.tripsCompleted++; });
    setMood('landing'); setCelebrate((c) => c + 1);
    play('landing');
  };

  const download = async () => {
    setPacking(t('plan.preparing'));
    await requestPersistence();
    try {
      const titles = pois.map((l) => decodeURIComponent(l.wiki).replace(/_/g, ' '));
      const cards = online ? await buildWikiPack(trip.geometry, titles, (d, n) => setPacking(t('trip.downloading', { d, n }))) : [];
      // Warm landmark photos & question images too.
      const ai = online && aiConfigured() && cards.length ? await fetchAiQuestions(trip, cards, title) : [];
      save((t) => { t.wiki = cards.length ? cards : t.wiki; t.packAt = Date.now(); t.packLang = locale(); t.ai = ai.length ? ai : undefined; });
      toast({ icon: '📦', title: t('trip.readyOffline'), body: t('trip.readyOfflineBody', { n: cards.length }) });
    } finally { setPacking(null); }
  };

  // On demand: as soon as the trip is open with a connection, prepare its place cards in the player's
  // language (once per language), so the guide and the Wikipedia questions are ready — offline too.
  if (online && !explore && !packing && !autoPacked.current && (!trip.packAt || trip.packLang !== locale())) {
    autoPacked.current = true;
    setTimeout(() => { void download(); }, 0);
  }

  return (
    <div className="page stack">
      {celebrate > 0 && <Confetti key={celebrate} />}
      {askInterests && (
        <Modal label={t('interests.title')} onClose={() => { setAskInterests(false); startQuiz([]); }}>
          <h2 style={{ marginTop: 0 }}>{t('interests.title')}</h2>
          <p>{t('interests.routeDry')}</p>
          <InterestPicker saveLabel={t('interests.play')} onSave={(d) => { update((p) => { p.settings.interests = d; }); setAskInterests(false); startQuiz(d); }} />
        </Modal>
      )}
      {locked && <DriverLock moving={moving} gps={gpsOn} audioGuide={view === 'guide'} onEnableGps={() => setGpsOn(true)} onParked={() => setParkedAt(Date.now())} />}
      <div className="row spread">
        <a className="link-btn" href={href('/trips')}>{t('trip.backShort')}</a>
        <div className="row">
          {trip.packAt ? <span className="pill on">📦 {t('trip.downloaded')}</span> : <span className="pill">{t('trip.notDownloaded')}</span>}
        </div>
      </div>
      <h1>{meta.emoji} {title}</h1>
      {trip.mode === 'car' && !driver && !trip.completedAt && <NightCarTip />}
      <p className="dim small" style={{ marginTop: -6 }}>
        {trip.label && <>{trip.label} · </>}{fmtNum(trip.distanceKm)} km · {geometryNote(trip.geometrySource)}
      </p>

      <Mascot mood={trip.completedAt ? 'landing' : driver ? 'driver' : online ? mood : 'offline'} nonce={done ? 1 : 0} />

      {world && (
        <div style={{ position: 'relative' }}>
          <Suspense fallback={<div className="map-wrap"><div className="map tall" /></div>}>
            <WorldMap world={world} route={explore ? undefined : trip.geometry} progress={progress.fraction} markers={markers} fit="route" tall detailed={detailed && online}
              highlight={new Set(trip.countries.map((c) => c.iso3))} visited={new Set(Object.keys(profile.stamps))} label={t('trip.mapLabel', { title })} />
          </Suspense>
          <div className="map-overlay tl">
            {progress.source === 'gps' ? <span className="map-badge gps">{t('trip.badgeGps')}</span>
              : progress.source === 'schedule' ? <span className="map-badge est">{t('trip.badgeEst')}</span>
              : !explore ? <span className="map-badge">{t('trip.badgeManual')}</span> : null}
          </div>
          <div className="map-overlay tr">
            <button className="chip" style={{ background: 'rgba(11,31,77,.85)' }} disabled={!online} onClick={() => setDetailed((d) => !d)} title={online ? '' : t('trip.detailedOffline')}>
              {detailed && online ? t('trip.simple') : t('trip.detailed')}
            </button>
          </div>
        </div>
      )}

      {/* ------------- status */}
      <section className="card stack">
        {trip.flight && st && (
          <>
            <div className="row spread">
              <b className="display" style={{ fontSize: 'calc(22px * var(--ts))' }}>{st.phase === 'before' ? t('flight.before') : st.phase === 'enroute' ? t('flight.enroute') : t('flight.arrived')}</b>
              <span className="pill">{Math.round(progress.fraction * 100)}%</span>
            </div>
            <div className="xp-bar"><i style={{ width: `${progress.fraction * 100}%` }} /></div>
            <div className="small">
              {trip.flight.from} {tz.from ? formatLocal(trip.flight.depUtc + trip.flight.delayMin * 60000, tz.from, true) : trip.flight.depLocal} → {trip.flight.to} {tz.to ? formatLocal(trip.flight.arrUtc + trip.flight.delayMin * 60000, tz.to, true) : trip.flight.arrLocal}
              {trip.flight.delayMin ? ` · ${t('flight.delayInfo', { min: trip.flight.delayMin })}` : ''}
              {st.phase === 'before' && ` · ${t('flight.departsIn', { d: formatDuration(trip.flight.depUtc + trip.flight.delayMin * 60000 - now) })}`}
              {st.phase === 'enroute' && ` · ${t('flight.toGo', { d: formatDuration(st.remainingMs) })}`}
            </div>
            {trip.flight.scheduleSource === 'estimated' && <p className="notice small">{t('flight.estimatedNotice')}</p>}
            <p className="small dim" style={{ margin: 0 }}>{t('flight.disclaimer')}</p>
            <div className="chips">
              {[15, 30, 60].map((m) => <button key={m} className="chip" onClick={() => save((t) => { t.flight!.delayMin += m; })}>{t('flight.addDelay', { m })}</button>)}
              {trip.flight.delayMin !== 0 && <button className="chip" onClick={() => save((t) => { t.flight!.delayMin = 0; })}>{t('flight.resetDelay')}</button>}
            </div>
          </>
        )}
        {!trip.flight && !explore && (
          <>
            <div className="row spread"><b className="display" style={{ fontSize: 'calc(22px * var(--ts))' }}>{trip.completedAt ? t('trip.complete') : `${meta.emoji} ${t('trip.onTheWay')}`}</b><span className="pill">{Math.round(progress.fraction * 100)}%</span></div>
            <div className="xp-bar"><i style={{ width: `${progress.fraction * 100}%` }} /></div>
            {progress.source === 'manual' && (
              <div className="field">
                <label htmlFor="at">{t('trip.whereNow')}</label>
                <select id="at" className="input" value={nearestStopIndex(fractions, progress.fraction)} onChange={(e) => save((t) => { t.progress = fractions[Number(e.target.value)]; })}>
                  {trip.stops.map((s, i) => <option key={i} value={i}>{stopLabel(s, i)}{s.note ? ` (${stopNote(s.note)})` : ''}</option>)}
                </select>
              </div>
            )}
          </>
        )}
        {explore && <p className="small">{t('trip.exploreHelp')}</p>}
        <div className="row">
          <button className={`btn small ${gpsOn ? 'green' : 'ghost'}`} onClick={() => { setGpsOn((g) => !g); if (!gpsOn) update((p) => { p.settings.gpsConsent = true; }); }}>
            🛰️ {gpsOn ? t('trip.gpsOn') : t('trip.useGps')}
          </button>
          {gpsOn && geo && <span className="small dim">±{Math.round(geo.accuracy)} m{geo.speed !== null ? ` · ${Math.round((geo.speed ?? 0) * 3.6)} km/h` : ''}</span>}
          {gpsOn && geoErr && <span className="small dim">{geoErr}</span>}
        </div>
      </section>

      {/* ------------- play: quiz or guide */}
      <div className="seg" role="tablist" aria-label={t('guide.modeAria')}>
        <button role="tab" aria-selected={view === 'quiz'} className={view === 'quiz' ? 'on' : ''} onClick={() => chooseView('quiz')}>{t('guide.tabQuiz')}</button>
        <button role="tab" aria-selected={view === 'guide'} className={view === 'guide' ? 'on' : ''} onClick={() => chooseView('guide')}>{t('guide.tabGuide')}</button>
      </div>
      <section id="stage" className="card gold stack" style={{ color: 'var(--ink)', scrollMarginTop: 70 }}>
        {view === 'guide' ? (
          route ? <GuidePanel facts={guide} progress={progress.fraction} pathKm={route.pathKm} explore={route.explore} /> : <p>{t('trip.loading')}</p>
        ) : kidQuiz ? (
          <KidsQuiz questions={kidQuiz} title={t('kids.title')} onFinish={(r) => {
            setKidQuiz(null);
            finishQuiz({ correct: r.firstTry, total: r.total, xp: r.xp, answers: [] });
          }} />
        ) : memQuiz ? (
          <Quiz questions={memQuiz} title={`🧳 ${t('mem.title')}`} onFinish={finishMemory} joker />
        ) : bingo ? (
          <Bingo mode={trip.mode} saveKey={`bingo-trip-${trip.id}`} routeCells={route ? routeCells(route, game) : []} progress={progress.fraction}
            driverProfileId={driver ? profile.id : undefined} onExit={() => setBingo(false)} />
        ) : memDuel ? (
          <Duel build={() => memoryQuestions} driverProfileId={driver ? profile.id : undefined} onExit={() => setMemDuel(false)} />
        ) : duel ? (
          <Duel build={duelQuestions} driverProfileId={driver ? profile.id : undefined} onExit={() => setDuel(false)} />
        ) : quiz ? (
          <Quiz questions={quiz} title={current ? t('trip.stageQuizOf', { flag: current.flag, country: countryName(current) }) : t('trip.stageQuiz')} onFinish={finishQuiz} finishLabel={t('trip.collectStamps')} joker />
        ) : (
          <>
            <h2 style={{ margin: 0 }}>{current ? <>{current.flag} {progress.source === 'schedule' && trip.flight ? t('trip.probablyOver', { country: countryName(current) }) : t('trip.nowIn', { country: countryName(current) })}</> : t('trip.overWater')}</h2>
            {done && <p style={{ margin: 0 }}><b>{done.correct}/{done.total}</b> {t('trip.correctXp', { xp: done.xp })}</p>}
            <button className="btn big blue" disabled={locked} onClick={() => startQuiz()}>🎯 {done ? t('trip.nextStage') : t('trip.playStage')}</button>
            {!trip.completedAt && <button className="btn" disabled={locked} onClick={() => { setBingo(true); scrollStage(); }}>🎯 {t('bingo.tripBtn')}</button>}
            <button className="btn" disabled={locked} onClick={() => { setDuel(true); setTimeout(() => document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }}>🛋️ {t('duel.tripBtn')}</button>
            {trip.completedAt && <ShareApp className="btn ghost small" />}
            {trip.completedAt && memoryQuestions.length > 0 && (
              <div className="stack memory-box">
                <b>🧳 {t('mem.title')}</b>
                <span className="small">{t('mem.pitch', { n: memoryQuestions.length })}</span>
                {memDone && <span className="small"><b>{memDone.correct}/{memDone.total}</b> · {t(memScoreKey(memDone.correct, memDone.total))}</span>}
                <div className="row">
                  <button className="btn green" onClick={() => { setMemDone(null); setMemQuiz(memoryQuestions); scrollStage(); }}>🧳 {memDone ? t('mem.again') : t('mem.play')}</button>
                  <button className="btn" onClick={() => { setMemDuel(true); scrollStage(); }}>🛋️ {t('mem.duel')}</button>
                </div>
              </div>
            )}
            {!trip.completedAt && progress.fraction > 0.9 && <button className="btn green" onClick={complete}>{t('trip.arrived')}</button>}
            {!trip.completedAt && progress.fraction <= 0.9 && <button className="link-btn" style={{ color: 'var(--ink)' }} onClick={complete}>{t('trip.markComplete')}</button>}
          </>
        )}
      </section>

      {/* ------------- local phrases (legendary journeys) */}
      {legend && <PhrasesCard legend={legend} />}

      {/* ------------- countries timeline */}
      {trip.countries.length > 0 && !explore && (
        <section className="card stack">
          <h3>{t('trip.countriesAlong', { n: trip.countries.length })}</h3>
          <div className="timeline">
            {trip.countries.map((c, i) => {
              const k = byIso3.get(c.iso3);
              const cls = i < currentIdx ? 'done' : i === currentIdx ? 'now' : '';
              return <a key={c.iso3} href={href(`/country/${c.iso3}`)} className={`tl ${cls}`} style={{ color: 'inherit', textDecoration: 'none' }}><span className="dot" />{k?.flag} {k ? countryName(k) : c.iso3} <span className="dim small">· {Math.round(c.at * 100)}%</span></a>;
            })}
          </div>
          <p className="small dim" style={{ margin: 0 }}>{t('trip.countriesNote')}</p>
        </section>
      )}

      {/* ------------- did you know */}
      {(nearCard || (trip.wiki && trip.wiki.length > 0)) && (
        <section className="stack">
          <h3>{t('trip.didYouKnow')}</h3>
          {(explore ? trip.wiki!.slice(0, 6) : nearCard ? [nearCard] : []).map((w) => <WikiTile key={w.title} w={w} onOpen={() => setCard(w)} />)}
        </section>
      )}

      {/* ------------- offline */}
      <section className="card stack">
        <h3>{t('trip.offlinePack')}</h3>
        <p className="small dim" style={{ margin: 0 }}>
          {t('trip.offlineExplain')}
        </p>
        {trip.packAt && <p className="small">{t('trip.downloadedAt', { date: fmtDate(trip.packAt), n: trip.wiki?.length ?? 0 })}</p>}
        <button className="btn blue" disabled={!!packing || !online} onClick={download}>{packing ?? (trip.packAt ? t('trip.refreshPack') : `⬇️ ${t('trip.download')}`)}</button>
        {!online && <p className="small dim">{t('trip.connectToDownload')}</p>}
      </section>

      <div className="row spread">
        <button className="link-btn" onClick={async () => { if (confirm(t('trip.deleteConfirm'))) { await store.deleteTrip(trip.id); go('/trips'); } }}>{t('trip.delete')}</button>
        <span className="small dim">{t('trip.created', { date: fmtDate(trip.createdAt, { dateStyle: 'medium' }) })}</span>
      </div>

      {card && (
        <Modal label={card.title} onClose={() => setCard(null)}>
          <h2>{card.title}</h2>
          {card.thumb && <img className="monument-photo" src={card.thumb} alt="" />}
          <p>{card.extract}</p>
          <p className="small"><a href={card.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--sky-2)' }}>Wikipedia (CC BY-SA) ↗</a></p>
          <div className="row">
            <button className="btn" onClick={() => { setCard(null); startQuiz(); }}>{t('trip.quizHere')}</button>
            <button className="btn ghost small" style={{ color: 'var(--ink)' }} onClick={() => setCard(null)}>{t('common.close')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function nearestStopIndex(fr: number[], f: number) {
  let best = 0;
  fr.forEach((x, i) => { if (Math.abs(x - f) < Math.abs(fr[best] - f)) best = i; });
  return best;
}

function WikiTile({ w, onOpen }: { w: WikiCard; onOpen: () => void }) {
  return (
    <button className="wiki-card" onClick={onOpen} style={{ border: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
      {w.thumb ? <img src={w.thumb} alt="" loading="lazy" /> : <div style={{ width: 84, height: 84, borderRadius: 12, background: 'var(--photo-bg)', display: 'grid', placeItems: 'center', fontSize: 34 }}>📖</div>}
      <div><b>{w.title}</b><p>{w.extract}</p><span className="small" style={{ color: 'var(--ink-2)' }}>Wikipedia · CC BY-SA</span></div>
    </button>
  );
}

function DriverLock({ moving, gps, audioGuide, onEnableGps, onParked }: { moving: boolean; gps: boolean; audioGuide: boolean; onEnableGps: () => void; onParked: () => void }) {
  return (
    <div className="lock-screen" role="alertdialog" aria-label={t('lock.aria')}>
      <div className="stack" style={{ maxWidth: 420 }}>
        <div className="big">🛑</div>
        <h1>{t('lock.title')}</h1>
        <p>{moving ? t('lock.moving') : gps ? t('lock.waitingGps') : t('lock.intro')}</p>
        {!gps && <button className="btn green" onClick={onEnableGps}>{t('lock.enableGps')}</button>}
        {!moving && <button className="btn ghost" onClick={onParked}>{t('lock.parked')}</button>}
        {audioGuide && <p className="notice small">{t('lock.audio')}</p>}
        <p className="small dim">{t('lock.tip')}</p>
      </div>
    </div>
  );
}

/** Night drive: a bright back-seat screen dazzles the driver — say it once (per night), kindly. */
function NightCarTip() {
  const night = document.documentElement.dataset.theme === 'night';
  const key = `nightCarTip-${new Date().toDateString()}`;
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  if (!night || hidden) return null;
  return (
    <p className="notice small row" role="note">
      <span className="grow">🌙 {t('night.carTip')}</span>
      <button className="btn small" onClick={() => { try { localStorage.setItem(key, '1'); } catch { /* private mode */ } setHidden(true); }}>{t('night.carTipOk')}</button>
    </p>
  );
}

/** “Elephant memory” for a perfect score, kind words otherwise. */
function memScoreKey(correct: number, total: number) {
  const r = correct / total;
  return (r === 1 ? 'mem.score.perfect' : r >= 0.75 ? 'mem.score.great' : r >= 0.5 ? 'mem.score.good' : 'mem.score.again') as Key;
}


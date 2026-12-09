import { useMemo } from 'react';
import { useApp } from '../state';
import { formatEstimate } from '../components/Quiz';
import { curatedQuestions } from '../i18n/content';
import { fmtDate, t } from '../i18n';
import { href } from '../router';
import { toggleFavorite } from '../game/favorites';
import type { Question } from '../types';

/** The right answer of a saved question, as plain text. */
function answerText(q: Question): string | null {
  if (q.options && q.answer !== undefined) return q.options[q.answer] ?? null;
  if (q.order?.length) return q.order.map((o) => o.label).join(' → ');
  if (q.estimate) return formatEstimate(q.estimate, q.estimate.value);
  return q.targetName ?? null;
}

/** “Curiosity notebook”: the facts the player kept with ☆. Stored on the device, works offline. */
export default function Notebook() {
  const { profile, update } = useApp();
  // Questions from the hand-written banks are shown in the current language (their ids are stable).
  const banks = useMemo(() => new Map([...curatedQuestions(), ...curatedQuestions('knowledge')].map((q) => [q.id, q])), []);
  const list = profile.favorites ?? [];
  return (
    <div className="page stack">
      <h1>⭐ {t('fav.title')}</h1>
      <p className="small dim" style={{ margin: 0 }}>{t('fav.count', { n: list.length })}</p>
      {list.length === 0 && <p className="dim">{t('fav.empty')}</p>}
      {list.map(({ q: saved, at }) => {
        const q = banks.get(saved.id) ?? saved;
        const answer = answerText(q);
        return (
          <article key={saved.id} className="card stack fav-card" data-fav-card={saved.id}>
            <div className="row spread">
              <span className="small dim">{fmtDate(at, { dateStyle: 'medium' })}</span>
              <button type="button" className="chip fav-btn on" aria-label={t('fav.remove')} title={t('fav.remove')} onClick={() => update((p) => { toggleFavorite(p, saved); })}>
                <span aria-hidden="true">★</span>
              </button>
            </div>
            <b>{q.prompt}</b>
            {q.clue && !q.photoOnly && <span className="small">{q.clue}</span>}
            {answer && <p style={{ margin: 0 }}>✅ <b>{t('fav.answer')}</b> {answer}</p>}
            {q.explanation && <p style={{ margin: 0 }}>{q.explanation}</p>}
            {q.source && <a className="small" href={q.source.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--sky-2)' }}>{t('quiz.source')}: {q.source.label} ↗</a>}
          </article>
        );
      })}
      <a className="btn ghost" href={href('/passport')}>{t('common.back')}</a>
    </div>
  );
}

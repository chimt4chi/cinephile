import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Minus, Play, Plus } from 'lucide-react';
import Artwork from './Artwork';
import { formatAirDate } from '../services/format';
import { isTv } from '../services/tv';

const seasonLabel = (s) => (s === 0 ? 'Specials' : `Season ${s}`);
// More seasons than this go in a drop-down instead of a row of buttons
const MAX_SEASON_CHIPS = 6;

/**
 * Season choice + episode list. `active` = { season, episode } marks the current episode.
 * `compact` leaves out pictures and synopses (player side panel). With no episode metadata
 * (show has no IMDb ID) it falls back to picking season and episode by number.
 */
export default function EpisodePicker({ episodes = [], active = null, activeProgress = 0, compact = false, onSelect }) {
  const seasons = useMemo(() => [...new Set(episodes.map(e => e.season))], [episodes]);
  const defaultSeason = active?.season ?? seasons.find(s => s > 0) ?? seasons[0] ?? 1;
  const [season, setSeason] = useState(defaultSeason);
  const listRef = useRef(null);

  // Follow the player when it moves to another season (auto-next, next button)
  useEffect(() => {
    if (active?.season != null) setSeason(active.season);
  }, [active?.season]);

  // Side panel: keep the playing episode in view without moving the page
  useEffect(() => {
    const list = listRef.current;
    const row = compact && list?.querySelector('.episode-row.active');
    if (row) list.scrollTop = row.offsetTop - list.clientHeight / 3;
  }, [compact, season, active?.episode, episodes.length]);

  if (!episodes.length) return <ManualEpisodePicker key={`${active?.season}-${active?.episode}`} active={active} onSelect={onSelect} />;

  const list = episodes.filter(e => e.season === season);
  const asChips = isTv() || seasons.length <= MAX_SEASON_CHIPS;

  return (
    <div className={`episode-picker ${compact ? 'is-compact' : ''}`}>
      {seasons.length > 1 && (asChips ? (
        <div className="chip-row" role="group" aria-label="Season">
          {seasons.map(s => (
            <button key={s} type="button" aria-pressed={season === s} className={`chip ${season === s ? 'active' : ''}`} onClick={() => setSeason(s)}>
              {seasonLabel(s)}
            </button>
          ))}
        </div>
      ) : (
        <label className="select season-select">
          <span className="visually-hidden">Season</span>
          <select value={season} onChange={(e) => setSeason(Number(e.target.value))}>
            {seasons.map(s => <option key={s} value={s}>{seasonLabel(s)}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </label>
      ))}

      <ol className="episode-list" ref={listRef} key={season}>
        {list.map(ep => {
          const isActive = Boolean(active) && active.season === ep.season && active.episode === ep.episode;
          const date = formatAirDate(ep.released);
          return (
            <li key={ep.episode}>
              <button
                type="button"
                className={`episode-row ${isActive ? 'active' : ''}`}
                onClick={() => onSelect(ep)}
                aria-current={isActive ? 'true' : undefined}
              >
                {!compact && (
                  <span className="wide-thumb-wrap">
                    <Artwork sources={[ep.thumbnail]} label={`Episode ${ep.episode}`} className="wide-thumb" />
                    <span className="episode-play" aria-hidden="true"><Play size={18} fill="currentColor" /></span>
                    {isActive && activeProgress > 0 && <span className="progress-track"><span style={{ width: `${activeProgress}%` }} /></span>}
                  </span>
                )}
                {compact && <span className="episode-num">{ep.episode}</span>}
                <span className="episode-text">
                  <span className="episode-title">{compact ? ep.title : `${ep.episode}. ${ep.title}`}</span>
                  {date && <span className="episode-date">{date}</span>}
                  {!compact && ep.overview && <span className="episode-overview">{ep.overview}</span>}
                </span>
                {compact && isActive && <Play size={14} fill="currentColor" className="episode-now" aria-label="Now playing" />}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Stepper({ label, value, onChange }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span className="stepper-label">{label}</span>
      <button type="button" className="icon-btn" disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label={`Previous ${label.toLowerCase()}`}><Minus size={18} /></button>
      <output>{value}</output>
      <button type="button" className="icon-btn" onClick={() => onChange(value + 1)} aria-label={`Next ${label.toLowerCase()}`}><Plus size={18} /></button>
    </div>
  );
}

function ManualEpisodePicker({ active, onSelect }) {
  const [season, setSeason] = useState(active?.season || 1);
  const [episode, setEpisode] = useState(active?.episode || 1);
  return (
    <div className="manual-episodes">
      <p>There's no episode list for this show. Choose one by number.</p>
      <Stepper label="Season" value={season} onChange={setSeason} />
      <Stepper label="Episode" value={episode} onChange={setEpisode} />
      <button type="button" className="btn-secondary" onClick={() => onSelect({ season, episode })}>
        <Play size={16} fill="currentColor" />
        <span>Play S{season} E{episode}</span>
      </button>
    </div>
  );
}

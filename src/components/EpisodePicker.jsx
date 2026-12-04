import React, { useMemo, useState, useEffect } from 'react';
import { Play } from 'lucide-react';

const seasonLabel = (s) => (s === 0 ? 'Specials' : `Season ${s}`);

/**
 * Season tabs + episode list. `active` = { season, episode } highlights the playing episode.
 * With no episode metadata (show has no IMDb ID) it falls back to number inputs.
 */
export default function EpisodePicker({ episodes = [], active = null, onSelect }) {
  const seasons = useMemo(() => [...new Set(episodes.map(e => e.season))], [episodes]);
  const defaultSeason = active?.season ?? seasons.find(s => s > 0) ?? seasons[0] ?? 1;
  const [season, setSeason] = useState(defaultSeason);

  // Follow the player when it moves to another season (auto-next, next button)
  useEffect(() => {
    if (active?.season != null) setSeason(active.season);
  }, [active?.season]);

  if (!episodes.length) {
    return <ManualEpisodePicker active={active} onSelect={onSelect} />;
  }

  const list = episodes.filter(e => e.season === season);

  return (
    <div className="episode-picker">
      {seasons.length > 1 && (
        <div className="season-tabs" role="tablist" aria-label="Seasons">
          {seasons.map(s => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={season === s}
              className={`genre-pill ${season === s ? 'active' : ''}`}
              onClick={() => setSeason(s)}
            >
              {seasonLabel(s)}
            </button>
          ))}
        </div>
      )}
      <ol className="episode-list">
        {list.map(ep => {
          const isActive = active && active.season === ep.season && active.episode === ep.episode;
          return (
            <li key={`${ep.season}-${ep.episode}`}>
              <button
                type="button"
                className={`episode-row ${isActive ? 'active' : ''}`}
                onClick={() => onSelect(ep)}
                aria-current={isActive ? 'true' : undefined}
              >
                <span className="episode-row-num">{ep.episode}</span>
                <span className="episode-row-text">
                  <span className="episode-row-title">{ep.title}</span>
                  {ep.released && (
                    <span className="episode-row-date">{new Date(ep.released).toLocaleDateString()}</span>
                  )}
                </span>
                <Play size={14} className="episode-row-play" fill="currentColor" />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ManualEpisodePicker({ active, onSelect }) {
  const [season, setSeason] = useState(active?.season || 1);
  const [episode, setEpisode] = useState(active?.episode || 1);

  useEffect(() => {
    if (active) {
      setSeason(active.season);
      setEpisode(active.episode);
    }
  }, [active]);

  const submit = (e) => {
    e.preventDefault();
    onSelect({ season: Math.max(1, Number(season) || 1), episode: Math.max(1, Number(episode) || 1) });
  };

  return (
    <form className="manual-episode-picker" onSubmit={submit}>
      <p className="manual-episode-note">Episode list isn't available for this show. Pick a season and episode number.</p>
      <div className="manual-episode-fields">
        <label>
          <span>Season</span>
          <input type="number" min="1" inputMode="numeric" value={season} onChange={e => setSeason(e.target.value)} />
        </label>
        <label>
          <span>Episode</span>
          <input type="number" min="1" inputMode="numeric" value={episode} onChange={e => setEpisode(e.target.value)} />
        </label>
        <button type="submit" className="btn-primary">
          <Play size={15} fill="currentColor" />
          <span>Play</span>
        </button>
      </div>
    </form>
  );
}

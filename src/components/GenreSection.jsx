import React, { useState } from 'react';
import { MOVIE_GENRES, CATALOGS, getCatalog } from '../services/api';
import { useAsync } from '../services/useAsync';
import TitleCard from './TitleCard';
import SectionHeader from './SectionHeader';
import Segmented from './Segmented';
import CarouselRow, { CardRowSkeleton } from './CarouselRow';

const TYPES = [{ id: 'movie', label: 'Movies' }, { id: 'tv', label: 'TV shows' }];

export default function GenreSection({ onWatch, onViewDetails }) {
  const [type, setType] = useState('movie');
  const [genre, setGenre] = useState('Action');
  const { data, loading } = useAsync(
    () => getCatalog(type, CATALOGS.popular, { genre }).then(r => r.items.slice(0, 20)),
    `genre-${type}-${genre}`,
  );
  const items = data || [];

  return (
    <section className="section-wrapper">
      <SectionHeader
        title="Genres"
        to={{ name: type === 'tv' ? 'tv' : 'movies', genre }}
        action={<Segmented options={TYPES} value={type} onChange={setType} label="Movies or TV shows" />}
      />
      <div className="chip-row bleed" role="group" aria-label="Genres">
        {MOVIE_GENRES.map(g => (
          <button key={g} type="button" aria-pressed={genre === g} className={`chip ${genre === g ? 'active' : ''}`} onClick={() => setGenre(g)}>
            {g}
          </button>
        ))}
      </div>
      {/* Keep the previous row dimmed while switching to avoid a layout jump */}
      {loading && items.length === 0 ? <CardRowSkeleton /> : (
        <div className={loading ? 'is-refreshing' : undefined}>
          <CarouselRow key={`${type}-${genre}`} label={`${genre} titles`}>
            {items.map(item => (
              <TitleCard key={item.key} item={item} onWatch={onWatch} onViewDetails={onViewDetails} />
            ))}
          </CarouselRow>
        </div>
      )}
    </section>
  );
}

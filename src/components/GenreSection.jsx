import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import { MOVIE_GENRES, CATALOGS, getCatalog } from '../services/api';
import { useAsync } from '../services/useAsync';
import TitleCard from './TitleCard';
import SectionHeader from './SectionHeader';
import CarouselRow, { CardRowSkeleton } from './CarouselRow';

export default function GenreSection({ onWatch, onViewDetails }) {
  const [type, setType] = useState('movie');
  const [genre, setGenre] = useState('Action');
  const { data, loading } = useAsync(
    () => getCatalog(type, CATALOGS.popular, { genre }).then(r => r.items.slice(0, 20)),
    [type, genre],
  );
  const items = data || [];

  const typeToggle = (
    <div className="segmented" role="tablist" aria-label="Media type">
      {[['movie', 'Movies'], ['tv', 'TV']].map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={type === id}
          className={`segmented-btn ${type === id ? 'active' : ''}`}
          onClick={() => setType(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <section className="section-wrapper">
      <SectionHeader title="Browse by Genre" icon={Layers} subtitle={`Popular in ${genre}`} action={typeToggle} />
      <div className="genre-pills-wrap" role="tablist" aria-label="Genres">
        {MOVIE_GENRES.map(g => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={genre === g}
            className={`genre-pill ${genre === g ? 'active' : ''}`}
            onClick={() => setGenre(g)}
          >
            {g}
          </button>
        ))}
      </div>
      {/* Keep the previous row dimmed while switching to avoid a layout jump */}
      {loading && items.length === 0 ? <CardRowSkeleton /> : (
        <div className={`carousel-fade-wrap ${loading ? 'is-loading' : ''}`}>
          <CarouselRow label={`${genre} titles`}>
            {items.map(item => (
              <TitleCard key={item.key} item={item} onWatch={onWatch} onViewDetails={onViewDetails} />
            ))}
          </CarouselRow>
        </div>
      )}
    </section>
  );
}

import React, { useState } from 'react';
import HeroBanner from '../components/HeroBanner';
import ContinueWatchingRow from '../components/ContinueWatchingRow';
import GenreSection from '../components/GenreSection';
import TitleRowSection from '../components/TitleRowSection';
import SectionHeader from '../components/SectionHeader';
import CarouselRow, { CardRowSkeleton } from '../components/CarouselRow';
import HomeRow from '../components/HomeRow';
import EpisodeCard from '../components/EpisodeCard';
import EmptyState from '../components/EmptyState';
import { CATALOGS, getCatalog, getLatest, getLatestEpisodes } from '../services/api';
import { useAsync } from '../services/useAsync';

/** Popular movies and shows that have artwork and a synopsis, interleaved. */
async function loadFeatured() {
  const results = await Promise.allSettled([
    getCatalog('movie', CATALOGS.popular),
    getCatalog('tv', CATALOGS.popular),
  ]);
  if (results.every(r => r.status === 'rejected')) throw results[0].reason;
  const usable = (r) => (r.status === 'fulfilled' ? r.value.items : []).filter(t => t.backdrop && t.description);
  const m = usable(results[0]).slice(0, 3);
  const s = usable(results[1]).slice(0, 3);
  const out = [];
  for (let i = 0; i < Math.max(m.length, s.length); i++) {
    if (m[i]) out.push(m[i]);
    if (s[i]) out.push(s[i]);
  }
  return out;
}

function NewEpisodesRow({ onOpenEpisode, onPlayEpisode }) {
  const { data, loading } = useAsync(() => getLatestEpisodes(1).then(r => r.items), 'new-episodes');
  const items = data || [];
  if (!loading && items.length === 0) return null;
  return (
    <section className="section-wrapper">
      <SectionHeader title="New episodes" />
      {loading && items.length === 0 ? <CardRowSkeleton wide /> : (
        <CarouselRow label="New episodes">
          {items.map(ep => <EpisodeCard key={ep.key} episode={ep} onOpen={onOpenEpisode} onPlay={onPlayEpisode} />)}
        </CarouselRow>
      )}
    </section>
  );
}

export default function HomeView(props) {
  // A new key re-runs every row's request
  const [attempt, setAttempt] = useState(0);
  return <HomeContent key={attempt} {...props} onRetry={() => setAttempt(n => n + 1)} />;
}

function HomeContent({
  continueWatching = [],
  onResume,
  onRemoveContinueWatching,
  onWatch,
  onPlayEpisode,
  onOpenEpisode,
  onViewDetails,
  onRetry,
}) {
  const featured = useAsync(loadFeatured, 'featured');
  const rowProps = { onWatch, onViewDetails };

  return (
    <>
      {featured.loading && !featured.data && <div className="hero skeleton" aria-hidden="true" />}
      {featured.data?.length > 0 && (
        <HeroBanner featuredList={featured.data} onWatch={onWatch} onViewDetails={onViewDetails} />
      )}
      {featured.error && (
        <div className="hero-error">
          <EmptyState as="h1" title="Couldn't load the catalogue" text="Check your connection, then try again.">
            <button type="button" className="btn-primary" onClick={onRetry}>Try again</button>
          </EmptyState>
        </div>
      )}

      <div className="home-rows">
        <ContinueWatchingRow
          entries={continueWatching}
          onResume={onResume}
          onRemove={onRemoveContinueWatching}
          onViewDetails={onViewDetails}
        />
        <HomeRow id="popular-movies" eager>
          <TitleRowSection
            {...rowProps}
            id="popular-movies"
            title="Popular movies"
            load={() => getCatalog('movie', CATALOGS.popular).then(r => r.items)}
            to={{ name: 'movies' }}
            ranked
          />
        </HomeRow>
        <HomeRow id="popular-tv-shows">
          <TitleRowSection
            {...rowProps}
            id="popular-tv-shows"
            title="Popular TV shows"
            load={() => getCatalog('tv', CATALOGS.popular).then(r => r.items)}
            to={{ name: 'tv' }}
            ranked
          />
        </HomeRow>
        <HomeRow id="new-episodes">
          <NewEpisodesRow onOpenEpisode={onOpenEpisode} onPlayEpisode={onPlayEpisode} />
        </HomeRow>
        <HomeRow id="recently-added-movies">
          <TitleRowSection
            {...rowProps}
            id="recently-added-movies"
            title="Recently added movies"
            load={() => getLatest('movie', 1).then(r => r.items)}
            to={{ name: 'movies', tab: 'latest' }}
          />
        </HomeRow>
        <HomeRow id="genres">
          <GenreSection {...rowProps} />
        </HomeRow>
        <HomeRow id="featured-movies">
          <TitleRowSection
            {...rowProps}
            id="featured-movies"
            title="Featured movies"
            load={() => getCatalog('movie', CATALOGS.featured).then(r => r.items)}
            to={{ name: 'movies', tab: 'featured' }}
          />
        </HomeRow>
        <HomeRow id="recently-added-tv-shows">
          <TitleRowSection
            {...rowProps}
            id="recently-added-tv-shows"
            title="Recently added TV shows"
            load={() => getLatest('tv', 1).then(r => r.items)}
            to={{ name: 'tv', tab: 'latest' }}
          />
        </HomeRow>
      </div>
    </>
  );
}

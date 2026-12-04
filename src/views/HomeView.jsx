import React from 'react';
import { Flame, Sparkles, Clapperboard, Tv, Award, CalendarPlus } from 'lucide-react';
import HeroBanner from '../components/HeroBanner';
import ContinueWatchingRow from '../components/ContinueWatchingRow';
import GenreSection from '../components/GenreSection';
import TitleRowSection from '../components/TitleRowSection';
import SectionHeader from '../components/SectionHeader';
import CarouselRow, { CardRowSkeleton } from '../components/CarouselRow';
import EpisodeCard from '../components/EpisodeCard';
import { CATALOGS, getCatalog, getLatest, getLatestEpisodes } from '../services/api';
import { useAsync } from '../services/useAsync';

/** Popular movies and shows that have artwork and a synopsis, interleaved. */
async function loadFeatured() {
  const [movies, shows] = await Promise.allSettled([
    getCatalog('movie', CATALOGS.popular),
    getCatalog('tv', CATALOGS.popular),
  ]);
  const usable = (r) => (r.status === 'fulfilled' ? r.value.items : []).filter(t => t.backdrop && t.description);
  const m = usable(movies).slice(0, 4);
  const s = usable(shows).slice(0, 3);
  const out = [];
  for (let i = 0; i < Math.max(m.length, s.length); i++) {
    if (m[i]) out.push(m[i]);
    if (s[i]) out.push(s[i]);
  }
  return out;
}

function NewEpisodesRow({ onPlayEpisode }) {
  const { data, loading } = useAsync(() => getLatestEpisodes(1).then(r => r.items), []);
  const items = data || [];
  if (!loading && items.length === 0) return null;
  return (
    <section className="section-wrapper">
      <SectionHeader title="New Episodes" icon={CalendarPlus} subtitle="Freshly added episodes" />
      {loading && items.length === 0 ? <CardRowSkeleton wide /> : (
        <CarouselRow label="New episodes">
          {items.map(ep => <EpisodeCard key={ep.key} episode={ep} onPlay={onPlayEpisode} />)}
        </CarouselRow>
      )}
    </section>
  );
}

export default function HomeView({
  continueWatching = [],
  onResume,
  onRemoveContinueWatching,
  onWatch,
  onPlayEpisode,
  onViewDetails,
  onNavigate,
}) {
  const featured = useAsync(loadFeatured, []);
  const rowProps = { onWatch, onViewDetails };

  return (
    <div>
      {featured.loading && !featured.data ? (
        <div className="hero-container skeleton skeleton-hero" aria-hidden="true" />
      ) : (
        <HeroBanner featuredList={featured.data || []} onWatch={onWatch} onViewDetails={onViewDetails} />
      )}

      <div className="home-rows">
      <ContinueWatchingRow entries={continueWatching} onResume={onResume} onRemove={onRemoveContinueWatching} />

      <TitleRowSection
        {...rowProps}
        title="Popular Movies"
        icon={Flame}
        subtitle="What everyone is watching"
        load={() => getCatalog('movie', CATALOGS.popular).then(r => r.items)}
        onSeeAll={() => onNavigate('movies', 'popular')}
        ranked
      />

      <TitleRowSection
        {...rowProps}
        title="Popular TV Shows"
        icon={Tv}
        subtitle="Series people can't stop bingeing"
        load={() => getCatalog('tv', CATALOGS.popular).then(r => r.items)}
        onSeeAll={() => onNavigate('tv', 'popular')}
        ranked
      />

      <NewEpisodesRow onPlayEpisode={onPlayEpisode} />

      <TitleRowSection
        {...rowProps}
        title="Recently Added Movies"
        icon={Clapperboard}
        subtitle="Latest additions to the library"
        load={() => getLatest('movie', 1).then(r => r.items)}
        onSeeAll={() => onNavigate('movies', 'latest')}
      />

      <GenreSection onWatch={onWatch} onViewDetails={onViewDetails} />

      <TitleRowSection
        {...rowProps}
        title="Featured Movies"
        icon={Award}
        subtitle="Hand-picked and highly rated"
        load={() => getCatalog('movie', CATALOGS.featured).then(r => r.items)}
        onSeeAll={() => onNavigate('movies', 'featured')}
      />

      <TitleRowSection
        {...rowProps}
        title="Recently Added TV Shows"
        icon={Sparkles}
        subtitle="New series in the library"
        load={() => getLatest('tv', 1).then(r => r.items)}
        onSeeAll={() => onNavigate('tv', 'latest')}
      />
      </div>
    </div>
  );
}

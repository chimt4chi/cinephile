import React from 'react';
import SectionHeader from './SectionHeader';
import CarouselRow, { CardRowSkeleton } from './CarouselRow';
import TitleCard from './TitleCard';
import { useAsync } from '../services/useAsync';

/** A home-screen row that loads its own titles. Hidden if the source fails or is empty. */
export default function TitleRowSection({ title, subtitle, icon, load, onSeeAll, onWatch, onViewDetails, ranked = false, limit = 20 }) {
  const { data, loading } = useAsync(load, []);
  const items = (data || []).slice(0, limit);

  if (!loading && items.length === 0) return null;

  return (
    <section className="section-wrapper">
      <SectionHeader title={title} icon={icon} subtitle={subtitle} onSeeAll={onSeeAll} />
      {loading && items.length === 0 ? <CardRowSkeleton /> : (
        <CarouselRow label={title}>
          {items.map((item, idx) => (
            <TitleCard
              key={item.key}
              item={item}
              ranking={ranked ? idx + 1 : null}
              onWatch={onWatch}
              onViewDetails={onViewDetails}
            />
          ))}
        </CarouselRow>
      )}
    </section>
  );
}

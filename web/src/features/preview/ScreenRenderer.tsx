import type { RenderedRow } from '../../api/types';
import { EmptyState } from '../../components/ui';

/** Renders rows the way the kids' app would: hero = big banners, rail = strip of tiles. */
export function ScreenRenderer({ rows, emptyHint }: { rows: RenderedRow[]; emptyHint: string }) {
  if (rows.length === 0) {
    return (
      <EmptyState icon="🌙" title="Nothing to show">
        {emptyHint}
      </EmptyState>
    );
  }
  return (
    <div>
      {rows.map((row) => (
        <section key={row.id} className="app-row" aria-label={row.title}>
          <h3 className="app-row__title">{row.title}</h3>
          {row.layout === 'hero' ? (
            <div className="hero-strip">
              {row.items.map((item) => (
                <figure key={item.id} className="hero-card" style={{ margin: 0 }}>
                  <img src={item.imageUrl} alt="" />
                  <figcaption className="hero-card__label">{item.title}</figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <div className="rail">
              {row.items.map((item) => (
                <figure key={item.id} className="tile" style={{ margin: 0 }}>
                  <img src={item.imageUrl} alt="" />
                  <figcaption>
                    <div className="tile__title">{item.title}</div>
                    <div className="tile__kind">{item.kind}</div>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

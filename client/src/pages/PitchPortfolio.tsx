import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { portfolioPitchPublicApi } from '../services/api';
import { PortfolioImage } from '../components/public/PortfolioImage';
import type { PortfolioProject, PublicPortfolioPitch } from '../types';

function splitPitchParagraphs(summary: string): string[] {
  return summary
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function PitchProjectLink({
  project,
  bleed,
  showExcerpt,
}: {
  project: PortfolioProject;
  bleed?: boolean;
  showExcerpt?: boolean;
}) {
  return (
    <Link to={`/work/${project.slug}`} className="group block min-w-0">
      <div
        className={`relative aspect-[4/3] overflow-hidden ${
          bleed ? 'md:rounded-lg md:mb-5' : 'rounded-lg mb-5'
        }`}
        style={{ backgroundColor: project.color + '10' }}
      >
        <PortfolioImage
          src={project.featuredImage}
          alt={project.title}
          fallbackColor={project.color}
          fallbackLabel={project.client}
          className="group-hover:scale-105 transition-transform duration-700"
        />
        <div
          className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-neutral-900/75 to-transparent py-5 transition-opacity duration-300 ${
            bleed
              ? 'px-6 md:px-5 md:opacity-0 md:group-hover:opacity-100'
              : 'px-5 opacity-0 group-hover:opacity-100'
          }`}
        >
          <span className="text-sm font-mono uppercase tracking-wider text-white">
            View project &rarr;
          </span>
        </div>
      </div>
      <div className={bleed ? 'px-6 pt-4 md:px-0 md:pt-0' : ''}>
        <p className="meta-label text-brand-charcoal mb-1">{project.client}</p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
          {project.categories[0] && (
            <>
              <span className="meta-label">{project.categories[0]}</span>
              <span className="meta-label text-neutral-300">&middot;</span>
            </>
          )}
          <span className="meta-label">{project.year}</span>
        </div>
        <h2 className="font-display text-2xl md:text-xl font-bold text-brand-charcoal mb-2 break-words group-hover:text-brand-sage transition-colors">
          {project.title}
        </h2>
        {showExcerpt && project.excerpt && (
          <p className="text-neutral-600 text-base md:text-sm leading-relaxed">
            {project.excerpt}
          </p>
        )}
      </div>
    </Link>
  );
}

/** Desktop: pair blank-line paragraphs with projects; optional lead + closing copy. */
function buildPitchLayout(summary: string, projects: PortfolioProject[]) {
  const paragraphs = splitPitchParagraphs(summary);
  const hasExtraLead = paragraphs.length > projects.length && projects.length > 0;
  const pairCount = hasExtraLead
    ? projects.length
    : Math.min(paragraphs.length, projects.length);

  const lead =
    hasExtraLead
      ? paragraphs[0]
      : pairCount > 0
        ? ''
        : summary.trim();

  const paired = projects.slice(0, pairCount).map((project, index) => ({
    project,
    note: paragraphs[hasExtraLead ? index + 1 : index] || '',
  }));

  const closing = hasExtraLead ? paragraphs.slice(projects.length + 1) : [];
  const featuredAlone = pairCount === 0 && projects.length > 0 ? projects[0] : null;
  const rest = featuredAlone ? projects.slice(1) : projects.slice(pairCount);

  return { lead, paired, closing, featuredAlone, rest };
}

function PitchPortfolio() {
  const { slug } = useParams<{ slug: string }>();
  const [pitch, setPitch] = useState<PublicPortfolioPitch | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!slug) {
      setMissing(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setMissing(false);

    portfolioPitchPublicApi
      .getBySlug(slug)
      .then((res) => {
        if (!cancelled) setPitch(res.data);
      })
      .catch(() => {
        if (!cancelled) {
          setPitch(null);
          setMissing(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!pitch) return;
    const previous = document.title;
    document.title = `${pitch.title} · Ask+Deliver`;
    return () => {
      document.title = previous;
    };
  }, [pitch]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center pt-32">
        <div className="w-8 h-8 border-4 border-brand-sage/20 border-t-brand-sage rounded-full animate-spin" />
      </div>
    );
  }

  if (missing || !pitch) {
    return (
      <section className="pt-24 pb-16 md:pt-32 md:pb-24">
        <div className="container-public max-w-2xl">
          <p className="meta-label mb-3">Portfolio</p>
          <h1 className="font-display text-[2.125rem] leading-[1.08] sm:text-display-md lg:text-display-lg text-brand-charcoal mb-4 break-words">
            This page is not available
          </h1>
          <p className="text-base sm:text-lg text-neutral-600 mb-8">
            The link may be unpublished or no longer active.
          </p>
          <Link to="/work" className="btn-brand-primary">
            View all work
          </Link>
        </div>
      </section>
    );
  }

  const { lead, paired, closing, featuredAlone, rest } = buildPitchLayout(
    pitch.summary,
    pitch.projects
  );

  return (
    <div className="overflow-x-hidden">
      {/* Phone: letter first, then edge-to-edge projects */}
      <div className="md:hidden">
        <section className="pt-24 pb-8">
          <div className="container-public">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <p className="meta-label mb-3">Selected work</p>
              <h1 className="font-display text-[2.125rem] leading-[1.08] text-brand-charcoal mb-4 break-words">
                {pitch.title}
              </h1>
              {pitch.summary && (
                <p className="text-base sm:text-lg text-neutral-600 leading-relaxed whitespace-pre-line">
                  {pitch.summary}
                </p>
              )}
            </motion.div>
          </div>
        </section>
        <section className="pb-16">
          <div className="flex flex-col gap-12">
            {pitch.projects.map((project, index) => (
              <motion.div
                key={project.slug}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: Math.min(index, 6) * 0.05 }}
              >
                <PitchProjectLink project={project} bleed showExcerpt />
              </motion.div>
            ))}
          </div>
        </section>
      </div>

      {/* Desktop: intro + first project together; following paragraphs beside work */}
      <div className="hidden md:block pt-28 pb-24">
        <div className="container-public">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
          >
            <p className="meta-label mb-3">Selected work</p>
            <h1 className="font-display text-display-md lg:text-display-lg text-brand-charcoal max-w-4xl mb-10 break-words">
              {pitch.title}
            </h1>
          </motion.div>

          {paired.length > 0 ? (
            <>
              <motion.div
                className="grid grid-cols-2 gap-x-16 items-start"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.08 }}
              >
                <div className="space-y-6 text-lg text-neutral-600 leading-relaxed">
                  {lead && <p className="whitespace-pre-line">{lead}</p>}
                  {paired[0].note && (
                    <p className="whitespace-pre-line">{paired[0].note}</p>
                  )}
                </div>
                <div className="sticky top-28 self-start">
                  <PitchProjectLink project={paired[0].project} />
                </div>
              </motion.div>

              {paired.slice(1).map((item, index) => {
                const imageOnRight = index % 2 === 1;
                return (
                  <motion.div
                    key={item.project.slug}
                    className="grid grid-cols-2 gap-x-16 items-center mt-20"
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: '-80px' }}
                    transition={{ duration: 0.5 }}
                  >
                    <div className={imageOnRight ? 'order-2' : ''}>
                      <PitchProjectLink project={item.project} />
                    </div>
                    {item.note && (
                      <p
                        className={`text-lg text-neutral-600 leading-relaxed whitespace-pre-line ${
                          imageOnRight ? 'order-1' : ''
                        }`}
                      >
                        {item.note}
                      </p>
                    )}
                  </motion.div>
                );
              })}

              {closing.length > 0 && (
                <div className="max-w-3xl mt-20 space-y-6 text-lg text-neutral-600 leading-relaxed">
                  {closing.map((paragraph, index) => (
                    <p key={index} className="whitespace-pre-line">
                      {paragraph}
                    </p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <motion.div
              className="grid grid-cols-2 gap-x-16 items-start"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08 }}
            >
              <div>
                {lead && (
                  <p className="text-lg text-neutral-600 leading-relaxed whitespace-pre-line">
                    {lead}
                  </p>
                )}
              </div>
              {featuredAlone && (
                <div className="sticky top-28 self-start">
                  <PitchProjectLink project={featuredAlone} showExcerpt />
                </div>
              )}
            </motion.div>
          )}

          {rest.length > 0 && (
            <div
              className={`grid grid-cols-2 gap-x-16 gap-y-14 ${
                paired.length > 0 || lead || featuredAlone ? 'mt-20' : ''
              }`}
            >
              {rest.map((project, index) => (
                <motion.div
                  key={project.slug}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, delay: Math.min(index, 4) * 0.04 }}
                >
                  <PitchProjectLink project={project} showExcerpt />
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default PitchPortfolio;

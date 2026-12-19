import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Check, CircleAlert, Copy, Info, TriangleAlert, X } from 'lucide-react'
import { useTransientFlag } from '../hooks/useTransientFlag'
import { copyText } from '../lib/clipboard'
import type { PaletteSettings } from '../lib/harmonies'
import {
  NEAR_DUPLICATE_DELTA,
  WCAG_THRESHOLDS,
  analyzePalette,
  contrastPasses,
  contrastTier,
  describeContrastPasses,
  formatContrastRatio,
  formatInsightsReport,
  harmonyLabel,
  moodLabel,
  tierLongLabel,
  tierShortLabel,
} from '../lib/insights'
import type { ContrastPairInsight, ContrastTier } from '../lib/insights'
import type { Swatch } from '../lib/paletteState'

/** DOM id shared with the toolbar trigger's aria-controls. */
export const INSIGHTS_SIDEBAR_ID = 'palette-insights-sidebar'

interface PaletteInsightsProps {
  swatches: readonly Swatch[]
  settings: PaletteSettings
  onClose: () => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

function tierModifier(tier: ContrastTier): string {
  switch (tier) {
    case 'AAA':
      return 'aaa'
    case 'AA':
      return 'aa'
    case 'AA-Large':
      return 'large'
    case 'Fail':
      return 'fail'
  }
}

function PairInline({
  first,
  second,
  colors,
  subtle = false,
}: {
  first: number
  second: number
  colors: readonly string[]
  subtle?: boolean
}) {
  return (
    <span className={`insights-pair-inline${subtle ? ' insights-pair-inline--sm' : ''}`}>
      <span className="insights-pair-item">
        <span className="insights-dot" style={{ background: colors[first] }} aria-hidden="true" />
        <span>#{first + 1}</span>
      </span>
      <span className="insights-pair-sep" aria-hidden="true">
        ↔
      </span>
      <span className="sr-only"> versus </span>
      <span className="insights-pair-item">
        <span className="insights-dot" style={{ background: colors[second] }} aria-hidden="true" />
        <span>#{second + 1}</span>
      </span>
    </span>
  )
}

function PassList({ pair }: { pair: ContrastPairInsight }) {
  const items = [
    { label: 'Normal AA', passed: pair.passes.normalAA },
    { label: 'Normal AAA', passed: pair.passes.normalAAA },
    { label: 'Large AA', passed: pair.passes.largeAA },
    { label: 'Large AAA', passed: pair.passes.largeAAA },
  ]
  return (
    <ul className="insights-passes" aria-label="WCAG text contrast results">
      {items.map((item) => (
        <li key={item.label} className="insights-passes__item">
          <span className="insights-passes__name">{item.label}</span>
          <span className={`insights-pass ${item.passed ? 'is-pass' : 'is-fail'}`}>
            <span aria-hidden="true">{item.passed ? '✓' : '✕'}</span> {item.passed ? 'Pass' : 'Fail'}
          </span>
        </li>
      ))}
    </ul>
  )
}

function ContrastHighlightCard({
  title,
  pair,
  colors,
}: {
  title: string
  pair: ContrastPairInsight
  colors: readonly string[]
}) {
  return (
    <article className="insights-highlight">
      <h4 className="insights-highlight__label">{title}</h4>
      <div className="insights-highlight__main">
        <PairInline first={pair.first} second={pair.second} colors={colors} />
        <span className="insights-highlight__ratio">{formatContrastRatio(pair.ratio)}</span>
        <span className={`insights-tier insights-tier--${tierModifier(pair.tier)}`}>
          {tierLongLabel(pair.tier)}
        </span>
      </div>
      <PassList pair={pair} />
    </article>
  )
}

export function PaletteInsights({
  swatches,
  settings,
  onClose,
  triggerRef,
}: PaletteInsightsProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const contrastHeadingId = `${baseId}-contrast`
  const statsHeadingId = `${baseId}-stats`

  const panelRef = useRef<HTMLElement>(null)
  const copyTimerRef = useRef<number | null>(null)

  const [copied, flashCopied] = useTransientFlag(1800)
  const [copyFailed, setCopyFailed] = useState(false)
  const [copyAnnouncement, setCopyAnnouncement] = useState('')

  const data = useMemo(
    () => analyzePalette(swatches.map((swatch) => swatch.hex), settings),
    [swatches, settings],
  )
  const report = useMemo(() => formatInsightsReport(data, settings), [data, settings])
  const { stats } = data

  // Focus the scrollable sidebar when it opens. Palette shortcuts (Space / undo)
  // still work while focus is on this non-editable container, so statistics
  // update live.
  useEffect(() => {
    panelRef.current?.focus()
  }, [])

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    },
    [],
  )

  const handleClose = useCallback(() => {
    onClose()
    triggerRef.current?.focus()
  }, [onClose, triggerRef])

  // Escape closes the docked sidebar when focus is inside it, on the trigger,
  // or on the page itself. Inputs and picker popovers keep their own Escape.
  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      const isRelevant =
        target instanceof Node &&
        (panelRef.current?.contains(target) === true ||
          triggerRef.current === target ||
          target === document.body)
      if (!isRelevant) return
      event.preventDefault()
      event.stopPropagation()
      handleClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleClose, triggerRef])

  const handleCopyReport = async () => {
    const ok = await copyText(report)
    setCopyFailed(!ok)
    if (ok) flashCopied()
    setCopyAnnouncement(ok ? 'Insights report copied to clipboard' : "Couldn't copy the insights report")
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      setCopyFailed(false)
      copyTimerRef.current = null
    }, 1800)
  }

  const copyLabel = copied ? 'Report copied' : copyFailed ? 'Copy failed' : 'Copy report'
  const spacingName =
    stats.spacing.harmony === 'auto' ? 'Auto' : harmonyLabel(stats.spacing.harmony)
  const hueSpreadLabel =
    stats.hueSpread === null ? '—' : `${Math.round(stats.hueSpread)}°`
  const hueSpreadDetail =
    stats.hueSpread === null ? 'No chromatic colors' : 'Minimal arc of chromatic hues'
  const familyValue = stats.familyCoverage
    ? `${stats.familyCoverage.covered} of ${stats.familyCoverage.total}`
    : 'Auto'
  const familyDetail = stats.familyCoverage
    ? `${harmonyLabel(stats.familyCoverage.harmony)} ${stats.familyCoverage.total === 1 ? 'family' : 'families'}`
    : 'Varies per generation'
  const nearClosest = stats.nearDuplicatePairs[0]
  const closestLabel = stats.closestPair
    ? `#${stats.closestPair.first + 1} ↔ #${stats.closestPair.second + 1}`
    : '—'

  return (
    <aside
      id={INSIGHTS_SIDEBAR_ID}
      ref={panelRef}
      className="insights-sidebar"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="insights-panel__header">
        <div className="insights-panel__heading">
          <h2 id={titleId} className="insights-panel__title">
            Palette insights
          </h2>
          <p className="insights-panel__subtitle">
            {harmonyLabel(settings.harmony)} · {moodLabel(settings.mood)} · {data.count}{' '}
            {data.count === 1 ? 'color' : 'colors'}
          </p>
        </div>
        <button
          type="button"
          className="insights-panel__close"
          onClick={handleClose}
          aria-label="Close palette insights"
        >
          <X size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      <div className="insights-panel__body">
            <section className="insights-section" aria-labelledby={contrastHeadingId}>
              <div className="insights-section__head">
                <h3 id={contrastHeadingId} className="insights-section__title">
                  Contrast
                </h3>
                <span className="insights-section__meta">WCAG 2.x</span>
              </div>

              {data.highest && data.lowest ? (
                <div className="insights-highlights">
                  <ContrastHighlightCard
                    title="Highest contrast"
                    pair={data.highest}
                    colors={data.colors}
                  />
                  <ContrastHighlightCard
                    title="Lowest contrast"
                    pair={data.lowest}
                    colors={data.colors}
                  />
                </div>
              ) : (
                <p className="insights-empty">Add at least two colors to compare contrast.</p>
              )}

              {data.adjacentAdvisories.length > 0 && (
                <div className="insights-advisory">
                  <Info size={14} strokeWidth={2.2} aria-hidden="true" />
                  <p>
                    <strong>Adjacent advisory:</strong> below 3:1 non-text contrast —{' '}
                    {data.adjacentAdvisories.map((pair, index) => (
                      <Fragment key={`${pair.first}-${pair.second}`}>
                        {index > 0 && ' · '}
                        <span className="insights-advisory__item">
                          <PairInline
                            first={pair.first}
                            second={pair.second}
                            colors={data.colors}
                            subtle
                          />
                          <span>({formatContrastRatio(pair.ratio)})</span>
                        </span>
                      </Fragment>
                    ))}
                    .
                  </p>
                </div>
              )}

              <div className="insights-subsection">
                <h4 className="insights-subtitle">Text contrast by swatch</h4>
                <div className="insights-table-scroll">
                  <table className="insights-swatch-table">
                    <caption className="sr-only">
                      Contrast of each color against black and white, with the recommended text
                      color.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Color</th>
                        <th scope="col">On black</th>
                        <th scope="col">On white</th>
                        <th scope="col">Best text</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.swatches.map((swatch) => (
                        <tr key={`${swatch.index}-${swatch.hex}`}>
                          <th scope="row">
                            <span className="insights-swatch-cell">
                              <span
                                className="insights-dot insights-dot--sm"
                                style={{ background: swatch.hex }}
                                aria-hidden="true"
                              />
                              <span className="insights-swatch-cell__index">
                                #{swatch.index + 1}
                              </span>{' '}
                              <span className="insights-swatch-cell__hex">{swatch.hex}</span>
                            </span>
                          </th>
                          <td className="insights-num">{formatContrastRatio(swatch.vsBlack)}</td>
                          <td className="insights-num">{formatContrastRatio(swatch.vsWhite)}</td>
                          <td>
                            <span className="insights-recommended">
                              <span
                                className={`insights-dot insights-dot--sm insights-ink-dot insights-ink-dot--${swatch.recommendedInk}`}
                                aria-hidden="true"
                              />
                              <span>{swatch.recommendedInk === 'dark' ? 'Dark' : 'White'}</span>
                              <span className="insights-recommended__ratio">
                                {formatContrastRatio(swatch.recommendedRatio)}
                              </span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="insights-subsection">
                <h4 className="insights-subtitle">Pair contrast matrix</h4>
                <div
                  className="insights-matrix-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Pair contrast matrix. Scroll horizontally and vertically for larger palettes."
                >
                  <table className="insights-matrix">
                    <caption className="sr-only">
                      WCAG contrast ratios between every pair of palette colors. Rows and columns
                      correspond to swatch numbers and hex values in the headers.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="insights-matrix__corner" aria-label="Swatch">
                          #
                        </th>
                        {data.colors.map((hex, index) => (
                          <th key={`${index}-${hex}`} scope="col">
                            <span className="insights-matrix__head">
                              <span
                                className="insights-dot insights-dot--sm"
                                style={{ background: hex }}
                                aria-hidden="true"
                              />
                              <span>{index + 1}</span>
                            </span>
                            <span className="sr-only"> {hex}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.matrix.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          <th scope="row">
                            <span className="insights-matrix__head">
                              <span
                                className="insights-dot insights-dot--sm"
                                style={{ background: data.colors[rowIndex] }}
                                aria-hidden="true"
                              />
                              <span>{rowIndex + 1}</span>
                            </span>
                            <span className="sr-only"> {data.colors[rowIndex]}</span>
                          </th>
                          {row.map((ratio, columnIndex) => {
                            const tier = contrastTier(ratio)
                            const passes = contrastPasses(ratio)
                            const isHighest =
                              data.highest !== null &&
                              ((data.highest.first === rowIndex &&
                                data.highest.second === columnIndex) ||
                                (data.highest.second === rowIndex &&
                                  data.highest.first === columnIndex))
                            const isLowest =
                              data.lowest !== null &&
                              ((data.lowest.first === rowIndex &&
                                data.lowest.second === columnIndex) ||
                                (data.lowest.second === rowIndex &&
                                  data.lowest.first === columnIndex))
                            const marks = [
                              isHighest ? 'is-highest' : '',
                              isLowest ? 'is-lowest' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')
                            return (
                              <td
                                key={columnIndex}
                                className={`insights-matrix__cell insights-tier-cell--${tierModifier(tier)} ${marks}`}
                                title={`${data.colors[rowIndex]} vs ${data.colors[columnIndex]}: ${formatContrastRatio(ratio)}. ${describeContrastPasses(passes)}.`}
                                aria-label={`Swatches ${rowIndex + 1} and ${columnIndex + 1}: ${formatContrastRatio(ratio)}. ${describeContrastPasses(passes)}.`}
                              >
                                <span className="insights-matrix__ratio">
                                  {ratio.toFixed(1)}
                                </span>
                                <span className="insights-matrix__tier">
                                  {tierShortLabel(tier)}
                                </span>
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="insights-legend" aria-label="Contrast tier legend">
                  <li>
                    <span className="insights-tier insights-tier--aaa">AAA</span>
                    <span>
                      ≥ {WCAG_THRESHOLDS.aaaNormal.toFixed(2)}:1 — normal AA/AAA, large AA/AAA
                    </span>
                  </li>
                  <li>
                    <span className="insights-tier insights-tier--aa">AA</span>
                    <span>
                      {WCAG_THRESHOLDS.aaNormal.toFixed(2)}–6.99:1 — normal AA, large AA/AAA
                    </span>
                  </li>
                  <li>
                    <span className="insights-tier insights-tier--large">AA-L</span>
                    <span>
                      {WCAG_THRESHOLDS.aaLarge.toFixed(2)}–4.49:1 — large text AA only
                    </span>
                  </li>
                  <li>
                    <span className="insights-tier insights-tier--fail">Fail</span>
                    <span>under {WCAG_THRESHOLDS.aaLarge.toFixed(2)}:1 — fails WCAG AA text</span>
                  </li>
                </ul>
              </div>
            </section>

            <section className="insights-section" aria-labelledby={statsHeadingId}>
              <div className="insights-section__head">
                <h3 id={statsHeadingId} className="insights-section__title">
                  Statistics
                </h3>
                <span className="insights-section__meta">OKLCH · OKLab ΔE</span>
              </div>

              <dl className="insights-stats">
                <div className="insights-stat">
                  <dt className="insights-stat__label">Colors</dt>
                  <dd className="insights-stat__value">{stats.count}</dd>
                  <dd className="insights-stat__sub">
                    {stats.chromaticCount} chromatic · {stats.neutralCount} neutral
                  </dd>
                </div>
                <div className="insights-stat">
                  <dt className="insights-stat__label">Lightness</dt>
                  <dd className="insights-stat__value">
                    {stats.lightness.min.toFixed(2)}–{stats.lightness.max.toFixed(2)}
                  </dd>
                  <dd className="insights-stat__sub">
                    average {stats.lightness.average.toFixed(2)}
                  </dd>
                </div>
                <div className="insights-stat">
                  <dt className="insights-stat__label">Average chroma</dt>
                  <dd className="insights-stat__value">{stats.averageChroma.toFixed(3)}</dd>
                  <dd className="insights-stat__sub">OKLCH C</dd>
                </div>
                <div className="insights-stat">
                  <dt className="insights-stat__label">Hue spread</dt>
                  <dd className="insights-stat__value">{hueSpreadLabel}</dd>
                  <dd className="insights-stat__sub">{hueSpreadDetail}</dd>
                </div>
                <div className="insights-stat">
                  <dt className="insights-stat__label">Hue families</dt>
                  <dd className="insights-stat__value">{familyValue}</dd>
                  <dd className="insights-stat__sub">{familyDetail}</dd>
                </div>
                <div
                  className={`insights-stat${stats.spacing.passed ? '' : ' insights-stat--warn'}`}
                >
                  <dt className="insights-stat__label">Spacing target</dt>
                  <dd className="insights-stat__value">{stats.spacing.target.toFixed(3)}</dd>
                  <dd className="insights-stat__sub">
                    {stats.spacing.passed ? 'Met' : 'Below target'} · {spacingName}
                  </dd>
                </div>
              </dl>

              <div
                className={`insights-spacing${stats.spacing.passed ? ' is-pass' : ' is-warn'}`}
              >
                <div className="insights-spacing__head">
                  <span className="insights-spacing__label">Closest pair</span>
                  {stats.closestPair && (
                    <PairInline
                      first={stats.closestPair.first}
                      second={stats.closestPair.second}
                      colors={data.colors}
                      subtle
                    />
                  )}
                  <span className="insights-spacing__delta">
                    ΔE {stats.minDeltaE.toFixed(3)}
                  </span>
                </div>
                <p className="insights-spacing__status">
                  {stats.spacing.passed ? (
                    <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                  ) : (
                    <TriangleAlert size={14} strokeWidth={2.2} aria-hidden="true" />
                  )}
                  <span>
                    {stats.spacing.passed
                      ? `Meets the ${spacingName} spacing target of ${stats.spacing.target.toFixed(2)}.`
                      : `Below the ${spacingName} spacing target of ${stats.spacing.target.toFixed(2)}.`}
                  </span>
                </p>
                {nearClosest && (
                  <p className="insights-spacing__near">
                    <TriangleAlert size={13} strokeWidth={2.2} aria-hidden="true" />
                    <span>
                      Near-duplicate warning: {stats.nearDuplicateCount}{' '}
                      {stats.nearDuplicateCount === 1 ? 'pair' : 'pairs'} below ΔE_OK{' '}
                      {NEAR_DUPLICATE_DELTA.toFixed(3)} — closest {closestLabel} at{' '}
                      {nearClosest.deltaE.toFixed(3)}.
                    </span>
                  </p>
                )}
              </div>
            </section>
          </div>

          <footer className="insights-panel__footer">
            <span className="insights-panel__footnote">Updates live with your palette</span>
            <button
              type="button"
              className={`insights-copy-button${copied ? ' is-copied' : ''}${copyFailed ? ' is-failed' : ''}`}
              onClick={handleCopyReport}
            >
              {copied ? (
                <Check size={15} strokeWidth={2.6} aria-hidden="true" />
              ) : copyFailed ? (
                <CircleAlert size={15} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Copy size={14} strokeWidth={2.2} aria-hidden="true" />
              )}
              <span>{copyLabel}</span>
            </button>
            <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {copyAnnouncement}
            </span>
          </footer>
    </aside>
  )
}

import { useTranslation } from "react-i18next"
import React, { useEffect, useState } from "react";
import type { ServiceAttachment } from "@/api/types";
import { Play } from "lucide-react";
import clsx from "clsx";
import styles from "./ProductGallery.module.scss";

export interface ProductGalleryProps {
  items: ServiceAttachment[];
  onOpen: (index: number) => void;
}

const AUTOPLAY_MS = 5000;
const PAGE_SIZE = 3;

export const ProductGallery: React.FC<ProductGalleryProps> = ({
  items,
  onOpen,
}) => {
  const { t: tr } = useTranslation()
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = items.length;
  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);

  useEffect(() => {
    if (pageCount <= 1 || paused) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;
    const timer = window.setTimeout(() => {
      setPage((safePage + 1) % pageCount);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [pageCount, paused, safePage]);

  if (count === 0) return null;

  const pages = Array.from({ length: pageCount }, (_, pageIdx) =>
    items.slice(pageIdx * PAGE_SIZE, pageIdx * PAGE_SIZE + PAGE_SIZE)
  );

  return (
    <section
      className={styles.gallery}
      aria-label={tr("catalog:productGallery")}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setPaused(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setPaused(false);
      }}
    >
      <div className={styles.viewport}>
        <div
          className={styles.track}
          style={{ transform: `translate3d(-${safePage * 100}%, 0, 0)` }}
        >
          {pages.map((pageItems, pageIdx) => (
            <div
              key={pageIdx}
              className={styles.page}
              aria-hidden={pageIdx !== safePage}
            >
              {pageItems.map((item, localIdx) => {
                const actualIdx = pageIdx * PAGE_SIZE + localIdx;
                const isVideo = item.kind === "video";
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.thumbBtn}
                    tabIndex={pageIdx === safePage ? 0 : -1}
                    aria-label={
                      isVideo
                        ? tr("catalog:openVideoNumber", { arg0: actualIdx + 1 })
                        : tr("catalog:openImageNumber", { arg0: actualIdx + 1 })
                    }
                    onClick={() => onOpen(actualIdx)}
                  >
                    {isVideo ? (
                      <div className={styles.videoThumbWrap}>
                        <video
                          src={item.url}
                          className={styles.thumbVideo}
                          preload="metadata"
                          muted
                        />
                        <div className={styles.videoThumbBadge}>
                          <Play size={17} fill="currentColor" />
                        </div>
                      </div>
                    ) : (
                      <img
                        src={item.url}
                        alt={item.name || tr("catalog:screenshotNumber", { arg0: actualIdx + 1 })}
                        className={styles.thumbImg}
                        loading="lazy"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {pageCount > 1 && (
        <div
          className={styles.progressRow}
          role="tablist"
          aria-label={tr("catalog:galleryPages")}
        >
          {pages.map((_, idx) => {
            const isActive = idx === safePage;
            const isDone = idx < safePage;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={tr("catalog:pageNumber", { arg0: idx + 1 })}
                className={clsx(
                  styles.progressSegment,
                  isActive && styles.progressSegmentActive
                )}
                onClick={() => setPage(idx)}
              >
                {isActive ? (
                  <span
                    key={`fill-${safePage}-${paused ? "paused" : "run"}`}
                    className={clsx(
                      styles.progressFill,
                      styles.progressFillActive
                    )}
                    style={{
                      animationDuration: `${AUTOPLAY_MS}ms`,
                      animationPlayState: paused ? "paused" : "running",
                    }}
                  />
                ) : (
                  <span
                    className={clsx(
                      styles.progressFill,
                      isDone && styles.progressFillDone
                    )}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};

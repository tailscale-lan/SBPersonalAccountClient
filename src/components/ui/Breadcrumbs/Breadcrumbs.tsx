import { useTranslation } from "react-i18next"
import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import clsx from "clsx";
import styles from "./Breadcrumbs.module.scss";

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  ariaLabel?: string;
  className?: string;
}

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({
  items,
  ariaLabel,
  className,
}) => {
  const { t: tr } = useTranslation()
  if (items.length === 0) return null;

  return (
    <nav className={clsx(styles.breadcrumbs, className)} aria-label={ariaLabel ?? tr("catalog:breadcrumbs")}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${index}`}>
            {index > 0 && (
              <ChevronRight size={13} className={styles.divider} aria-hidden="true" />
            )}
            {!isLast && item.to ? (
              <Link to={item.to} className={styles.link}>
                {item.label}
              </Link>
            ) : (
              <span className={isLast ? styles.current : styles.text} aria-current={isLast ? "page" : undefined}>
                {item.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};

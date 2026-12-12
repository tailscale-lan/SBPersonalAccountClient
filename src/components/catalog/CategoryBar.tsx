import { useTranslation } from "react-i18next"
import React, { useMemo, useState } from "react";
import type { CatalogCategory } from "@/api/types";
import { getCategoryAncestorIds } from "@/lib/catalog-paths";
import {
  buildCategoryTree,
  collectCategoryTreeIds,
  filterCategoryTree,
  type CategoryNode,
} from "@/lib/category-tree";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ChevronRight, LayoutGrid, Search, X } from "lucide-react";
import clsx from "clsx";
import styles from "./CategoryBar.module.scss";

export interface CategoryBarProps {
  categories: CatalogCategory[];
  activeCategoryId: number | null;
  totalServicesCount: number;
  onSelectCategory: (category: CatalogCategory | null) => void;
}

export const CategoryBar: React.FC<CategoryBarProps> = ({
  categories,
  activeCategoryId,
  totalServicesCount,
  onSelectCategory,
}) => {
  const { t: tr } = useTranslation()
  const [query, setQuery] = useState("");
  const [manualExpanded, setManualExpanded] = useState<Set<number>>(() => new Set());
  const [collapsedByContext, setCollapsedByContext] = useState<Map<number, string>>(
    () => new Map()
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  const debouncedQuery = useDebouncedValue(query, 200);
  const effectiveQuery = query.trim() === "" ? "" : debouncedQuery;
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  const filteredTree = useMemo(
    () => filterCategoryTree(tree, effectiveQuery),
    [tree, effectiveQuery]
  );

  const activeBranchIds = useMemo(
    () => getCategoryAncestorIds(categories, activeCategoryId),
    [categories, activeCategoryId]
  );

  const forcedExpanded = useMemo(() => {
    if (effectiveQuery) return collectCategoryTreeIds(filteredTree);
    return new Set(activeBranchIds);
  }, [effectiveQuery, filteredTree, activeBranchIds]);

  const contextKey = `${activeCategoryId ?? "root"}:${effectiveQuery}`;

  const isExpanded = (categoryId: number): boolean => {
    if (collapsedByContext.get(categoryId) === contextKey) return false;
    return manualExpanded.has(categoryId) || forcedExpanded.has(categoryId);
  };

  const toggleExpanded = (categoryId: number) => {
    if (isExpanded(categoryId)) {
      setManualExpanded((prev) => {
        if (!prev.has(categoryId)) return prev;
        const next = new Set(prev);
        next.delete(categoryId);
        return next;
      });
      setCollapsedByContext((prev) => {
        const next = new Map(prev);
        next.set(categoryId, contextKey);
        return next;
      });
    } else {
      setCollapsedByContext((prev) => {
        if (!prev.has(categoryId)) return prev;
        const next = new Map(prev);
        next.delete(categoryId);
        return next;
      });
      setManualExpanded((prev) => {
        const next = new Set(prev);
        next.add(categoryId);
        return next;
      });
    }
  };

  const renderNodes = (nodes: CategoryNode[]): React.ReactNode =>
    nodes.map((node) => {
      const cat = node.category;
      const hasChildren = node.children.length > 0;
      const isActive = cat.id === activeCategoryId;
      const isNodeExpanded = isExpanded(cat.id);
      return (
        <div key={cat.id} className={styles.node}>
          <div className={clsx(styles.row, isActive && styles.rowActive)}>
            {hasChildren ? (
              <button
                type="button"
                className={clsx(styles.chevronBtn, isNodeExpanded && styles.chevronOpen)}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleExpanded(cat.id);
                }}
                aria-label={
                  isNodeExpanded
                    ? tr("catalog:collapseCategory", { arg0: cat.name })
                    : tr("catalog:expandCategory", { arg0: cat.name })
                }
                aria-expanded={isNodeExpanded}
              >
                <ChevronRight size={14} />
              </button>
            ) : (
              <span className={styles.chevronSpacer} aria-hidden="true" />
            )}
            <button
              type="button"
              className={styles.nodeBtn}
              onClick={() => onSelectCategory(cat)}
              aria-current={isActive ? "page" : undefined}
              title={cat.name}
            >
              <span className={styles.nodeLabel}>{cat.name}</span>
            </button>
          </div>
          {hasChildren && isNodeExpanded && (
            <div className={styles.children}>{renderNodes(node.children)}</div>
          )}
        </div>
      );
    });

  return (
    <nav className={styles.sidebarNav} aria-label={tr("catalog:catalogCategories")}>
      <button
        type="button"
        className={styles.mobileToggle}
        onClick={() => setMobileOpen((v) => !v)}
        aria-expanded={mobileOpen}
      >
        <span className={styles.mobileToggleLabel}>
          <LayoutGrid size={15} />
          <span>{tr("catalog:categories")}</span>
        </span>
        <ChevronRight
          size={16}
          className={clsx(styles.mobileToggleChevron, mobileOpen && styles.mobileToggleOpen)}
        />
      </button>

      <div className={clsx(styles.panel, mobileOpen && styles.panelOpen)}>
        <div className={styles.sidebarHeader}>
          <span className={styles.sidebarTitle}>{tr("catalog:categories")}</span>
        </div>

        <div className={styles.searchBox}>
          <Search size={14} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            className={styles.searchInput}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr("catalog:searchCategories")}
            aria-label={tr("catalog:searchCategories")}
          />
          {query && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => setQuery("")}
              aria-label={tr("catalog:clearCategorySearch")}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className={styles.tree}>
          <button
            type="button"
            className={clsx(styles.allItem, activeCategoryId === null && styles.allItemActive)}
            onClick={() => onSelectCategory(null)}
            aria-current={activeCategoryId === null ? "page" : undefined}
          >
            <span className={styles.allLabel}>
              <LayoutGrid size={14} className={styles.allIcon} />
              <span>{tr("catalog:allProducts")}</span>
            </span>
            <span className={styles.pillCount}>{totalServicesCount}</span>
          </button>

          {effectiveQuery && filteredTree.length === 0 ? (
            <div className={styles.empty}>{tr("catalog:noCategoriesFound")}</div>
          ) : (
            <div className={styles.treeNodes}>{renderNodes(filteredTree)}</div>
          )}
        </div>
      </div>
    </nav>
  );
};

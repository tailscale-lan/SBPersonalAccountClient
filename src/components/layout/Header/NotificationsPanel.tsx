import { useTranslation } from "react-i18next"
import React from "react";
import {
  Activity,
  Bell,
  BellRing,
  CheckCheck,
  CreditCard,
  Inbox,
  ShoppingBag,
} from "lucide-react";
import clsx from "clsx";
import { formatLocal } from "@/i18n";
import { notificationText, type AppNotification } from "@/lib/notifications";
import styles from "./NotificationsPanel.module.scss";

export type NotificationsTab = "unread" | "all";

export interface NotificationsPanelProps {
  isOpen: boolean;
  items: AppNotification[];
  unreadCount: number;
  tab: NotificationsTab;
  onTabChange: (tab: NotificationsTab) => void;
  onClose: () => void;
  onItemClick: (item: AppNotification) => void;
}

function formatNotificationTime(ts: number): string {
  if (Number.isNaN(new Date(ts).getTime())) return "";
  return formatLocal(ts, "dateTime", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function categoryIcon(category: AppNotification["category"]) {
  if (category === "payment") return <CreditCard size={15} />;
  if (category === "order") return <ShoppingBag size={15} />;
  if (category === "operation") return <Activity size={15} />;
  return <Bell size={15} />;
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  isOpen,
  items,
  unreadCount,
  tab,
  onTabChange,
  onClose,
  onItemClick,
}) => {
  const { t: tr } = useTranslation()
  if (!isOpen) return null;

  const visible =
    tab === "unread" ? items.filter((item) => !item.read) : items;

  return (
    <div
      className={styles.panel}
      role="dialog"
      aria-label={tr("layout:notifications")}
    >
      <div className={styles.header}>
        <span className={styles.headerIcon}>
          <BellRing size={15} />
        </span>
        <span className={styles.headerTitle}>{tr("layout:notificationsTitle")}</span>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={tr("layout:closeNotifications")}
        >
          ×
        </button>
      </div>

      <div className={styles.tabs} role="tablist" aria-label={tr("layout:notificationFilter")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "unread"}
          className={clsx(styles.tab, tab === "unread" && styles.tabActive)}
          onClick={() => onTabChange("unread")}
        >
          <Bell size={14} />
          <span>{tr("layout:unread")}</span>
          {unreadCount > 0 && <span className={styles.tabCount}>{unreadCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          className={clsx(styles.tab, tab === "all" && styles.tabActive)}
          onClick={() => onTabChange("all")}
        >
          <Inbox size={14} />
          <span>{tr("layout:all")}</span>
        </button>
      </div>

      <div className={styles.list}>
        {visible.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <CheckCheck size={22} />
            </span>
            <p className={styles.emptyTitle}>
              {tab === "unread" ? tr("layout:noUnreadNotifications") : tr("layout:noNotificationsYet")}
            </p>
            <p className={styles.emptyText}>
              {tab === "unread"
                ? tr("layout:newEventsAppearHere")
                : tr("layout:weKeepRecentEvents")}
            </p>
          </div>
        ) : (
          visible.map((item) => (
            <button
              key={item.id}
              type="button"
              className={clsx(
                styles.item,
                !item.read && styles.itemUnread
              )}
              onClick={() => onItemClick(item)}
            >
              <span className={clsx(styles.itemIcon, styles[`icon_${item.category}`])}>
                {categoryIcon(item.category)}
              </span>
              <span className={styles.itemContent}>
                <span className={styles.itemTitle}>{notificationText(item.title)}</span>
                <span className={styles.itemBody}>{notificationText(item.body)}</span>
                <span className={styles.itemTime}>
                  {formatNotificationTime(item.createdAt)}
                </span>
              </span>
              {!item.read && <span className={styles.unreadDot} aria-hidden="true" />}
            </button>
          ))
        )}
      </div>
    </div>
  );
};

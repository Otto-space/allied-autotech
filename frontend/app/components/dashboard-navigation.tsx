"use client";
import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { isDashboardDestination, type DashboardGroup } from "@/lib/dashboard-navigation";
import { NotificationBadge } from "./notification-badge";

export function DashboardNavigation({
  groups,
  pathname,
  onNavigate,
  label,
  collapsed = false,
  unreadCounts = {},
  unreadLinks = {},
}: {
  groups: DashboardGroup[];
  pathname: string;
  onNavigate: () => void;
  label: string;
  collapsed?: boolean;
  unreadCounts?: Readonly<Record<string, number>>;
  unreadLinks?: Readonly<Record<string, string>>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const navigation = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = `dashboard-panel-${useId()}`;
  const openGroup = collapsed
    ? groups.find((group) => group.id === openId && group.links.length > 1)
    : undefined;
  const expandedId = openGroup?.id;
  if (openId && !expandedId) setOpenId(null);
  useEffect(() => {
    if (!expandedId) return;
    const mobile = window.matchMedia("(width < 1024px)");
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !navigation.current?.contains(event.target))
        setOpenId(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        document.querySelector("dialog:modal")
      )
        return;
      event.preventDefault();
      setOpenId(null);
      trigger.current?.focus();
    }
    function closeAtBreakpoint() {
      setOpenId(null);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    mobile.addEventListener("change", closeAtBreakpoint);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      mobile.removeEventListener("change", closeAtBreakpoint);
    };
  }, [expandedId]);
  useEffect(() => {
    if (expandedId) panel.current?.querySelector("a")?.focus({ preventScroll: true });
  }, [expandedId]);
  const activeHref = groups
    .flatMap((group) => group.links)
    .filter((link) => isDashboardDestination(pathname, link.href))
    .reduce((match, link) => (link.href.length > match.length ? link.href : match), "");
  const groupLinks = (group: DashboardGroup) =>
    group.links.map((link) => (
      <Link
        href={unreadLinks[link.href] ?? link.href}
        key={link.href}
        prefetch={false}
        aria-current={link.href === activeHref ? "page" : undefined}
        aria-label={
          (unreadCounts[link.href] ?? 0) > 0
            ? `${link.label}, ${unreadCounts[link.href]} unread updates`
            : undefined
        }
        onClick={() => {
          setOpenId(null);
          onNavigate();
        }}
      >
        {link.label}
        <NotificationBadge count={unreadCounts[link.href] ?? 0} />
      </Link>
    ));
  return (
    <nav className="side-nav" aria-label={label} key={pathname} ref={navigation}>
      {groups.map((group) => {
        const active = group.links.some((link) => link.href === activeHref);
        const destination = group.links[0];
        const compactLabel = group.compactLabel ?? group.label;
        const hasUnread = group.links.some((link) => (unreadCounts[link.href] ?? 0) > 0);
        if (!destination) return null;
        if (group.links.length === 1)
          return (
            <Link
              key={group.id}
              href={unreadLinks[destination.href] ?? destination.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              aria-label={
                hasUnread
                  ? `${group.label}, ${unreadCounts[destination.href]} unread updates`
                  : group.label
              }
              title={collapsed ? group.label : undefined}
              onClick={onNavigate}
            >
              <group.icon size={20} aria-hidden="true" />
              <span>{collapsed ? compactLabel : group.label}</span>
              <NotificationBadge
                count={unreadCounts[destination.href] ?? 0}
                dot={collapsed}
              />
            </Link>
          );
        if (collapsed)
          return (
            <button
              key={group.id}
              className="dashboard-nav-compact"
              aria-label={`Open ${group.label} navigation${hasUnread ? ", unread updates" : ""}`}
              title={group.label}
              type="button"
              aria-controls={openGroup?.id === group.id ? panelId : undefined}
              aria-expanded={openGroup?.id === group.id}
              data-active={active}
              onClick={(event) => {
                trigger.current = event.currentTarget;
                setOpenId(openGroup?.id === group.id ? null : group.id);
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Tab" &&
                  !event.shiftKey &&
                  openGroup?.id === group.id
                ) {
                  event.preventDefault();
                  panel.current?.querySelector("a")?.focus();
                }
              }}
            >
              <group.icon size={18} aria-hidden="true" />
              <span>{compactLabel}</span>
              <NotificationBadge count={hasUnread ? 1 : 0} dot />
            </button>
          );
        return (
          <details
            key={group.id}
            id={`dashboard-group-${group.id}`}
            open={active}
            className="dashboard-nav-group"
          >
            <summary
              aria-label={hasUnread ? `${group.label}, unread updates` : undefined}
            >
              <group.icon size={20} aria-hidden="true" />
              <span>{group.label}</span>
              <NotificationBadge count={hasUnread ? 1 : 0} dot />
              <ChevronDown className="nav-chevron" size={15} aria-hidden="true" />
            </summary>
            <div className="dashboard-nav-children">{groupLinks(group)}</div>
          </details>
        );
      })}
      {openGroup && (
        <section
          id={panelId}
          ref={panel}
          aria-labelledby={`${panelId}-title`}
          className="dashboard-secondary-nav"
        >
          <h2 id={`${panelId}-title`}>{openGroup.label}</h2>
          {groupLinks(openGroup)}
        </section>
      )}
    </nav>
  );
}

export function DashboardPageSearch({ groups }: { groups: DashboardGroup[] }) {
  const [open, setOpen] = useState(false);
  const searchId = useId();
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const term = query.trim().toLocaleLowerCase();
  const matches = groups
    .flatMap((group) => group.links.map((link) => ({ ...link, group: group.label })))
    .filter((link) => `${link.group} ${link.label}`.toLocaleLowerCase().includes(term));
  return (
    <div
      className="dashboard-page-search"
      data-open={open}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="dashboard-search-toggle"
        ref={searchToggle}
        aria-label="Find a dashboard page"
        aria-expanded={open}
        aria-controls={searchId}
        onClick={() => {
          setOpen(!open);
          if (!open) requestAnimationFrame(() => searchInput.current?.focus());
        }}
      >
        <Search size={20} aria-hidden="true" />
      </button>
      <div id={searchId} className="dashboard-search">
        <Search size={18} aria-hidden="true" />
        <input
          ref={searchInput}
          type="search"
          aria-label="Search dashboard pages"
          placeholder="Find a page"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setQuery("");
              setFocused(false);
              setOpen(false);
              if (window.matchMedia("(max-width: 900px)").matches)
                searchToggle.current?.focus();
            }
          }}
        />
        {term && focused && (
          <div className="dashboard-search-results">
            <p role="status">
              {matches.length
                ? `${matches.length} matching ${matches.length === 1 ? "page" : "pages"}`
                : "No matching pages"}
            </p>
            {matches.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                onClick={() => {
                  setQuery("");
                  setFocused(false);
                }}
              >
                <span>{link.label}</span>
                <small>{link.group}</small>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

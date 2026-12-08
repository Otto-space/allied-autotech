import {
  CalendarDays,
  CarFront,
  CreditCard,
  Home,
  MessageSquare,
  Package,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { SessionState } from "./api/types";
import { capabilityView } from "./public-capabilities";

type Role = SessionState["user"]["role"];
export type DashboardDestination = {
  href: string;
  label: string;
  roles?: readonly Role[];
  capabilitiesAny?: readonly string[];
};
export type DashboardGroup = {
  id: string;
  label: string;
  compactLabel?: string;
  icon: LucideIcon;
  links: DashboardDestination[];
};
const administrators: readonly Role[] = ["ADMIN", "SUPER_ADMIN"];
const adminOnly = (href: string, label: string): DashboardDestination => ({
  href,
  label,
  roles: administrators,
});
const customerGroups: DashboardGroup[] = [
  {
    id: "overview",
    label: "Overview",
    compactLabel: "Home",
    icon: Home,
    links: [{ href: "/dashboard", label: "Overview" }],
  },
  {
    id: "bookings",
    label: "My bookings",
    compactLabel: "Bookings",
    icon: CalendarDays,
    links: [{ href: "/dashboard/bookings", label: "Bookings" }],
  },
  {
    id: "shop",
    label: "My orders",
    compactLabel: "Orders",
    icon: Package,
    links: [
      { href: "/dashboard/orders", label: "Orders" },
      { href: "/dashboard/cart", label: "Cart" },
      { href: "/dashboard/saved", label: "Saved items" },
    ],
  },
  {
    id: "vehicles",
    label: "My vehicles",
    compactLabel: "Vehicles",
    icon: CarFront,
    links: [
      { href: "/dashboard/vehicles", label: "My vehicles" },
      { href: "/dashboard/inspections", label: "Inspections" },
      { href: "/dashboard/vehicle-transactions", label: "Vehicle purchases" },
    ],
  },
  {
    id: "finance",
    label: "Payments & invoices",
    compactLabel: "Payments",
    icon: CreditCard,
    links: [
      { href: "/dashboard/payments", label: "Payments" },
      { href: "/dashboard/invoices", label: "Invoices" },
    ],
  },
  {
    id: "support",
    label: "Support",
    icon: MessageSquare,
    links: [
      { href: "/dashboard/support", label: "Customer care" },
      { href: "/dashboard/reviews", label: "Reviews" },
    ],
  },
  {
    id: "account",
    label: "Account",
    icon: Settings,
    links: [
      { href: "/dashboard/profile", label: "Profile" },
      { href: "/dashboard/security", label: "Security" },
      { href: "/dashboard/privacy", label: "Privacy requests" },
      { href: "/dashboard/notifications", label: "Notifications" },
    ],
  },
];
const operationalGroups: DashboardGroup[] = [
  {
    id: "overview",
    label: "Overview",
    compactLabel: "Home",
    icon: Home,
    links: [{ href: "/admin", label: "Overview" }],
  },
  {
    id: "service",
    label: "Service Centre",
    compactLabel: "Workshop",
    icon: CalendarDays,
    links: [
      { href: "/admin/bookings", label: "Workshop bookings" },
      { href: "/admin/booking-slots", label: "Appointment slots" },
      {
        href: "/admin/booking-capacity",
        label: "Booking capacity",
        roles: ["SUPER_ADMIN"],
      },
      {
        href: "/admin/booking-resources",
        label: "Workshop resources",
        roles: ["SUPER_ADMIN"],
      },
      adminOnly("/admin/services", "Services"),
      adminOnly("/admin/service-categories", "Service categories"),
    ],
  },
  {
    id: "shop",
    label: "Shop",
    icon: Package,
    links: [
      { href: "/admin/orders", label: "Order fulfilment" },
      { href: "/admin/inventory", label: "Product inventory" },
      adminOnly("/admin/products", "Products"),
      adminOnly("/admin/fitment", "Fitment evidence & review"),
      adminOnly("/admin/categories", "Product categories"),
      adminOnly("/admin/promotions", "Promotions"),
    ],
  },
  {
    id: "marketplace",
    label: "Vehicle Marketplace",
    compactLabel: "Vehicles",
    icon: CarFront,
    links: [
      { href: "/admin/vehicles", label: "Vehicle stock" },
      { href: "/admin/inspections", label: "Vehicle inspections" },
      { href: "/admin/vehicle-sales", label: "Vehicle sales" },
    ],
  },
  {
    id: "support",
    label: "Customers & Support",
    compactLabel: "Support",
    icon: MessageSquare,
    links: [
      adminOnly("/admin/customers", "Customers"),
      { href: "/admin/support", label: "Customer care" },
      { href: "/admin/privacy", label: "Privacy review" },
      adminOnly("/admin/reviews", "Review moderation"),
    ],
  },
  {
    id: "finance",
    label: "Finance",
    icon: CreditCard,
    links: [
      adminOnly("/admin/payments", "Payment records"),
      adminOnly("/admin/invoices", "Invoices"),
      {
        ...adminOnly("/admin/refunds", "Refund requests"),
        capabilitiesAny: ["REFUND_APPROVE", "REFUND_TRANSFER", "REFUND_CHECK"],
      },
      adminOnly("/admin/payment-exceptions", "Payment exceptions"),
      adminOnly("/admin/payment-disputes", "Payment disputes"),
      {
        href: "/admin/payment-disputes/work",
        label: "Dispute work queue",
        roles: [],
        capabilitiesAny: ["DISPUTE_MANAGE"],
      },
    ],
  },
  {
    id: "team",
    label: "Team & Access",
    compactLabel: "People",
    icon: Users,
    links: [
      adminOnly("/admin/staff", "People"),
      {
        href: "/admin/workforce/access",
        label: "People",
        roles: ["SUPER_ADMIN"],
      },
      adminOnly("/admin/staff/invite", "Invitations & staff access"),
      {
        href: "/admin/workforce/reviews",
        label: "Access reviews",
        roles: ["SUPER_ADMIN"],
      },
      adminOnly("/admin/team/history", "Change history"),
      adminOnly("/admin/audit", "Audit log"),
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    links: [
      { href: "/admin/profile", label: "My profile" },
      { href: "/admin/security", label: "My account security" },
      { href: "/admin/notifications", label: "Notifications" },
      adminOnly("/admin/branches", "Branches"),
      adminOnly("/admin/processing-jobs", "Processing jobs"),
    ],
  },
  {
    id: "policies",
    label: "Policies & Guidelines",
    icon: Settings,
    links: [
      { href: "/admin/finance-policy", label: "Financial policy" },
      { href: "/admin/delivery-policy", label: "Delivery setup", roles: ["SUPER_ADMIN"] },
      {
        href: "/admin/reservation-terms",
        label: "Reservation agreements",
        roles: ["SUPER_ADMIN"],
      },
      {
        href: "/admin/refund-timing",
        label: "Bank refund timing",
        roles: ["SUPER_ADMIN"],
      },
      {
        href: "/admin/complaint-policy",
        label: "Complaint policy",
        roles: ["SUPER_ADMIN"],
      },
      { href: "/admin/dispute-policy", label: "Dispute policy", roles: ["SUPER_ADMIN"] },
      {
        href: "/admin/retention-policy",
        label: "Retention policy",
        roles: ["SUPER_ADMIN"],
      },
    ],
  },
];

export function dashboardNavigation(
  role: Role,
  capabilities: readonly string[] = [],
  release = capabilityView(null),
): DashboardGroup[] {
  const { restrictedLaunchPage } = release;
  if (!["CUSTOMER", "STAFF", "ADMIN", "SUPER_ADMIN"].includes(role)) return [];
  return (role === "CUSTOMER" ? customerGroups : operationalGroups)
    .map((group) => ({
      ...group,
      label:
        role === "CUSTOMER" && group.id === "shop" ? "Orders & saved items" : group.label,
      links: group.links.filter(
        (link) =>
          !(role === "SUPER_ADMIN" && link.href === "/admin/staff") &&
          !(role === "CUSTOMER" && restrictedLaunchPage(link.href)) &&
          (!link.roles ||
            link.roles.includes(role) ||
            (role === "STAFF" &&
              link.capabilitiesAny?.some((grant) => capabilities.includes(grant)))),
      ),
    }))
    .filter((group) => group.links.length > 0);
}

export function isDashboardDestination(pathname: string, href: string) {
  return (
    pathname === href ||
    (href !== "/admin" && href !== "/dashboard" && pathname.startsWith(`${href}/`))
  );
}

/** Owner policy authoring is separate from managed job responsibilities. APIs recheck the owner and MFA. */
export function withOwnerWorkshopPolicies(
  groups: DashboardGroup[],
  role: Role,
): DashboardGroup[] {
  if (role !== "SUPER_ADMIN") return groups;
  const ownerLinks = [
    { href: "/admin/booking-capacity", label: "Booking capacity" },
    { href: "/admin/booking-resources", label: "Workshop resources" },
  ];
  const group = groups.find((g) => g.id === "workshop");
  if (group)
    return groups.map((g) =>
      g !== group
        ? g
        : {
            ...g,
            links: [
              ...g.links,
              ...ownerLinks.filter(
                (link) => !g.links.some((existing) => existing.href === link.href),
              ),
            ],
          },
    );
  return [
    ...groups.slice(0, 1),
    {
      id: "workshop-policy",
      label: "Workshop policies",
      compactLabel: "Policies",
      icon: CalendarDays,
      links: ownerLinks,
    },
    ...groups.slice(1),
  ];
}

export function isOwnerWorkshopPolicyRoute(role: Role, pathname: string) {
  return (
    role === "SUPER_ADMIN" &&
    ["/admin/booking-capacity", "/admin/booking-resources"].includes(pathname)
  );
}

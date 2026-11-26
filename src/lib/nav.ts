import {
  LayoutDashboard, Map, TreeDeciduous, Sprout, CalendarDays, ListTodo, Wheat, PawPrint, Droplets,
  Mountain, Package, BookOpen, Sparkles, Settings, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group: "Plan" | "Grow" | "Manage" | "Insight";
  description: string;
}

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, group: "Plan", description: "Today on the farm" },
  { href: "/map", label: "Farm Designer", icon: Map, group: "Plan", description: "Zones, sectors & elements on satellite map" },
  { href: "/guilds", label: "Guild Builder", icon: TreeDeciduous, group: "Plan", description: "Design layered plant communities" },
  { href: "/plants", label: "Species Library", icon: Sprout, group: "Grow", description: "200+ plants, fungi & animal breeds" },
  { href: "/calendar", label: "Planting Calendar", icon: CalendarDays, group: "Grow", description: "What to sow, when — for your climate" },
  { href: "/seeds", label: "Seed Bank", icon: Package, group: "Grow", description: "Seed inventory & viability" },
  { href: "/tasks", label: "Tasks", icon: ListTodo, group: "Manage", description: "Kanban board & recurring jobs" },
  { href: "/harvest", label: "Harvest Log", icon: Wheat, group: "Manage", description: "Yields, value & analytics" },
  { href: "/animals", label: "Animals", icon: PawPrint, group: "Manage", description: "Livestock, eggs, health & rotations" },
  { href: "/water", label: "Water", icon: Droplets, group: "Manage", description: "Storage, catchment & swale calculators" },
  { href: "/soil", label: "Soil & Compost", icon: Mountain, group: "Manage", description: "Soil tests & compost piles" },
  { href: "/journal", label: "Journal", icon: BookOpen, group: "Insight", description: "Observations with photos" },
  { href: "/assistant", label: "AI Advisor", icon: Sparkles, group: "Insight", description: "Permaculture design assistant" },
  { href: "/settings", label: "Settings", icon: Settings, group: "Insight", description: "Farm profile, backup & data" },
];

export const MOBILE_NAV = ["/", "/map", "/tasks", "/harvest", "/assistant"];

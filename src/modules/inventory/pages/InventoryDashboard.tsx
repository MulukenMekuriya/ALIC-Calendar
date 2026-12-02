/**
 * Inventory Dashboard - Placeholder
 *
 * Inventory is not built yet. This page only says so, and shows what the
 * planned pages are for. It has no controls on purpose.
 */

import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Card } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Package, ClipboardCheck, ArrowLeftRight, Archive, Construction } from "lucide-react";

const PLANNED = [
  {
    icon: Package,
    title: "Assets",
    text: "Everything the church owns: where it lives, who has it, and when it was last verified.",
  },
  {
    icon: ClipboardCheck,
    title: "Verifications",
    text: "The yearly count: walk each room, tick every asset, and flag anything missing or damaged.",
  },
  {
    icon: ArrowLeftRight,
    title: "Transfers",
    text: "Assets moved between rooms or branches, or lent to a ministry or person, and when they come back.",
  },
  {
    icon: Archive,
    title: "Disposals",
    text: "Retire assets that are broken, sold, donated or lost, with a reason and approval.",
  },
];

const FEATURES = [
  "Track equipment and supplies",
  "Manage asset check-in/check-out",
  "Set reorder alerts for low stock items",
  "Generate inventory reports",
  "Assign items to ministries or departments",
];

const InventoryDashboard = () => {
  return (
    <DashboardLayout>
      <div className="space-y-5">
        <p className="page-sub max-w-[680px]">Track and manage church inventory and assets.</p>

        <div className="flex items-start gap-3 rounded-xl border border-tint-border bg-tint px-4 py-3 text-sm text-[hsl(var(--primary-hover))]">
          <Construction className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-semibold">Coming soon.</span> The Inventory Management module is
            currently under development. Here is what it will cover.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {PLANNED.map(({ icon: Icon, title, text }) => (
            <Card key={title} className="flex flex-col gap-3 p-3.5 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-tint text-primary">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <Badge variant="neu">Planned</Badge>
              </div>
              <div>
                <h2 className="text-base font-semibold text-foreground">{title}</h2>
                <p className="mt-1 text-xs text-text-secondary sm:text-sm">{text}</p>
              </div>
            </Card>
          ))}
        </div>

        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-foreground">This will allow you to</h2>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm text-body sm:grid-cols-2">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" aria-hidden="true" />
                {f}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default InventoryDashboard;

/**
 * Every family as a table: its status, who to call, who is in it, and when a
 * child of theirs last came.
 *
 * A family's status is the strongest anyone in it holds (member, regular
 * attendee, visitor), the rule the Kids Ministry uses for a child. The tiles
 * across the top are also filters: "No phone" shows the families the check-in
 * desk cannot find by phone.
 */

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Home,
  Loader2,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toCSV, withUTF8BOM, downloadFile, getDateStamp } from "@/shared/lib/exportPrimitives";
import {
  NO_FAMILY_FILTERS,
  filterFamilies,
  formatPhone,
  sortFamilies,
  type DirectoryFamily,
  type FamilyFilters,
  type FamilySort,
  type SortDir,
} from "../utils/directory";
import { StatusBadge } from "./StatusBadge";

const PAGE = 50;

const STATUS_NAME: Record<DirectoryFamily["family_status"], string | null> = {
  member: "Member",
  regular_attendee: "Regular attendee",
  visitor: "Visitor",
  not_recorded: null,
};

const shortDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

interface Props {
  families: DirectoryFamily[];
  isLoading: boolean;
  onOpen: (householdId: string) => void;
}

export function FamiliesTable({ families, isLoading, onOpen }: Props) {
  const [filters, setFilters] = useState<FamilyFilters>(NO_FAMILY_FILTERS);
  const [sort, setSort] = useState<{ by: FamilySort; dir: SortDir }>({ by: "name", dir: "asc" });
  const [page, setPage] = useState(0);

  const shown = useMemo(
    () => sortFamilies(filterFamilies(families, filters), sort.by, sort.dir),
    [families, filters, sort],
  );
  const lastPage = Math.max(0, Math.ceil(shown.length / PAGE) - 1);
  const rows = shown.slice(page * PAGE, (page + 1) * PAGE);
  useEffect(() => setPage(0), [filters]);

  const tiles = useMemo(
    () => ({
      all: families.length,
      withChildren: families.filter((f) => f.child_count > 0).length,
      members: families.filter((f) => f.family_status === "member").length,
      visitors: families.filter((f) => f.family_status === "visitor").length,
      noPhone: families.filter((f) => !f.primary_phone?.trim()).length,
    }),
    [families],
  );

  const set = (patch: Partial<FamilyFilters>) => setFilters({ ...filters, ...patch });
  const filtered =
    filters.search.trim() !== "" || filters.status !== "all" || filters.children !== "all" || filters.attention !== "all";

  function sortBy(by: FamilySort) {
    setSort((s) =>
      s.by === by
        ? { by, dir: s.dir === "asc" ? "desc" : "asc" }
        : { by, dir: by === "name" || by === "status" ? "asc" : "desc" },
    );
  }

  function sortHead(by: FamilySort, label: string, className?: string) {
    const active = sort.by === by;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <TableHead className={cn("whitespace-nowrap", className)} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          onClick={() => sortBy(by)}
          className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}
        >
          {label}
          <Icon className={cn("h-3.5 w-3.5", !active && "opacity-40")} aria-hidden />
        </button>
      </TableHead>
    );
  }

  function exportRows() {
    downloadFile(
      withUTF8BOM(
        toCSV(
          ["Family", "Status", "Primary contact", "Phone", "Email", "Adults", "Children", "City", "Last check-in", "Added"],
          shown.map((f) => [
            f.name,
            STATUS_NAME[f.family_status] ?? "Not recorded",
            f.primary_contact_name ?? "",
            formatPhone(f.primary_phone),
            f.primary_email ?? "",
            f.adult_count,
            f.child_count,
            f.city ?? "",
            f.last_check_in ?? "",
            f.created_at.slice(0, 10),
          ]),
        ),
      ),
      `church-families-${getDateStamp()}.csv`,
      "text/csv",
    );
  }

  // A tile is a shortcut to one filter, and shows when it is the one applied.
  const tile = (
    label: string,
    value: number,
    patch: Partial<FamilyFilters> | null,
    active: boolean,
    warn = false,
  ) => (
    <button
      type="button"
      className={cn(
        "flex flex-col gap-0.5 rounded-xl border bg-card px-4 py-3.5 text-left shadow-xs transition-colors hover:border-tint-border",
        active && "border-[1.5px] border-primary bg-[#F5F8FE] hover:border-primary",
      )}
      onClick={() => setFilters(patch ? { ...NO_FAMILY_FILTERS, ...patch } : NO_FAMILY_FILTERS)}
      aria-pressed={active}
    >
      <span className="kpi-label">{label}</span>
      <span className={cn("text-[22px] font-bold tabular-nums text-foreground", warn && value > 0 && "text-warn")}>
        {isLoading ? <Loader2 className="my-1 h-5 w-5 animate-spin text-muted-foreground" /> : value.toLocaleString("en-US")}
      </span>
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tile("Households", tiles.all, null, !filtered)}
        {tile("With children", tiles.withChildren, { children: "with" },
          filters.children === "with" && filters.status === "all" && filters.attention === "all")}
        {tile("Member households", tiles.members, { status: "member" },
          filters.status === "member" && filters.children === "all" && filters.attention === "all")}
        {tile("Visitor households", tiles.visitors, { status: "visitor" },
          filters.status === "visitor" && filters.children === "all" && filters.attention === "all")}
        {tile("No phone number", tiles.noPhone, { attention: "no_phone" },
          filters.attention === "no_phone" && filters.status === "all" && filters.children === "all", true)}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-xs max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        {/* Filters ------------------------------------------------------- */}
        <div className="flex flex-wrap items-center gap-2 border-b border-row-border px-4 py-3 max-md:border-0 max-md:px-0 max-md:pt-0">
          <div className="relative min-w-0 flex-[1_1_300px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search household, adult, phone or email"
              value={filters.search}
              onChange={(e) => set({ search: e.target.value })}
              aria-label="Search households"
            />
          </div>
          <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto md:flex-wrap md:items-center">
            <Select value={filters.status} onValueChange={(v) => set({ status: v as FamilyFilters["status"] })}>
              <SelectTrigger className="md:w-40" aria-label="Household status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectSeparator />
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="regular_attendee">Regular attendee</SelectItem>
                <SelectItem value="visitor">Visitor</SelectItem>
                <SelectItem value="not_recorded">No status</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filters.children} onValueChange={(v) => set({ children: v as FamilyFilters["children"] })}>
              <SelectTrigger className="md:w-52" aria-label="Children">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">With or without children</SelectItem>
                <SelectItem value="with">With children</SelectItem>
                <SelectItem value="without">Without children</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filters.attention} onValueChange={(v) => set({ attention: v as FamilyFilters["attention"] })}>
              <SelectTrigger className="md:w-52" aria-label="Needs attention">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Anything missing or not</SelectItem>
                <SelectSeparator />
                <SelectItem value="no_phone">No phone number</SelectItem>
                <SelectItem value="no_email">No email address</SelectItem>
                <SelectItem value="no_adult">No adult in the household</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={exportRows} disabled={shown.length === 0}>
              <Download className="h-4 w-4" />
              Export
            </Button>
          </div>
        </div>

        <div className="flex min-h-11 items-center border-b border-row-border px-4 py-2 text-[13px] text-text-secondary max-md:border-0 max-md:px-0">
          <span className="font-semibold text-foreground">{shown.length.toLocaleString("en-US")}</span>
          &nbsp;{shown.length === 1 ? "household" : "households"}
          {filtered && (
            <Button variant="link" size="sm" className="h-auto px-2 py-0" onClick={() => setFilters(NO_FAMILY_FILTERS)}>
              Clear filters
            </Button>
          )}
        </div>

        {/* The table --------------------------------------------------------- */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : shown.length === 0 ? (
          <div className="py-16 text-center max-md:rounded-xl max-md:border max-md:bg-card">
            <Home className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm text-muted-foreground">No households match these filters.</p>
          </div>
        ) : (
          <Table className="stack-table md:min-w-[880px]">
            <TableHeader>
              <TableRow>
                {sortHead("name", "Household", "min-w-[13rem]")}
                {sortHead("status", "Status")}
                <TableHead className="whitespace-nowrap">Primary contact</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="text-right">Adults</TableHead>
                {sortHead("children", "Children", "text-right")}
                {sortHead("last_check_in", "Last check-in")}
                {sortHead("added", "Added")}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((f) => (
                <TableRow key={f.household_id} className="cursor-pointer" onClick={() => onOpen(f.household_id)}>
                  <TableCell data-label="Household">
                    <span className="flex flex-col">
                      <span className="font-semibold text-foreground">{f.name}</span>
                      {f.city && <span className="text-xs font-normal text-muted-foreground">{f.city}</span>}
                    </span>
                  </TableCell>
                  <TableCell data-label="Status">
                    <StatusBadge code={f.family_status} name={STATUS_NAME[f.family_status]} />
                  </TableCell>
                  <TableCell data-label="Primary contact">
                    {f.primary_contact_name ?? <span className="italic text-muted-foreground">No adult on file</span>}
                  </TableCell>
                  <TableCell data-label="Phone" className="whitespace-nowrap tabular-nums">
                    {formatPhone(f.primary_phone) || <span className="text-warn">No phone</span>}
                  </TableCell>
                  <TableCell data-label="Adults" className="text-right tabular-nums">{f.adult_count}</TableCell>
                  <TableCell data-label="Children" className="text-right tabular-nums">
                    {f.child_count === 0 ? <span className="text-muted-foreground/60">0</span> : f.child_count}
                  </TableCell>
                  <TableCell data-label="Last check-in" className="whitespace-nowrap">
                    {f.last_check_in ? shortDate(f.last_check_in) : "—"}
                  </TableCell>
                  <TableCell data-label="Added" className="whitespace-nowrap text-muted-foreground">
                    {shortDate(f.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {shown.length > PAGE && (
          <div className="flex items-center justify-between gap-2 px-4 py-3 text-[13px] text-text-secondary max-md:px-0">
            <span className="tabular-nums">
              {(page * PAGE + 1).toLocaleString("en-US")}–{Math.min((page + 1) * PAGE, shown.length).toLocaleString("en-US")} of{" "}
              {shown.length.toLocaleString("en-US")}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

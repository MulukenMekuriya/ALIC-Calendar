/**
 * The directory, as a table the office can work from.
 *
 * Everyone is already in the browser (utils/directory), so every column
 * sorts, every filter is instant, the counts are exact, and the spreadsheet
 * is exactly the rows filtered — not the page on screen.
 *
 * A members admin can tick people and give them all one membership status:
 * the way through the 404 adults who had none on 10 October. The database
 * records each change in the person's history, as it does for one edit.
 */

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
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
  Baby,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Search,
  Tags,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { toCSV, withUTF8BOM, downloadFile, getDateStamp } from "@/shared/lib/exportPrimitives";
import type { MembershipStatus } from "../types";
import {
  ATTENTION,
  NO_FILTERS,
  NO_STATUS,
  ageOrGrade,
  filterPeople,
  formatPhone,
  personName,
  sortPeople,
  type DirectoryFilters,
  type DirectoryPerson,
  type PeopleSort,
  type SortDir,
} from "../utils/directory";
import { useSetMembershipStatus } from "../hooks/useDirectory";
import { usePersonPhotos, primaryPhotoUrl } from "../hooks/usePersonPhotos";
import { PersonAvatar } from "./PersonAvatar";
import { StatusBadge } from "./StatusBadge";

const PAGE_SIZES = [25, 50, 100];

const added = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

interface Props {
  organizationId: string | undefined;
  people: DirectoryPerson[];
  statuses: MembershipStatus[];
  duplicates: ReadonlySet<string>;
  filters: DirectoryFilters;
  onFiltersChange: (filters: DirectoryFilters) => void;
  /** members.write: may tick people and set their status. */
  canWrite: boolean;
  isLoading: boolean;
}

export function DirectoryTable({
  organizationId,
  people,
  statuses,
  duplicates,
  filters,
  onFiltersChange,
  canWrite,
  isLoading,
}: Props) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<{ by: PeopleSort; dir: SortDir }>({ by: "name", dir: "asc" });
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);

  const shown = useMemo(
    () => sortPeople(filterPeople(people, filters, duplicates), sort.by, sort.dir),
    [people, filters, duplicates, sort],
  );
  const lastPage = Math.max(0, Math.ceil(shown.length / pageSize) - 1);
  const pageRows = shown.slice(page * pageSize, (page + 1) * pageSize);
  const { data: photos } = usePersonPhotos(pageRows.map((p) => p.id));

  // A new filter starts at the first page, and a page past the end comes back.
  useEffect(() => setPage(0), [filters, pageSize]);
  useEffect(() => {
    if (page > lastPage) setPage(lastPage);
  }, [page, lastPage]);

  const set = (patch: Partial<DirectoryFilters>) => onFiltersChange({ ...filters, ...patch });
  const filtered =
    filters.search.trim() !== "" ||
    filters.status !== "all" ||
    filters.type !== "all" ||
    filters.attention !== "all" ||
    filters.includeInactive;

  const pageIds = pageRows.map((p) => p.id);
  const pageAllSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const allShownSelected = shown.length > 0 && shown.every((p) => selected.has(p.id));

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }
  function togglePage() {
    const next = new Set(selected);
    for (const id of pageIds) {
      if (pageAllSelected) next.delete(id);
      else next.add(id);
    }
    setSelected(next);
  }

  function sortBy(by: PeopleSort) {
    setSort((s) => (s.by === by ? { by, dir: s.dir === "asc" ? "desc" : "asc" } : { by, dir: by === "added" ? "desc" : "asc" }));
  }

  function exportRows() {
    downloadFile(
      withUTF8BOM(
        toCSV(
          ["First name", "Last name", "Preferred name", "Adult or child", "Membership", "Family", "Phone", "Email", "Grade", "Birth month", "Birth year", "Active", "Has login", "Added"],
          shown.map((p) => [
            p.first_name,
            p.last_name,
            p.preferred_name,
            p.is_child ? "Child" : "Adult",
            p.membership_name ?? "",
            p.household_name ?? "",
            formatPhone(p.phone),
            p.email ?? "",
            p.grade_name ?? "",
            p.birth_month,
            p.birth_year,
            p.is_active ? "Yes" : "No",
            p.has_login ? "Yes" : "No",
            p.created_at.slice(0, 10),
          ]),
        ),
      ),
      `church-directory-${getDateStamp()}.csv`,
      "text/csv",
    );
  }

  function sortHead(by: PeopleSort, label: string, className?: string) {
    const active = sort.by === by;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <TableHead
        className={cn("whitespace-nowrap", className)}
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      >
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

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-xs max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none">
      {/* Filters ------------------------------------------------------- */}
      <div className="flex flex-wrap items-center gap-2 border-b border-row-border px-4 py-3 max-md:border-0 max-md:px-0 max-md:pt-0">
        <div className="relative min-w-0 flex-[1_1_300px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search by name, household, email or phone"
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            aria-label="Search the directory"
          />
        </div>
        <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto md:flex-wrap md:items-center">
          <Select value={filters.status} onValueChange={(v) => set({ status: v })}>
            <SelectTrigger className="md:w-40" aria-label="Membership status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value={NO_STATUS}>No status</SelectItem>
              <SelectSeparator />
              {statuses.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.display_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filters.type} onValueChange={(v) => set({ type: v as DirectoryFilters["type"] })}>
            <SelectTrigger className="md:w-32" aria-label="Adults or children">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everyone</SelectItem>
              <SelectItem value="adults">Adults</SelectItem>
              <SelectItem value="children">Children</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={filters.attention}
            onValueChange={(v) => set({ attention: v as DirectoryFilters["attention"] })}
          >
            <SelectTrigger className="col-span-2 md:w-56" aria-label="Needs attention">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Anything missing or not</SelectItem>
              <SelectSeparator />
              {ATTENTION.map((a) => (
                <SelectItem key={a.key} value={a.key}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="col-span-2 flex items-center justify-between gap-3 md:justify-start">
            <div className="flex items-center gap-2 px-1">
              <Checkbox
                id="include-inactive"
                checked={filters.includeInactive}
                onCheckedChange={(v) => set({ includeInactive: v === true })}
              />
              <Label htmlFor="include-inactive" className="whitespace-nowrap text-sm font-normal text-body">
                Include inactive
              </Label>
            </div>
            <Button variant="outline" onClick={exportRows} disabled={shown.length === 0}>
              <Download className="h-4 w-4" />
              Export
            </Button>
          </div>
        </div>
      </div>

      {/* What is showing, and what is ticked ------------------------------- */}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-row-border px-4 py-2 text-[13px] max-md:border-0 max-md:px-0">
        <span className="flex items-center gap-2 text-text-secondary">
          {/* Phones hide the table header, so its "select the page" box is here. */}
          {canWrite && !isLoading && shown.length > 0 && (
            <Checkbox
              className="md:hidden"
              checked={pageAllSelected}
              onCheckedChange={togglePage}
              aria-label="Select this page"
            />
          )}
          {isLoading ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading the directory…
            </span>
          ) : (
            <span>
              <span className="font-semibold text-foreground">{shown.length.toLocaleString("en-US")}</span>{" "}
              {shown.length === 1 ? "person" : "people"}
              {filtered && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto px-2 py-0"
                  onClick={() => onFiltersChange(NO_FILTERS)}
                >
                  Clear filters
                </Button>
              )}
            </span>
          )}
        </span>
        {canWrite && selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-tint-border bg-tint px-2 py-1">
            <span className="px-1 font-semibold text-[hsl(var(--primary-hover))]">
              {selected.size.toLocaleString("en-US")} selected
            </span>
            {pageAllSelected && !allShownSelected && (
              <Button
                variant="link"
                size="sm"
                className="h-auto px-1 py-0"
                onClick={() => setSelected(new Set([...selected, ...shown.map((p) => p.id)]))}
              >
                Select all {shown.length.toLocaleString("en-US")}
              </Button>
            )}
            <Button size="sm" onClick={() => setBulkOpen(true)}>
              <Tags className="h-4 w-4" />
              Set membership status
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())} aria-label="Clear selection">
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {/* The table --------------------------------------------------------- */}
      {!isLoading && shown.length === 0 ? (
        <div className="py-16 text-center max-md:rounded-xl max-md:border max-md:bg-card">
          <UserRound className="mx-auto h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm text-muted-foreground">Nobody matches these filters.</p>
        </div>
      ) : (
        <Table className="stack-table md:min-w-[900px]">
          <TableHeader>
            <TableRow>
              {canWrite && (
                <TableHead className="w-10">
                  <Checkbox
                    checked={pageAllSelected}
                    onCheckedChange={togglePage}
                    aria-label="Select everyone on this page"
                  />
                </TableHead>
              )}
              {sortHead("name", "Name", "min-w-[14rem]")}
              {sortHead("status", "Membership")}
              {sortHead("family", "Household")}
              <TableHead>Phone</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="whitespace-nowrap">Age / grade</TableHead>
              {sortHead("added", "Added")}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((p) => (
              <TableRow
                key={p.id}
                className={cn("cursor-pointer", selected.has(p.id) && "bg-tint/60")}
                onClick={() => navigate(`/members/${p.id}`)}
              >
                {canWrite && (
                  <TableCell data-label="" onClick={(e) => e.stopPropagation()}>
                    {/* Wrapped so the phone card layout keeps the checkbox
                        (stack-table hides a cell whose direct child is one):
                        bulk select must work on phones too, as on main. */}
                    <span className="flex">
                      <Checkbox
                        checked={selected.has(p.id)}
                        onCheckedChange={() => toggle(p.id)}
                        aria-label={`Select ${personName(p)}`}
                      />
                    </span>
                  </TableCell>
                )}
                <TableCell data-label="Name" className="stack-title">
                  <span className="flex items-center gap-2.5">
                    <PersonAvatar url={primaryPhotoUrl(photos, p.id)} name={personName(p)} size="sm" />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                        {personName(p)}
                        {p.is_child && <Baby className="h-3.5 w-3.5 text-muted-foreground" aria-label="Child" />}
                        {!p.is_active && (
                          <span className="rounded-full bg-muted px-2 text-[11px] font-semibold text-text-secondary">
                            Inactive
                          </span>
                        )}
                        {duplicates.has(p.id) && (
                          <span className="rounded-full bg-warn-bg px-2 text-[11px] font-semibold text-warn">
                            Possible duplicate
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                </TableCell>
                <TableCell data-label="Membership">
                  {/* A child rarely has a status of their own; their family's
                      is what counts, so a blank is not a gap to flag. */}
                  {p.is_child && !p.membership_code ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <StatusBadge code={p.membership_code} name={p.membership_name} />
                  )}
                </TableCell>
                <TableCell data-label="Household">
                  {p.household_name ?? <span className="italic text-muted-foreground">No household</span>}
                </TableCell>
                <TableCell data-label="Phone" className="whitespace-nowrap tabular-nums">
                  {formatPhone(p.phone) || "—"}
                </TableCell>
                <TableCell data-label="Email" className="max-w-[16rem] truncate text-text-secondary">
                  {p.email ?? "—"}
                </TableCell>
                <TableCell data-label="Age / grade" className="whitespace-nowrap">
                  {ageOrGrade(p) || "—"}
                </TableCell>
                <TableCell data-label="Added" className="whitespace-nowrap text-muted-foreground">
                  {added(p.created_at)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Pages ------------------------------------------------------------- */}
      {shown.length > 0 && (
        <div className="flex flex-col gap-2 px-4 py-3 text-[13px] text-text-secondary sm:flex-row sm:items-center sm:justify-between max-md:px-0">
          <div className="flex items-center gap-2">
            <span>Rows</span>
            <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
              <SelectTrigger className="h-8 w-20" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              {(page * pageSize + 1).toLocaleString("en-US")}–
              {Math.min((page + 1) * pageSize, shown.length).toLocaleString("en-US")} of{" "}
              {shown.length.toLocaleString("en-US")}
            </span>
          </div>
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
      <BulkStatusDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        organizationId={organizationId}
        people={people.filter((p) => selected.has(p.id))}
        statuses={statuses}
        onDone={() => setSelected(new Set())}
      />
    </div>
  );
}

/** One status for everyone ticked, after saying what will change. */
function BulkStatusDialog({
  open,
  onOpenChange,
  organizationId,
  people,
  statuses,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string | undefined;
  people: DirectoryPerson[];
  statuses: MembershipStatus[];
  onDone: () => void;
}) {
  const [statusId, setStatusId] = useState<string>("");
  const save = useSetMembershipStatus(organizationId);
  const chosen = statuses.find((s) => s.id === statusId);
  const already = people.filter((p) => p.membership_status_id === statusId).length;
  const children = people.filter((p) => p.is_child).length;
  const changing = people.length - already;

  useEffect(() => {
    if (!open) setStatusId("");
  }, [open]);

  async function apply() {
    if (!chosen) return;
    try {
      const n = await save.mutateAsync({ personIds: people.map((p) => p.id), statusId: chosen.id });
      toast.success(`${n.toLocaleString("en-US")} ${n === 1 ? "person is" : "people are"} now ${chosen.display_name}`, {
        description: "Each change is recorded in the person's history.",
      });
      onDone();
      onOpenChange(false);
    } catch (err) {
      toast.error("Could not set the status", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set membership status</DialogTitle>
          <DialogDescription>
            For the {people.length.toLocaleString("en-US")} {people.length === 1 ? "person" : "people"} you
            selected. Each change is recorded in their history with your name.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Select value={statusId} onValueChange={setStatusId}>
            <SelectTrigger aria-label="New status">
              <SelectValue placeholder="Choose a status" />
            </SelectTrigger>
            <SelectContent>
              {statuses.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.display_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {chosen && (
            <ul className="space-y-1 rounded-md bg-muted/50 p-3 text-sm">
              <li>
                <span className="font-medium">{changing.toLocaleString("en-US")}</span> will change to{" "}
                {chosen.display_name}
              </li>
              {already > 0 && (
                <li className="text-muted-foreground">
                  {already.toLocaleString("en-US")} already {already === 1 ? "has" : "have"} it and stay as they are
                </li>
              )}
              {children > 0 && (
                <li className="text-muted-foreground">
                  {children.toLocaleString("en-US")} {children === 1 ? "is a child" : "are children"}; children
                  usually take their household&rsquo;s status
                </li>
              )}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={!chosen || changing === 0 || save.isPending}>
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {chosen ? `Set ${changing.toLocaleString("en-US")} to ${chosen.display_name}` : "Set status"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

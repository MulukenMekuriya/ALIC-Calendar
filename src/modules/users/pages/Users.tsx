import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { useToast } from "@/shared/hooks/use-toast";
import { UserPlus, Shield, Pencil, Trash2 } from "lucide-react";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { errorMessage } from "@/shared/lib/errorMessage";
import { EVERYONE, filterRoster, holdsAJob, rankByRole } from "../utils/roster";
import { useAuth } from "@/shared/contexts/AuthContext";
import { ModuleGrantsPanel } from "@/modules/members/components/ModuleGrantsPanel";

/**
 * Every public.app_role tier, most privileged first.
 *
 * This screen used to offer two of them, which is why branch roles were being
 * set by hand in the Supabase table editor: treasury and finance existed in the
 * enum with nowhere in the app to choose them, and 'member' did not exist yet.
 *
 * app_role is EXCLUSIVE — public.user_organizations has
 * UNIQUE(user_id, organization_id) — so picking one here replaces whatever the
 * person held in this branch. Anything additive (kids volunteer, members admin)
 * is a module grant instead, set from "Manage access" on this page, and is not
 * affected by anything on this screen.
 */
const APP_ROLES = [
  {
    value: "admin",
    label: "Admin",
    description: "Everything in this branch, including children's medical data.",
  },
  {
    value: "board",
    label: "Board",
    description:
      "Gives final approval to budget requests the local leaders send on. Board is for every branch: setting it here sets it in all of them, and it cannot be combined with a branch role.",
  },
  {
    value: "treasury",
    label: "Treasury",
    description: "Approves expenses at the treasury stage.",
  },
  {
    value: "finance",
    label: "Finance",
    description: "Approves expenses at the finance stage.",
  },
  {
    value: "contributor",
    label: "Contributor",
    description: "Staff baseline: raise requests, see the calendar and the budget.",
  },
  {
    value: "member",
    label: "Member",
    description:
      "A login and nothing else. Sees only their own record \u2014 no calendar, no budget, no inventory, no directory.",
  },
] as const;

/** Ids per profiles request; 200 keeps the URL near 8,000 characters. */
const PROFILE_BATCH = 200;

/** Radix Select will not take "" as a value, so "no ministry" needs a name. */
const NO_MINISTRY = "__none__";

/**
 * The branch's ministries, from budget.ministries, as the only choices.
 *
 * profiles.ministry_name was free text, which is how "BibleStudy VA",
 * "Bible Study<TAB>VA" and "Young Adults VA" got in: the finance forms match a
 * person to their ministry by exact name, so a typo there is a login that
 * cannot find its own budget. A name that is no longer on the list (an old
 * "ALIC VA ..." one) is still shown, marked, so opening Edit never changes it
 * silently; choosing anything else replaces it.
 */
const MinistrySelect = ({
  id,
  value,
  ministries,
  onChange,
}: {
  id: string;
  value: string;
  ministries: string[];
  onChange: (value: string) => void;
}) => {
  const offList = value !== "" && !ministries.includes(value);

  return (
    <Select
      value={value === "" ? NO_MINISTRY : value}
      onValueChange={(v) => onChange(v === NO_MINISTRY ? "" : v)}
    >
      <SelectTrigger id={id}>
        <SelectValue placeholder="Choose a ministry" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_MINISTRY}>No ministry</SelectItem>
        {offList && (
          <SelectItem value={value}>{value} (not on the list)</SelectItem>
        )}
        {ministries.map((name) => (
          <SelectItem key={name} value={name}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const roleLabel = (role?: string | null) =>
  APP_ROLES.find((r) => r.value === role)?.label ?? "Member";

/** Badge colour per tier, as in the design: admin red, board amber, staff blue, member grey. */
const ROLE_BADGE: Record<string, "bad" | "warn" | "info" | "neu"> = {
  admin: "bad",
  board: "warn",
  treasury: "info",
  finance: "info",
  contributor: "info",
  member: "neu",
};

/** Up to two initials for the avatar dot. */
const initials = (name?: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const RoleBadge = ({
  role,
  className,
}: {
  role?: string | null;
  className?: string;
}) => (
  <Badge variant={ROLE_BADGE[role ?? ""] ?? "neu"} className={className}>
    {role === "admin" && <Shield className="h-3 w-3 mr-1" />}
    {roleLabel(role)}
  </Badge>
);

const Users = () => {
  const { toast } = useToast();
  const { currentOrganization } = useOrganization();
  const { isAdmin } = useAuth();
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [isEditUserOpen, setIsEditUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({ email: "", password: "", full_name: "", ministry_name: "", role: "member" });
  // Most of MD's 656 logins hold 'member' — the whole Breeze import. This
  // screen is for giving somebody a job, so it lists the people who have one
  // and the members wait behind "Show members".
  const [showMembers, setShowMembers] = useState(false);
  const [search, setSearch] = useState("");
  const [editingUser, setEditingUser] = useState<{ id: string; email: string; full_name: string; phone_number?: string; ministry_name?: string; role: string } | null>(null);

  const { data: users, refetch: refetchUsers, error: usersError } = useQuery({
    queryKey: ["users-with-roles", currentOrganization?.id],
    queryFn: async () => {
      if (!currentOrganization?.id) return [];

      // First, get user IDs in this organization
      const { data: orgUsers, error: orgUsersError } = await supabase
        .from("user_organizations")
        .select("user_id, role")
        .eq("organization_id", currentOrganization.id);

      if (orgUsersError) {
        console.error("Error fetching org users:", orgUsersError);
        throw orgUsersError;
      }

      if (!orgUsers || orgUsers.length === 0) return [];

      const userIds = orgUsers.map(u => u.user_id);

      // Get profiles for users in this organization, PROFILE_BATCH ids at a
      // time. `.in()` puts every id in the URL, and at 656 MD logins that URL
      // passed ~25,600 characters and the gateway answered a bare
      // "400 Bad Request" — the page read "Error loading users: Unknown error".
      const batches: string[][] = [];
      for (let i = 0; i < userIds.length; i += PROFILE_BATCH) {
        batches.push(userIds.slice(i, i + PROFILE_BATCH));
      }
      const results = await Promise.all(
        batches.map((ids) => supabase.from("profiles").select("*").in("id", ids)),
      );
      const profilesError = results.find((r) => r.error)?.error;

      if (profilesError) {
        console.error("Error fetching profiles:", profilesError);
        throw profilesError;
      }

      const profiles = results.flatMap((r) => r.data ?? []);

      // Manually join the data with org roles
      const usersWithRoles = profiles?.map(profile => {
        const userOrgInfo = orgUsers.find(u => u.user_id === profile.id);
        return {
          ...profile,
          user_roles: userOrgInfo ? [{ role: userOrgInfo.role }] : []
        };
      }) || [];

      console.log("Fetched users:", usersWithRoles);
      return usersWithRoles;
    },
    enabled: !!currentOrganization?.id,
  });


  const { data: ministries = [] } = useQuery({
    queryKey: ["branch-ministry-names", currentOrganization?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .schema("budget")
        .from("ministries")
        .select("name")
        .eq("organization_id", currentOrganization!.id)
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      return (data || []).map((m) => m.name);
    },
    enabled: !!currentOrganization?.id,
  });

  const { staff, members } = useMemo(() => {
    const ranked = rankByRole(filterRoster(users, EVERYONE, search));
    return {
      staff: ranked.filter((u) => holdsAJob(u.user_roles?.[0]?.role)),
      members: ranked.filter((u) => !holdsAJob(u.user_roles?.[0]?.role)),
    };
  }, [users, search]);
  // A search looks through everyone: finding the member you are about to
  // promote is the reason to search at all.
  const membersShowing = showMembers || search.trim() !== "";
  const visibleUsers = membersShowing ? [...staff, ...members] : staff;

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!currentOrganization?.id) {
        throw new Error("No organization selected");
      }

      // Get current session token
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("No active session");
      }

      // Call the edge function to create user with admin API
      const { data, error } = await supabase.functions.invoke('create-user', {
        body: {
          email: newUser.email,
          password: newUser.password,
          full_name: newUser.full_name,
          ministry_name: newUser.ministry_name,
          role: newUser.role,
          organization_id: currentOrganization.id,
        },
      });

      if (error) throw error;

      if (data?.error) {
        throw new Error(data.error);
      }

      toast({
        title: "User created",
        description: `${newUser.full_name} is ${roleLabel(newUser.role)} in ${currentOrganization.name}.`,
      });
      setIsAddUserOpen(false);
      setNewUser({ email: "", password: "", full_name: "", ministry_name: "", role: "member" });
      refetchUsers();
    } catch (error) {
      toast({
        title: "Error",
        description: errorMessage(error),
        variant: "destructive",
      });
    }
  };

  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !currentOrganization?.id) return;

    try {
      // Update profile
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          full_name: editingUser.full_name,
          phone_number: editingUser.phone_number,
          ministry_name: editingUser.ministry_name || null,
        })
        .eq("id", editingUser.id);

      if (profileError) throw profileError;

      // Update role in user_organizations table.
      //
      // .select() is the point of this call, not decoration. Row-level
      // security refuses by matching no rows rather than by erroring, and
      // until 20260322440500 there was no admin policy here at all: every
      // role change ran, changed nothing, and was reported as a success.
      const { data: roleRows, error: roleError } = await supabase
        .from("user_organizations")
        .update({ role: editingUser.role as (typeof APP_ROLES)[number]["value"] })
        .eq("user_id", editingUser.id)
        .eq("organization_id", currentOrganization.id)
        .select("user_id");

      if (roleError) throw roleError;

      if (!roleRows || roleRows.length === 0) {
        throw new Error(
          "The role was not changed. You may not have permission to set roles in this branch.",
        );
      }

      toast({
        title: "User updated",
        description: `${editingUser.full_name} is now ${roleLabel(editingUser.role)} in ${currentOrganization.name}.`,
      });
      setIsEditUserOpen(false);
      setEditingUser(null);
      refetchUsers();
    } catch (error) {
      toast({
        title: "Error",
        description: errorMessage(error),
        variant: "destructive",
      });
    }
  };

  const handleDeleteUser = async (userId: string, userName: string) => {
    if (!confirm(`Are you sure you want to remove ${userName} from this organization? This action cannot be undone.`)) {
      return;
    }

    if (!currentOrganization?.id) return;

    try {
      // Remove user from this organization
      const { data, error: orgError, count } = await supabase
        .from("user_organizations")
        .delete()
        .eq("user_id", userId)
        .eq("organization_id", currentOrganization.id)
        .select();

      console.log("Delete result:", { data, orgError, count, userId, orgId: currentOrganization.id });

      if (orgError) throw orgError;

      if (!data || data.length === 0) {
        throw new Error("Failed to remove user. You may not have permission to perform this action.");
      }

      toast({ title: "User removed from organization successfully" });
      await refetchUsers();
    } catch (error) {
      console.error("Delete user error:", error);
      toast({
        title: "Error",
        description: errorMessage(error),
        variant: "destructive",
      });
    }
  };

  const openEditDialog = (user: {
    id: string;
    email: string;
    full_name: string;
    phone_number: string | null;
    ministry_name: string | null;
    user_roles?: Array<{ role: string }> | null;
  }) => {
    setEditingUser({
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      phone_number: user.phone_number || "",
      ministry_name: user.ministry_name || "",
      // The real tier, not "admin or else contributor". Collapsing it here meant
      // opening this dialog on a treasury user and pressing Update silently
      // demoted them to contributor.
      role: user.user_roles?.[0]?.role ?? "contributor",
    });
    setIsEditUserOpen(true);
  };


  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="page-sub max-w-[680px]">
            Who can sign in to the church office and what their role lets them do.{" "}
            <span className="font-medium text-body">
              Users ({staff.length} staff
              {members.length > 0 && ` \u00b7 ${members.length} ${members.length === 1 ? "member" : "members"}`})
            </span>
          </p>
          <Dialog open={isAddUserOpen} onOpenChange={setIsAddUserOpen}>
            <DialogTrigger asChild>
              <Button className="w-full sm:w-auto">
                <UserPlus className="h-4 w-4" />
                Add User
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add New User</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleAddUser} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="full_name">Full Name *</Label>
                  <Input
                    id="full_name"
                    value={newUser.full_name}
                    onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password *</Label>
                  <Input
                    id="password"
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    required
                    minLength={6}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ministry_name">Ministry</Label>
                  <MinistrySelect
                    id="ministry_name"
                    value={newUser.ministry_name}
                    ministries={ministries}
                    onChange={(name) => setNewUser({ ...newUser, ministry_name: name })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role">Role *</Label>
                  <Select
                    value={newUser.role}
                    onValueChange={(value) => setNewUser({ ...newUser, role: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {APP_ROLES.map((r) => (
                        <SelectItem key={r.value} value={r.value}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" className="w-full">Create User</Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Dialog open={isEditUserOpen} onOpenChange={setIsEditUserOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleEditUser} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="edit_full_name">Full Name *</Label>
                <Input
                  id="edit_full_name"
                  value={editingUser?.full_name || ""}
                  onChange={(e) => setEditingUser(editingUser ? { ...editingUser, full_name: e.target.value } : null)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit_email">Email (Read-only)</Label>
                <Input
                  id="edit_email"
                  type="email"
                  value={editingUser?.email || ""}
                  disabled
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit_phone">Phone Number</Label>
                <Input
                  id="edit_phone"
                  value={editingUser?.phone_number || ""}
                  onChange={(e) => setEditingUser(editingUser ? { ...editingUser, phone_number: e.target.value } : null)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit_ministry">Ministry</Label>
                <MinistrySelect
                  id="edit_ministry"
                  value={editingUser?.ministry_name || ""}
                  ministries={ministries}
                  onChange={(name) => setEditingUser(editingUser ? { ...editingUser, ministry_name: name } : null)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit_role">Role *</Label>
                <Select
                  value={editingUser?.role || "contributor"}
                  onValueChange={(value) => setEditingUser(editingUser ? { ...editingUser, role: value } : null)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {APP_ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full">Update User</Button>
            </form>
          </DialogContent>
        </Dialog>

        {/* Module grants (kids volunteer, members admin, …): additive access
            that sits beside the exclusive role this page sets. Moved here
            from People > Directory; same panel, same admin-only check. */}
        <ModuleGrantsPanel organizationId={currentOrganization?.id} canGrant={isAdmin} />

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-row-border px-4 py-3">
            <Input
              placeholder="Search name, email or ministry"
              aria-label="Search users"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-w-0 flex-[1_1_280px]"
            />
            {members.length > 0 && !search.trim() && (
              <Button
                variant="outline"
                aria-pressed={showMembers}
                onClick={() => setShowMembers((v) => !v)}
                className={showMembers ? "border-tint-border bg-tint text-primary hover:bg-tint" : undefined}
              >
                {showMembers ? "Hide members" : `Show members (${members.length})`}
              </Button>
            )}
          </div>
          {usersError && (
            <div className="border-b border-row-border bg-bad-bg px-4 py-3 text-sm text-bad">
              Error loading users: {errorMessage(usersError, "Unknown error")}
            </div>
          )}
          {visibleUsers.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              {usersError
                ? "Failed to load users."
                : search.trim()
                  ? "Nobody matches that search."
                  : members.length > 0
                    ? "Nobody here has a role yet. Show members to find someone to promote."
                    : "No users found. Add users using the 'Add User' button above."}
            </div>
          ) : (
            <div className="p-3 md:p-0 md:overflow-x-auto">
              <Table className="stack-table md:min-w-[880px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Ministry</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell data-label="Name">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            data-initials={initials(user.full_name)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint text-xs font-semibold text-primary before:content-[attr(data-initials)]"
                          />
                          <span className="truncate font-semibold text-foreground">{user.full_name}</span>
                        </span>
                      </TableCell>
                      <TableCell data-label="Email" className="text-text-secondary break-all">
                        {user.email}
                      </TableCell>
                      <TableCell data-label="Phone">{user.phone_number || "\u2014"}</TableCell>
                      <TableCell data-label="Ministry">{user.ministry_name || "\u2014"}</TableCell>
                      <TableCell data-label="Role">
                        <RoleBadge role={user.user_roles?.[0]?.role} />
                      </TableCell>
                      <TableCell data-label="" className="text-right whitespace-nowrap">
                        <div className="flex w-full justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1 md:flex-none"
                            onClick={() => openEditDialog(user)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1 text-bad hover:text-bad md:flex-none"
                            onClick={() => handleDeleteUser(user.id, user.full_name)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Users;

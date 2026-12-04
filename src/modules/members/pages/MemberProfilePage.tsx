/**
 * Member profile — the complete picture of one person.
 *
 * Satisfies MEM-006: ministry service, group participation, service interests
 * and family relationships on one screen, joined by person id rather than by
 * name.
 */

import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { MedicalCard } from "../components/MedicalCard";
import { FamilyCard } from "../components/FamilyCard";
import { AddChildToPersonDialog } from "../components/AddChildToPersonDialog";
import { PickupPermissionsCard } from "../components/PickupPermissionsCard";
import { MemberDetailsDialog } from "../components/MemberDetailsDialog";
import { ServingCard } from "../components/ServingCard";
import { GroupsCard } from "../components/GroupsCard";
import { LinkedLoginCard } from "../components/LinkedLoginCard";
import { OfficeSmsConsentCard } from "@/modules/kids/components/SmsConsentCards";
import { OfficePassCard } from "@/modules/kids/components/OfficePassCard";
import { PersonAvatar } from "../components/PersonAvatar";
import { StatusBadge } from "../components/StatusBadge";
import { PersonPhotoManager } from "../components/PersonPhotoManager";
import { usePersonPhotos, primaryPhotoUrl } from "../hooks/usePersonPhotos";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import {
  ArrowLeft,
  Camera,
  Loader2,
  Baby,
  Archive,
  RotateCcw,
  Pencil,
  Plus,
} from "lucide-react";
import { useToast } from "@/shared/hooks/use-toast";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import {
  useMemberProfile,
  useDeactivateMember,
  useReactivateMember,
} from "../hooks/useMembers";
import { displayName } from "../utils/normalize";
import {
  formatAge,
  formatBirthday,
  suggestAgeBand,
  adultAgeGroup,
  yearsSinceAccepted,
} from "../utils/age";
import {
  AGE_BAND_LABELS,
  ADULT_AGE_GROUP_LABELS,
} from "../types";

export default function MemberProfilePage() {
  const { memberId } = useParams<{ memberId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isAdmin, user } = useAuth();
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const canWrite = isAdmin || can("members.write");
  // Children Ministry texts, recorded by the office: members_admin or
  // kids_admin (kids.override is kids_admin's alone). A kids_volunteer holds
  // neither, and office_set_sms_consent refuses them in the database too.
  const canSetSmsConsent = isAdmin || can("members.write") || can("kids.override");
  const orgId = currentOrganization?.id;

  const profileQuery = useMemberProfile(memberId);
  const [editing, setEditing] = useState(false);
  const deactivate = useDeactivateMember();
  const reactivate = useReactivateMember();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [addingChild, setAddingChild] = useState(false);

  const member = profileQuery.data;
  const { data: photos } = usePersonPhotos([member?.id]);
  // The office may edit anyone; a member may edit themselves. Which FIELDS
  // either of them may set is decided by church.update_person_details, not
  // here — this only chooses whether the button appears.
  const isOwnRecord = !!member?.profile_id && member.profile_id === user?.id;
  const canEdit = canWrite || isOwnRecord;

  if (profileQuery.isLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </DashboardLayout>
    );
  }

  if (profileQuery.isError || !member) {
    return (
      <DashboardLayout>
        <Card className="border-dashed">
          <CardHeader className="text-center p-6">
            <CardTitle className="text-lg">Member not found</CardTitle>
            <CardDescription>
              {profileQuery.error instanceof Error
                ? profileQuery.error.message
                : "This person is not in the directory, or you do not have access to them."}
            </CardDescription>
            <Button className="mt-4 mx-auto" onClick={() => navigate("/members")}>
              Back to members
            </Button>
          </CardHeader>
        </Card>
      </DashboardLayout>
    );
  }

  const acceptedYears = yearsSinceAccepted(
    member.accepted_lord_year,
    member.accepted_lord_month
  );
  const ageGroup = member.is_child
    ? AGE_BAND_LABELS[suggestAgeBand(member)]
    : ADULT_AGE_GROUP_LABELS[adultAgeGroup(member)];

  const handleArchive = async () => {
    try {
      if (member.is_active) {
        await deactivate.mutateAsync({
          memberId: member.id,
          reason: "Archived from member profile",
        });
        toast({ title: "Member archived", description: "Their history is preserved." });
      } else {
        await reactivate.mutateAsync(member.id);
        toast({ title: "Member reactivated" });
      }
      setConfirmArchive(false);
    } catch (error) {
      toast({
        title: "Could not update",
        description: error instanceof Error ? error.message : "Please try again",
        variant: "destructive",
      });
    }
  };

  const sub = [
    member.amharic_name,
    member.member_number ? `Member #${member.member_number}` : null,
    member.member_since ? `Member since ${member.member_since}` : null,
  ].filter(Boolean);

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {/* Who this is, and what can be done to the record. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-xl border bg-card px-4 py-4 shadow-xs sm:px-6 sm:py-5">
          <div className="flex min-w-0 flex-[1_1_320px] items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              className="-ml-2 shrink-0"
              onClick={() => navigate("/members")}
              aria-label="Back to members"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <PersonAvatar
              url={primaryPhotoUrl(photos, member.id)}
              name={displayName(member)}
              size="lg"
              className="shrink-0"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="page-title flex items-center gap-2">
                  {displayName(member)}
                  {member.is_child && <Baby className="h-5 w-5 text-muted-foreground" aria-label="Child" />}
                </h1>
                {member.membership_status && (
                  <StatusBadge
                    code={member.membership_status.code}
                    name={member.membership_status.display_name}
                  />
                )}
                {member.is_active ? (
                  <Badge variant="ok">Active</Badge>
                ) : (
                  <Badge variant="neu">Inactive</Badge>
                )}
                <Badge variant="neu">{ageGroup}</Badge>
              </div>
              {sub.length > 0 && <p className="text-sm text-text-secondary">{sub.join(" · ")}</p>}
            </div>
          </div>
          {(canEdit || canWrite) && (
            <div className="flex flex-wrap gap-2 max-sm:w-full">
              {/* Adding a child was only ever possible from Families, which
                  needs a family record this person may well not have — most
                  of the imported congregation has none. */}
              {canEdit && !member.is_child && (
                <Button variant="outline" onClick={() => setAddingChild(true)}>
                  <Plus className="h-4 w-4" />
                  Add a child
                </Button>
              )}
              {canWrite && (
                <Button
                  variant="outline"
                  className={member.is_active ? "text-bad hover:text-bad" : undefined}
                  onClick={() => setConfirmArchive(true)}
                >
                  {member.is_active ? (
                    <>
                      <Archive className="h-4 w-4" />
                      Archive
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-4 w-4" />
                      Reactivate
                    </>
                  )}
                </Button>
              )}
              {canEdit && (
                <Button onClick={() => setEditing(true)}>
                  <Pencil className="h-4 w-4" />
                  Edit details
                </Button>
              )}
            </div>
          )}
        </div>

        {canEdit && (
          <MemberDetailsDialog
            member={member}
            open={editing}
            onOpenChange={setEditing}
            canAdmin={canWrite}
            organizationId={orgId}
          />
        )}

        <AddChildToPersonDialog
          open={addingChild}
          personId={member.id}
          personName={member.preferred_name || member.first_name}
          organizationId={orgId}
          onClose={() => setAddingChild(false)}
          onAdded={() => void profileQuery.refetch()}
        />

        {/* Every section on one screen, in three columns on a wide screen. */}
        <div className="grid items-start gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5">
            <Card>
              <CardHeader className="border-b border-row-border px-[18px] py-3.5">
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent className="px-[18px] py-3.5">
                <dl className="grid grid-cols-[minmax(0,140px)_1fr] gap-x-2.5 gap-y-2.5 text-sm">
                  <Detail label="Phone" value={member.phone} />
                  <Detail label="Email" value={member.email} />
                  {/* Month and year only — no day of birth is stored anywhere. */}
                  <Detail label="Birthday" value={formatBirthday(member)} />
                  <Detail label="Age" value={formatAge(member)} />
                  <Detail label="Gender" value={member.gender} capitalize />
                  <Detail label="Marital status" value={member.marital_status} capitalize />
                  <Detail label="Member since" value={member.member_since} />
                  <Detail
                    label="Accepted the Lord"
                    value={
                      member.accepted_lord_year
                        ? `${formatBirthday({
                            birth_year: member.accepted_lord_year,
                            birth_month: member.accepted_lord_month,
                          })}${member.accepted_lord_is_approximate ? " (approx.)" : ""}`
                        : null
                    }
                  />
                  <Detail
                    label="Years since accepting"
                    value={acceptedYears === null ? null : String(acceptedYears)}
                  />
                  {member.member_number && (
                    <Detail label="Member number" value={member.member_number} />
                  )}
                </dl>
                {member.notes && (
                  <div className="mt-3 border-t border-row-border pt-3">
                    <p className="text-xs text-muted-foreground">Notes</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{member.notes}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Photographs, up to three. For a child this is also where the
                consent gets recorded — see the header of 20260322090000 — so
                the office adding a face here is making the same statement a
                parent makes by uploading one from My Church. */}
            <Card>
              <CardHeader className="border-b border-row-border px-[18px] py-3.5">
                <CardTitle className="flex items-center gap-2">
                  <Camera className="h-4 w-4" />
                  Photos
                </CardTitle>
                <CardDescription className="text-xs">
                  {member.is_child
                    ? "Shown to the children's team and to the check-in desk while a shift is open."
                    : "Shown beside this person's name to the office and to their own household."}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-[18px] py-3.5">
                <PersonPhotoManager
                  personId={member.id}
                  personName={displayName(member)}
                  isChild={member.is_child}
                  canEdit={canWrite}
                />
              </CardContent>
            </Card>

            {/* Whether this person can sign in and see themselves — "why is
                their portal empty?" is a question the office gets, and this
                is the answer to it. */}
            <LinkedLoginCard
              personId={member.id}
              personName={member.first_name}
              profileId={member.profile_id}
              organizationId={orgId}
              canEdit={canWrite}
            />

            {canSetSmsConsent && !member.is_child && (
              <OfficeSmsConsentCard personId={member.id} />
            )}

            {/* The check-in pass (20260322442800): the same people as the
                texts consent; the database draws the line at members_admin or
                kids_admin, and hides the card when they are not eligible. */}
            {canSetSmsConsent && !member.is_child && <OfficePassCard personId={member.id} />}
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            {/* Reads itself rather than using member.relationships: that embed
                comes back EMPTY for a member looking at their own record,
                because person_relationships has no self-read policy. See
                familyService. */}
            <FamilyCard
              personId={member.id}
              organizationId={orgId}
              personName={member.preferred_name || member.first_name}
              personIsChild={member.is_child}
              canAdmin={canWrite}
              isSelf={isOwnRecord}
            />

            {/* Only for children: these two lists are what the checkout gate
                reads, and they name people for a child, not for a family. */}
            {member.is_child && (
              <PickupPermissionsCard
                childPersonId={member.id}
                childName={member.first_name}
                organizationId={orgId}
                canEdit={canWrite}
              />
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <ServingCard member={member} organizationId={orgId} canEdit={canWrite} />
            <GroupsCard member={member} organizationId={orgId} canEdit={canWrite} />
            <MedicalCard
              personId={member.id}
              personName={member.first_name}
              isChild={member.is_child}
              canEdit={canWrite}
            />
          </div>
        </div>
      </div>

      <AlertDialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {member.is_active ? "Archive this member?" : "Reactivate this member?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {member.is_active
                ? "They will be hidden from the directory, but nothing is deleted — their ministry service, group participation and check-in history are all preserved."
                : "They will appear in the directory again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleArchive}>
              {member.is_active ? "Archive" : "Reactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}

function Detail({
  label,
  value,
  capitalize,
}: {
  label: string;
  value: string | null | undefined;
  capitalize?: boolean;
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`m-0 min-w-0 break-words text-foreground ${capitalize ? "capitalize" : ""}`}>
        {value || "—"}
      </dd>
    </>
  );
}

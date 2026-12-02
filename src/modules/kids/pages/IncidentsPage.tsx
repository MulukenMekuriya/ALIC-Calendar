/**
 * Incident reports — a door of its own, for two different people.
 *
 * WHY IT IS A ROUTE AND NOT A TAB ON /kids. Teachers hold kids_volunteer,
 * which grants kids.checkin and deliberately NOT kids.read, so they cannot
 * open the Kids Ministry dashboard at all. A tab there would be invisible to
 * exactly the people who write these reports. Its own capability-gated route
 * puts it within a teacher's reach without handing them the admin board.
 *
 * So one page, two faces: a teacher gets a form and their own history; a
 * leader gets the review queue. A leader holds both capabilities and sees
 * both.
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Card } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ArrowLeft } from "lucide-react";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { IncidentsTab } from "../components/IncidentsTab";
import { RaiseIncidentCard } from "../components/RaiseIncidentCard";

export default function IncidentsPage() {
  const navigate = useNavigate();
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const orgId = currentOrganization?.id;

  const isLeader = can("kids.write");
  const [tab, setTab] = useState<"mine" | "queue">(isLeader ? "queue" : "mine");

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="page-sub max-w-[680px]">
            Teachers file reports from the check-in station. Leaders review and
            decide who is told.
          </p>
          {isLeader && (
            <Button variant="outline" size="sm" onClick={() => navigate("/kids")}>
              <ArrowLeft className="h-4 w-4" />
              Children Ministry
            </Button>
          )}
        </div>

        {isLeader && (
          <div role="tablist" className="flex gap-6 border-b border-row-border">
            {(
              [
                ["queue", "To review"],
                ["mine", "Raise one"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={
                  tab === value
                    ? "-mb-px border-b-2 border-primary px-0.5 pb-3 pt-2.5 text-sm font-semibold text-primary"
                    : "-mb-px border-b-2 border-transparent px-0.5 pb-3 pt-2.5 text-sm font-semibold text-muted-foreground hover:text-body"
                }
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-start gap-5">
          <div className="min-w-0 flex-[2_1_520px]">
            {tab === "queue" && isLeader ? (
              <IncidentsTab organizationId={orgId} />
            ) : (
              <RaiseIncidentCard organizationId={orgId} />
            )}
          </div>

          <Card className="min-w-0 flex-[1_1_320px] overflow-hidden">
            <div className="border-b border-row-border px-[18px] py-3">
              <h2 className="text-base font-semibold">What happens next</h2>
              <p className="text-[13px] leading-relaxed text-text-secondary">
                A Children Ministry leader reads every report. They decide whether
                the family is told — and for anything about a child's safety,
                whether it goes further.
              </p>
            </div>
            <div className="flex flex-col gap-1.5 border-b border-row-border px-[18px] py-3.5">
              <Badge variant="neu" className="self-start">
                Behaviour
              </Badge>
              <p className="text-[13px] leading-relaxed text-text-secondary">
                Something that happened in the room. A leader decides whether
                to write to the family.
              </p>
            </div>
            <div className="flex flex-col gap-1.5 border-b border-row-border px-[18px] py-3.5">
              <Badge variant="warn" className="self-start">
                Injury
              </Badge>
              <p className="text-[13px] leading-relaxed text-text-secondary">
                Somebody was hurt. Leaders are told straight away, and the
                family is normally told too.
              </p>
            </div>
            <div className="flex flex-col gap-1.5 px-[18px] py-3.5">
              <Badge variant="bad" className="self-start">
                Safeguarding
              </Badge>
              <p className="text-[13px] leading-relaxed text-text-secondary">
                About a child's safety or wellbeing. Leaders only. This is never
                emailed to a family — and reporting it to the authorities is not
                something this form does for you, nor something you need
                permission for.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}

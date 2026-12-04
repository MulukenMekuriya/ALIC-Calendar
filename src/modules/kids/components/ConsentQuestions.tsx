/**
 * The questions on the consent form, as a parent answers them.
 *
 * Shared by the desk (ConsentSheet, the short form) and My Church (the full
 * form), so a question is asked the same way in both places and a fix to one
 * is a fix to both.
 *
 * ONE ANSWER TO ONE QUESTION. Snacks, extra support, off-site trips, photos
 * and the health question are each a single choice: picking one answer clears
 * the other. They were once separate checkboxes, and forms came back saying
 * "may" and "may not" to the same thing. sign_kids_consent refuses that too.
 *
 * Acknowledgments stay as separate ticks: each is a thing the parent agrees
 * to on its own, and four ticks are four things, not one.
 *
 * The words come from the document in the database, never from here.
 *
 * CHILDREN MINISTRY TEXTS (20260322442500). A required tick like the others.
 * Its stored words carry "[phone]", filled here with the signer's mobile
 * number, and "Terms & Privacy:" becomes a link once it is a real address. A
 * signer with no number on file types one right under it, and the box cannot
 * be ticked until it is a whole US number; it goes to the database as
 * answers.sms_phone (see withSmsPhone), which saves it to their record.
 */

import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { cn } from "@/lib/utils";
import {
  SMS_CONSENT_OPTION_KEY,
  fillSmsOptionText,
  isValidUsPhone,
  smsPhoneAnswer,
  splitTermsLink,
  chosenOption,
  choose,
  isPerChild,
  isSingleChoice,
  sectionsForSurface,
  type ConsentDocument,
  type ConsentSection,
  type PerChildAnswers,
} from "../utils/consentDocument";

interface Props {
  doc: Pick<ConsentDocument, "body" | "required_acknowledgments">;
  surface: "kiosk" | "portal";
  /** The children the form covers, for the questions asked per child. */
  childList: { id: string; name: string }[];
  answers: Record<string, boolean>;
  perChild: PerChildAnswers;
  onAnswersChange: (next: Record<string, boolean>) => void;
  onPerChildChange: (next: PerChildAnswers) => void;
  /** Sections still needing an answer, to mark them. */
  unanswered?: ConsentSection[];
  /**
   * The signer's mobile number as shown in the texts option. `null` = none on
   * file, so a number is typed instead. `undefined` = not known yet (no
   * signer chosen, or still loading): the box waits.
   */
  signerPhone?: string | null;
  /** The number typed by a signer with none on file. */
  smsPhone?: string;
  onSmsPhoneChange?: (next: string) => void;
}

const NEEDED = "text-warn";

export function ConsentQuestions({
  doc,
  surface,
  childList,
  answers,
  perChild,
  onAnswersChange,
  onPerChildChange,
  unanswered = [],
  signerPhone,
  smsPhone = "",
  onSmsPhoneChange,
}: Props) {
  const needs = new Set(unanswered.map((s) => s.key));
  const required = new Set(doc.required_acknowledgments);

  return (
    <div className="space-y-5">
      {sectionsForSurface(doc.body, surface)
        // Who the form covers is shown by the caller, with the children it
        // actually has; the document's own section has nothing to answer.
        .filter((section) => section.kind !== "children")
        .map((section) => (
          <section key={section.key} className="space-y-2" aria-labelledby={`q-${section.key}`}>
            <p id={`q-${section.key}`} className="text-sm font-medium">
              {section.heading}
              {needs.has(section.key) && isSingleChoice(section) && (
                <span className={NEEDED}> (choose one)</span>
              )}
            </p>
            {section.text && (
              <p className="text-xs text-muted-foreground leading-relaxed">{section.text}</p>
            )}

            {isSingleChoice(section) ? (
              isPerChild(section) ? (
                // Photo consent is per child: one answer for one child can be
                // the wrong answer for their brother.
                childList.map((child) => (
                  <div key={child.id} className="rounded-md border p-2.5 space-y-1.5">
                    <p className="text-sm font-medium">{child.name}</p>
                    <Choice
                      section={section}
                      name={`${section.key}-${child.id}`}
                      value={chosenOption(section, perChild[child.id])}
                      onChange={(key) =>
                        onPerChildChange({
                          ...perChild,
                          [child.id]: choose(section, perChild[child.id] ?? {}, key),
                        })
                      }
                    />
                  </div>
                ))
              ) : (
                <Choice
                  section={section}
                  name={section.key}
                  value={chosenOption(section, answers)}
                  onChange={(key) => onAnswersChange(choose(section, answers, key))}
                />
              )
            ) : (
              (section.options ?? []).map((option) => {
                const isSms = option.key === SMS_CONSENT_OPTION_KEY;
                const typed = isSms && signerPhone === null;
                const typedOk = typed && isValidUsPhone(smsPhone);
                // The texts box needs a number to be for: the one on file, or
                // a whole one typed here.
                const locked = isSms && (signerPhone === undefined || (typed && !typedOk));
                const shownPhone = isSms
                  ? signerPhone || (typedOk ? smsPhoneAnswer(smsPhone) : null)
                  : null;
                return (
                  <div key={option.key} className="space-y-1.5">
                    <label className="flex items-start gap-2 text-sm pt-0.5">
                      <Checkbox
                        checked={answers[option.key] === true}
                        disabled={locked}
                        onCheckedChange={(v) =>
                          onAnswersChange({ ...answers, [option.key]: v === true })
                        }
                        className="mt-0.5"
                      />
                      <span>
                        {isSms ? (
                          <SmsOptionText text={fillSmsOptionText(option.text, shownPhone)} />
                        ) : (
                          option.text
                        )}
                        {required.has(option.key) && answers[option.key] !== true && (
                          <span className={NEEDED}> (needed)</span>
                        )}
                      </span>
                    </label>
                    {typed && (
                      <div className="pl-6 space-y-1">
                        <Label htmlFor="consent-sms-phone" className="text-sm">
                          No mobile number on file. Your mobile number
                        </Label>
                        <Input
                          id="consent-sms-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          className="max-w-xs"
                          placeholder="(301) 555-0144"
                          value={smsPhone}
                          aria-invalid={smsPhone.length > 0 && !typedOk}
                          onChange={(e) => {
                            const next = e.target.value;
                            onSmsPhoneChange?.(next);
                            // A number that stops being whole unticks the box.
                            if (!isValidUsPhone(next) && answers[option.key] === true) {
                              onAnswersChange({ ...answers, [option.key]: false });
                            }
                          }}
                        />
                        <p className={cn("text-xs", smsPhone && !typedOk ? NEEDED : "text-muted-foreground")}>
                          {smsPhone && !typedOk
                            ? "Enter all ten digits of a US number."
                            : "Enter it to tick the box. It is saved to your record."}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        ))}
    </div>
  );
}

function Choice({
  section,
  name,
  value,
  onChange,
}: {
  section: ConsentSection;
  name: string;
  value: string | null;
  onChange: (key: string) => void;
}) {
  return (
    <RadioGroup value={value ?? ""} onValueChange={onChange} className="gap-1.5">
      {(section.options ?? []).map((option) => {
        const id = `${name}-${option.key}`;
        return (
          <div
            key={option.key}
            className={cn(
              "flex items-start gap-2 rounded-md px-2 py-1.5",
              value === option.key && "bg-primary/5",
            )}
          >
            <RadioGroupItem value={option.key} id={id} className="mt-0.5" />
            <Label htmlFor={id} className="text-sm font-normal leading-snug cursor-pointer">
              {option.text}
            </Label>
          </div>
        );
      })}
    </RadioGroup>
  );
}

/** The texts option's words, with "Terms & Privacy" a link once it is real. */
function SmsOptionText({ text }: { text: string }) {
  const { before, url, href } = splitTermsLink(text);
  if (!url || !href) return <>{text}</>;
  return (
    <>
      {before}
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-2"
        onClick={(e) => e.stopPropagation()}
      >
        {url}
      </a>
    </>
  );
}

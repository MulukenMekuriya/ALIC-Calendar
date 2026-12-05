/**
 * The shape of the church's consent form, and the pure rules about it.
 *
 * The text itself lives in `church.consent_documents`, not here. That is the
 * whole point of the design: a signature freezes a version and a sha256, and
 * if the words lived in this bundle a routine redeploy would silently change
 * what a stored signature means. Nothing in this file contains form copy, and
 * nothing in this file should ever start to.
 *
 * What lives here is the reading of it — which sections a surface shows, and
 * whether a set of answers is complete enough to be a signature. Both are
 * pure, so both are testable without a database.
 */

/** How a section is rendered and what it collects. */
export type ConsentSectionKind =
  | "children"
  | "statement"
  | "acknowledgments"
  | "fields"
  | "choice"
  | "signature";

/** Where a section is shown. `both` is the default when absent. */
export type ConsentSurface = "kiosk" | "portal" | "both";

export interface ConsentOption {
  key: string;
  text: string;
}

export interface ConsentSection {
  key: string;
  heading: string;
  kind: ConsentSectionKind;
  surface?: ConsentSurface;
  text?: string | null;
  options?: ConsentOption[] | null;
}

export interface ConsentDocument {
  document_id: string;
  code: string;
  version: number;
  title: string;
  body: ConsentSection[];
  /**
   * Of the WHOLE document, never of a surface-filtered subset. A parent
   * signing at the kiosk is agreeing to the whole form — the kiosk shows
   * what can be completed standing at a queue, it does not narrow the
   * agreement — and the PDF prints all of it.
   */
  body_sha256: string;
  required_acknowledgments: string[];
  effective_from: string;
}

/**
 * The sections one surface shows.
 *
 * The server filters this too, in `church.current_consent_document`. Doing it
 * again here is not redundancy for its own sake: the portal fetches the full
 * document to render a signed history and a "download my copy", and then
 * needs to show a parent which parts they answered at the desk.
 */
export function sectionsForSurface(
  body: ConsentSection[],
  surface: Exclude<ConsentSurface, "both">,
): ConsentSection[] {
  return body.filter((s) => (s.surface ?? "both") === "both" || s.surface === surface);
}

/** Every option key the document offers, across all sections. */
export function allOptionKeys(body: ConsentSection[]): string[] {
  return body.flatMap((s) => (s.options ?? []).map((o) => o.key));
}

/**
 * Which required acknowledgments are still unticked.
 *
 * Returns the keys rather than a boolean so the signing screen can scroll to
 * the first one and say which it is. "Something on this form is incomplete"
 * is the message that makes a parent hand the tablet back to a volunteer.
 *
 * The server checks this again at signing time and is the authority; this is
 * here so a parent finds out before they submit, not after.
 */
export function missingAcknowledgments(
  required: string[],
  ticked: Iterable<string>,
): string[] {
  const have = new Set(ticked);
  return required.filter((key) => !have.has(key));
}

/**
 * Where a required key lives, so a screen can say "Section 3" rather than
 * naming an internal key at a parent.
 */
export function sectionForOption(
  body: ConsentSection[],
  optionKey: string,
): ConsentSection | null {
  return body.find((s) => (s.options ?? []).some((o) => o.key === optionKey)) ?? null;
}

/**
 * A required key that names no option in the document can never be ticked, so
 * every signature would be refused with nothing on screen explaining why.
 *
 * `publish_consent_document` refuses to store such a document, so this should
 * always be empty against a real one. It is here because "impossible" and
 * "worth failing loudly on" are not the same thing, and a form nobody can
 * complete is a Sunday morning with a queue and no way forward.
 */
export function unsatisfiableRequirements(doc: ConsentDocument): string[] {
  const offered = new Set(allOptionKeys(doc.body));
  return doc.required_acknowledgments.filter((k) => !offered.has(k));
}

/**
 * Sections that ask something of a parent per child rather than per family.
 *
 * Photo consent is the one that matters today: `photo_consent` is a per-child
 * column, and one household answer applied to N children overwrites real
 * differences between them.
 */
export const PER_CHILD_SECTION_KEYS = ["photo_video"] as const;

export function isPerChild(section: ConsentSection): boolean {
  return (PER_CHILD_SECTION_KEYS as readonly string[]).includes(section.key);
}

/**
 * A section that asks ONE question with two or more answers: snacks, extra
 * support, off-site trips, photos, and whether a child has a known medical
 * condition. Exactly one answer is given.
 *
 * The desk once drew each of these as separate checkboxes, and two of the
 * first seven forms said "may" and "may not" to the same question.
 * sign_kids_consent applies this same rule and refuses anything else.
 */
export function isSingleChoice(section: ConsentSection): boolean {
  return (
    (section.kind === "choice" || section.kind === "fields") &&
    (section.options?.length ?? 0) > 1
  );
}

/** Answers per child, keyed by child id, for the per-child sections. */
export type PerChildAnswers = Record<string, Record<string, boolean>>;

/** The one answer chosen in a single-choice section, if exactly one is. */
export function chosenOption(
  section: ConsentSection,
  answers: Record<string, boolean> | undefined,
): string | null {
  const chosen = (section.options ?? []).filter((o) => answers?.[o.key] === true);
  return chosen.length === 1 ? chosen[0].key : null;
}

/**
 * Answer a single-choice question: the chosen key true, every other answer to
 * the same question false. Sending the falses is what makes the record say
 * "no" rather than "not asked".
 */
export function choose(
  section: ConsentSection,
  answers: Record<string, boolean>,
  key: string,
): Record<string, boolean> {
  const next = { ...answers };
  for (const o of section.options ?? []) next[o.key] = o.key === key;
  return next;
}

/**
 * The sections on this surface that still need something from the parent: an
 * unticked required acknowledgment, or a single-choice question without
 * exactly one answer (for each child, where it is asked per child).
 *
 * Sections rather than keys, so the screen can say "Snacks" instead of an
 * internal name, and so a parent is told which question and not just how many.
 */
export function unansweredSections(
  doc: Pick<ConsentDocument, "body" | "required_acknowledgments">,
  surface: Exclude<ConsentSurface, "both">,
  answers: Record<string, boolean>,
  perChild: PerChildAnswers,
  childIds: string[],
): ConsentSection[] {
  const required = new Set(doc.required_acknowledgments);
  return sectionsForSurface(doc.body, surface).filter((section) => {
    if (isSingleChoice(section)) {
      return isPerChild(section)
        ? childIds.some((id) => chosenOption(section, perChild[id]) === null)
        : chosenOption(section, answers) === null;
    }
    return (section.options ?? []).some((o) => required.has(o.key) && answers[o.key] !== true);
  });
}

/**
 * The Children Ministry texts option in section 3 (20260322442500). Form
 * versions published since 20260322443100 no longer carry it (texts are
 * opt-out; an information line replaces it), so these helpers only matter
 * for an older version that still does. Where present it was REQUIRED. Its
 * stored words carry a literal "[phone]" that the screen fills with the
 * signer's mobile number; the signing trigger freezes the number into the
 * signature, and saves a typed one (answers.sms_phone) to a record that had
 * none.
 */
export const SMS_CONSENT_OPTION_KEY = "sms_consent";
/** The answer that carries a number typed on the form by a signer who had none. */
export const SMS_PHONE_ANSWER_KEY = "sms_phone";
/** The token in the stored option text that the signer's number replaces. */
export const SMS_PHONE_TOKEN = "[phone]";

/** The option's words with the signer's number in place of "[phone]". */
export function fillSmsOptionText(text: string, phone: string | null | undefined): string {
  return text.split(SMS_PHONE_TOKEN).join(phone || "your mobile number");
}

/**
 * Split "… Terms & Privacy: <url>" so the url can be a link. `url` is null
 * while it is still the [TERMS_URL] placeholder (or absent): then the whole
 * text is shown as it is.
 */
export function splitTermsLink(text: string): { before: string; url: string | null; href: string | null } {
  const m = text.match(/^([\s\S]*Terms & Privacy:\s*)(\S+?)(\.?)\s*$/);
  if (!m) return { before: text, url: null, href: null };
  const url = m[2];
  if (url.startsWith("[")) return { before: text, url: null, href: null };
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return { before: m[1], url, href };
}

/** A whole US number: ten digits (a leading +1 dropped), area code 2–9. */
export function isValidUsPhone(raw: string | null | undefined): boolean {
  const digits = (raw ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return /^[2-9]\d{9}$/.test(digits);
}

/** "301-555-0144", the shape answers.sms_phone is sent in; null when not valid. */
export function smsPhoneAnswer(raw: string | null | undefined): string | null {
  if (!isValidUsPhone(raw)) return null;
  const d = (raw ?? "").replace(/\D/g, "").slice(-10);
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

/** What the signing call's answers object holds: ticks, plus the typed number. */
export type SignAnswers = Record<string, boolean | string>;

/** The ticks, plus sms_phone when the signer typed a number on the form. */
export function withSmsPhone(
  answers: Record<string, boolean>,
  typedPhone: string | null | undefined,
): SignAnswers {
  const phone = smsPhoneAnswer(typedPhone);
  return phone && answers[SMS_CONSENT_OPTION_KEY] === true
    ? { ...answers, [SMS_PHONE_ANSWER_KEY]: phone }
    : { ...answers };
}

// @vitest-environment jsdom
/**
 * "Who will go" / "Who went" (Mulu, 2 Dec): every team member as a name
 * button, plus "Someone else? Search the directory" for any adult in the
 * branch. A person picked there joins the buttons, already selected.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PersonLite } from "../../../types";
import { visitorChoices } from "../../../utils/simpleVisit";

const person = (id: string, first: string, last: string, is_child = false): PersonLite => ({
  id, first_name: first, last_name: last, preferred_name: null, email: null, phone: null, is_child, birth_year: null,
});
const TEAM = [person("t1", "Tsion", "Teamer"), person("t2", "Yonatan", "Helper"), person("t3", "Marta", "Hostess"),
              person("t4", "Henok", "Hoster")];
const OUTSIDER = person("o1", "Getachew", "Previewer");
const CHILD = person("c1", "Abel", "Parentson", true);

// The directory search itself is the shared PersonPicker; here it offers two fixed results.
vi.mock("../../PersonPicker", () => ({
  PersonPicker: ({ onPick, excludeIds }: { onPick: (p: PersonLite) => void; excludeIds?: readonly string[] }) => (
    <div>
      <button type="button" disabled={excludeIds?.includes(OUTSIDER.id)} onClick={() => onPick(OUTSIDER)}>pick Getachew</button>
      <button type="button" onClick={() => onPick(CHILD)}>pick Abel</button>
    </div>
  ),
}));

import { SomeoneElse, TeamButtons } from "./bits";

function WhoWillGo() {
  const [extra, setExtra] = useState<PersonLite[]>([]);
  const [who, setWho] = useState<string[]>([]);
  const choices = visitorChoices(TEAM, null, extra);
  return (
    <>
      <TeamButtons people={choices} selected={who} onToggle={(id) => setWho((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]))} />
      <SomeoneElse
        organizationId="o"
        excludeIds={choices.map((p) => p.id)}
        onPick={(p) => {
          setExtra((x) => [...x, p]);
          setWho((w) => [...w, p.id]);
        }}
      />
    </>
  );
}

afterEach(cleanup);

describe("Who will go: the whole team, plus anyone from the directory", () => {
  it("shows EVERY team member as a button, however many", () => {
    render(<WhoWillGo />);
    for (const n of ["Tsion Teamer", "Yonatan Helper", "Marta Hostess", "Henok Hoster"]) {
      expect(screen.getByRole("button", { name: new RegExp(n) })).toBeInTheDocument();
    }
  });

  it("the directory search is folded away behind 'Someone else?'", () => {
    render(<WhoWillGo />);
    expect(screen.getByRole("button", { name: /someone else\? search the directory/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "pick Getachew" })).not.toBeInTheDocument();
  });

  it("someone picked from the directory joins the buttons, already selected", async () => {
    const user = userEvent.setup();
    render(<WhoWillGo />);
    await user.click(screen.getByRole("button", { name: /someone else\?/i }));
    await user.click(screen.getByRole("button", { name: "pick Getachew" }));
    const b = screen.getByRole("button", { name: /Getachew Previewer/ });
    expect(b).toHaveAttribute("aria-pressed", "true");
    // and is not offered twice
    expect(screen.getByRole("button", { name: "pick Getachew" })).toBeDisabled();
  });

  it("a child cannot be a visitor", async () => {
    const user = userEvent.setup();
    render(<WhoWillGo />);
    await user.click(screen.getByRole("button", { name: /someone else\?/i }));
    await user.click(screen.getByRole("button", { name: "pick Abel" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/children can't be visitors/i);
    expect(screen.queryByRole("button", { name: /Abel Parentson/ })).not.toBeInTheDocument();
  });
});

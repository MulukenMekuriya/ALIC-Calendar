// @vitest-environment jsdom

/**
 * The Children Ministry texts tick (20260322442500): required, its "[phone]"
 * filled with the signer's number, and a number typed in place when there is
 * none on file.
 */

import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConsentQuestions } from "./ConsentQuestions";

const TEXT =
  "I agree to receive Children Ministry text messages at [phone]: pickup codes. Terms & Privacy: [TERMS_URL]";

const DOC = {
  required_acknowledgments: ["safety_reachable", "sms_consent"],
  body: [
    {
      key: "safety_acknowledgment",
      heading: "3. Safety",
      kind: "acknowledgments" as const,
      options: [
        { key: "safety_reachable", text: "I agree to remain reachable." },
        { key: "sms_consent", text: TEXT },
      ],
    },
  ],
};

function Harness({ signerPhone }: { signerPhone: string | null | undefined }) {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [phone, setPhone] = useState("");
  return (
    <>
      <ConsentQuestions
        doc={DOC}
        surface="portal"
        childList={[]}
        answers={answers}
        perChild={{}}
        onAnswersChange={setAnswers}
        onPerChildChange={() => {}}
        signerPhone={signerPhone}
        smsPhone={phone}
        onSmsPhoneChange={setPhone}
      />
      <output data-testid="answers">{JSON.stringify(answers)}</output>
    </>
  );
}

const smsBox = () => screen.getAllByRole("checkbox")[1];

afterEach(cleanup);

describe("the texts tick", () => {
  it("names the number on file, and is needed like the others", () => {
    render(<Harness signerPhone="(301) 555-0101" />);
    const words = screen.getByText(/I agree to receive Children Ministry text messages at/);
    expect(words).toHaveTextContent("at (301) 555-0101:");
    expect(words).toHaveTextContent("(needed)");
    expect(screen.queryByText(/optional/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(smsBox()).toBeEnabled();
  });

  it("asks for a number when there is none, and waits for a whole one", async () => {
    const user = userEvent.setup();
    render(<Harness signerPhone={null} />);
    const input = screen.getByRole("textbox", { name: /no mobile number on file/i });
    expect(smsBox()).toBeDisabled();

    await user.type(input, "301555014");
    expect(smsBox()).toBeDisabled();
    await user.type(input, "4");
    expect(smsBox()).toBeEnabled();
    expect(screen.getByText(/text messages at/)).toHaveTextContent("at 301-555-0144:");

    await user.click(smsBox());
    expect(screen.getByTestId("answers")).toHaveTextContent('"sms_consent":true');

    // Breaking the number unticks it.
    await user.type(input, "{backspace}");
    expect(screen.getByTestId("answers")).toHaveTextContent('"sms_consent":false');
  });

  it("waits while the signer's number is not known yet", () => {
    render(<Harness signerPhone={undefined} />);
    expect(smsBox()).toBeDisabled();
  });

  it("shows the [TERMS_URL] placeholder as plain text, not a link", () => {
    render(<Harness signerPhone="(301) 555-0101" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/\[TERMS_URL\]/)).toBeInTheDocument();
  });
});

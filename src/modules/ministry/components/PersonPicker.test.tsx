// @vitest-environment jsdom
/**
 * One person = one record. When care_add_person says possible_duplicate, the
 * picker shows the match and lets the team use it, or confirm it is someone
 * else, which calls again with _confirmed_new = true. Nothing else creates a
 * person.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const ORG = "org-1";
const rpc = vi.fn();

const PEOPLE: Record<string, object> = {
  "p-abel": {
    id: "p-abel",
    first_name: "Abel",
    last_name: "Tesfaye",
    preferred_name: null,
    email: "abel@example.test",
    phone: "301-555-0101",
    is_child: false,
    birth_year: 1990,
  },
  "p-new": {
    id: "p-new",
    first_name: "Abel",
    last_name: "Tesfaye",
    preferred_name: null,
    email: null,
    phone: null,
    is_child: false,
    birth_year: null,
  },
};

const builder = (table: string) => {
  let ids: string[] | null = null;
  const api: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "or", "order", "limit", "ilike", "range"]) api[m] = () => api;
  api.in = (col: string, values: string[]) => {
    if (col === "id") ids = values;
    return api;
  };
  api.then = (resolve: (v: unknown) => unknown) => {
    // The directory search finds nobody; lookups by id find the fixture.
    const data = table === "people" && ids ? ids.map((id) => PEOPLE[id]).filter(Boolean) : [];
    return Promise.resolve({ data, error: null }).then(resolve);
  };
  return api;
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (t: string) => builder(t),
    schema: () => ({ from: (t: string) => builder(t), rpc: (...a: unknown[]) => rpc(...a) }),
  },
}));

import { PersonPicker } from "./PersonPicker";

const renderPicker = (onPick = vi.fn()) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PersonPicker organizationId={ORG} onPick={onPick} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onPick;
};

async function addAbel() {
  await userEvent.type(screen.getByLabelText("Search the directory"), "Abel Tesfaye");
  await screen.findByText(/Nobody in the directory matches/);
  await userEvent.click(screen.getByRole("button", { name: /Add a new person/ }));
  expect(screen.getByLabelText("First name")).toHaveValue("Abel");
  expect(screen.getByLabelText("Last name")).toHaveValue("Tesfaye");
  await userEvent.click(screen.getByRole("button", { name: "Add person" }));
  await screen.findByText(/is already in the directory/);
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation((_name: string, args: { _confirmed_new: boolean }) =>
    Promise.resolve(
      args._confirmed_new
        ? { data: "p-new", error: null }
        : {
            data: null,
            error: { code: "P0001", message: "possible_duplicate", details: "p-abel", hint: "Same phone and surname" },
          },
    ),
  );
});

afterEach(cleanup);

describe("PersonPicker: find before you add", () => {
  it("searches first, then on a likely duplicate shows the match and uses it", async () => {
    const onPick = renderPicker();
    await addAbel();

    expect(screen.getByRole("alert")).toHaveTextContent("Abel Tesfaye is already in the directory (Same phone and surname)");
    await userEvent.click(screen.getByRole("button", { name: "Use this person" }));

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "p-abel" }));
    // Only the one, unconfirmed, call: no second record was made.
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("care_add_person", {
      _organization_id: ORG,
      _person: { first_name: "Abel", last_name: "Tesfaye" },
      _confirmed_new: false,
    });
  });

  it("'It's someone else' calls again with _confirmed_new and picks the new person", async () => {
    const onPick = renderPicker();
    await addAbel();

    await userEvent.click(screen.getByRole("button", { name: /someone else/ }));

    await waitFor(() => expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "p-new" })));
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith("care_add_person", expect.objectContaining({ _confirmed_new: true }));
  });

  it("does not offer 'Add a new person' before a search", () => {
    renderPicker();
    expect(screen.getByRole("button", { name: /Add a new person/ })).toBeDisabled();
  });
});

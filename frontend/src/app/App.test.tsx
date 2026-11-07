import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App";
import i18n from "../lib/i18n";

afterEach(() => {
  cleanup();
  void i18n.changeLanguage("el");
});

describe("application navigation", () => {
  it("switches the navigation language", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findAllByRole("link", { name: "Σχεδιασμός" }),
    ).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /Εναλλαγή γλώσσας/ }));
    expect(await screen.findAllByRole("link", { name: "Plan" })).toHaveLength(
      2,
    );
    expect(document.documentElement.lang).toBe("en");
  });
});

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ApiError, getTokens } from "../../api/client";
import { api } from "../../api/endpoints";
import type { AuthOut } from "../../api/types";
import { renderApp } from "../../test/fixtures";
import { RegisterPage } from "./AuthPages";

const AUTH: AuthOut = {
  access_token: "access",
  refresh_token: "refresh",
  expires_in: 900,
  token_type: "bearer",
  user: { id: 1, email: "new@example.ru", role: "user", created_at: "2026-11-27T10:00:00Z" },
};

function renderRegister() {
  return renderApp(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/" element={<p>Главная</p>} />
    </Routes>,
    "/register",
  );
}

async function fill(user: ReturnType<typeof userEvent.setup>, email: string, password: string) {
  await user.type(screen.getByTestId("register-email"), email);
  await user.type(screen.getByTestId("register-password"), password);
}

describe("RegisterPage", () => {
  it("does not register without consent to personal data processing", async () => {
    const register = vi.spyOn(api, "register").mockResolvedValue(AUTH);
    const user = userEvent.setup();
    renderRegister();

    await fill(user, "new@example.ru", "secret-password");
    await user.click(screen.getByTestId("register-submit"));

    expect(register).not.toHaveBeenCalled();
    expect(screen.getByTestId("register-consent-error")).toHaveTextContent("Без согласия на обработку персональных данных");
    expect(screen.getByTestId("register-consent")).toHaveAttribute("aria-invalid", "true");
  });

  it("registers once consent is given", async () => {
    const register = vi.spyOn(api, "register").mockResolvedValue(AUTH);
    const user = userEvent.setup();
    renderRegister();

    await fill(user, "new@example.ru", "secret-password");
    await user.click(screen.getByTestId("register-consent"));
    await user.click(screen.getByTestId("register-submit"));

    await waitFor(() => expect(register).toHaveBeenCalledWith({ email: "new@example.ru", password: "secret-password", consent: true }));
    expect(await screen.findByText("Главная")).toBeInTheDocument();
    expect(getTokens()).toEqual({ access: "access", refresh: "refresh" });
  });

  it("links the consent text to the privacy policy", () => {
    renderRegister();
    const link = screen.getByRole("link", { name: "политикой обработки персональных данных" });
    expect(link).toHaveAttribute("href", "/privacy");
    expect(screen.getByLabelText(/Согласен с/)).toBe(screen.getByTestId("register-consent"));
  });

  it("validates email and password length before sending", async () => {
    const register = vi.spyOn(api, "register").mockResolvedValue(AUTH);
    const user = userEvent.setup();
    renderRegister();

    await fill(user, "not-an-email", "short");
    await user.click(screen.getByTestId("register-consent"));
    await user.click(screen.getByTestId("register-submit"));

    expect(register).not.toHaveBeenCalled();
    expect(screen.getByText(/Укажите адрес электронной почты/)).toBeInTheDocument();
    expect(screen.getByText("Пароль должен быть не короче 8 символов.")).toBeInTheDocument();
  });

  it("shows the server message when registration fails", async () => {
    vi.spyOn(api, "register").mockRejectedValue(new ApiError("Пользователь с такой почтой уже зарегистрирован", 409));
    const user = userEvent.setup();
    renderRegister();

    await fill(user, "taken@example.ru", "secret-password");
    await user.click(screen.getByTestId("register-consent"));
    await user.click(screen.getByTestId("register-submit"));

    expect(await screen.findByTestId("register-error")).toHaveTextContent("Пользователь с такой почтой уже зарегистрирован");
    expect(screen.getByTestId("register-submit")).toBeEnabled();
  });
});

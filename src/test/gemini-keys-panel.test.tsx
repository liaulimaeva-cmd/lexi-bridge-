import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiKeysPanel } from "@/components/lexi/gemini-keys-panel";

const mocks = vi.hoisted(() => ({ list: vi.fn(), add: vi.fn(), remove: vi.fn(), replace: vi.fn(), failover: vi.fn(), primary: vi.fn(), test: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/gemini-keys.functions", () => ({
  listGeminiKeys: mocks.list,
  addGeminiKey: mocks.add,
  removeGeminiKey: mocks.remove,
  replaceGeminiKey: mocks.replace,
  setGeminiFailover: mocks.failover,
  setPrimaryGeminiKey: mocks.primary,
  testGeminiKey: mocks.test,
  updateGeminiKey: mocks.update,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

const base = { projectLabel: "", detectedProject: "", enabled: true, retryAt: null, lastSuccessAt: null, lastError: "", lastErrorAt: null, sharesQuotaWith: [] as string[] };
const twoKeys = {
  failover: true,
  maxKeys: 10,
  keys: [
    { ...base, id: "k1", label: "Primary", maskedKey: "••••••••0001", isPrimary: true, status: "quota_exhausted", projectLabel: "Uni", retryAt: "2026-12-09T04:00:00Z", lastError: "Your Gemini API quota is used up for now.", lastErrorAt: "2026-12-09T03:00:00Z", sharesQuotaWith: ["Backup 2"] },
    { ...base, id: "k2", label: "Backup 1", maskedKey: "••••••••0002", isPrimary: false, status: "active", lastSuccessAt: "2026-12-09T03:01:00Z" },
  ],
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Gemini API Keys in Settings", () => {
  it("lists keys with name, masked key, status, project, last use and last error", async () => {
    mocks.list.mockResolvedValue(twoKeys);
    const connected = vi.fn();
    render(<GeminiKeysPanel onConnectedChange={connected} />);
    const first = within(await screen.findByRole("listitem", { name: "Gemini key Primary" }));
    expect(first.getByText("••••••••0001")).toBeInTheDocument();
    expect(first.getByText("Quota exhausted")).toBeInTheDocument();
    expect(first.getByText("Uni")).toBeInTheDocument();
    expect(first.getByText(/Your Gemini API quota is used up for now\./)).toBeInTheDocument();
    expect(first.getByText(/Google does not say when the limit resets/)).toBeInTheDocument();
    expect(first.getByText(/Same project as Backup 2/)).toBeInTheDocument();
    const second = within(screen.getByRole("listitem", { name: "Gemini key Backup 1" }));
    expect(second.getByText("Active")).toBeInTheDocument();
    expect(second.getByRole("button", { name: "Make primary" })).toBeInTheDocument();
    expect(screen.getByText(/Google counts usage per Google project, not per key/)).toBeInTheDocument();
    expect(connected).toHaveBeenCalledWith(true);
  });

  it("adds a named key, clears the field, and never shows or stores the key in the browser", async () => {
    mocks.list.mockResolvedValue({ failover: true, maxKeys: 10, keys: [] });
    mocks.add.mockResolvedValue({ success: true, message: '"Backup" was verified and connected.' });
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(<GeminiKeysPanel />);
    await screen.findByText("No Gemini key connected yet");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Backup" } });
    fireEvent.change(screen.getByLabelText("Google project (optional)"), { target: { value: "Personal" } });
    const field = screen.getByLabelText("Gemini API Key");
    expect(field).toHaveAttribute("type", "password");
    fireEvent.change(field, { target: { value: "AIzaSy-secret-value-123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Add API Key" }));
    expect(await screen.findByRole("status")).toHaveTextContent("verified and connected");
    expect(mocks.add).toHaveBeenCalledWith({ data: { label: "Backup", apiKey: "AIzaSy-secret-value-123456", projectLabel: "Personal" } });
    expect(field).toHaveValue("");
    expect(document.body.textContent).not.toContain("AIzaSy-secret-value-123456");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("keeps the typed key when Google rejects it, so the student can correct it", async () => {
    mocks.list.mockResolvedValue({ failover: true, maxKeys: 10, keys: [] });
    mocks.add.mockResolvedValue({ success: false, message: "Google rejected this key." });
    render(<GeminiKeysPanel />);
    await screen.findByText("No Gemini key connected yet");
    fireEvent.change(screen.getByLabelText("Gemini API Key"), { target: { value: "AIzaSy-wrong-value-1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Add API Key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Google rejected this key.");
    expect(screen.getByLabelText("Gemini API Key")).toHaveValue("AIzaSy-wrong-value-1234567");
  });

  it("tests, makes primary, switches failover and removes only after confirmation", async () => {
    mocks.list.mockResolvedValue(twoKeys);
    for (const mock of [mocks.test, mocks.primary, mocks.failover, mocks.remove]) mock.mockResolvedValue({ success: true, message: "Done." });
    render(<GeminiKeysPanel />);
    const second = within(await screen.findByRole("listitem", { name: "Gemini key Backup 1" }));
    fireEvent.click(second.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(mocks.test).toHaveBeenCalledWith({ data: { id: "k2" } }));
    await waitFor(() => expect(second.getByRole("button", { name: "Make primary" })).toBeEnabled());
    fireEvent.click(second.getByRole("button", { name: "Make primary" }));
    await waitFor(() => expect(mocks.primary).toHaveBeenCalledWith({ data: { id: "k2" } }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Switch keys automatically/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("checkbox", { name: /Switch keys automatically/ }));
    await waitFor(() => expect(mocks.failover).toHaveBeenCalledWith({ data: { enabled: false } }));
    await waitFor(() => expect(second.getByRole("button", { name: "Remove key" })).toBeEnabled());
    fireEvent.click(second.getByRole("button", { name: "Remove key" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(second.getByRole("button", { name: "Yes, remove" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ data: { id: "k2" } }));
  });
});

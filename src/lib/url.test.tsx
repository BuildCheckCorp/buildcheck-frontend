import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ErrorUrl } from "../features/admin/ParsersTab";
import { offer } from "../test/fixtures";
import { OfferCell } from "../ui/Offer";
import { safeHttpUrl } from "./url";

describe("safeHttpUrl", () => {
  it("accepts absolute http and https URLs", () => {
    expect(safeHttpUrl("https://www.dns-shop.ru/search/?q=100-100000593WOF")).toBe("https://www.dns-shop.ru/search/?q=100-100000593WOF");
    expect(safeHttpUrl("http://example.ru/a b")).toBe("http://example.ru/a%20b");
    expect(safeHttpUrl("  HTTPS://Example.ru/x  ")).toBe("https://example.ru/x");
  });

  it.each([
    "javascript:alert(document.cookie)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "//evil.example/path",
    "/relative/path",
    "www.citilink.ru/product/1",
    "not a url",
    "",
  ])("rejects %j", (url) => {
    expect(safeHttpUrl(url)).toBeUndefined();
  });

  it("rejects missing values", () => {
    expect(safeHttpUrl(null)).toBeUndefined();
    expect(safeHttpUrl(undefined)).toBeUndefined();
  });
});

describe("external URLs in the UI", () => {
  it("does not turn a javascript: offer URL into a link, but still shows the price", () => {
    render(<OfferCell offer={offer("regard", 17890, { url: "javascript:alert(document.cookie)" })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(document.querySelector("[href]")).toBeNull();
    expect(screen.getByText(/17\s890\s₽/)).toBeInTheDocument();
  });

  it("links a normal offer URL", () => {
    render(<OfferCell offer={offer("dns", 18499)} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://shop.example/dns/18499");
  });

  it("shows a javascript: parser-error URL as plain text", () => {
    render(<ErrorUrl url="javascript:alert(1)" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
  });

  it("links a normal parser-error URL", () => {
    render(<ErrorUrl url="https://www.citilink.ru/search/?text=Noctua%20NH-L9i" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://www.citilink.ru/search/?text=Noctua%20NH-L9i");
  });
});

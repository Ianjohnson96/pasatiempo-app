import { describe, expect, it } from "vitest";
import { sniffImage } from "./image-sniff";

const bytes = (...xs: (number | string)[]) =>
  new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe("sniffImage", () => {
  it("knows the photo formats by their first bytes", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.type).toBe("image/jpeg");
    expect(sniffImage(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))?.ext).toBe("png");
    expect(sniffImage(bytes("RIFF", 0, 0, 0, 0, "WEBP"))?.ext).toBe("webp");
    expect(sniffImage(bytes("GIF89a"))?.ext).toBe("gif");
  });

  it("refuses anything else, whatever it is called", () => {
    expect(sniffImage(bytes("<html><script>"))).toBeNull();
    expect(sniffImage(bytes("<svg xmlns="))).toBeNull();
    expect(sniffImage(bytes("%PDF-1.7"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

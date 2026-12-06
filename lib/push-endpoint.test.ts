import { describe, expect, it } from "vitest";
import { isPushSubscription } from "./push-endpoint";

const keys = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };

describe("isPushSubscription", () => {
  it("accepts the browser push services", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc:def",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
      "https://web.push.apple.com/QGx",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ])
      expect(isPushSubscription({ endpoint, ...keys })).toBe(true);
  });

  it("refuses anything the server shouldn't call", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://169.254.169.254/latest/meta-data",
      "https://evil.example/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.example/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user@fcm.googleapis.com/x",
      "https://localhost/x",
      "not a url",
    ])
      expect(isPushSubscription({ endpoint, ...keys })).toBe(false);
  });

  it("refuses missing or malformed keys", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/x";
    expect(isPushSubscription({ endpoint, p256dh: "", auth: keys.auth })).toBe(false);
    expect(isPushSubscription({ endpoint, p256dh: keys.p256dh, auth: "<script>" })).toBe(false);
    expect(isPushSubscription({ endpoint, p256dh: 5, auth: keys.auth })).toBe(false);
    expect(isPushSubscription(null)).toBe(false);
  });
});

import { expect, test } from "vitest";
import { readAddress } from "./address.ts";

test.each([
  "https://a.example/v1", "https://a.example/v1/", " https://a.example/v1 ", "https://a.example/v1/chat/completions", "https://a.example/v1/chat/completions/",
  "a.example/v1", "HTTPS://A.example/v1?x=1#y",
])("%j is https://a.example/v1", (text) => {
  expect(readAddress(text)).toEqual({ address: "https://a.example/v1", origin: "https://a.example", host: "a.example", isOpen: false });
});
test.each([
  ["localhost:11434/v1", "http://localhost:11434/v1"], ["192.168.0.7:1234", "http://192.168.0.7:1234"], ["mypc:1234/v1", "http://mypc:1234/v1"],
  ["example.com:8443", "https://example.com:8443"],
])("%s gets the usual beginning", (text, address) => {
  expect(readAddress(text)?.address).toBe(address);
});
test.each(["", "  ", "ftp://a.example", "https://", "https://name:word@a.example/v1", "https://name@a.example", "not an address", "file:///etc/passwd"])("%j is no address", (text) => {
  expect(readAddress(text)).toBeNull();
});
test("http outside the local network can be read on the way", () => {
  const isOpen = (host: string) => readAddress(`http://${host}/v1`)?.isOpen;
  for (const host of ["localhost", "127.0.0.1", "127.9.9.9", "[::1]", "10.1.2.3", "172.16.0.1", "172.31.0.1", "192.168.1.1", "[fd12::1]", "[fc00::1]", "nas.local", "mypc"]) {
    expect([host, isOpen(host)]).toEqual([host, false]);
  }
  for (const host of ["a.example", "8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.0.1", "11.0.0.1", "[2001:db8::1]", "10.example.com", "127.0.0.1.example.com"]) {
    expect([host, isOpen(host)]).toEqual([host, true]);
  }
});

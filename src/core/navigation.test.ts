import { expect, test } from "vitest";
import { Navigation } from "./navigation.ts";

function at(index: number, count: number): Navigation {
  const navigation = new Navigation();
  navigation.added(count);
  while (navigation.index > index) navigation.previous();
  return navigation;
}
test("starts without a capture and follows the first", () => {
  const navigation = new Navigation();
  expect(navigation.index).toBe(-1);
  navigation.added(1);
  expect(navigation.index).toBe(0);
});
test("follows new captures while on the newest", () => {
  const navigation = at(2, 3);
  expect(navigation.followsNewest).toBe(true);
  navigation.added(4);
  expect(navigation.index).toBe(3);
});
test("stays when on an older one", () => {
  const navigation = at(1, 3);
  expect(navigation.followsNewest).toBe(false);
  navigation.added(4);
  expect(navigation.index).toBe(1);
});
test("stops at both ends", () => {
  const navigation = at(0, 2);
  navigation.previous();
  expect(navigation.index).toBe(0);
  for (let i = 0; i < 3; i += 1) navigation.next(2);
  expect(navigation.index).toBe(1);
  const empty = new Navigation();
  empty.previous(); empty.next(0);
  expect(empty.index).toBe(-1);
});
test.each([[1, 0, 0], [1, 1, 1], [1, 2, 1], [2, 2, 1]])("on %i of 3, deleting %i leaves %i", (index, deleted, expected) => {
  const navigation = at(index, 3);
  navigation.removed(deleted, 2);
  expect(navigation.index).toBe(expected);
});

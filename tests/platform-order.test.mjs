import test from "node:test";
import assert from "node:assert/strict";
import {
  movePlatform,
  normalizePlatformOrder,
  orderPlatformGroups,
} from "../js/platform-order.js";

const groups = ["Small", "Large", "Middle"].map((name) => ({ name }));
const weights = new Map([
  ["Small", 10],
  ["Large", 60],
  ["Middle", 30],
]);

test("platforms default to descending portfolio weight", () => {
  assert.deepEqual(
    orderPlatformGroups(groups, weights).map((group) => group.name),
    ["Large", "Middle", "Small"],
  );
});

test("saved order wins and newly added platforms follow by weight", () => {
  assert.deepEqual(
    orderPlatformGroups(groups, weights, ["Small", "Large"]).map(
      (group) => group.name,
    ),
    ["Small", "Large", "Middle"],
  );
});

test("platform order is normalized and can move before or after a target", () => {
  assert.deepEqual(normalizePlatformOrder(["A", "A", "", "B"]), ["A", "", "B"]);
  assert.deepEqual(movePlatform(["A", "B", "C"], "C", "A"), ["C", "A", "B"]);
  assert.deepEqual(movePlatform(["A", "B", "C"], "A", "B", true), [
    "B",
    "A",
    "C",
  ]);
});

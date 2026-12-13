"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { participants } = require("../world.js");
require("../sprites.js");

test.before(async () => {
  globalThis.THREE = await import("three");
  require("../harbour-merchants.js");
});

function figure(index) {
  const colors = CitySprites.traderColors[participants[index].id];
  return CityHarbourMerchants.create(index, colors);
}

test("every seat has a complete figure with its boots on the ground", () => {
  for (const [i, player] of participants.entries()) {
    const { body, pose } = figure(i);
    pose(0, 0, false, true, 0, null, 0);
    const bounds = new THREE.Box3().setFromObject(body, true);
    assert.ok(bounds.min.y >= 0 && bounds.min.y < 0.03, player.id);
    assert.ok(bounds.max.y > 2 && bounds.max.y < 2.75, player.id);
    for (const part of ["sleeve", "thigh", "boot"]) {
      assert.equal(body.getObjectsByProperty("name", part).length, 2);
    }
  }
});

test("a running merchant alternates legs and swings the opposite arm", () => {
  const { body, pose } = figure(0);
  const [left, right] = body.getObjectsByProperty("name", "thigh");
  const arm = body.getObjectByName("sleeve");
  for (const sign of [1, -1]) {
    pose(1, sign * Math.PI / 2, true, false, 0, null, 0);
    assert.ok(left.rotation.x * sign > 0 && right.rotation.x * sign < 0);
    assert.ok(arm.rotation.x * left.rotation.x < 0);
  }
});

test("a wave and a bow reset when the performance ends or motion is reduced", () => {
  const { body, pose } = figure(2);
  const arm = body.getObjectsByProperty("name", "sleeve")[1];
  const head = body.getObjectByName("head");
  pose(1, 0, false, false, 0, "buy", .5);
  assert.ok(arm.rotation.z > 1);
  pose(1, 0, false, false, 0, "penalty", .5);
  assert.ok(head.rotation.x > .2 && arm.rotation.z < .3);
  pose(1, 0, false, true, 0, "buy", .5);
  assert.ok(arm.rotation.z < .3 && head.rotation.x < 0);
});

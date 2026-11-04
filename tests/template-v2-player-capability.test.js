import test from "node:test";
import assert from "node:assert/strict";
import { getAndroidPlayerV2Capabilities, getTemplatesV2ScreenCapability, getWebPlayerV2Capabilities, supportsTemplatesV2 } from "../src/templates-v2/player-capability.js";

test("V16 remains protected while V17 supports Templates V2", () => {
  assert.equal(supportsTemplatesV2({ telemetry:{ session:{ appVersion:"1.0.0-v16-field-release-candidate" } } }), false);
  assert.equal(supportsTemplatesV2({ telemetry:{ session:{ appVersion:"1.0.0-v17-templates-v2-rc1" } } }), true);
});

test("V69 advertises the installed rcsecurelink Android contract", () => {
  assert.equal(getAndroidPlayerV2Capabilities("device", { packageName:"br.com.parksolutions.totempark.player.rcsecurelink", versionCode:69 })?.versionCode, 69);
  assert.equal(getAndroidPlayerV2Capabilities("device", { packageName:"br.com.parksolutions.totempark", versionCode:69 }), null);
});

test("official V70 advertises only its proven Android capabilities", () => {
  const capability = getAndroidPlayerV2Capabilities("official-device", {
    packageName:"br.com.parksolutions.totempark",
    versionCode:70,
  });

  assert.deepEqual(capability, {
    deviceId:"official-device",
    platform:"ANDROID",
    packageName:"br.com.parksolutions.totempark",
    versionCode:70,
    playlistItemNavigation:true,
    templatesV2:true,
    templatesV2DynamicPhase1:true,
  });
  assert.equal(getAndroidPlayerV2Capabilities("official-device", { packageName:"br.com.parksolutions.totempark", versionCode:69 }), null);
  assert.equal(getAndroidPlayerV2Capabilities("official-device", { packageName:"br.com.parksolutions.totempark", versionCode:71 }), null);
  assert.equal(getAndroidPlayerV2Capabilities("official-device", { packageName:"br.com.parksolutions.unknown", versionCode:70 }), null);
});

test("explicit capability takes precedence and unknown players stay protected", () => {
  assert.equal(supportsTemplatesV2({ capabilities:{ templatesV2:true }, versionCode:16 }), true);
  assert.equal(supportsTemplatesV2({}), false);
});

test("Player Web advertises the exact explicit V2 contracts", () => {
  assert.deepEqual(getWebPlayerV2Capabilities("web-device"), {
    deviceId: "web-device",
    platform: "WEB",
    playlistItemNavigation: true,
    templatesV2: true,
    templatesV2DynamicPhase1: true,
  });
});

test("the master canary override is isolated to the selected screen", () => {
  assert.equal(supportsTemplatesV2({ id:"canary", templatesV2TestMode:true }), true);
  assert.equal(supportsTemplatesV2({ id:"production", versionCode:16 }), false);
  const result = getTemplatesV2ScreenCapability([
    { id:"canary", versionCode:16, templatesV2TestMode:true },
    { id:"production", versionCode:16 },
  ]);
  assert.deepEqual(result.blockedScreens.map((screen) => screen.id), ["production"]);
});

test("a mixed-screen playlist is blocked when any screen still lacks support", () => {
  const result = getTemplatesV2ScreenCapability([
    { id:"new", versionCode:17 },
    { id:"old", versionCode:16 },
  ]);
  assert.equal(result.allowed, false);
  assert.deepEqual(result.blockedScreens.map((screen) => screen.id), ["old"]);
});

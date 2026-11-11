import test from "node:test";
import assert from "node:assert/strict";
import { getDynamicPlaylistCapability, getDynamicPlaylistPreparation, supportsDynamicTemplatesV2 } from "../src/templates-v2/playlist-capability.js";
import * as playlistCapability from "../src/templates-v2/playlist-capability.js";

test("exige capacidade dinâmica explícita e não infere por versionCode", () => {
  assert.equal(supportsDynamicTemplatesV2({ versionCode: 999 }), false);
  assert.equal(supportsDynamicTemplatesV2({ runtime: "web" }), false);
  assert.equal(supportsDynamicTemplatesV2({ versionCode: 57, capabilities: { platform: "ANDROID", templatesV2: true } }), false);
  assert.equal(supportsDynamicTemplatesV2({ connectedDeviceId:"web-a", capabilities: { deviceId:"web-a", platform:"WEB", templatesV2DynamicPhase1: true } }), true);
  assert.equal(supportsDynamicTemplatesV2({ connectedDeviceId:"android-b", capabilities: { deviceId:"web-a", platform:"WEB", templatesV2DynamicPhase1: true } }), false);
});

test("reconhece Android V58 a V63 legítimo somente na tela canário com binding ACTIVE", () => {
  const capability = {
    deviceId:"device-v58",
    platform:"ANDROID",
    packageName:"br.com.parksolutions.totempark.player.rcsecurelink",
    versionCode:58,
    playlistItemNavigation:true,
    templatesV2:true,
    templatesV2DynamicPhase1:true,
  };
  const binding = {
    status:"ACTIVE",
    clientId:"eCd1q9Dq1SMr9D5FlKN8",
    screenId:"wKJY9pGe2U4p2QtehHTW",
    deviceId:"device-v58",
  };
  const canary = {
    id:"wKJY9pGe2U4p2QtehHTW",
    clientId:"eCd1q9Dq1SMr9D5FlKN8",
    connectedDeviceId:"device-v58",
    templatesV2TestMode:true,
    capabilities:capability,
    playerBinding:binding,
  };

  assert.equal(supportsDynamicTemplatesV2(canary), true);
  assert.equal(supportsDynamicTemplatesV2({
    ...canary,
    capabilities:{ ...capability, versionCode:59 },
  }), true);
  assert.equal(supportsDynamicTemplatesV2({
    ...canary,
    capabilities:{ ...capability, versionCode:60 },
  }), true);
  assert.equal(supportsDynamicTemplatesV2({
    ...canary,
    capabilities:{ ...capability, versionCode:61 },
  }), true);
  assert.equal(supportsDynamicTemplatesV2({
    ...canary,
    capabilities:{ ...capability, versionCode:62 },
  }), true);
  assert.equal(supportsDynamicTemplatesV2({
    ...canary,
    capabilities:{ ...capability, versionCode:63 },
  }), true);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, id:"other-screen", playerBinding:{ ...binding, screenId:"other-screen" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, clientId:"other-client", playerBinding:{ ...binding, clientId:"other-client" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, templatesV2TestMode:false }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, playerBinding:{ ...binding, status:"REVOKED" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, playerBinding:{ ...binding, deviceId:"other-device" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, connectedDeviceId:"other-device" }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, capabilities:{ ...capability, packageName:"br.com.parksolutions.totempark" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, capabilities:{ ...capability, versionCode:57 } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...canary, capabilities:{ ...capability, templatesV2:false } }), false);
});

test("reconhece V70 oficial vinculada sem depender da antiga tela canário", () => {
  const screen = {
    id:"teste-2",
    clientId:"eCd1q9Dq1SMr9D5FlKN8",
    connectedDeviceId:"official-v70-device",
    capabilities:{
      deviceId:"official-v70-device",
      platform:"ANDROID",
      packageName:"br.com.parksolutions.totempark",
      versionCode:70,
      playlistItemNavigation:true,
      templatesV2:true,
      templatesV2DynamicPhase1:true,
    },
    playerBinding:{
      status:"ACTIVE",
      clientId:"eCd1q9Dq1SMr9D5FlKN8",
      screenId:"teste-2",
      deviceId:"official-v70-device",
    },
  };

  assert.equal(supportsDynamicTemplatesV2(screen), true);
  const media = { id:"media-1", type:"image" };
  const template = { id:"template-1", templateType:"market-premium" };
  assert.equal(getDynamicPlaylistCapability([media, template], [screen]).allowed, true, "inclusão V2");
  assert.equal(getDynamicPlaylistCapability([template, media], [screen]).allowed, true, "reordenação V2");
  assert.equal(getDynamicPlaylistCapability([media], [screen]).allowed, true, "remoção V2 e playlist comum");
  assert.equal(supportsDynamicTemplatesV2({ ...screen, capabilities:{ ...screen.capabilities, versionCode:69 } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, capabilities:{ ...screen.capabilities, templatesV2DynamicPhase1:false } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, playerBinding:{ ...screen.playerBinding, status:"REVOKED" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, connectedDeviceId:"other-device" }), false);
});

test("reconhece V70 experimental somente quando preserva o contrato canário completo", () => {
  const screen = {
    id:"wKJY9pGe2U4p2QtehHTW",
    clientId:"eCd1q9Dq1SMr9D5FlKN8",
    connectedDeviceId:"experimental-v70-device",
    templatesV2TestMode:true,
    capabilities:{
      deviceId:"experimental-v70-device",
      platform:"ANDROID",
      packageName:"br.com.parksolutions.totempark.player.rcsecurelink",
      versionCode:70,
      playlistItemNavigation:true,
      templatesV2:true,
      templatesV2DynamicPhase1:true,
    },
    playerBinding:{
      status:"ACTIVE",
      clientId:"eCd1q9Dq1SMr9D5FlKN8",
      screenId:"wKJY9pGe2U4p2QtehHTW",
      deviceId:"experimental-v70-device",
    },
  };

  assert.equal(supportsDynamicTemplatesV2(screen), true);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, templatesV2TestMode:false }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, id:"other-screen", playerBinding:{ ...screen.playerBinding, screenId:"other-screen" } }), false);
});

test("Web aceita binding ACTIVE equivalente quando connectedDeviceId ainda não foi persistido", () => {
  const screen = {
    id:"YAvBMn9ufEMSCrQpgstC",
    clientId:"eCd1q9Dq1SMr9D5FlKN8",
    connectedDeviceId:"",
    capabilities:{
      deviceId:"web-device",
      platform:"WEB",
      playlistItemNavigation:true,
      templatesV2:true,
      templatesV2DynamicPhase1:true,
    },
    playerBinding:{
      status:"ACTIVE",
      clientId:"eCd1q9Dq1SMr9D5FlKN8",
      screenId:"YAvBMn9ufEMSCrQpgstC",
      deviceId:"web-device",
    },
  };

  assert.equal(supportsDynamicTemplatesV2(screen), true);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, playerBinding:{ ...screen.playerBinding, status:"REVOKED" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, playerBinding:{ ...screen.playerBinding, screenId:"other" } }), false);
  assert.equal(supportsDynamicTemplatesV2({ ...screen, playerBinding:{ ...screen.playerBinding, deviceId:"other" } }), false);
});

test("editor recebe os bindings ACTIVE antes de validar a publicação dinâmica", () => {
  const screens = [
    {
      id:"YAvBMn9ufEMSCrQpgstC",
      connectedAuthUid:"web-auth",
      capabilities:{ deviceId:"web-device", platform:"WEB", templatesV2DynamicPhase1:true },
    },
    {
      id:"wKJY9pGe2U4p2QtehHTW",
      connectedAuthUid:"android-auth",
      connectedDeviceId:"android-device",
      templatesV2TestMode:true,
      capabilities:{
        deviceId:"android-device",
        platform:"ANDROID",
        packageName:"br.com.parksolutions.totempark.player.rcsecurelink",
        versionCode:61,
        playlistItemNavigation:true,
        templatesV2:true,
        templatesV2DynamicPhase1:true,
      },
    },
  ];
  const bindings = [
    { id:"web-auth", status:"ACTIVE", clientId:"eCd1q9Dq1SMr9D5FlKN8", screenId:"YAvBMn9ufEMSCrQpgstC", deviceId:"web-device" },
    { id:"android-auth", status:"ACTIVE", clientId:"eCd1q9Dq1SMr9D5FlKN8", screenId:"wKJY9pGe2U4p2QtehHTW", deviceId:"android-device" },
  ];

  const prepared = playlistCapability.attachActivePlayerBindings?.(screens, bindings, "eCd1q9Dq1SMr9D5FlKN8");
  const result = getDynamicPlaylistCapability([{ templateType:"news-editorial-dynamic" }], prepared || []);

  assert.deepEqual(prepared?.map((screen) => screen.playerBinding?.id), ["web-auth", "android-auth"]);
  assert.equal(result.allowed, true);
});

test("bloqueia playlist dinâmica atribuída a qualquer tela incompatível", () => {
  const result = getDynamicPlaylistCapability([{ templateType: "market-premium" }], [{ id: "ok", connectedDeviceId:"web-a", capabilities: { deviceId:"web-a", platform:"WEB", templatesV2DynamicPhase1: true } }, { id: "v55", versionCode: 55 }]);
  assert.equal(result.allowed, false);
  assert.deepEqual(result.blockedScreens.map((screen) => screen.id), ["v55"]);
});

test("playlist sem tipos dinâmicos preserva compatibilidade atual", () => {
  assert.equal(getDynamicPlaylistCapability([{ templateType: "news-editorial" }], [{ id: "v51", versionCode: 51 }]).allowed, true);
});

test("conteúdo consolidado novo exige capacidade mas documento legado do mesmo tipo não",()=>{
  const screen={id:"v55",versionCode:55};
  assert.equal(getDynamicPlaylistCapability([{templateType:"smart-lobby"}], [screen]).allowed,true);
  const result=getDynamicPlaylistCapability([{templateType:"smart-lobby",published:{dynamicTemplate:true}}],[screen]);
  assert.equal(result.allowed,false);
  assert.equal(result.required,true);
});

test("revalidação é atômica para atualização de playlist atribuída",()=>{
  const result=getDynamicPlaylistCapability([{templateType:"digital-menu",dynamicTemplate:true}],[{id:"web",connectedDeviceId:"web-a",capabilities:{deviceId:"web-a",platform:"WEB",templatesV2DynamicPhase1:true}},{id:"old",versionCode:51}]);
  assert.deepEqual(result.blockedScreens.map((screen)=>screen.id),["old"]);
});

test("preparação da VERT aceita Notícias V2 com Kimura Vertical desvinculada", () => {
  const kimura = {
    id:"ynIitaJi90zqc6oYBAea",
    name:"Kimura Vertical",
    playlistId:"BIGurrS1ADhyufcCpNhy",
    capabilities:{
      deviceId:"dda55495-f05a-4f90-9a04-7e26b01b38d9",
      platform:"ANDROID",
      packageName:"br.com.parksolutions.totempark",
      versionCode:70,
      playlistItemNavigation:true,
      templatesV2:true,
      templatesV2DynamicPhase1:true,
    },
  };

  const result = getDynamicPlaylistPreparation([{ templateType:"news-editorial-dynamic" }], [kimura]);

  assert.equal(result.allowed, true);
  assert.equal(result.required, true);
  assert.deepEqual(result.warningScreens.map((screen) => screen.id), ["ynIitaJi90zqc6oYBAea"]);
  assert.equal(supportsDynamicTemplatesV2(kimura), false, "reprodução continua protegida sem binding ACTIVE");
});

test("preparação distingue Player offline compatível de Player incompatível", () => {
  const compatibleOffline = {
    id:"offline-v70",
    clientId:"client-a",
    status:"offline",
    connectedDeviceId:"device-v70",
    capabilities:{ deviceId:"device-v70",platform:"ANDROID",packageName:"br.com.parksolutions.totempark",versionCode:70,playlistItemNavigation:true,templatesV2:true,templatesV2DynamicPhase1:true },
    playerBinding:{ id:"auth-v70",status:"ACTIVE",clientId:"client-a",screenId:"offline-v70",deviceId:"device-v70" },
  };
  const incompatible = { id:"old-player", clientId:"client-a", versionCode:55 };

  const result = getDynamicPlaylistPreparation([{ templateType:"news-editorial-dynamic" }], [compatibleOffline, incompatible]);

  assert.equal(result.allowed, true);
  assert.deepEqual(result.warningScreens.map((screen) => screen.id), ["old-player"]);
  assert.equal(supportsDynamicTemplatesV2(compatibleOffline), true, "estado offline não invalida identidade e capacidades comprovadas");
});

test("preparação compartilhada aceita telas mistas sem enfraquecer binding revogado", () => {
  const compatible = { id:"web",connectedDeviceId:"web-device",capabilities:{deviceId:"web-device",platform:"WEB",templatesV2DynamicPhase1:true} };
  const revoked = { id:"revoked",clientId:"client-a",connectedDeviceId:"revoked-device",capabilities:{deviceId:"revoked-device",platform:"ANDROID",packageName:"br.com.parksolutions.totempark",versionCode:70,playlistItemNavigation:true,templatesV2:true,templatesV2DynamicPhase1:true},playerBinding:{status:"REVOKED",clientId:"client-a",screenId:"revoked",deviceId:"revoked-device"} };

  const result = getDynamicPlaylistPreparation([{ templateType:"market-premium" }], [compatible, revoked]);

  assert.equal(result.allowed, true);
  assert.deepEqual(result.warningScreens.map((screen) => screen.id), ["revoked"]);
  assert.equal(supportsDynamicTemplatesV2(revoked), false);
});

test("preparação sem telas ou sem conteúdo dinâmico não cria aviso falso", () => {
  assert.deepEqual(getDynamicPlaylistPreparation([{ templateType:"news-editorial-dynamic" }], []), { allowed:true, required:true, warningScreens:[] });
  assert.deepEqual(getDynamicPlaylistPreparation([{ templateType:"news-editorial" }], [{ id:"old",versionCode:51 }]), { allowed:true, required:false, warningScreens:[] });
});

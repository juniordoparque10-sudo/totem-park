import fs from "node:fs/promises";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";

import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteField,
  serverTimestamp,
} from "firebase/firestore";

import {
  buildWebBasicTelemetry,
} from "../src/web-basic-telemetry.js";

import {
  reportedAppVersion,
} from "../src/telemetry-card-data.js";

import domain from "../functions/basic-history/domain.js";

let env;

const projectId = "demo-totem-web-basic";
const screenPath = "clients/client-web/screens/screen-web";

const identity = {
  clientId: "client-web",
  screenId: "screen-web",
  deviceId: "device-web",
};

before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("EMULATOR_REQUIRED");
  }

  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await fs.readFile("firestore.rules", "utf8"),
    },
  });

  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();

    await setDoc(doc(db, "clients/client-web"), {
      uid: "owner-web",
      accountStatus: "active",
    });

    await setDoc(doc(db, screenPath), {
      clientId: "client-web",
      name: "WEB BASIC LAB",
      connectedDeviceId: "device-web",
      status: "online",
    });

    await setDoc(doc(db, "playerDeviceBindings/player-web"), {
      ...identity,
      uid: "player-web",
      status: "ACTIVE",
    });

    await setDoc(doc(db, "playerDeviceBindings/revoked-web"), {
      ...identity,
      uid: "revoked-web",
      status: "REVOKED",
    });
  });
});

after(async () => {
  await env?.cleanup();
});

function payload(overrides = {}) {
  return {
    connectedDeviceId: "device-web",
    activeDeviceId: deleteField(),
    status: "online",
    lastConnection: "LAB",
    lastSeenAt: serverTimestamp(),
    telemetryUpdatedAt: serverTimestamp(),
    telemetry: buildWebBasicTelemetry({
      ...identity,
      sessionId: "session-web",
      startedAt: new Date().toISOString(),
      heartbeatAt: serverTimestamp(),
      activeType: "VIDEO",
      ...overrides,
    }),
  };
}

test("01 - Web BASIC autenticado grava Schema 5", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  await assertSucceeds(
    updateDoc(doc(db, screenPath), payload())
  );
});

test("02 - timestamp real e reconhecido pelo coletor BASIC", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  const snap = await getDoc(doc(db, screenPath));
  const screen = { ...snap.data(), id: snap.id };

  assert.equal(
    typeof screen.telemetry.session.lastHeartbeatAt.toMillis,
    "function"
  );

  const result = domain.classifyBasicObservation(screen);

  assert.equal(result.state, "ONLINE");
  assert.equal(reportedAppVersion(screen), "Versão Web");
});

test("03 - usuario nao autenticado nao grava heartbeat BASIC", async () => {
  const db = env.unauthenticatedContext().firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), payload({
      activeType: "IMAGE",
    }))
  );
});

test("04 - usuario sem vinculo nao grava heartbeat BASIC", async () => {
  const db = env.authenticatedContext("unbound-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), payload())
  );
});

test("05 - vinculo revogado nao grava heartbeat BASIC", async () => {
  const db = env.authenticatedContext("revoked-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), payload())
  );
});

test("06 - identidade de outro dispositivo e rejeitada", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), payload({
      deviceId: "wrong-device",
    }))
  );
});

test("07 - identidade de outro cliente e rejeitada", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), payload({
      clientId: "wrong-client",
    }))
  );
});

test("08 - capacidades WEB continuam autorizadas", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  await assertSucceeds(
    updateDoc(doc(db, screenPath), {
      capabilities: {
        platform: "WEB",
        deviceId: "device-web",
        playlistItemNavigation: true,
        templatesV2: true,
        templatesV2DynamicPhase1: true,
      },
    })
  );
});

test("09 - atividade antiga nao pode ser sobrescrita pelo BASIC", async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();

    await updateDoc(doc(db, screenPath), {
      telemetry: {
        schemaVersion: 4,
        activity: {
          schemaVersion: 1,
          events: [{ id: "historical-event" }],
        },
      },
    });
  });

  const db = env.authenticatedContext("player-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), payload())
  );

  const snap = await getDoc(doc(db, screenPath));

  assert.equal(
    snap.data().telemetry.activity.events[0].id,
    "historical-event"
  );
});

function combinedPayload(overrides = {}) {
  return {
    ...payload(),
    nowPlayingTitle: "Video LAB",
    nowPlayingType: "Video",
    nowPlayingIndex: 2,
    nowPlayingTotal: 3,
    currentPlaylistId: "playlist-lab",
    lastMediaUpdateAt: new Date(Date.now() - 5000),
    ...overrides,
  };
}

test("10 - Web BASIC permite gravacao consolidada com vinculo correto", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), screenPath), {
      telemetry: deleteField(),
      connectedDeviceId: "device-web",
    });
  });

  const db = env.authenticatedContext("player-web").firestore();

  await assertSucceeds(
    updateDoc(doc(db, screenPath), combinedPayload())
  );

  const snapshot = await getDoc(doc(db, screenPath));

  assert.equal(snapshot.data().nowPlayingIndex, 2);
  assert.equal(snapshot.data().nowPlayingTotal, 3);
});

test("11 - gravacao consolidada rejeita usuario sem vinculo", async () => {
  const db = env.authenticatedContext("unbound-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), combinedPayload())
  );
});

test("12 - gravacao consolidada rejeita vinculo revogado", async () => {
  const db = env.authenticatedContext("revoked-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), combinedPayload())
  );
});

test("13 - gravacao consolidada rejeita usuario anonimo sem autenticacao", async () => {
  const db = env.unauthenticatedContext().firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), combinedPayload())
  );
});

test("14 - gravacao consolidada rejeita outro dispositivo ativo", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), screenPath), {
      connectedDeviceId: "other-device",
    });
  });

  try {
    const db = env.authenticatedContext("player-web").firestore();

    await assertFails(
      updateDoc(doc(db, screenPath), combinedPayload())
    );
  } finally {
    await env.withSecurityRulesDisabled(async context => {
      await updateDoc(doc(context.firestore(), screenPath), {
        connectedDeviceId: "device-web",
      });
    });
  }
});

test("15 - gravacao consolidada rejeita alteracao de comando remoto", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), combinedPayload({
      remoteCommand: { type: "blackout" },
    }))
  );
});

test("16 - gravacao consolidada rejeita indice invalido", async () => {
  const db = env.authenticatedContext("player-web").firestore();

  await assertFails(
    updateDoc(doc(db, screenPath), combinedPayload({
      nowPlayingIndex: 4,
      nowPlayingTotal: 3,
    }))
  );
});

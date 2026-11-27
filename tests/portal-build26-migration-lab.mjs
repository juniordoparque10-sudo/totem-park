import fs from "node:fs";

import {
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";

import {
  doc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "firebase/firestore";

if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18089") {
  throw new Error("EMULADOR ISOLADO OBRIGATORIO");
}

const env = await initializeTestEnvironment({
  projectId: "demo-totem-build26-rules",
  firestore: {
    host: "127.0.0.1",
    port: 18089,
    rules: fs.readFileSync(process.env.BUILD26_RULES_FILE, "utf8")
  }
});

const clientId = "lab-client";
const screenId = "lab-screen";
const deviceId = "lab-device";
const uid = "lab-player";

const path = `clients/${clientId}/screens/${screenId}`;

const now = new Date().toISOString();

const identity = { clientId, screenId, deviceId };

const basic = {
  schemaVersion: 5,
  profile: "BASIC",
  identity,
  installation: {
    installationId: "lab-installation",
    installationEpoch: 1,
    packageName: "br.com.parksolutions.totempark.player.basicv5",
    versionCode: 22,
    versionName: "5.0.0-totempark-build26-assisted-setup-visual-candidate",
    buildId: "totempark-build26",
    buildTimestamp: "2026-11-25T19:11:30.9840239Z"
  },
  session: {
    ...identity,
    sessionId: "lab-session",
    startedAt: now,
    lastHeartbeatAt: now,
    sequence: 1
  },
  connection: {
    state: "ONLINE",
    changedAt: now
  },
  playback: {
    state: "PLAYING",
    activeType: "PLAYLIST",
    activeId: "lab-playlist",
    activeName: "Playlist LAB",
    itemId: "lab-item",
    updatedAt: now
  }
};

const legacy = {
  schemaVersion: 4,
  session: {
    ...identity,
    sessionId: "old-session",
    lastHeartbeatAt: "2026-11-06T00:00:00.000Z"
  }
};

async function seed({ activity = false, activeDevice = deviceId } = {}) {
  await env.withSecurityRulesDisabled(async context => {

    const db = context.firestore();

    await setDoc(doc(db, `clients/${clientId}`), {
      uid: "lab-owner",
      email: "owner@example.test",
      status: "Ativo",
      accountStatus: "active"
    });

    await setDoc(doc(db, `playerDeviceBindings/${uid}`), {
      uid,
      ...identity,
      status: "ACTIVE"
    });

    await setDoc(doc(db, path), {
      name: "Tela existente",
      connectedAuthUid: uid,
      connectedDeviceId: deviceId,
      activeDeviceId: activeDevice,
      status: "online",
      telemetry: {
        ...legacy,
        ...(activity ? {
          activity: {
            schemaVersion: 1,
            events: [
              {
                screenId,
                type: "PLAYBACK_START",
                atMs: Date.now()
              }
            ]
          }
        } : {})
      }
    });
  });
}

async function attempt(name, action) {
  try {
    await action();
    console.log(`${name}: PERMITIDO`);
  } catch (error) {
    if (error.code !== "permission-denied") throw error;
    console.log(`${name}: NEGADO`);
  }
}

const db = env.authenticatedContext(uid).firestore();

const screen = doc(db, path);

function heartbeat(telemetry) {
  return {
    connectedDeviceId: deviceId,
    activeDeviceId: deviceId,
    status: "online",
    lastConnection: new Date().toLocaleString("pt-BR"),
    lastSeenAt: serverTimestamp(),
    telemetry,
    telemetryUpdatedAt: serverTimestamp()
  };
}

try {
  await env.clearFirestore();

  await seed();

  await attempt(
    "01 - Heartbeat realista sem historico antigo",
    () => updateDoc(screen, heartbeat(basic))
  );

  await seed({ activity: true });

  await attempt(
    "02 - Heartbeat substituindo historico antigo",
    () => updateDoc(screen, heartbeat(basic))
  );

  await seed({ activity: true });

  await attempt(
    "03 - Heartbeat preservando historico antigo",
    () => updateDoc(screen, heartbeat({
      ...basic,
      activity: {
        schemaVersion: 1,
        events: []
      }
    }))
  );

  await seed({ activity: true });

  await attempt(
    "04 - Migracao por campos sem remover historico",
    () => updateDoc(screen, {
      "telemetry.schemaVersion": 5,
      "telemetry.profile": "BASIC",
      "telemetry.identity": basic.identity,
      "telemetry.installation": basic.installation,
      "telemetry.session": basic.session,
      "telemetry.connection": basic.connection,
      "telemetry.playback": basic.playback,
      lastSeenAt: serverTimestamp(),
      telemetryUpdatedAt: serverTimestamp()
    })
  );

  console.log("\n=== DIAGNOSTICO DE MIGRACAO CONCLUIDO ===");

} finally {
  await env.cleanup();
}
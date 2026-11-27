import assert from "node:assert/strict";
import fs from "node:fs";

import {
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  Timestamp
} from "firebase/firestore";

const projectId = "demo-totem-build26-rules";

if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18089") {
  throw new Error("EMULADOR ISOLADO OBRIGATORIO");
}

const env = await initializeTestEnvironment({
  projectId,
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

const legacy = {
  schemaVersion: 4,
  session: {
    clientId,
    screenId,
    deviceId
  }
};

const basic = {
  schemaVersion: 5,
  profile: "BASIC",
  identity: {
    clientId,
    screenId,
    deviceId
  },
  installation: {
    packageName: "br.com.parksolutions.totempark.player.basicv5",
    versionCode: 22,
    versionName: "5.0.0-totempark-build26-assisted-setup-visual-candidate"
  },
  session: {
    lastHeartbeatAt: Timestamp.now()
  }
};

async function seed() {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();

    await setDoc(doc(db, `clients/${clientId}`), {
      uid: "lab-client-owner",
      email: "owner@example.test",
      status: "Ativo",
      accountStatus: "active"
    });

    await setDoc(doc(db, path), {
      name: "Tela existente",
      connectedAuthUid: uid,
      connectedDeviceId: deviceId,
      activeDeviceId: deviceId,
      status: "offline",
      telemetry: legacy
    });

    await setDoc(doc(db, `playerDeviceBindings/${uid}`), {
      uid,
      clientId,
      screenId,
      deviceId,
      status: "ACTIVE"
    });
  });
}

const results = [];

async function test(name, expected, action) {
  let actual;

  try {
    await action();
    actual = "PERMITIDO";
  } catch (error) {
    if (error.code !== "permission-denied") throw error;
    actual = "NEGADO";
  }

  const matched = actual === expected;

  results.push(matched);

  console.log(
    `${matched ? "OK" : "DIVERGENTE"} | ${name} | ${actual}`
  );
}

try {
  await env.clearFirestore();
  await seed();

  const player = env.authenticatedContext(uid).firestore();

  const outsider = env.authenticatedContext(
    "lab-unbound-player"
  ).firestore();

  const screen = doc(player, path);

  await test(
    "01 - Presenca online",
    "PERMITIDO",
    () => updateDoc(screen, {
      status: "online",
      lastSeenAt: Timestamp.now()
    })
  );

  await test(
    "02 - Telemetria legada",
    "PERMITIDO",
    () => updateDoc(screen, {
      telemetry: {
        ...legacy,
        sequence: 1
      },
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await test(
    "03 - Telemetria BASIC Build26", "PERMITIDO",
    () => updateDoc(screen, {
      telemetry: basic,
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await test(
    "04 - Capacidade Android BASIC", "PERMITIDO",
    () => updateDoc(screen, {
      capabilities: {
        deviceId,
        platform: "ANDROID",
        packageName: "br.com.parksolutions.totempark.player.basicv5",
        versionCode: 22,
        playlistItemNavigation: true,
        templatesV2: true,
        templatesV2DynamicPhase1: true
      }
    })
  );

  await test(
    "05 - Capacidade Android legada autorizada",
    "PERMITIDO",
    () => updateDoc(screen, {
      capabilities: {
        deviceId,
        platform: "ANDROID",
        packageName: "br.com.parksolutions.totempark.player.rcsecurelink",
        versionCode: 70,
        playlistItemNavigation: true,
        templatesV2: true,
        templatesV2DynamicPhase1: true
      }
    })
  );

  await test(
    "06 - Telemetria de usuario sem vinculo",
    "NEGADO",
    () => updateDoc(doc(outsider, path), {
      telemetry: basic,
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await test(
    "07 - Telemetria com identidade divergente",
    "NEGADO",
    () => updateDoc(screen, {
      telemetry: {
        ...legacy,
        session: {
          ...legacy.session,
          deviceId: "wrong-device"
        }
      },
      telemetryUpdatedAt: Timestamp.now()
    })
  );


  await test(
    "08 - BASIC com deviceId divergente",
    "NEGADO",
    () => updateDoc(screen, {
      telemetry: {
        ...basic,
        identity: {
          ...basic.identity,
          deviceId: "wrong-device"
        }
      },
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await test(
    "09 - BASIC com screenId divergente",
    "NEGADO",
    () => updateDoc(screen, {
      telemetry: {
        ...basic,
        identity: {
          ...basic.identity,
          screenId: "wrong-screen"
        }
      },
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await test(
    "10 - BASIC com clientId divergente",
    "NEGADO",
    () => updateDoc(screen, {
      telemetry: {
        ...basic,
        identity: {
          ...basic.identity,
          clientId: "wrong-client"
        }
      },
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await test(
    "11 - BASIC com versao de capacidade nao autorizada",
    "NEGADO",
    () => updateDoc(screen, {
      capabilities: {
        deviceId,
        platform: "ANDROID",
        packageName: "br.com.parksolutions.totempark.player.basicv5",
        versionCode: 999,
        playlistItemNavigation: true,
        templatesV2: true,
        templatesV2DynamicPhase1: true
      }
    })
  );

  await test(
    "12 - BASIC nao pode alterar nome da tela junto com telemetria",
    "NEGADO",
    () => updateDoc(screen, {
      telemetry: basic,
      telemetryUpdatedAt: Timestamp.now(),
      name: "Alteracao indevida"
    })
  );

  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(
      doc(context.firestore(), `playerDeviceBindings/${uid}`),
      { status: "REVOKED" }
    );
  });

  await test(
    "13 - BASIC com vinculo revogado",
    "NEGADO",
    () => updateDoc(screen, {
      telemetry: basic,
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(
      doc(context.firestore(), `playerDeviceBindings/${uid}`),
      { status: "ACTIVE" }
    );
  });

  await test(
    "14 - BASIC volta a transmitir com vinculo ativo",
    "PERMITIDO",
    () => updateDoc(screen, {
      telemetry: basic,
      telemetryUpdatedAt: Timestamp.now()
    })
  );

  const final = (await getDoc(screen)).data();

  console.log("\n=== ESTADO FINAL DA TELA ===");
  console.log("Status:", final.status);
  console.log("Schema:", final.telemetry.schemaVersion);
  console.log("Pacote:", final.capabilities?.packageName);

  const passed = results.filter(Boolean).length;

  console.log(`\nRESULTADO: ${passed}/${results.length} COMPORTAMENTOS CONFIRMADOS`);

  assert.equal(passed, results.length);

} finally {
  await env.cleanup();
}
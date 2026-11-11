function confirmationError(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

export function reconcileMediaLibrary(items = [], confirmedItem) {
  if (!confirmedItem?.id) return items;
  const index = items.findIndex((item) => item.id === confirmedItem.id);
  if (index < 0) return [...items, confirmedItem];
  const next = [...items];
  next[index] = confirmedItem;
  return next;
}

export async function commitMediaUpload({
  createDocument,
  readDocumentFromServer,
  reconcile,
  payload,
}) {
  const documentRef = await createDocument(payload);
  let snapshot;

  try {
    snapshot = await readDocumentFromServer(documentRef);
  } catch (cause) {
    throw confirmationError(
      "media/confirmation-failed",
      "A mídia foi enviada, mas não foi possível confirmar sua persistência. Verifique a conexão e tente atualizar a biblioteca.",
      cause
    );
  }

  if (!snapshot?.exists?.()) {
    throw confirmationError(
      "media/not-confirmed",
      "A mídia foi enviada, mas o registro não ficou disponível na biblioteca. Nenhum sucesso foi confirmado."
    );
  }

  const confirmedItem = {
    id: snapshot.id || documentRef.id,
    ...snapshot.data(),
  };
  reconcile(confirmedItem);
  return confirmedItem;
}

export function createMediaUploadCommitter() {
  let inFlight = null;

  return {
    commit(options) {
      if (inFlight) return inFlight;
      inFlight = commitMediaUpload(options).finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}

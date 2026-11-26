import { getDocs } from "firebase/firestore";

export function readPortalCollectionOnce(
  reference,
  onNext,
  onError = (error) => console.warn(
    "Falha na consulta administrativa:",
    error
  )
) {
  let active = true;

  getDocs(reference).then(
    (snapshot) => {
      if (active) onNext(snapshot);
    },
    (error) => {
      if (active) onError(error);
    }
  );

  return () => {
    active = false;
  };
}
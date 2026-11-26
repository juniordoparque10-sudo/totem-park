import { onSnapshot } from "firebase/firestore";
import { createPortalMonitoring } from "./portal-monitoring.js";

export function subscribeWhileVisible(
  reference,
  onNext,
  onError = () => {}
) {
  const monitoring = createPortalMonitoring({
    subscribe({ isCurrent }) {
      return onSnapshot(
        reference,
        (snapshot) => {
          if (isCurrent()) onNext(snapshot);
        },
        (error) => {
          if (isCurrent()) onError(error);
        }
      );
    },
    onError,
  });

  return () => monitoring.dispose();
}
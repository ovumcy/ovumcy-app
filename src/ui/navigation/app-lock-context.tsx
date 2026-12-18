import { createContext, useContext } from "react";
import { Modal, type ModalProps } from "react-native";

export const AppLockedContext = createContext(false);

export function useAppLocked(): boolean {
  return useContext(AppLockedContext);
}

// Every in-app modal goes through this: a native modal draws above the lock
// screen, so while the app is locked it is hidden and comes back on unlock.
export function LockAwareModal({ visible, ...props }: ModalProps) {
  const locked = useAppLocked();
  return <Modal {...props} visible={visible === true && !locked} />;
}

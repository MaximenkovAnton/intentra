import { useUnsavedWork } from "../../pwa/unsavedWork"

export const useModalLayer = (open: boolean): void => {
  useUnsavedWork(open)
}

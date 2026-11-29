// Public surface of the Connect Shortcuts feature (ADR 0005, ADR 0006). Server-only data
// loading is imported from ./queries directly by the page, so client code never pulls it in.
export { KeysPanel } from "./keys-panel";
export { SetupSteps } from "./setup-steps";
export { StickersPanel } from "./stickers-panel";
export { StickerSteps } from "./sticker-steps";
export { TapResult } from "./tap-result";
export type {
  AccessKey,
  ItemChoice,
  ShortcutsPageData,
  Sticker,
} from "./queries";

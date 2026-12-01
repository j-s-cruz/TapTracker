// Public surface of @taptracker/shared. Apps import from here, never from internal paths.
export { dayCounter, formatDay } from "./prediction/calendar-day";
export { predictRestock } from "./prediction/restock";
export type { RestockInput, RestockPrediction } from "./prediction/restock";
export { isRunningLow } from "./prediction/running-low";
export { getPredictionStatus } from "./prediction/status";
export type {
  PredictionStatus,
  PredictionStatusInput,
  Runout,
} from "./prediction/status";
export {
  TAG_ID_LENGTH,
  generateTagId,
  isTagId,
  parseTagUrl,
  tagUrl,
} from "./tags/tag-id";
export type { RandomBytes } from "./tags/tag-id";

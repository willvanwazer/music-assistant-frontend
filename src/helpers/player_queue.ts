import { resolveExternalQueuePlayerId } from "@/helpers/external_queue";
import { store } from "@/plugins/store";

export const isPlayerQueueControlDisabled = function (): boolean {
  // a Spotify session has no queue, and still has upcoming items to open
  if (resolveExternalQueuePlayerId(store.activePlayer, store.activePlayerQueue))
    return false;
  return (
    !store.activePlayerQueue ||
    !store.activePlayerId ||
    (store.showFullscreenPlayer && !store.curQueueItem && !store.showQueueItems)
  );
};

export const togglePlayerQueue = function (): void {
  if (store.showFullscreenPlayer && store.showQueueItems) {
    store.showQueueItems = false;
    return;
  }
  store.showQueueItems = true;
  store.showFullscreenPlayer = true;
};

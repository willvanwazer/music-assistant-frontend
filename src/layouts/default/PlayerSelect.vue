<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-200"
      leave-to-class="opacity-0"
    >
      <button
        v-if="store.showPlayersMenu"
        type="button"
        :class="[
          'modal-backdrop player-select-backdrop fixed inset-x-0 top-0 z-[997]',
          popoutFromFullscreen
            ? 'player-select-fullscreen-backdrop'
            : store.mobileLayout
              ? 'player-select-mobile-offset'
              : 'player-select-desktop-offset',
        ]"
        :aria-label="$t('close')"
        @click="setMenuOpen(false)"
      ></button>
    </Transition>
  </Teleport>

  <Popover :open="store.showPlayersMenu" @update:open="setMenuOpen">
    <PopoverAnchor :reference="popoutAnchor" />
    <!-- reka-ui generates the panel id and only mounts the panel while it is
         open, so the buttons that open it announce it with
         aria-haspopup/aria-expanded rather than aria-controls. It also names the
         panel after a PopoverTrigger, which this popout has no use for, so the
         panel carries its own label. -->
    <PopoverContent
      data-player-panel
      data-testid="player-select-sheet"
      :aria-label="$t('players')"
      side="top"
      :align="popoutFromFullscreen ? 'center' : 'end'"
      :side-offset="PLAYER_BAR_POPOUT_GAP"
      :collision-padding="PLAYER_BAR_POPOUT_COLLISION_PADDING"
      :class="[
        'player-bar-popout player-select-popover flex flex-col gap-0 overflow-hidden rounded-[20px] p-0 shadow-[0_32px_80px_-16px_rgba(20,20,50,0.28)] dark:shadow-[0_32px_80px_-12px_rgba(0,0,0,0.75)]',
        popoutFromFullscreen && 'player-select-popover-fullscreen',
        store.mobileLayout
          ? 'w-[calc(100vw-2*var(--player-bar-popout-inset-x)-var(--device-inset-left)-var(--device-inset-right))]'
          : 'w-[440px] max-w-[calc(100vw-2*var(--player-bar-popout-inset-x)-var(--device-inset-left)-var(--device-inset-right))]',
      ]"
      @keydown="handleSheetKeydown"
      @close-auto-focus="preventAutoFocus"
      @open-auto-focus="preventOnScreenKeyboardOnOpen"
      @interact-outside="handleSheetInteractOutside"
    >
      <PanelDragHandle @dismiss="setMenuOpen(false)" />
      <div
        data-panel-drag-region
        class="flex items-start justify-between gap-3 px-5 pt-1 pb-3"
      >
        <div class="min-w-0">
          <!-- line height just clears the serif's descenders, which the
               truncation would otherwise clip -->
          <h2 class="ma-display truncate text-[30px] leading-[1.15]">
            {{ $t("players") }}
          </h2>
          <p
            v-if="orderedPlayers.length > 0"
            class="player-select-count text-subtle-foreground mt-1 truncate text-[13px] tabular-nums"
          >
            <template v-if="playingPlayerCount > 0">
              {{ playingPlayerCount }} {{ $t("state.playing") }} ·
            </template>
            {{
              $t("settings.players_total", orderedPlayers.length, {
                named: { count: orderedPlayers.length },
              })
            }}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground hover:text-foreground -mr-1.5 shrink-0"
              :aria-label="$t('tooltip.more_options')"
            >
              <EllipsisVertical class="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="z-[100001] min-w-[280px]">
            <DropdownMenuLabel>
              {{ $t("player_select.display_options") }}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              :model-value="showSelectedPlayerFirst"
              @select.prevent
              @update:model-value="
                setBooleanPreference(
                  PLAYER_SELECT_PREFERENCES.showSelectedPlayerFirst,
                  $event,
                )
              "
            >
              {{ $t("player_select.show_selected_player_first") }}
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              :model-value="showActivePlayersFirst"
              @select.prevent
              @update:model-value="
                setBooleanPreference(
                  PLAYER_SELECT_PREFERENCES.showActivePlayersFirst,
                  $event,
                )
              "
            >
              {{ $t("player_select.show_active_players_first") }}
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              :model-value="showGroupMemberNames"
              @select.prevent
              @update:model-value="
                setBooleanPreference(
                  PLAYER_SELECT_PREFERENCES.showGroupMemberNames,
                  $event,
                )
              "
            >
              {{ $t("player_select.show_grouped_players") }}
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              :model-value="showVolumeForActivePlayersOnly"
              @select.prevent
              @update:model-value="
                setBooleanPreference(
                  PLAYER_SELECT_PREFERENCES.showVolumeForActivePlayersOnly,
                  $event,
                )
              "
            >
              {{ $t("player_select.active_player_volume_only") }}
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p class="sr-only">{{ $t("tooltip.select_player") }}</p>
      </div>

      <div
        ref="playerList"
        class="player-volume-scroller min-h-0 flex-1 overflow-y-auto pb-6"
      >
        <!-- outranks the selected player badge on the cards scrolling underneath -->
        <div
          v-if="showSearch"
          class="bg-popover sticky top-0 z-20 px-3.5 pt-1 pb-1"
        >
          <SearchInput
            v-model="playerSearchQuery"
            class="bg-secondary dark:bg-secondary rounded-[10px] border-transparent shadow-none"
            :placeholder="$t('search')"
            clearable
          />
        </div>

        <div class="space-y-2 px-3.5 pt-3">
          <p
            v-if="filteredPlayers.length === 0"
            class="text-muted-foreground px-3 py-8 text-center text-[13px]"
          >
            {{ playerSearchQuery ? $t("no_content_filter") : $t("no_content") }}
          </p>
          <PlayerCard
            v-for="player in filteredPlayers"
            :id="player.player_id"
            :key="player.player_id"
            :data-player-id="player.player_id"
            :player="player"
            :show-volume-control="showVolumeControl(player)"
            :show-menu-button="true"
            :show-child-volumes="expandedVolumePlayerIds.has(player.player_id)"
            :show-member-controls="
              expandedMemberPlayerIds.has(player.player_id)
            "
            :show-group-controls="true"
            :show-disabled-group-control="true"
            :show-group-member-names="showGroupMemberNames"
            group-member-layout="subtitle-list"
            :stack-media-details="true"
            :allow-power-control="true"
            :group-control-expanded="
              expandedMemberPlayerIds.has(player.player_id)
            "
            :group-controls-id="getGroupControlsId(player.player_id)"
            :show-selected-indicator="true"
            @click="selectPlayer"
            @toggle-child-volumes="toggleChildVolumes"
            @toggle-member-controls="toggleMemberControls"
          />
        </div>
      </div>
    </PopoverContent>
  </Popover>
</template>

<script setup lang="ts">
import PanelDragHandle from "@/components/PanelDragHandle.vue";
import PlayerCard from "@/components/PlayerCard.vue";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { SearchInput } from "@/components/ui/search-input";
import { useOrderedPlayers } from "@/composables/useOrderedPlayers";
import { useUserPreferences } from "@/composables/userPreferences";
import { preventOnScreenKeyboardOnOpen } from "@/helpers/dialog_focus";
import {
  PLAYER_BAR_POPOUT_COLLISION_PADDING,
  PLAYER_BAR_POPOUT_GAP,
  fullscreenPlayerSelectAnchor,
  playerBarEndAnchor,
} from "@/helpers/player_bar";
import { selectPlayingPlayerAtLaunch } from "@/helpers/launch_player";
import {
  isBuiltinPlayer,
  isPlayerActive,
  isSelectablePlayer,
} from "@/helpers/players";
import { api } from "@/plugins/api";
import {
  PlaybackState,
  PlayerType,
  type Player,
} from "@/plugins/api/interfaces";
import { eventbus } from "@/plugins/eventbus";
import { store } from "@/plugins/store";
import { webPlayer } from "@/plugins/web_player";
import { EllipsisVertical } from "@lucide/vue";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";

const SEARCH_PLAYER_THRESHOLD = 10;
// Stored instead of a built-in player id: those are unique per browser/app
// session, so they are meaningless on the next visit or on another device.
const BUILTIN_PLAYER_PREFERENCE = "<builtinplayer>";
const PLAYER_SELECT_PREFERENCES = {
  showVolumeForActivePlayersOnly: "playerSelect.showVolumeForActivePlayersOnly",
  showSelectedPlayerFirst: "playerSelect.showSelectedPlayerFirst",
  showActivePlayersFirst: "playerSelect.showActivePlayersFirst",
  showGroupMemberNames: "playerSelect.showGroupMemberNames",
} as const;

const playerSearchQuery = ref("");
const expandedVolumePlayerIds = reactive(new Set<string>());
const expandedMemberPlayerIds = reactive(new Set<string>());
const playerList = ref<HTMLElement>();
const { getPreference, setPreference } = useUserPreferences();
const showVolumeForActivePlayersOnly = getPreference<boolean>(
  PLAYER_SELECT_PREFERENCES.showVolumeForActivePlayersOnly,
  true,
);
const showSelectedPlayerFirst = getPreference<boolean>(
  PLAYER_SELECT_PREFERENCES.showSelectedPlayerFirst,
  true,
);
const showActivePlayersFirst = getPreference<boolean>(
  PLAYER_SELECT_PREFERENCES.showActivePlayersFirst,
  true,
);
const showGroupMemberNames = getPreference<boolean>(
  PLAYER_SELECT_PREFERENCES.showGroupMemberNames,
  true,
);
let menuTrigger: HTMLElement | null = null;
let lastInteractionWasKeyboard = false;
let restoreFocusOnClose = false;
let autoSelectedPlayerId: string | undefined;
// Opening on the player that is playing is decided once, when the app opens;
// after that the selection is the user's and a player starting up leaves it be.
let launchSelectionPending = true;
// The automatic pick made because it was playing when the app opened.
let playingPlayerAtLaunchId: string | undefined;

// PlayerSelect is the only surface that lists needs_setup players (a click here
// launches the setup flow, see selectPlayer) and capture-only audio inputs
// (informational rows, so the device stays discoverable).
const orderedPlayers = useOrderedPlayers({
  allowNeedsSetup: true,
  allowSources: true,
  selectedPlayerFirst: showSelectedPlayerFirst,
  activePlayersFirst: showActivePlayersFirst,
  includePausedAsActive: true,
});

const showSearch = computed(
  () => orderedPlayers.value.length > SEARCH_PLAYER_THRESHOLD,
);

const playingPlayerCount = computed(
  () =>
    orderedPlayers.value.filter(
      (player) => player.playback_state === PlaybackState.PLAYING,
    ).length,
);

// the fullscreen player covers the player bar, so the panel pops out of the
// player select button in there and stays on top of it
const popoutFromFullscreen = computed(() => store.showFullscreenPlayer);

const popoutAnchor = computed(() =>
  popoutFromFullscreen.value
    ? fullscreenPlayerSelectAnchor
    : playerBarEndAnchor,
);

const filteredPlayers = computed(() => {
  if (!showSearch.value) return orderedPlayers.value;
  const query = playerSearchQuery.value.trim().toLocaleLowerCase();
  if (!query) return orderedPlayers.value;
  return orderedPlayers.value.filter((player) =>
    player.name.toLocaleLowerCase().includes(query),
  );
});

watch(
  () => store.showPlayersMenu,
  (isOpen) => {
    if (isOpen) {
      restoreFocusOnClose = lastInteractionWasKeyboard;
      const activeElement = document.activeElement;
      menuTrigger =
        activeElement instanceof HTMLElement && activeElement !== document.body
          ? activeElement
          : null;
      void scrollSelectedPlayerIntoView();
      return;
    }
    resetPanelState();
    nextTick(() => {
      const focusTarget = menuTrigger?.isConnected
        ? menuTrigger
        : document.getElementById("player-select-button");
      if (restoreFocusOnClose) {
        focusTarget?.focus();
      } else {
        focusTarget?.blur();
      }
      menuTrigger = null;
    });
  },
);

watch(showSelectedPlayerFirst, (showFirst) => {
  if (!showFirst && store.showPlayersMenu) {
    void scrollSelectedPlayerIntoView();
  }
});

watch(showSearch, (isVisible) => {
  if (!isVisible) playerSearchQuery.value = "";
});

watch(
  () => store.activePlayerId,
  (playerId) => {
    if (!playerId) return;
    // only a deliberate choice is remembered: persisting the automatic pick
    // would overwrite the player the user actually selected earlier
    if (playerId === autoSelectedPlayerId) return;
    autoSelectedPlayerId = undefined;
    rememberPlayer(playerId);
  },
);

watch(
  () => api.players,
  () => checkDefaultPlayer(),
  { deep: true },
);

watch([() => webPlayer.player_id, () => store.companionPlayerId], () => {
  checkDefaultPlayer();
  preferBuiltinPlayer();
});

onMounted(() => {
  document.addEventListener("keydown", markKeyboardInteraction, true);
  document.addEventListener("pointerdown", markPointerInteraction, true);
  checkDefaultPlayer();
  if (store.showPlayersMenu) void scrollSelectedPlayerIntoView();
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", markKeyboardInteraction, true);
  document.removeEventListener("pointerdown", markPointerInteraction, true);
});

function setMenuOpen(isOpen: boolean) {
  store.showPlayersMenu = isOpen;
}

function handleSheetKeydown(event: KeyboardEvent) {
  event.stopPropagation();
  if (event.key === "Escape") setMenuOpen(false);
}

function handleSheetInteractOutside(event: Event) {
  const originalEvent = (event as CustomEvent<{ originalEvent?: Event }>).detail
    ?.originalEvent;
  const target = originalEvent?.target;
  if (
    store.dialogActive ||
    (target instanceof Element &&
      target.closest(
        "#player-select-button, [data-slot='dropdown-menu-content']",
      ))
  ) {
    event.preventDefault();
  }
}

function preventAutoFocus(event: Event) {
  event.preventDefault();
}

function setBooleanPreference(
  key: (typeof PLAYER_SELECT_PREFERENCES)[keyof typeof PLAYER_SELECT_PREFERENCES],
  value: boolean | "indeterminate",
) {
  if (typeof value === "boolean") void setPreference(key, value);
}

function markKeyboardInteraction() {
  lastInteractionWasKeyboard = true;
}

function markPointerInteraction() {
  lastInteractionWasKeyboard = false;
}

function selectPlayer(player: Player) {
  if (player.needs_setup) {
    // a player that still needs setup can't be selected; launch its setup flow instead
    eventbus.emit("setupFlowDialog", {
      kind: "player",
      playerId: player.player_id,
      onFlowEnded: (finished) => {
        if (finished && player.type !== PlayerType.SOURCE) {
          activatePlayer(player.player_id);
        }
      },
    });
    store.showPlayersMenu = false;
    return;
  }
  // an audio input can't be a playback target; its row is informational
  if (player.type === PlayerType.SOURCE) return;
  activatePlayer(player.player_id);
  store.showPlayersMenu = false;
}

function activatePlayer(playerId: string) {
  // remember it here as well: picking the player that was already selected
  // automatically leaves store.activePlayerId untouched
  autoSelectedPlayerId = undefined;
  rememberPlayer(playerId);
  store.activePlayerId = playerId;
}

function showVolumeControl(player: Player) {
  return !showVolumeForActivePlayersOnly.value || isPlayerActive(player);
}

function toggleChildVolumes(player: Player) {
  const playerId = player.player_id;
  expandedMemberPlayerIds.delete(playerId);
  toggleExpandedPlayer(expandedVolumePlayerIds, playerId);
}

function toggleMemberControls(player: Player) {
  const playerId = player.player_id;
  expandedVolumePlayerIds.delete(playerId);
  toggleExpandedPlayer(expandedMemberPlayerIds, playerId);
}

function toggleExpandedPlayer(playerIds: Set<string>, playerId: string) {
  if (playerIds.has(playerId)) {
    playerIds.delete(playerId);
  } else {
    playerIds.add(playerId);
  }
}

function getGroupControlsId(playerId: string) {
  return `player-select-group-${encodeURIComponent(playerId)}`;
}

function resetPanelState() {
  playerSearchQuery.value = "";
  expandedVolumePlayerIds.clear();
  expandedMemberPlayerIds.clear();
}

function checkDefaultPlayer() {
  if (store.activePlayer) {
    // a player selected by anything else (the url, the user) settles it
    launchSelectionPending = false;
    return;
  }
  playingPlayerAtLaunchId = selectPlayingPlayerOnce();
  const defaultPlayerId = playingPlayerAtLaunchId ?? selectDefaultPlayer();
  if (!defaultPlayerId) return;
  autoSelectedPlayerId = defaultPlayerId;
  store.activePlayerId = defaultPlayerId;
  // a built-in player id remembered before the placeholder existed only
  // resolves in the browser session that created it: store the placeholder
  if (getPreference<string>("activePlayerId").value === defaultPlayerId) {
    rememberPlayer(defaultPlayerId);
  }
}

/**
 * Hand an automatically picked player over to the built-in player of this
 * device, which only registers a moment after the app has started.
 */
function preferBuiltinPlayer() {
  if (store.activePlayerId !== autoSelectedPlayerId) return;
  if (getPreference<string>("activePlayerId").value) return;
  // the app opened on this player for what it plays, not for want of a better one
  if (store.activePlayerId === playingPlayerAtLaunchId) return;
  const builtinPlayerId = selectBuiltinPlayer();
  if (!builtinPlayerId) return;
  autoSelectedPlayerId = builtinPlayerId;
  store.activePlayerId = builtinPlayerId;
}

function rememberPlayer(playerId: string) {
  const player = api.players[playerId];
  if (!player) return;
  const rememberedPlayer = isBuiltinPlayer(player)
    ? BUILTIN_PLAYER_PREFERENCE
    : playerId;
  if (getPreference<string>("activePlayerId").value === rememberedPlayer)
    return;
  void setPreference("activePlayerId", rememberedPlayer);
}

/**
 * The player to open the app on because it is playing while the remembered one
 * is not. Answers once, the first time the player list is known: the players
 * are loaded as a whole before this component mounts, so later calls (a player
 * update, a late built-in player) never move the selection to a playing player.
 */
function selectPlayingPlayerOnce() {
  if (!launchSelectionPending) return;
  if (!Object.keys(api.players).length) return;
  launchSelectionPending = false;
  const lastPlayerId = getPreference<string>("activePlayerId").value;
  const rememberedPlayerId =
    lastPlayerId === BUILTIN_PLAYER_PREFERENCE
      ? selectBuiltinPlayer()
      : lastPlayerId;
  return selectPlayingPlayerAtLaunch(
    rememberedPlayerId ? api.players[rememberedPlayerId] : undefined,
    orderedPlayers.value.filter((player) =>
      isSelectablePlayerId(player.player_id),
    ),
  );
}

function selectDefaultPlayer() {
  const lastPlayerId = getPreference<string>("activePlayerId").value;
  // both a remembered built-in player and a remembered player that is not known
  // (yet) register a moment after startup, so leave the selection empty until
  // they show up instead of settling for another player
  if (lastPlayerId === BUILTIN_PLAYER_PREFERENCE) return selectBuiltinPlayer();
  if (lastPlayerId) {
    if (!(lastPlayerId in api.players)) return;
    if (isSelectablePlayerId(lastPlayerId)) return lastPlayerId;
  }
  const builtinPlayerId = selectBuiltinPlayer();
  if (builtinPlayerId) return builtinPlayerId;
  const selectablePlayers = orderedPlayers.value.filter((player) =>
    isSelectablePlayerId(player.player_id),
  );
  return (selectablePlayers.find(isPlayerActive) ?? selectablePlayers[0])
    ?.player_id;
}

function selectBuiltinPlayer() {
  if (isSelectablePlayerId(webPlayer.player_id)) {
    return webPlayer.player_id;
  }
  if (isSelectablePlayerId(store.companionPlayerId)) {
    return store.companionPlayerId;
  }
}

function isSelectablePlayerId(playerId: string | null | undefined) {
  return !!playerId && isSelectablePlayer(api.players[playerId]);
}

async function scrollSelectedPlayerIntoView() {
  if (showSelectedPlayerFirst.value || !store.showPlayersMenu) {
    return;
  }

  await nextTick();
  const activePlayerId = store.activePlayerId;
  if (!activePlayerId) return;

  const activePlayerElement = Array.from(
    playerList.value?.querySelectorAll<HTMLElement>("[data-player-id]") ?? [],
  ).find((element) => element.dataset.playerId === activePlayerId);
  activePlayerElement?.scrollIntoView?.({ block: "nearest" });
}
</script>

<style>
.player-select-desktop-offset {
  bottom: var(--bottom-bars-height) !important;
}

.player-select-mobile-offset {
  bottom: var(--mobile-navigation-height) !important;
}

/* the paired class outweighs the equally-!important z-index utility the popover
   component carries */
.player-bar-popout.player-select-popover {
  z-index: 998 !important;
}

/* the fullscreen player is a dialog at z-index 9000, so both the panel and its
   backdrop have to clear it; each rule pairs up its class to outweigh the
   utility it overrides */
.player-select-backdrop.player-select-fullscreen-backdrop {
  bottom: 0 !important;
  z-index: 9001 !important;
}

.player-bar-popout.player-select-popover.player-select-popover-fullscreen {
  z-index: 9002 !important;
}

/* the fullscreen player covers the mobile player bar, so this popout has no
   floating bar to stay clear of */
:root[data-player-bar-overlay]
  .player-bar-popout.player-select-popover-fullscreen {
  padding-bottom: 0 !important;
}
</style>

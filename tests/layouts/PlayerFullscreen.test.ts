import { EMPTY_COLOR_PALETTE } from "@/helpers/utils";
import PlayerFullscreen from "@/layouts/default/PlayerOSD/PlayerFullscreen.vue";
import type { MusicAssistantApi } from "@/plugins/api";
import {
  MediaType,
  PlaybackState,
  type PlayerMedia,
} from "@/plugins/api/interfaces";
import { flushPromises, shallowMount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

// Only the fields the lyrics clock and its gate read are mocked; the elapsed
// time resolver reaches the queue through the player's active_source, so both
// the api and the store are seeded.
vi.mock("@/plugins/api", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  const api = reactive({
    queues: {},
    queueElapsedTime: {},
    // the menu's ai dj entry derives availability from the provider list
    providers: {},
    subscribe: vi.fn(() => vi.fn()),
    getTrackLyrics: vi.fn<MusicAssistantApi["getTrackLyrics"]>(),
    getPlayerLyrics: vi.fn<MusicAssistantApi["getPlayerLyrics"]>(),
    getSpotifySessionQueue:
      vi.fn<MusicAssistantApi["getSpotifySessionQueue"]>(),
    playerCommandSeek: vi.fn<MusicAssistantApi["playerCommandSeek"]>(),
    playMedia: vi.fn<MusicAssistantApi["playMedia"]>(),
  });
  return { api, default: api };
});

vi.mock("@/plugins/store", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  return {
    store: reactive({
      activePlayer: undefined,
      activePlayerQueue: undefined,
      curQueueItem: undefined,
      showFullscreenPlayer: false,
      showPlayersMenu: false,
      showQueueItems: false,
    }),
  };
});

vi.mock("@/composables/useServerTime", () => ({
  // Date.now() is intentional here: the highlight test advances fake wall time.
  serverNow: () => Date.now() / 1000,
}));

// The queue list and the waveform are unrelated to the lyrics clock and pull in
// their own scrolling/loading machinery.
vi.mock("@/layouts/default/PlayerOSD/useFullscreenQueue", async () => {
  const { computed, ref: vueRef } =
    await vi.importActual<typeof import("vue")>("vue");
  const { store } = await import("@/plugins/store");
  const api = (await import("@/plugins/api")).default;
  return {
    useFullscreenQueue: () => ({
      queueScrollRef: vueRef(null),
      virtualRows: computed(() => {
        const item = store.curQueueItem;
        if (!item) return [];
        return [
          {
            index: 0,
            vItem: { start: 0 },
            state: "playing",
            item,
            divider: null,
          },
        ];
      }),
      totalItems: computed(() => (store.curQueueItem ? 1 : 0)),
      upNextCount: computed(() => 0),
      queueEnded: computed(() => false),
      totalSize: computed(() => 0),
      measureRow: vi.fn(),
      playerActive: computed(() => false),
      hoveredMarqueeSync: vueRef(undefined),
      requestBadgeColor: computed(() => ""),
      boostBadgeColor: computed(() => ""),
      queueTitleFontSize: computed(() => "1em"),
      queueSubtitleFontSize: computed(() => "1em"),
      openQueueItemMenu: vi.fn(),
      chapterClicked: vi.fn((_item: unknown, chapter: { start: number }) => {
        const player = (store as unknown as TestStore).activePlayer;
        if (player) {
          api.playerCommandSeek(player.player_id, chapter.start);
        }
      }),
      startItemDrag: vi.fn(),
      draggingIndex: vueRef(undefined),
      isDragging: vueRef(false),
      draggedItem: vueRef(undefined),
      ghostY: vueRef(0),
      rowOffset: () => 0,
    }),
  };
});

vi.mock("@/composables/useActiveTrackWaveform", async () => {
  const { ref: vueRef } = await vi.importActual<typeof import("vue")>("vue");
  return {
    useActiveTrackWaveform: () => ({ waveformBins: vueRef(undefined) }),
  };
});

vi.mock("@/plugins/vuetify", async () => {
  const { ref: vueRef } = await vi.importActual<typeof import("vue")>("vue");
  return {
    default: {
      display: { height: vueRef(900), mdAndUp: vueRef(true) },
      theme: { current: vueRef({ dark: true }) },
    },
  };
});

vi.mock("vuetify", async () => {
  const { ref: vueRef } = await vi.importActual<typeof import("vue")>("vue");
  return {
    useDisplay: () => ({ name: vueRef("lg"), mdAndUp: vueRef(true) }),
  };
});

vi.mock("@/plugins/router", () => ({ default: { push: vi.fn() } }));

vi.mock("@/plugins/i18n", () => ({ $t: (key: string) => key }));

// the overflow menu is handed to the app-wide context menu over the event bus,
// which is where a test can read the entries it was built with
vi.mock("@/plugins/eventbus", () => ({
  eventbus: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));

const NOW = 1_700_000_000;
const QUEUE_ID = "q1";

interface Chapter {
  position: number;
  name: string;
  start: number;
  end: number | null;
}

interface TestStore {
  activePlayer?: {
    player_id: string;
    active_source?: string;
    name?: string;
    group_members?: string[];
    source_list?: unknown[];
    sound_mode_list?: unknown[];
    playback_state?: PlaybackState;
    current_media?: {
      media_type?: MediaType;
      title?: string | null;
      artist?: string | null;
      album?: string | null;
      duration?: number | null;
      elapsed_time?: number | null;
      elapsed_time_last_updated?: number | null;
      queue_item_id?: string | null;
      custom_data?: Record<string, unknown> | null;
    };
  };
  activePlayerQueue?: {
    queue_id: string;
    state: PlaybackState;
    active: boolean;
  };
  curQueueItem?: {
    queue_item_id?: string;
    name?: string;
    media_item?: {
      media_type: MediaType;
      metadata?: { chapters?: Chapter[] };
    };
  };
  showFullscreenPlayer: boolean;
  showPlayersMenu: boolean;
  showQueueItems: boolean;
}

interface TestApi {
  queues: Record<
    string,
    { queue_id: string; state: PlaybackState; active: boolean }
  >;
  queueElapsedTime: Record<
    string,
    { elapsed_time?: number; elapsed_time_last_updated?: number }
  >;
}

// Records scheduled callbacks instead of running them, so a test can see how
// many frames the component's lyrics clock has pending.
let pendingFrames: Map<number, FrameRequestCallback>;
let nextRafId: number;
let wrapper: VueWrapper | undefined;

/** Put a playing queue on the active player, the way the store reports one. */
async function seedPlayingQueue(): Promise<void> {
  const { store } = await import("@/plugins/store");
  const api = (await import("@/plugins/api")).default;
  const testStore = store as unknown as TestStore;
  const testApi = api as unknown as TestApi;

  testApi.queues[QUEUE_ID] = {
    queue_id: QUEUE_ID,
    state: PlaybackState.PLAYING,
    active: true,
  };
  testApi.queueElapsedTime[QUEUE_ID] = {
    elapsed_time: 10,
    elapsed_time_last_updated: NOW,
  };
  testStore.activePlayer = {
    player_id: "p1",
    active_source: QUEUE_ID,
    group_members: [],
    playback_state: PlaybackState.PLAYING,
    current_media: {
      media_type: MediaType.AUDIOBOOK,
      queue_item_id: "item-1",
    },
  };
  testStore.curQueueItem = {
    queue_item_id: "item-1",
    media_item: {
      media_type: MediaType.AUDIOBOOK,
      metadata: {
        chapters: [
          { position: 1, name: "First", start: 0, end: 60 },
          { position: 2, name: "Second", start: 60, end: 120 },
        ],
      },
    },
  };
  testStore.activePlayerQueue = {
    queue_id: QUEUE_ID,
    state: PlaybackState.PLAYING,
    active: true,
  };
}

beforeEach(() => {
  pendingFrames = new Map();
  nextRafId = 0;
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((callback: FrameRequestCallback) => {
      const id = ++nextRafId;
      pendingFrames.set(id, callback);
      return id;
    }),
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((id: number) => {
      pendingFrames.delete(id);
    }),
  );
});

afterEach(async () => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();

  const { store } = await import("@/plugins/store");
  const api = (await import("@/plugins/api")).default;
  const testStore = store as unknown as TestStore;
  const testApi = api as unknown as TestApi;
  testStore.activePlayer = undefined;
  testStore.activePlayerQueue = undefined;
  testStore.showFullscreenPlayer = false;
  testStore.showPlayersMenu = false;
  testStore.showQueueItems = false;
  testStore.curQueueItem = undefined;
  testApi.queues = {};
  testApi.queueElapsedTime = {};
});

describe("PlayerFullscreen chapter queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function mountChapterQueue(): Promise<VueWrapper> {
    await seedPlayingQueue();
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.showFullscreenPlayer = true;
    testStore.showQueueItems = true;
    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
      global: {
        mocks: { $vuetify: { display: { height: 900, mdAndUp: true } } },
        stubs: {
          "v-dialog": { template: "<div><slot /></div>" },
          "v-card": { template: "<div><slot /></div>" },
        },
      },
    });
    await nextTick();
    return wrapper;
  }

  it("highlights the active chapter and moves at the next boundary", async () => {
    const fullscreen = await mountChapterQueue();
    const chapters = fullscreen.findAll(".queue-chapter");
    expect(chapters).toHaveLength(2);
    expect(chapters[0].classes()).toContain("queue-chapter--active");
    expect(chapters[0].attributes("aria-current")).toBe("true");
    expect(chapters[1].attributes("aria-current")).toBeUndefined();

    await vi.advanceTimersByTimeAsync(51_000);
    await nextTick();
    expect(fullscreen.findAll(".queue-chapter")[1].classes()).toContain(
      "queue-chapter--active",
    );
    expect(
      fullscreen.findAll(".queue-chapter")[0].attributes("aria-current"),
    ).toBeUndefined();
  });

  it("seeks to a chapter start without reloading the media", async () => {
    const fullscreen = await mountChapterQueue();
    const api = (await import("@/plugins/api")).default as unknown as {
      playerCommandSeek: ReturnType<typeof vi.fn>;
      playMedia: ReturnType<typeof vi.fn>;
    };
    api.playerCommandSeek.mockClear();
    api.playMedia.mockClear();

    await fullscreen.findAll(".queue-chapter")[1].trigger("click");

    expect(api.playerCommandSeek).toHaveBeenCalledWith("p1", 60);
    expect(api.playMedia).not.toHaveBeenCalled();
  });
});

describe("PlayerFullscreen lyrics clock", () => {
  it("only runs while the lyrics panel is on screen", async () => {
    await seedPlayingQueue();
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;

    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
    });
    await nextTick();

    // The component stays mounted while the dialog is closed.
    expect(pendingFrames.size).toBe(0);

    testStore.showFullscreenPlayer = true;
    await nextTick();
    // Open, but showing the queue rather than the lyrics.
    expect(pendingFrames.size).toBe(0);

    // The lyrics toggle lives on a header button inside the dialog, which a
    // shallow mount does not render, so the panel is opened through the binding
    // that button drives.
    const vm = wrapper.vm as unknown as { showLyrics: boolean };
    vm.showLyrics = true;
    await nextTick();
    expect(pendingFrames.size).toBe(1);

    testStore.showFullscreenPlayer = false;
    await nextTick();
    expect(pendingFrames.size).toBe(0);
  });
});

describe("PlayerFullscreen external source lyrics", () => {
  const SOURCE_ID = "spotify_connect--abc://audio_source/main";
  type Lyrics = [string | null, string | null];

  beforeEach(async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getPlayerLyrics).mockReset();
    vi.mocked(api.getTrackLyrics).mockReset();
  });

  /** Put Spotify Connect on the active player, playing the given track. */
  async function seedExternalTrack(trackUri: string): Promise<void> {
    const { store } = await import("@/plugins/store");
    (store as unknown as TestStore).activePlayer = {
      player_id: "p1",
      name: "Kitchen",
      group_members: [],
      active_source: SOURCE_ID,
      source_list: [{ id: SOURCE_ID, name: "Spotify Connect" }],
      playback_state: PlaybackState.PLAYING,
      current_media: {
        media_type: MediaType.AUDIO_SOURCE,
        title: "Song",
        artist: "Artist",
        elapsed_time: 10,
        elapsed_time_last_updated: NOW,
        custom_data: { track_uri: trackUri },
      },
    };
  }

  async function mountOpenPlayer(): Promise<VueWrapper> {
    const { store } = await import("@/plugins/store");
    (store as unknown as TestStore).showFullscreenPlayer = true;
    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
      global: {
        mocks: { $vuetify: { display: { height: 900, mdAndUp: true } } },
        stubs: {
          "v-dialog": { template: "<div><slot /></div>" },
          "v-card": { template: "<div><slot /></div>" },
          // the lyrics button rides in the toolbar's append slot
          "v-toolbar": { template: "<div><slot name='append' /></div>" },
        },
      },
    });
    await flushPromises();
    return wrapper;
  }

  /** What the header's lyrics button is told to show. */
  function lyricsState(fullscreen: VueWrapper): string {
    return fullscreen
      .getComponent({ name: "PlayerFullscreenHeaderControls" })
      .props("lyricsState");
  }

  /** A lookup that answers when the test says so. */
  function deferredLyrics() {
    let resolve!: (lyrics: Lyrics) => void;
    const promise = new Promise<Lyrics>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it("asks the player for the lyrics of the track its source plays", async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getPlayerLyrics).mockResolvedValue([null, "[00:10.00]Line"]);
    await seedExternalTrack("spotify:track:1");

    const fullscreen = await mountOpenPlayer();

    expect(api.getPlayerLyrics).toHaveBeenCalledExactlyOnceWith("p1");
    expect(api.getTrackLyrics).not.toHaveBeenCalled();
    expect(lyricsState(fullscreen)).toBe("available");
  });

  it("shows the lyrics panel without a queue to sit next to", async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getPlayerLyrics).mockResolvedValue([null, "[00:10.00]Line"]);
    await seedExternalTrack("spotify:track:1");
    const fullscreen = await mountOpenPlayer();

    (fullscreen.vm as unknown as { showLyrics: boolean }).showLyrics = true;
    await nextTick();

    const viewer = fullscreen.getComponent({ name: "LyricsViewer" });
    expect(viewer.props("lrcLyrics")).toBe("[00:10.00]Line");
    // there is no media item to name the song by
    expect(viewer.props("title")).toBe("Song");
    expect(viewer.props("artist")).toBe("Artist");
    // and the clock runs off the player, there being no queue
    expect(pendingFrames.size).toBe(1);
  });

  it("marks a track nothing was found for as having no lyrics", async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getPlayerLyrics).mockResolvedValue([null, null]);
    await seedExternalTrack("spotify:track:1");

    const fullscreen = await mountOpenPlayer();

    expect(lyricsState(fullscreen)).toBe("unavailable-song");
  });

  it("offers no lyrics for a source that names no track", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    await seedExternalTrack("spotify:track:1");
    // a source that reports nothing shows under its own name
    (store as unknown as TestStore).activePlayer!.current_media = {
      media_type: MediaType.AUDIO_SOURCE,
      title: "Spotify Connect",
      artist: null,
    };

    const fullscreen = await mountOpenPlayer();

    expect(api.getPlayerLyrics).not.toHaveBeenCalled();
    expect(lyricsState(fullscreen)).toBe("none");
  });

  // an older server rejects the command it does not know
  it("drops the lyrics button when the lookup fails", async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getPlayerLyrics).mockRejectedValue(new Error("unknown"));
    await seedExternalTrack("spotify:track:1");

    const fullscreen = await mountOpenPlayer();

    expect(lyricsState(fullscreen)).toBe("none");
  });

  it("looks the next track up and ignores a late answer for the previous one", async () => {
    const api = (await import("@/plugins/api")).default;
    const first = deferredLyrics();
    const second = deferredLyrics();
    vi.mocked(api.getPlayerLyrics)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await seedExternalTrack("spotify:track:1");
    const fullscreen = await mountOpenPlayer();
    expect(lyricsState(fullscreen)).toBe("loading");

    await seedExternalTrack("spotify:track:2");
    await flushPromises();
    expect(api.getPlayerLyrics).toHaveBeenCalledTimes(2);

    second.resolve(["Lyrics of the second track", null]);
    await flushPromises();
    expect(lyricsState(fullscreen)).toBe("available");

    // the first track had none, which must not wipe those of the second
    first.resolve([null, null]);
    await flushPromises();
    expect(lyricsState(fullscreen)).toBe("available");
  });

  it("does not look the same track up again as it plays on", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    vi.mocked(api.getPlayerLyrics).mockResolvedValue(["Lyrics", null]);
    await seedExternalTrack("spotify:track:1");
    await mountOpenPlayer();

    // a position update replaces the media the player reports
    await seedExternalTrack("spotify:track:1");
    (store as unknown as TestStore).activePlayer!.current_media!.elapsed_time =
      20;
    await flushPromises();

    expect(api.getPlayerLyrics).toHaveBeenCalledTimes(1);
  });

  it("leaves a queue's track to its queue item", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    vi.mocked(api.getTrackLyrics).mockResolvedValue(["Lyrics", null]);
    await seedExternalTrack("spotify:track:1");
    (store as unknown as TestStore).curQueueItem = {
      media_item: { media_type: MediaType.TRACK, metadata: {} },
    };

    const fullscreen = await mountOpenPlayer();

    expect(api.getTrackLyrics).toHaveBeenCalledTimes(1);
    expect(api.getPlayerLyrics).not.toHaveBeenCalled();
    expect(lyricsState(fullscreen)).toBe("available");
  });
});

describe("PlayerFullscreen external source queue", () => {
  const SPOTIFY = "spotify";

  beforeEach(async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getSpotifySessionQueue).mockReset();
    vi.mocked(api.getPlayerLyrics).mockReset();
    vi.mocked(api.getPlayerLyrics).mockResolvedValue([null, "[00:10.00]Line"]);
  });

  /** Put a session of the given source on the active player, on the given track. */
  async function seedSession(
    trackUri: string,
    sourceId = SPOTIFY,
  ): Promise<void> {
    const { store } = await import("@/plugins/store");
    (store as unknown as TestStore).activePlayer = {
      player_id: "p1",
      name: "Kitchen",
      group_members: [],
      active_source: sourceId,
      source_list: [{ id: sourceId, name: "Source" }],
      playback_state: PlaybackState.PLAYING,
      current_media: {
        media_type: MediaType.TRACK,
        title: "Song",
        artist: "Artist",
        elapsed_time: 10,
        elapsed_time_last_updated: NOW,
        custom_data: { track_uri: trackUri },
      },
    };
  }

  /** An item the session has lined up. */
  function queued(title: string): PlayerMedia {
    return {
      uri: `spotify:track:${title}`,
      media_type: MediaType.TRACK,
      title,
      artist: "Artist",
      album: "Album",
      image_url: null,
      palette: null,
      duration: 200,
      source_id: null,
      elapsed_time: null,
      elapsed_time_last_updated: null,
      queue_item_id: null,
    };
  }

  async function mountOpenPlayer(showQueueItems = true): Promise<VueWrapper> {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.showFullscreenPlayer = true;
    testStore.showQueueItems = showQueueItems;
    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
      global: {
        mocks: { $vuetify: { display: { height: 900, mdAndUp: true } } },
        stubs: {
          "v-dialog": { template: "<div><slot /></div>" },
          "v-card": { template: "<div><slot /></div>" },
        },
      },
    });
    await flushPromises();
    return wrapper;
  }

  /** The titles of the rows the panel shows, the now-playing one first. */
  function rowTitles(fullscreen: VueWrapper): (string | null)[] {
    return fullscreen
      .findAllComponents({ name: "ExternalQueueItem" })
      .map((row) => (row.props("media") as PlayerMedia).title);
  }

  /** A lookup that answers when the test says so. */
  function deferredQueue() {
    let resolve!: (items: PlayerMedia[]) => void;
    const promise = new Promise<PlayerMedia[]>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it("lists the playing track and what the session has lined up", async () => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getSpotifySessionQueue).mockResolvedValue([
      queued("Second"),
      queued("Third"),
    ]);
    await seedSession("spotify:track:1");

    const fullscreen = await mountOpenPlayer();

    expect(api.getSpotifySessionQueue).toHaveBeenCalledExactlyOnceWith("p1");
    expect(rowTitles(fullscreen)).toEqual(["Song", "Second", "Third"]);
    const rows = fullscreen.findAllComponents({ name: "ExternalQueueItem" });
    expect(rows.map((row) => row.props("playing"))).toEqual([
      true,
      false,
      false,
    ]);
    expect(
      fullscreen.findAll(".queue-divider__label").map((label) => label.text()),
    ).toEqual(["now_playing", "up_next"]);
    expect(fullscreen.get(".queue-divider__count").text()).toBe("2");
    // the list is not Music Assistant's to reorder or jump around in
    expect(fullscreen.findComponent({ name: "QueueListItem" }).exists()).toBe(
      false,
    );
  });

  it("asks only once the queue panel is opened, and again each time it is", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    vi.mocked(api.getSpotifySessionQueue).mockResolvedValue([queued("Second")]);
    await seedSession("spotify:track:1");

    const fullscreen = await mountOpenPlayer(false);
    expect(api.getSpotifySessionQueue).not.toHaveBeenCalled();
    expect(rowTitles(fullscreen)).toEqual([]);

    testStore.showQueueItems = true;
    await flushPromises();
    expect(api.getSpotifySessionQueue).toHaveBeenCalledTimes(1);
    expect(rowTitles(fullscreen)).toEqual(["Song", "Second"]);

    // closing the player leaves the panel set to show for the next time
    testStore.showFullscreenPlayer = false;
    await flushPromises();
    expect(api.getSpotifySessionQueue).toHaveBeenCalledTimes(1);

    testStore.showFullscreenPlayer = true;
    await flushPromises();
    expect(api.getSpotifySessionQueue).toHaveBeenCalledTimes(2);
  });

  it("asks again as the session moves on to another track", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    vi.mocked(api.getSpotifySessionQueue)
      .mockResolvedValueOnce([queued("Second"), queued("Third")])
      .mockResolvedValueOnce([queued("Third")]);
    await seedSession("spotify:track:1");
    const fullscreen = await mountOpenPlayer();

    // a position update replaces the media the player reports
    await seedSession("spotify:track:1");
    (store as unknown as TestStore).activePlayer!.current_media!.elapsed_time =
      20;
    await flushPromises();
    expect(api.getSpotifySessionQueue).toHaveBeenCalledTimes(1);

    await seedSession("spotify:track:2");
    await flushPromises();
    expect(api.getSpotifySessionQueue).toHaveBeenCalledTimes(2);
    expect(rowTitles(fullscreen)).toEqual(["Song", "Third"]);
  });

  it("does not ask while the panel is closed, whatever the session plays", async () => {
    const api = (await import("@/plugins/api")).default;
    await seedSession("spotify:track:1");
    await mountOpenPlayer(false);

    await seedSession("spotify:track:2");
    await flushPromises();

    expect(api.getSpotifySessionQueue).not.toHaveBeenCalled();
  });

  it("ignores a late answer for the previous track", async () => {
    const api = (await import("@/plugins/api")).default;
    const first = deferredQueue();
    const second = deferredQueue();
    vi.mocked(api.getSpotifySessionQueue)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await seedSession("spotify:track:1");
    const fullscreen = await mountOpenPlayer();

    await seedSession("spotify:track:2");
    await flushPromises();
    second.resolve([queued("Third")]);
    await flushPromises();
    expect(rowTitles(fullscreen)).toEqual(["Song", "Third"]);

    // what was lined up behind the first track is no longer what is
    first.resolve([queued("Second"), queued("Third")]);
    await flushPromises();
    expect(rowTitles(fullscreen)).toEqual(["Song", "Third"]);
  });

  it("drops one player's list when another player's session takes over", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    const pending = deferredQueue();
    vi.mocked(api.getSpotifySessionQueue)
      .mockResolvedValueOnce([queued("Second")])
      .mockReturnValueOnce(pending.promise);
    await seedSession("spotify:track:1");
    const fullscreen = await mountOpenPlayer();
    expect(rowTitles(fullscreen)).toEqual(["Song", "Second"]);

    (store as unknown as TestStore).activePlayer!.player_id = "p2";
    await flushPromises();

    expect(api.getSpotifySessionQueue).toHaveBeenLastCalledWith("p2");
    expect(rowTitles(fullscreen)).toEqual(["Song"]);
    expect(fullscreen.find(".queue-skeleton").exists()).toBe(true);
  });

  it("shows placeholder rows until the first answer is in", async () => {
    const api = (await import("@/plugins/api")).default;
    const pending = deferredQueue();
    vi.mocked(api.getSpotifySessionQueue).mockReturnValue(pending.promise);
    await seedSession("spotify:track:1");

    const fullscreen = await mountOpenPlayer();

    expect(fullscreen.findAll(".queue-skeleton").length).toBeGreaterThan(0);
    expect(fullscreen.find(".queue-empty").exists()).toBe(false);
    // how many are lined up is not known yet
    expect(fullscreen.find(".queue-divider__count").exists()).toBe(false);
    // the playing track is known from the player, without waiting
    expect(rowTitles(fullscreen)).toEqual(["Song"]);

    pending.resolve([queued("Second")]);
    await flushPromises();
    expect(fullscreen.find(".queue-skeleton").exists()).toBe(false);
    expect(rowTitles(fullscreen)).toEqual(["Song", "Second"]);
  });

  it.each([
    {
      answer: "nothing lined up",
      mock: () => Promise.resolve([]),
    },
    {
      // a server without the Spotify provider rejects the command
      answer: "no answer",
      mock: () => Promise.reject(new Error("unknown")),
    },
  ])("says there is nothing to show on $answer", async ({ mock }) => {
    const api = (await import("@/plugins/api")).default;
    vi.mocked(api.getSpotifySessionQueue).mockImplementation(mock);
    await seedSession("spotify:track:1");

    const fullscreen = await mountOpenPlayer();

    expect(fullscreen.get(".queue-empty").text()).toBe("queue_empty_spotify");
    expect(fullscreen.find(".queue-skeleton").exists()).toBe(false);
    expect(rowTitles(fullscreen)).toEqual(["Song"]);
    expect(
      fullscreen.findAll(".queue-divider__label").map((label) => label.text()),
    ).toEqual(["now_playing"]);
  });

  it.each(["line-in", "airplay", "spotify_connect--abc://audio_source/main"])(
    "leaves the external source %s without a queue panel",
    async (sourceId) => {
      const api = (await import("@/plugins/api")).default;
      await seedSession("spotify:track:1", sourceId);

      const fullscreen = await mountOpenPlayer();

      expect(api.getSpotifySessionQueue).not.toHaveBeenCalled();
      expect(fullscreen.find(".np-panel").exists()).toBe(false);
    },
  );

  it("leaves a queue's own list as it is", async () => {
    const api = (await import("@/plugins/api")).default;
    await seedPlayingQueue();

    const fullscreen = await mountOpenPlayer();

    expect(api.getSpotifySessionQueue).not.toHaveBeenCalled();
    expect(
      fullscreen.findComponent({ name: "ExternalQueueItem" }).exists(),
    ).toBe(false);
    expect(
      fullscreen.findAllComponents({ name: "QueueListItem" }),
    ).toHaveLength(1);
    expect(fullscreen.find(".queue-virt").exists()).toBe(true);
  });

  it("swaps the list for the lyrics and back, one closing the other", async () => {
    const api = (await import("@/plugins/api")).default;
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    vi.mocked(api.getSpotifySessionQueue).mockResolvedValue([queued("Second")]);
    await seedSession("spotify:track:1");
    const fullscreen = await mountOpenPlayer();
    const vm = fullscreen.vm as unknown as { showLyrics: boolean };

    vm.showLyrics = true;
    await flushPromises();
    expect(testStore.showQueueItems).toBe(false);
    expect(fullscreen.findComponent({ name: "LyricsViewer" }).exists()).toBe(
      true,
    );
    expect(rowTitles(fullscreen)).toEqual([]);

    testStore.showQueueItems = true;
    await flushPromises();
    expect(vm.showLyrics).toBe(false);
    expect(fullscreen.findComponent({ name: "LyricsViewer" }).exists()).toBe(
      false,
    );
    expect(rowTitles(fullscreen)).toEqual(["Song", "Second"]);

    // closing the lyrics goes back to the list they were opened over
    vm.showLyrics = true;
    await flushPromises();
    vm.showLyrics = false;
    await flushPromises();
    expect(testStore.showQueueItems).toBe(true);
    expect(rowTitles(fullscreen)).toEqual(["Song", "Second"]);
  });
});

describe("PlayerFullscreen player select button", () => {
  async function mountFullscreenDialog(
    extraStubs: Record<string, unknown> = {},
  ): Promise<VueWrapper> {
    const { store } = await import("@/plugins/store");
    (store as unknown as TestStore).showFullscreenPlayer = true;

    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
      global: {
        mocks: { $vuetify: { display: { height: 900, mdAndUp: true } } },
        // the button lives inside the dialog, which a shallow mount leaves empty
        stubs: {
          "v-dialog": { template: "<div><slot /></div>" },
          "v-card": { template: "<div><slot /></div>" },
          ...extraStubs,
        },
      },
    });
    await nextTick();
    return wrapper;
  }

  it("opens the player list on top of the fullscreen player", async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    const fullscreen = await mountFullscreenDialog();

    await fullscreen.find("#fullscreen-player-select-button").trigger("click");

    expect(testStore.showPlayersMenu).toBe(true);
    expect(testStore.showFullscreenPlayer).toBe(true);
  });

  it("announces the player list panel it opens", async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    const fullscreen = await mountFullscreenDialog();
    const selectButton = fullscreen.get("#fullscreen-player-select-button");

    expect(selectButton.attributes("aria-haspopup")).toBe("dialog");
    expect(selectButton.attributes("aria-expanded")).toBe("false");
    // no player selected, so the label carries no trailing player name
    expect(selectButton.attributes("aria-label")).toBe("tooltip.select_player");

    testStore.showPlayersMenu = true;
    await nextTick();

    expect(selectButton.attributes("aria-expanded")).toBe("true");
  });

  it("names the selected player it opens the list from", async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.activePlayer = {
      player_id: "p1",
      name: "Kitchen",
      group_members: [],
    };
    const fullscreen = await mountFullscreenDialog();

    expect(
      fullscreen
        .get("#fullscreen-player-select-button")
        .attributes("aria-label"),
    ).toBe("tooltip.select_player: Kitchen");
  });

  // Rendered through the real Button so the variant classes actually go through
  // class-variance-authority and tailwind-merge; a stub would only echo back the
  // class prop and never show which of the two hover colours survives.
  it("keeps the label colour on hover", async () => {
    const fullscreen = await mountFullscreenDialog({ Button: false });
    const classes = fullscreen
      .get("#fullscreen-player-select-button")
      .classes();

    // the bare border width comes from the outline variant alone, so it pins
    // both halves of the merge this test reads: cva ran, and it contributed
    expect(classes).toContain("border");
    expect(classes).toContain("hover:text-[var(--text-color)]");
    // the outline variant also offers this one, and it resolves to the theme
    // foreground rather than the white forced over a dominant visualizer
    expect(classes).not.toContain("hover:text-accent-foreground");
  });
});

describe("PlayerFullscreen overflow menu", () => {
  async function openOverflowMenu(mediaType: MediaType) {
    const { store } = await import("@/plugins/store");
    const { eventbus } = await import("@/plugins/eventbus");
    const testStore = store as unknown as TestStore;
    testStore.activePlayer = {
      player_id: "p1",
      group_members: [],
      source_list: [],
      sound_mode_list: [],
    };
    // a track sends the view looking for lyrics on the way past
    testStore.curQueueItem = {
      media_item: { media_type: mediaType, metadata: {} },
    };
    testStore.showFullscreenPlayer = true;

    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
      global: {
        mocks: { $vuetify: { display: { height: 900, mdAndUp: true } } },
        stubs: {
          "v-dialog": { template: "<div><slot /></div>" },
          "v-card": { template: "<div><slot /></div>" },
          // the overflow button rides in the toolbar's append slot
          "v-toolbar": { template: "<div><slot name='append' /></div>" },
        },
      },
    });
    await nextTick();

    const emit = vi.mocked(eventbus.emit);
    emit.mockClear();
    await wrapper.get('[aria-label="tooltip.more_options"]').trigger("click");

    // the bus is typed per event, so the payload only takes a shape here
    const calls = emit.mock.calls as unknown as [
      string,
      { items: { label: string }[] },
    ][];
    const call = calls.find(([event]) => event === "contextmenu");
    if (!call) throw new Error("the overflow button opened no menu");
    return call[1].items.map((item) => item.label);
  }

  // the playback speed is a per-item setting, so it only belongs to the
  // spoken-word content that carries one
  it.each([
    { mediaType: MediaType.AUDIOBOOK, offered: true },
    { mediaType: MediaType.PODCAST_EPISODE, offered: true },
    { mediaType: MediaType.TRACK, offered: false },
  ])("offers the playback speed for $mediaType: $offered", async (testCase) => {
    const labels = await openOverflowMenu(testCase.mediaType);

    expect(labels.includes("change_playback_speed")).toBe(testCase.offered);
  });
});

describe("PlayerFullscreen source badge", () => {
  beforeEach(async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.activePlayer = undefined;
    testStore.activePlayerQueue = undefined;
    testStore.curQueueItem = undefined;
    // the queue panel replaces the details column below bp7, which is where
    // the badge and the album line live
    testStore.showQueueItems = false;
  });

  async function mountDetails(): Promise<VueWrapper> {
    const { store } = await import("@/plugins/store");
    (store as unknown as TestStore).showFullscreenPlayer = true;

    wrapper = shallowMount(PlayerFullscreen, {
      props: { colorPalette: EMPTY_COLOR_PALETTE },
      global: {
        mocks: { $vuetify: { display: { height: 900, mdAndUp: true } } },
        stubs: {
          "v-dialog": { template: "<div><slot /></div>" },
          "v-card": { template: "<div><slot /></div>" },
          // the title and album lines are the assertion targets, and a
          // default stub renders no slot content
          "v-card-title": { template: "<div class='title'><slot /></div>" },
          "v-card-subtitle": { template: "<div class='sub'><slot /></div>" },
          MarqueeText: { template: "<span><slot /></span>" },
        },
      },
    });
    await nextTick();
    return wrapper;
  }

  function albumLine(fullscreen: VueWrapper) {
    return fullscreen.findAll(".sub")[0];
  }

  it("keeps the radio station name in the album line", async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.activePlayer = {
      player_id: "p1",
      name: "Kitchen",
      group_members: [],
      current_media: {
        media_type: MediaType.RADIO,
        title: "Live track",
        artist: "Artist",
        // the server puts the station name here when there is no real album
        album: "Radio 538",
      },
    };

    const fullscreen = await mountDetails();

    expect(albumLine(fullscreen).exists()).toBe(true);
    expect(albumLine(fullscreen).text()).toContain("Radio 538");
  });

  it("leaves a real album on its line", async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.activePlayer = {
      player_id: "p1",
      name: "Kitchen",
      group_members: [],
      current_media: { title: "Song", artist: "Artist", album: "Album" },
    };

    const fullscreen = await mountDetails();

    expect(albumLine(fullscreen).text()).toContain("Album");
  });

  // this replaced the "External source active: {0}" caption, so the title has
  // to fall through to something rather than render blank
  it("falls back to the player name when an external source sends no metadata", async () => {
    const { store } = await import("@/plugins/store");
    const testStore = store as unknown as TestStore;
    testStore.activePlayer = {
      player_id: "p1",
      name: "Kitchen",
      group_members: [],
      active_source: "line-in",
      source_list: [{ id: "line-in", name: "Line In" }],
    };

    const fullscreen = await mountDetails();

    expect(fullscreen.get(".title").text()).toBe("Kitchen");
  });
});

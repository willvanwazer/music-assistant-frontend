import LyricsViewer from "@/components/LyricsViewer.vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { track } from "../fixtures/track";

vi.mock("@/plugins/i18n", () => ({ $t: (key: string) => key }));

// the first line is far enough in for the intro naming the song to show
const LRC_LYRICS = "[00:20.00]First line\n[00:25.00]Second line";

function mountViewer(props: InstanceType<typeof LyricsViewer>["$props"]) {
  return mount(LyricsViewer, {
    props: { lrcLyrics: LRC_LYRICS, position: 0, ...props },
    global: { mocks: { $t: (key: string) => key } },
  });
}

describe("LyricsViewer intro", () => {
  it("names the song by its media item", () => {
    const viewer = mountViewer({ mediaItem: track({ name: "Queue track" }) });

    expect(viewer.get(".song-title").text()).toBe("Queue track");
  });

  // a source playing outside a queue has no media item, only what it reports
  it("names the song by the given title and artist without a media item", () => {
    const viewer = mountViewer({ title: "Song", artist: "Artist" });

    expect(viewer.get(".song-title").text()).toBe("Song");
    expect(viewer.get(".artist-name").text()).toBe("Artist");
  });

  it("prefers the media item over the given title and artist", () => {
    const viewer = mountViewer({
      mediaItem: track({ name: "Queue track" }),
      title: "Song",
      artist: "Artist",
    });

    expect(viewer.get(".song-title").text()).toBe("Queue track");
  });

  it("still lays the lines out without a media item", () => {
    const viewer = mountViewer({});

    // the countdown break ahead of the first line, then the two lines
    expect(viewer.findAll(".lyrics-line")).toHaveLength(3);
  });
});

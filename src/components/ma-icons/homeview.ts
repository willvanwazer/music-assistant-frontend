import { h } from "vue";
import type { Component } from "vue";
import { makeStrokeIcon } from "./_make-icon";

/** HomeView – Apple's square home display on a hinge above its domed speaker base. */
export const HomeView: Component = makeStrokeIcon(
  "homeview",
  "0 0 24 24",
  h("path", {
    d: "M7.5 2h9A2.5 2.5 0 0 1 19 4.5v8a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 12.5v-8A2.5 2.5 0 0 1 7.5 2ZM12 15v2.5M6.5 22a5.5 4.5 0 0 1 11 0Z",
  }),
);

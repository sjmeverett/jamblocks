// each scene gets a colour by its position, used for its tab and its blocks
const palette = [
  "#e8833a",
  "#9d7bf0",
  "#3fb0a0",
  "#d9b23f",
  "#e0609a",
  "#5b98e0",
  "#8fc35a",
  "#d0715a",
];

export const sceneColor = (index: number) =>
  palette[((index % palette.length) + palette.length) % palette.length];

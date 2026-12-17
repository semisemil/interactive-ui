export const themeIds = ["fieldwork", "ledger", "paseo", "editorial", "soft", "studio", "aurora", "glass", "winxp", "win95"] as const;
export type ThemeId = typeof themeIds[number];

export const componentSizeIds = ["compact", "normal", "large"] as const;
export type ComponentSize = typeof componentSizeIds[number];

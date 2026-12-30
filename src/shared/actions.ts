/** What a button, a shortcut and a URL can do. The names are part of the URLs and of KDE's shortcuts. */
export const ACTIONS = ["capture", "previous", "next", "view", "redo"] as const;
export type Action = (typeof ACTIONS)[number];
export type PerAction<T> = Record<Action, T>;

export const perAction = <T>(of: (action: Action) => T): PerAction<T> =>
  ({ capture: of("capture"), previous: of("previous"), next: of("next"), view: of("view"), redo: of("redo") });

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Mirrors `Settings` in src-tauri/src/settings.rs. */
export interface Settings {
  scale: number;
  taskbarSize: boolean;
  reactToTyping: boolean;
  reactToClicks: boolean;
  followCursor: boolean;
  breakReminderMinutes: number;
  startWithComputer: boolean;
  checkForUpdates: boolean;
  position: [number, number] | null;
}

export type InputStatus = "starting" | "listening" | "needs-permission";
export type Link = "source" | "privacy" | "tall-order" | "deskmate" | "input-monitoring";

export const getSettings = () => invoke<Settings>("get_settings");
export const setSettings = (settings: Settings) => invoke<Settings>("set_settings", { settings });
export const onSettingsChanged = (handler: (settings: Settings) => void) =>
  listen<Settings>("settings-changed", (event) => handler(event.payload));

export const getInputStatus = () => invoke<InputStatus>("input_status");
export const onInputStatus = (handler: (status: InputStatus) => void) =>
  listen<InputStatus>("input-status", (event) => handler(event.payload));
export const requestInputAccess = () => invoke("request_input_access");

export const openLink = (link: Link) => invoke("open_link", { link });
export const openSettings = () => invoke("open_settings");

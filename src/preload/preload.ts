import { contextBridge, ipcRenderer } from "electron";
import type { Bridge } from "../shared/bridge.ts";
import type { AppState } from "../shared/state.ts";
import type { Crop, WindowFrame } from "../shared/types.ts";

const bridge: Bridge = {
  command: (command) => ipcRenderer.invoke("command", command),
  login: () => ipcRenderer.invoke("login"),
  models: () => ipcRenderer.invoke("models"),
  testModel: () => ipcRenderer.invoke("test-model"),
  state: () => ipcRenderer.invoke("state"),
  onState: (listener) => { ipcRenderer.on("state", (_event, state: AppState) => { listener(state); }); },
  image: (captureId) => ipcRenderer.invoke("image", captureId),
  sources: () => ipcRenderer.invoke("sources"),
  chooseSource: (id) => ipcRenderer.invoke("choose-source", id),
  onGrab: (listener) => { ipcRenderer.on("grab", (_event, request: number, crop: Crop, frame: WindowFrame | null) => { listener(request, crop, frame); }); },
  grabbed: (request, frame) => ipcRenderer.invoke("grabbed", request, frame),
  resized: () => ipcRenderer.invoke("resized"),
  streaming: (on) => ipcRenderer.invoke("streaming", on),
};
contextBridge.exposeInMainWorld("questglot", bridge);

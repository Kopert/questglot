import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";
import { serveFrames } from "./stream.ts";

const root = document.getElementById("root");
if (!root) throw new Error("The page has no root element");
serveFrames();
createRoot(root).render(<StrictMode><App /></StrictMode>);

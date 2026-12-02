import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { registerOfflineProtocols } from "./map/protocols";
import { registerDemProtocol } from "./map/terrain";
import { isTauri } from "./platform";
import "./styles.css";

if (isTauri) { registerOfflineProtocols(); registerDemProtocol(); }

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

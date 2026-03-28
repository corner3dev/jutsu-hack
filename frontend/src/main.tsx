import React from "react";
import ReactDOM from "react-dom/client";
import { Toaster } from "sonner";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <Toaster
      position="bottom-center"
      theme="dark"
      toastOptions={{
        style: {
          background: "#12162a",
          border: "1px solid #2a3148",
          color: "#eef2ff",
        },
      }}
    />
  </React.StrictMode>,
);

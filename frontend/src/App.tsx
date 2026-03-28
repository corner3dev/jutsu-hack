import { useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import HomePage from "@/features/lobby/HomePage";
import GamePage from "@/features/game/GamePage";
import { startMusic } from "@/lib/backgroundMusic";

export default function App() {
  useEffect(() => {
    startMusic();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/game/:id" element={<GamePage />} />
      </Routes>
    </BrowserRouter>
  );
}

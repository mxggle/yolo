import { Autonomy } from "./components/Autonomy";
import { Download } from "./components/Download";
import { Footer } from "./components/Footer";
import { Hero } from "./components/Hero";
import { Interop } from "./components/Interop";
import { Loop } from "./components/Loop";
import { Manifesto } from "./components/Manifesto";
import { Memory } from "./components/Memory";
import { Nav } from "./components/Nav";
import { Programs } from "./components/Programs";
import { Substrate } from "./components/Substrate";
import { Tools } from "./components/Tools";

export default function App() {
  return (
    <div className="relative">
      <Nav />
      <main>
        <Hero />
        <Manifesto />
        {/* The record comes before the machinery: the agent's claim only means
            something once you have seen what it reasons about. */}
        <Substrate />
        <Loop />
        <Autonomy />
        <Tools />
        <Programs />
        <Memory />
        <Interop />
        <Download />
      </main>
      <Footer />
    </div>
  );
}

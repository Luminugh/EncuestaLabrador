import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "../style.css";
import Image from "next/image";
import { Intro } from "../intro/intro";

export const metadata = { title: "Encuesta de satisfacción | Labrador Caffè" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Intro />
        <aside>
          <Image
            src="/florencia.png"
            alt=""
            fill
            sizes="(max-width: 760px) 100vw, 42vw"
            loading="eager"
            fetchPriority="high"
          />
          <Image
            className="brand"
            src="/labrador.png"
            alt="Labrador Caffè"
            width={168}
            height={168}
            loading="eager"
          />
        </aside>
        <main>{children}</main>
      </body>
    </html>
  );
}

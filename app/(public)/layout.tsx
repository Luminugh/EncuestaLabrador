import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "../style.css";
import "../brand.css";
import Image from "next/image";
import { Intro } from "../intro/intro";

export const metadata = { title: "Encuesta de satisfacción | Labrador Caffè" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Intro />
        <aside>
          <div className="photo">
            <Image
              src="/florencia.png"
              alt=""
              fill
              sizes="(max-width: 760px) 153vw, max(42vw, 67vh)"
              loading="eager"
              fetchPriority="high"
            />
            <Image
              className="brand"
              src="/labrador.svg"
              alt="Labrador Caffè"
              width={168}
              height={168}
              loading="eager"
            />
          </div>
        </aside>
        <main>{children}</main>
      </body>
    </html>
  );
}

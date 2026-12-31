"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Só mostra o conteúdo depois que a primeira parte da página (#topo) sai da tela, para não cobrir o celular. */
export function DepoisDoTopo({ children }: { children: ReactNode }) {
  const [passou, setPassou] = useState(false);
  useEffect(() => {
    const topo = document.getElementById("topo");
    if (!topo) return;
    const observador = new IntersectionObserver(([e]) => setPassou(!e?.isIntersecting));
    observador.observe(topo);
    return () => observador.disconnect();
  }, []);
  return <div hidden={!passou}>{children}</div>;
}

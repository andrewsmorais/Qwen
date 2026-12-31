export function fimDoCiclo(dueDate: string, ciclo: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const inicio = new Date(`${dueDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(inicio.getTime()) ||
    inicio.toISOString().slice(0, 10) !== dueDate
  )
    return null;
  const meses =
    ciclo === "monthly"
      ? 1
      : ciclo === "quarterly"
        ? 3
        : ciclo === "yearly"
          ? 12
          : 0;
  if (!meses) return null;
  const fim = new Date(
    Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + meses, 1),
  );
  const ultimo = new Date(
    Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() + 1, 0),
  ).getUTCDate();
  fim.setUTCDate(Math.min(inicio.getUTCDate(), ultimo));
  return fim.toISOString();
}

/**
 * O MAIOR fim que este ciclo pode ter. Quem contratou no dia 31 vence em 28/02, e
 * daí não dá para saber se a cobrança seguinte é 28/03 ou 31/03: só o Asaas sabe.
 * Vencimento no último dia do mês pode ir até o último dia do mês de destino;
 * qualquer outro tem um fim só, igual ao de `fimDoCiclo`.
 */
export function fimMaximoDoCiclo(dueDate: string, ciclo: string): string | null {
  const fim = fimDoCiclo(dueDate, ciclo);
  if (!fim) return null;
  const amanha = new Date(`${dueDate}T00:00:00.000Z`);
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  if (amanha.getUTCDate() !== 1) return fim;
  const d = new Date(fim);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).toISOString();
}

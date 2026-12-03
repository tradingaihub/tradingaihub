// Account-permission facts for the compare-page column "What can it do to your account?".
// Values come only from data/account-permissions.json (sourced vendor docs). Do not invent a cell.
import raw from "../../data/account-permissions.json";

export type PermFlag = "yes" | "no" | "limited" | "unknown" | "n/a";
export type PermKind = "readOnly" | "changesRecords" | "placesOrders" | "movesMoney" | "notDocumented";

export type AccountPerm = {
  slug: string;
  name: string;
  publisher: string;
  read: string;
  write_records: string;
  trade_orders: string;
  move_funds: string;
  detail: string;
  source_url: string;
  check_date: string;
  notes?: string;
};

export const ACCOUNT_PERM_PAGES = new Set([
  "broker-trading-mcp-servers",
  "accounting-mcp-servers",
  "best-stock-market-mcp-servers",
]);

const rows: AccountPerm[] = Array.isArray((raw as any).rows) ? (raw as any).rows : [];
export const ACCOUNT_PERMS: Record<string, AccountPerm> = Object.fromEntries(rows.map((r) => [r.slug, r]));

export function permFlag(value: string): PermFlag {
  const s = String(value ?? "").trim().toLowerCase();
  if (s === "n/a" || s === "na") return "n/a";
  if (s === "no") return "no";
  if (s === "limited") return "limited";
  if (s === "unknown") return "unknown";
  if (s === "yes" || s.startsWith("yes")) return "yes";
  return "unknown";
}

export function summarizePerm(row: AccountPerm): PermKind | null {
  const read = permFlag(row.read);
  const write = permFlag(row.write_records);
  const trade = permFlag(row.trade_orders);
  const funds = permFlag(row.move_funds);
  const allUnknown = [read, write, trade, funds].every((v) => v === "unknown");
  if (allUnknown) {
    // "docs not read" is not the same as "source does not say" — leave the cell empty.
    const why = `${row.detail ?? ""} ${row.notes ?? ""}`;
    if (/not read/i.test(why)) return null;
    return "notDocumented";
  }
  if (funds === "yes" || funds === "limited") return "movesMoney";
  if (trade === "yes") return "placesOrders";
  if (write === "yes") return "changesRecords";
  if (read === "yes" && (write === "no" || write === "n/a") && (trade === "no" || trade === "n/a")) return "readOnly";
  return "notDocumented";
}

export function permOf(id: string): { row: AccountPerm; kind: PermKind } | null {
  const row = ACCOUNT_PERMS[id];
  if (!row) return null;
  const kind = summarizePerm(row);
  if (!kind) return null;
  return { row, kind };
}

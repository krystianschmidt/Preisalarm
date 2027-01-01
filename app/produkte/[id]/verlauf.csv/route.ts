/** The price history of a product as a file for a spreadsheet. */
import { getDb } from "@/db/index";
import { coerceId } from "@/lib/actions";
import { loadPriceTable } from "@/lib/view/price-table";

// better-sqlite3 is a native module: this must not run on the Edge runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A read that fails is thrown on: the browser then says so, and saves nothing. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const productId = coerceId((await params).id);
  const table = productId === null ? null : loadPriceTable(getDb(), productId);

  if (table === null) {
    return new Response("Dieses Produkt gibt es nicht.\n", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(table.content, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${table.fileName}"`,
      "cache-control": "no-store",
    },
  });
}

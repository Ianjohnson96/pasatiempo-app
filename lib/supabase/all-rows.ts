// Supabase (PostgREST) answers a select with at most "Max rows" rows, 1000 by
// default, and says nothing when it stops there. A read that must see every
// row (the lesson sync matching against the whole book, money totals) pages
// through with .range() until a short page comes back.
//
// `page(from, to)` must build a fresh query each time (a builder can only be
// awaited once) with a stable order, or rows can repeat or go missing between
// pages.

export const PAGE_SIZE = 1000;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function allRows<T>(
  page: (from: number, to: number) => PageResult<T>,
  pageSize = PAGE_SIZE,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) return { data: out, error };
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) return { data: out, error: null };
    // 200 pages is 200,000 rows: far past anything here; stop rather than loop for ever.
    if (from / pageSize >= 200) return { data: out, error: { message: "too many rows to read" } };
  }
}

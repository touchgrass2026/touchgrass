import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { ACCESS_COOKIE, rawApi } from '../../../../../lib/admin-session';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Finance CSV downloads (D-236): `?kind=due` is the bank bulk-upload sheet of due manual payouts (full account
 * details; the API requires `payoutReview` and audits it), `?kind=ledger&from&to` every money movement in a period.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL('/admin/login', req.url));
  const sp = req.nextUrl.searchParams;
  const kind = sp.get('kind');
  const from = sp.get('from') ?? '';
  const to = sp.get('to') ?? '';
  let path: string;
  if (kind === 'due') path = '/v1/admin/finance/export/due';
  else if (kind === 'ledger' && DATE.test(from) && DATE.test(to))
    path = `/v1/admin/finance/export/ledger?from=${from}&to=${to}`;
  else return new NextResponse('Unknown export', { status: 400 });
  const res = await rawApi(path, { token });
  if (res.status === 401)
    return NextResponse.redirect(
      new URL(`/admin/api/refresh?next=${encodeURIComponent('/admin/finance')}`, req.url),
    );
  if (!res.ok) return new NextResponse('Export failed', { status: res.status });
  return new NextResponse(await res.text(), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition':
        kind === 'due'
          ? 'attachment; filename="touchgrass-payouts-due.csv"'
          : `attachment; filename="touchgrass-ledger-${from}-to-${to}.csv"`,
      'cache-control': 'private, no-store',
    },
  });
}

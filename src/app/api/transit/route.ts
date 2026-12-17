import { NextRequest, NextResponse } from 'next/server';
import { getProvider } from '../../../lib/transit/providers';
export async function GET(request: NextRequest) {
  const city = request.nextUrl.searchParams.get('city') ?? 'nyc';
  const provider = getProvider(city, request.nextUrl.searchParams.get('mode'));
  if (!provider) return NextResponse.json({ error: 'Unknown city' }, { status: 400 });
  try {
    const routes = await provider.routes();
    const id = request.nextUrl.searchParams.get('line');
    if (!id) return NextResponse.json({ routes });
    const route = routes.find(r => r.id === id);
    if (!route) return NextResponse.json({ error: 'Unknown line for this city' }, { status: 400 });
    return NextResponse.json(await provider.board(route));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Transit updates unavailable' }, { status: 502 });
  }
}

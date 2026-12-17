import { NextRequest, NextResponse } from 'next/server';
import { busBoard, busDirections, busRoutes } from '../../../lib/transit/providers/bus';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const route = params.get('route');
  const stop = params.get('stop');
  const direction = params.get('direction');
  const invalid = () => NextResponse.json({ error: 'Invalid bus selection.' }, { status: 400 });
  try {
    if (!route) return stop || direction ? invalid() : NextResponse.json(await busRoutes());
    if (!/^(?:(?:MTA NYCT|MTABC)_)?[a-zA-Z0-9-]{1,24}$/.test(route)) return invalid();
    if (!stop && !direction) {
      const directions = (await busDirections(route)).filter(d => d.stops.length);
      if (!directions.length) throw new Error('No stops');
      return NextResponse.json(directions);
    }
    if (!stop || !/^\d{6}$/.test(stop) || !direction || !/^\d+$/.test(direction)) return invalid();
    return NextResponse.json(await busBoard(route, direction, stop));
  } catch {
    return NextResponse.json({ error: 'MTA Bus Time is unavailable. Please try again.' }, { status: 502 });
  }
}

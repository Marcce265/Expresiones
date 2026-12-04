import { shalomAgencies } from '../../lib/coordination/directory';

export function GET() {
  return Response.json(shalomAgencies);
}
